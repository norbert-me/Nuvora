from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from fastapi.responses import Response
from pydantic import BaseModel, field_validator
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..personen import angaben_an_person, sichere_personen
from ..schueler import sortiert, zeilen_der_person
# `eigenes` ersetzt hier den Dreizeiler „holen, owner_id vergleichen, sonst 404",
# der in jedem Router noch einmal stand — die Regel steht jetzt in app/besitz.py.
from ..besitz import eigenes
from ..kursmitglieder import member_class_ids, sibling_class_ids
from ..database import get_db
from ..uploads import bildtyp, vorschaubild
from ..models import SchoolClass, Student, User, Kurs, KursTag, Session
from .auth import get_current_user, rate_limit

router = APIRouter(prefix="/api/classes", tags=["classes"])


# Feste Auswahl statt Freitext: die Werte steuern die Differenzierung in
# Lernpfad — Tippfehler wuerden dort still zu einer eigenen Kategorie.
#
# Wortlaut exakt wie in der bisherigen Lernleiter-App (inkl. Umlaut in
# "Hoeren" -> "Hören"): die Bestandsdaten benutzen genau diese Zeichenketten,
# jede Abweichung macht sie beim Uebernehmen unbrauchbar.
FOERDER_VALUES = {
    "LRS", "Dyskalkulie", "Lesen", "DaZ", "Lernen", "Sozial-Emotional",
    "Auditive Wahrnehmung", "Motorik", "Konzentration", "Sehen", "Hören",
    "Sprache",
}

# Foerdermassnahmen: was zum Schwerpunkt konkret vereinbart ist. Feste Auswahl
# aus einem Grund — die Massnahme mit „arbeit" steuert, was der Kalender am
# Klassenarbeitstermin anzeigt; Freitext waere dort nicht wiederfindbar. Das
# Konkrete steht im Detail-Feld ("+25 %", "nur Aufgaben 1-4").
MASSNAHMEN_VALUES = {
    "Zeitzuschlag", "Abweichende Lernziele", "Weniger Aufgaben", "Vorlesen",
    "Größere Schrift", "Hilfsmittel", "Eigener Raum", "Zusätzliche Pausen",
    "Assistenz", "Rechtschreibung nicht bewertet", "Mündlich statt schriftlich",
    "Sonstiges",
}


class MassnahmeIn(BaseModel):
    art: str
    detail: str = ""
    # Gilt in Klassenarbeiten? Genau diese zeigt der Kalender am Termin.
    arbeit: bool = False
    # Für welchen Kurs (Fach) gilt sie? Ein Zeitzuschlag in Mathe heißt nicht
    # dasselbe wie in Sport. Gepflegt wird sie deshalb im Kurs (kurse.py);
    # NULL = Altbestand, gilt überall.
    kurs_id: Optional[int] = None
    # Marke des Verfahrens (Modul Nachteilsausgleich), das diese Massnahme geschrieben hat:
    # sie muss ein Speichern der Masken ueberleben, sonst nimmt „Beenden“ sie nicht mehr weg.
    nta: Optional[int] = None

    @field_validator("art")
    @classmethod
    def valid_art(cls, v: str) -> str:
        v = (v or "").strip()
        if v not in MASSNAHMEN_VALUES:
            raise ValueError(f"Unbekannte Fördermaßnahme: {v}")
        return v

    @field_validator("detail")
    @classmethod
    def detail_len(cls, v: str) -> str:
        v = (v or "").strip()
        if len(v) > 300:
            raise ValueError("Beschreibung zu lang (max. 300 Zeichen)")
        return v


class StudentIn(BaseModel):
    card_id: int
    name: str
    # Angaben zur Person (siehe Student in models.py). foerder und notizen sind
    # besonders schuetzenswert (DSGVO Art. 9) — nie veroeffentlichen.
    niveau: str = ""
    foerder: Optional[List[str]] = None
    massnahmen: Optional[List[MassnahmeIn]] = None
    notizen: str = ""
    klassenlehrer: str = ""

    @field_validator("massnahmen")
    @classmethod
    def massnahmen_anzahl(cls, v):
        if v is not None and len(v) > 20:
            raise ValueError("Zu viele Fördermaßnahmen (max. 20)")
        return v

    @field_validator("klassenlehrer")
    @classmethod
    def kl_len(cls, v: str) -> str:
        v = v.strip()
        if len(v) > 120:
            raise ValueError("Name der Klassenleitung zu lang (max. 120 Zeichen)")
        return v

    @field_validator("niveau")
    @classmethod
    def valid_niveau(cls, v: str) -> str:
        if v not in ("", "E", "G", "F"):
            raise ValueError("Niveau muss E, G, F oder leer sein")
        return v

    @field_validator("foerder")
    @classmethod
    def valid_foerder(cls, v):
        if v is None:
            return v
        unknown = set(v) - FOERDER_VALUES
        if unknown:
            raise ValueError(f"Unbekannter Foerderschwerpunkt: {', '.join(sorted(unknown))}")
        return v

    @field_validator("notizen")
    @classmethod
    def notizen_len(cls, v: str) -> str:
        if len(v) > 2000:
            raise ValueError("Notiz zu lang (max. 2000 Zeichen)")
        return v


def _massnahmen(s: "StudentIn"):
    """Pydantic-Objekte in die JSON-Spalte schreiben — dicts, keine Modelle."""
    if s.massnahmen is None:
        return None
    return [m.model_dump() for m in s.massnahmen]


class StudentOut(BaseModel):
    id: int
    card_id: int
    # Die Reihenfolge muss mit raus: die Oberfläche mischt SuS mehrerer
    # Fach-Klassen zu einem Kurs-Roster und muss danach neu sortieren können.
    # Ohne position bliebe ihr nur card_id — die Nummer der gedruckten Karte.
    position: int = 0
    name: str
    niveau: str = ""
    foerder: Optional[List[str]] = None
    massnahmen: Optional[List[MassnahmeIn]] = None
    notizen: str = ""
    klassenlehrer: str = ""
    has_photo: bool = False
    model_config = {"from_attributes": True}

    @field_validator("position", mode="before")
    @classmethod
    def pos_default(cls, v):
        # Bestandszeilen aus der Zeit vor der Spalte koennen None liefern —
        # daraus wird 0, sonst kippt die ganze Klassenantwort wegen einer Null.
        return v or 0


# Farbpalette fuer Klassen — gut unterscheidbar, in Hell/Dunkel lesbar.
_CLASS_COLORS = ["#2563eb", "#0a7d3e", "#b8860b", "#7c3aed", "#d1350f", "#0891b2", "#db2777", "#65a30d", "#ea580c", "#4f46e5"]


def _auto_color(name: str) -> str:
    h = sum(ord(c) for c in (name or "")) if name else 0
    return _CLASS_COLORS[h % len(_CLASS_COLORS)]


class ClassCreate(BaseModel):
    name: str
    color: str = ""
    students: List[StudentIn] = []
    # Kartennummern nach der neuen Reihenfolge neu vergeben (1, 2, 3 …). Nur die
    # Klassenmaske setzt das: dort wird sortiert, und dort wird auch neu
    # gedruckt. Ein Farbwechsel oder ein Import darf keine Nummern verschieben.
    renumber: bool = False

    @field_validator("students")
    @classmethod
    def limit_students(cls, v):
        if len(v) > 60:
            raise ValueError("Zu viele Lernende (max. 60 pro Klasse)")
        # Die card_id ist die Identitaet, ueber die update_class zusammenfuehrt
        # (siehe dort). Kaeme sie doppelt, wuerde der zweite Schueler den ersten
        # ueberschreiben und einer verschwaende still — lieber ablehnen.
        karten = [s.card_id for s in v]
        if len(set(karten)) != len(karten):
            raise ValueError("Jede Kartennummer darf nur einmal vorkommen")
        return v

    @field_validator("name")
    @classmethod
    def name_len(cls, v):
        v = (v or "").strip()
        if not v:
            raise ValueError("Klassenname darf nicht leer sein")
        if len(v) > 100:
            raise ValueError("Klassenname zu lang")
        return v


class ClassOut(BaseModel):
    id: int
    name: str
    color: str = ""
    kurs_id: Optional[int] = None
    students: List[StudentOut] = []
    model_config = {"from_attributes": True}


@router.post("", response_model=ClassOut, status_code=201)
async def create_class(body: ClassCreate, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    rate_limit("cls_create", f"u{user.id}", 30, 60, "Zu viele Klassen in kurzer Zeit. Bitte kurz warten.")
    # Neue Klasse bekommt ihren eigenen Kurs (Phase 1: 1:1). Gruppieren später.
    kurs = Kurs(owner_id=user.id, name=body.name)
    db.add(kurs)
    await db.flush()
    sc = SchoolClass(name=body.name, owner_id=user.id, color=body.color or _auto_color(body.name), kurs_id=kurs.id)
    db.add(sc)
    await db.flush()
    db.add(KursTag(kurs_id=kurs.id, class_id=sc.id))  # Mitgliedschaft (many-to-many)
    for pos, s in enumerate(body.students):
        db.add(Student(card_id=s.card_id, name=s.name, class_id=sc.id, kurs_id=kurs.id, position=pos,
                       niveau=s.niveau, foerder=s.foerder, massnahmen=_massnahmen(s), notizen=s.notizen,
                       klassenlehrer=s.klassenlehrer))
    await db.flush()
    # Jede neue Zeile bekommt ihr Kind (Personen-Ebene). Ohne das laeuft die
    # Personenliste dem Bestand hinterher — die Uebernahme beim Start holt nur,
    # was VOR ihr da war.
    await sichere_personen(db, await sortiert(db, Student.class_id == sc.id), user.id)
    await db.commit()
    return await _load_class(db, sc.id)


@router.get("", response_model=List[ClassOut])
async def list_classes(archiviert: bool = False, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Aktive Klassen. `archiviert=true` liefert stattdessen das Archiv.

    Archiv statt Papierkorb: am Schuljahresende soll die Klasse aus den Auswahl-
    listen verschwinden, ihre Daten aber bleiben — Noten, Klassenarbeiten,
    Karten-Fortschritt. Der Papierkorb kann das nicht, er loescht nach 30 Tagen.
    """
    q = (select(SchoolClass)
         .options(selectinload(SchoolClass.students))
         .where(SchoolClass.owner_id == user.id)
         .where(SchoolClass.deleted_at.is_(None)))   # Papierkorb-Klassen ausblenden
    q = q.where(SchoolClass.archived_at.is_not(None) if archiviert else SchoolClass.archived_at.is_(None))
    result = await db.execute(q.order_by(SchoolClass.name))
    return result.scalars().all()


@router.post("/{class_id}/archive", response_model=ClassOut)
async def archive_class(class_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Klasse ins Archiv (oder zurueck, wenn sie schon drin ist)."""
    from datetime import datetime, timezone
    cls = await db.get(SchoolClass, class_id, options=[selectinload(SchoolClass.students)])
    if not cls or (cls.owner_id and cls.owner_id != user.id):
        raise HTTPException(404, "Klasse nicht gefunden")
    cls.archived_at = None if cls.archived_at else datetime.now(timezone.utc)
    await db.commit()
    await db.refresh(cls)
    return cls


@router.get("/trash", response_model=List[ClassOut])
async def list_trash(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Gelöschte Klassen im Papierkorb (noch wiederherstellbar). Muss vor der
    /{class_id}-Route stehen, sonst schluckt der int-Parser 'trash'."""
    result = await db.execute(
        select(SchoolClass)
        .options(selectinload(SchoolClass.students))
        .where(SchoolClass.owner_id == user.id, SchoolClass.deleted_at.is_not(None))
        .order_by(SchoolClass.deleted_at.desc())
    )
    return result.scalars().all()


class MassnahmenStudentOut(BaseModel):
    """Ein Kind mit dem, was für es vereinbart ist — für Ansichten, die die
    Abweichungen brauchen (z.B. der Kalender am Klassenarbeitstermin)."""
    student_id: int
    card_id: int
    name: str
    foerder: List[str] = []
    massnahmen: List[MassnahmeIn] = []


@router.get("/{class_id}/massnahmen", response_model=List[MassnahmenStudentOut])
async def list_massnahmen(
    class_id: int,
    arbeit: bool = False,
    kurs_id: Optional[int] = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Fördermaßnahmen der Klasse, nur Kinder, für die etwas hinterlegt ist.
    arbeit=true filtert auf das, was in Klassenarbeiten gilt (Zeitzuschlag,
    abweichende Lernziele …) — genau das zeigt der Kalender am Termin.
    kurs_id grenzt auf das Fach ein (plus Altbestand ohne Kurs).

    Besonders schützenswert (DSGVO Art. 9): nur der Besitzer der Klasse."""
    await eigenes(db, SchoolClass, class_id, user, "Klasse nicht gefunden")
    # Kursweit suchen: dieselben Kinder stehen in den Geschwister-Fach-Klassen
    # (Mathe 7.5, Lernzeit 7.5) noch einmal. Gepflegt wird eine Maßnahme meist
    # nur an einer davon — sonst meldet der Kalender „nichts hinterlegt",
    # obwohl es sie gibt. Gleicher Name = dieselbe Person (wie im Roster).
    sib = await sibling_class_ids(db, class_id)
    rows = await sortiert(db, Student.class_id.in_(sib or [class_id]))
    gesehen = set()
    out = []
    for s in rows:
        name = s.name.strip()
        if name in gesehen:
            continue
        ms = [m for m in (s.massnahmen or [])
              if (not arbeit or m.get("arbeit"))
              and (kurs_id is None or m.get("kurs_id") in (None, kurs_id))]
        if not ms:
            continue   # ohne Eintrag weiterschauen: die Zwillingszeile kann welche haben
        gesehen.add(name)
        out.append(MassnahmenStudentOut(
            student_id=s.id, card_id=s.card_id, name=s.name,
            foerder=list(s.foerder or []), massnahmen=[MassnahmeIn(**m) for m in ms],
        ))
    return out


@router.get("/{class_id}", response_model=ClassOut)
async def get_class(class_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    sc = await _load_class(db, class_id)
    if not sc:
        raise HTTPException(404)
    if sc.owner_id != user.id:
        raise HTTPException(403)
    return sc


# Wie viele Kinder darf ein einzelnes Speichern der Klassenmaske entfernen?
# Der Deckel greift erst, wenn es ausserdem mehr als die Haelfte der Klasse ist
# — eine Klasse aufzuloesen bleibt moeglich, nur nicht aus Versehen in einem
# einzigen Rumpf.
MAX_ENTFERNT = 5


@router.put("/{class_id}", response_model=ClassOut)
async def update_class(class_id: int, body: ClassCreate, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    sc = await db.get(SchoolClass, class_id)
    if not sc:
        raise HTTPException(404)
    if sc.owner_id != user.id:
        raise HTTPException(403, "Keine Berechtigung")
    sc.name = body.name
    sc.color = body.color or sc.color or _auto_color(body.name)
    if not sc.owner_id:
        sc.owner_id = user.id

    # WICHTIG: Schueler NIE loeschen+neu anlegen. Das Loeschen kaskadiert
    # (ON DELETE CASCADE) auf Noten (grade_entries), Karten-Fortschritt
    # (card_reviews) und mehr — ein Klassen-Speichern (z.B. nur die Farbe)
    # wuerde sonst live Daten vernichten. Stattdessen ueber die stabile card_id
    # zusammenfuehren: vorhandene aktualisieren, neue anlegen, entfernte loeschen.
    existing = (await db.execute(select(Student).where(Student.class_id == class_id))).scalars().all()
    by_card = {s.card_id: s for s in existing}
    seen = set()
    # Die Reihenfolge der uebergebenen Liste IST die Reihenfolge — sie steuert
    # jede Liste in jedem Modul. Bewusst nicht ueber card_id: die steht auf der
    # gedruckten Karte, und jeder Scan zeigt darauf.
    for pos, s in enumerate(body.students):
        seen.add(s.card_id)
        cur = by_card.get(s.card_id)
        if cur:  # vorhandenen Schueler in-place aktualisieren, ID bleibt erhalten
            cur.position = pos
            cur.name = s.name
            cur.niveau = s.niveau
            cur.foerder = s.foerder
            cur.massnahmen = _massnahmen(s)
            cur.notizen = s.notizen
            cur.klassenlehrer = s.klassenlehrer
        else:
            db.add(Student(card_id=s.card_id, name=s.name, class_id=class_id, kurs_id=sc.kurs_id,
                           position=pos, niveau=s.niveau, foerder=s.foerder, massnahmen=_massnahmen(s),
                           notizen=s.notizen, klassenlehrer=s.klassenlehrer))
    # Nur wirklich entfernte Karten loeschen (deren Daten sollen dann auch weg).
    #
    # ABER: mit Deckel. Was hier faellt, faellt hart und mit Kaskade — Noten,
    # Karten-Fortschritt, Scans. Und es faellt durch ABWESENHEIT: ein Kind ist
    # geloescht, wenn es im Rumpf FEHLT. Damit reicht ein abgeschnittener oder
    # veralteter Rumpf (halb geladene Maske, alter Browser-Tab, unterbrochene
    # Antwort), um eine ganze Klasse zu leeren, ohne dass jemand „loeschen"
    # gesagt haette. Eine Klasse verliert an einem Tag ein, zwei Kinder —
    # nicht die Haelfte; wer wirklich raeumt, macht es in zwei Schritten.
    weg = [s for card_id, s in by_card.items() if card_id not in seen]
    if weg and len(weg) > MAX_ENTFERNT and len(weg) > len(existing) / 2:
        raise HTTPException(409,
            f"{len(weg)} von {len(existing)} Kindern würden dabei gelöscht — samt Noten und Karten. "
            "Bitte in kleineren Schritten entfernen.")
    for s in weg:
        await db.delete(s)

    await db.flush()
    if body.renumber:
        await _renumber(db, sc)
    await _sync_siblings(db, sc)
    await sichere_personen(db, await sortiert(db, Student.class_id == sc.id), user.id)
    await db.commit()
    return await _load_class(db, class_id)


async def _sync_siblings(db: AsyncSession, sc: SchoolClass):
    """Kurs-Konzept: SuS einmal pflegen. Anlegen und Bearbeiten von Schülern
    einer Fach-Klasse werden auf die Geschwister-Klassen desselben Kurses
    gespiegelt (Abgleich per Name). Bewusst KEIN automatisches Löschen in den
    Geschwistern — Entfernen kaskadiert (Noten/Karten) und bleibt pro Klasse
    eine bewusste Handlung. Attendance ist ohnehin schon kursweit geteilt."""
    sib_ids = await sibling_class_ids(db, sc.id)
    sib_ids.discard(sc.id)
    if not sib_ids:
        return
    geschwister = (await db.execute(select(SchoolClass).where(
        SchoolClass.id.in_(sib_ids), SchoolClass.deleted_at.is_(None)
    ))).scalars().all()
    if not geschwister:
        return
    meine = (await db.execute(select(Student).where(Student.class_id == sc.id))).scalars().all()
    for g in geschwister:
        vorhanden = (await db.execute(select(Student).where(Student.class_id == g.id))).scalars().all()
        by_name = {s.name.strip(): s for s in vorhanden}
        next_card = (max((s.card_id for s in vorhanden), default=0) + 1)
        for m in meine:
            twin = by_name.get(m.name.strip())
            if twin:  # Felder angleichen (Name-Identität bleibt)
                # Auch die Reihenfolge: „dieselbe Person" heisst, sie steht in
                # jeder Fach-Klasse desselben Kurses an derselben Stelle. Sonst
                # sortiert das Notenbuch der Lernzeit anders als das von Mathe.
                twin.position = m.position
                twin.niveau = m.niveau
                twin.foerder = m.foerder
                twin.massnahmen = m.massnahmen
                twin.notizen = m.notizen
                twin.klassenlehrer = m.klassenlehrer
            else:  # neuer Schüler -> in die Geschwister-Klasse übernehmen
                db.add(Student(card_id=next_card, name=m.name, class_id=g.id, kurs_id=sc.kurs_id,
                               position=m.position, niveau=m.niveau, foerder=m.foerder, massnahmen=m.massnahmen,
                               notizen=m.notizen, klassenlehrer=m.klassenlehrer))
                next_card += 1


async def _renumber(db: AsyncSession, sc: SchoolClass) -> None:
    """Kartennummern nach der Reihenfolge neu vergeben — samt aller Verweise.

    Die Nummer steht auf der gedruckten ArUco-Karte, und ``Scan.student_id``
    IST diese Nummer (kein Fremdschluessel). Wer nur ``students.card_id``
    umschreibt, schiebt damit alte Testergebnisse auf andere Kinder — genau der
    Datenschaden, vor dem CLAUDE.md warnt. Deshalb wandern die Scans hier mit:
    erst alle betroffenen Nummern ins Negative (dort kollidiert nichts), dann
    auf ihren neuen Wert. Alles andere (Noten, Karten-Fortschritt,
    Beobachtungen, Anwesenheit, Sitzplan) haengt an ``students.id`` und bleibt
    davon unberuehrt.

    Die gedruckten Karten stimmen danach nicht mehr — sie muessen neu gedruckt
    werden. Darauf weist die Oberflaeche vor dem Speichern hin.
    """
    from ..models import Scan, Session as CvSession

    kinder = await sortiert(db, Student.class_id == sc.id)
    plan = {k.card_id: i + 1 for i, k in enumerate(kinder)}
    if all(alt == neu for alt, neu in plan.items()):
        return   # Reihenfolge entspricht schon den Nummern

    # Alle Klassen desselben Kurses tragen dieselben Kinder unter derselben
    # Nummer — sonst zeigt derselbe Ausdruck in Mathe auf ein anderes Kind als
    # in der Lernzeit.
    sib = await sibling_class_ids(db, sc.id) or {sc.id}
    sitzungen = [row[0] for row in (await db.execute(
        select(CvSession.id).where(CvSession.class_id.in_(sib)))).all()]

    async def scans_umschreiben(zuordnung):
        if not sitzungen:
            return
        for alt, neu in zuordnung.items():
            await db.execute(update(Scan).where(Scan.session_id.in_(sitzungen),
                                                Scan.student_id == alt)
                             .values(student_id=neu))

    # Phase 1: alles ins Negative — sonst laeuft 2->1 in eine schon belegte Nummer.
    await scans_umschreiben({alt: -alt for alt in plan})
    for kind in kinder:
        kind.card_id = -kind.card_id
    await db.flush()

    # Phase 2: auf die neuen Nummern.
    await scans_umschreiben({-alt: neu for alt, neu in plan.items()})
    for i, kind in enumerate(kinder):
        kind.card_id = i + 1
    await db.flush()

    # Geschwister-Fach-Klassen desselben Kurses ziehen ueber den Namen mit.
    namen = {k.name.strip(): k.card_id for k in kinder}
    for gid in sib - {sc.id}:
        zwillinge = (await db.execute(select(Student).where(Student.class_id == gid))).scalars().all()
        ihr_plan = {z.card_id: namen[z.name.strip()] for z in zwillinge if z.name.strip() in namen}
        if not ihr_plan or all(a == n for a, n in ihr_plan.items()):
            continue
        for z in zwillinge:
            if z.name.strip() in namen:
                z.card_id = -z.card_id
        await db.flush()
        for z in zwillinge:
            if z.name.strip() in namen:
                z.card_id = namen[z.name.strip()]
        await db.flush()


class ColorIn(BaseModel):
    color: str = ""


@router.put("/{class_id}/color", response_model=ClassOut)
async def set_class_color(class_id: int, body: ColorIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Nur die Klassenfarbe setzen — leichtgewichtig (z.B. aus dem Stundenplan),
    ruehrt Schueler nicht an."""
    sc = await db.get(SchoolClass, class_id)
    if not sc:
        raise HTTPException(404)
    if sc.owner_id != user.id:
        raise HTTPException(403, "Keine Berechtigung")
    sc.color = body.color or _auto_color(sc.name)
    if not sc.owner_id:
        sc.owner_id = user.id
    await db.commit()
    return await _load_class(db, class_id)


@router.delete("/{class_id}", status_code=204)
async def delete_class(class_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Soft-Delete: in den Papierkorb, 30 Tage wiederherstellbar. Die Kaskade
    (Schüler → Noten/Karten/…) bleibt in dieser Zeit erhalten."""
    sc = await db.get(SchoolClass, class_id)
    if not sc:
        raise HTTPException(404)
    if sc.owner_id != user.id:
        raise HTTPException(403, "Keine Berechtigung")
    from datetime import datetime, timezone
    sc.deleted_at = datetime.now(timezone.utc)
    await db.commit()


@router.post("/{class_id}/restore", response_model=ClassOut)
async def restore_class(class_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    sc = await _load_class(db, class_id)
    if not sc or sc.owner_id != user.id:
        raise HTTPException(404)
    sc.deleted_at = None
    await db.commit()
    return sc


@router.delete("/{class_id}/purge", status_code=204)
async def purge_class(class_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Endgültig löschen (aus dem Papierkorb). Erst hier greift die Kaskade."""
    sc = await db.get(SchoolClass, class_id)
    if not sc or sc.owner_id != user.id:
        raise HTTPException(404)
    if sc.deleted_at is None:
        raise HTTPException(400, "Klasse ist nicht im Papierkorb")
    kurs_id = sc.kurs_id

    # CardVote-Sitzungen zuerst: sessions.class_id ist der EINZIGE Verweis auf
    # school_classes ohne ON DELETE CASCADE (models.py). Eine Klasse, die je
    # fuer ein Quiz benutzt wurde, liess sich damit gar nicht endgueltig
    # loeschen — der Papierkorb quittierte mit
    # "FOREIGN KEY constraint failed". Das trifft Postgres genauso; dort werden
    # Fremdschluessel immer erzwungen. Repariert wird es hier und nicht am
    # Modell, weil eine bestehende Datenbank ihre Constraint behaelt (es gibt
    # kein Alembic, _ensure_columns ergaenzt nur Spalten und Indizes).
    #
    # Loeschen, nicht abhaengen: die Sitzung gehoert zu dieser Klasse, ihre
    # Scans haengen an den Schuelern, und die fallen mit der Klasse. Eine
    # Sitzung ohne Klasse und ohne Scans waere eine leere Huelle im Archiv.
    sitzungen = (await db.execute(
        select(Session).where(Session.class_id == class_id))).scalars().all()
    for s in sitzungen:
        await db.delete(s)
    await db.flush()

    await db.delete(sc)
    await db.flush()

    # Den mitgelieferten Kurs mitnehmen, wenn nichts mehr an ihm haengt.
    #
    # Jede neue Klasse bekommt oben ihren eigenen Kurs. Wurde die Klasse
    # endgueltig geloescht, blieb er als leerer Eintrag in der Kursliste stehen
    # — die Lehrkraft musste ihn von Hand hinterherraeumen und sah bis dahin
    # Faecher, die es nicht mehr gibt. Kurse, die noch eine andere Klasse oder
    # einzeln zugeordnete SuS haben, bleiben unangetastet: sie wurden bewusst
    # ueber die Klasse hinaus verwendet.
    if kurs_id is not None:
        from ..models import Kurs, KursStudent
        klassen = await member_class_ids(db, [kurs_id], mit_geloeschten=True)
        einzeln = (await db.execute(
            select(KursStudent.id).where(KursStudent.kurs_id == kurs_id).limit(1))).scalar_one_or_none()
        if not klassen and einzeln is None:
            kurs = await db.get(Kurs, kurs_id)
            if kurs is not None and kurs.owner_id == user.id:
                await db.delete(kurs)
    await db.commit()


async def _load_class(db: AsyncSession, class_id: int) -> Optional[SchoolClass]:
    result = await db.execute(
        select(SchoolClass).options(selectinload(SchoolClass.students)).where(SchoolClass.id == class_id)
    )
    return result.scalar_one_or_none()


# ─── SuS-Foto (personenbezogen; NIE in Export/Marktplatz) ───
_PHOTO_MAX = 5 * 1024 * 1024  # 5 MB


async def _owned_student(db: AsyncSession, user: User, student_id: int) -> Student:
    st = await db.get(Student, student_id)
    if not st:
        raise HTTPException(404, "Schüler nicht gefunden")
    cls = await db.get(SchoolClass, st.class_id)
    if not cls or cls.owner_id != user.id:
        raise HTTPException(404, "Schüler nicht gefunden")
    return st


@router.get("/students/{student_id}", response_model=StudentOut)
async def get_student(student_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Die Angaben zu EINER Person — fuer den Schuelerdialog (Notenbuch,
    Sitzplan, Klassenarbeit). Einzeln statt in jeder Liste: eine Notentabelle
    braucht keine Foerderangaben von dreissig Kindern, ein geoeffneter Dialog
    genau die eines Kindes."""
    return await _owned_student(db, user, student_id)


class PersonIn(BaseModel):
    """Was zur PERSON gehoert — nicht zur Fach-Klasse und nicht zum Modul.

    Nur gesetzte Felder werden geschrieben (None = unveraendert), damit ein
    Dialog, der nur das Niveau zeigt, nicht die Foerderschwerpunkte leert.
    """
    niveau: Optional[str] = None
    foerder: Optional[List[str]] = None
    notizen: Optional[str] = None
    klassenlehrer: Optional[str] = None

    @field_validator("niveau")
    @classmethod
    def valid_niveau(cls, v):
        if v is not None and v not in ("", "E", "G", "F"):
            raise ValueError("Niveau muss E, G, F oder leer sein")
        return v

    @field_validator("foerder")
    @classmethod
    def valid_foerder(cls, v):
        if v is None:
            return v
        unknown = set(v) - FOERDER_VALUES
        if unknown:
            raise ValueError(f"Unbekannter Foerderschwerpunkt: {', '.join(sorted(unknown))}")
        return v

    @field_validator("notizen")
    @classmethod
    def notizen_len(cls, v):
        if v is not None and len(v) > 2000:
            raise ValueError("Notiz zu lang (max. 2000 Zeichen)")
        return v


@router.patch("/students/{student_id}", response_model=StudentOut)
async def update_student(student_id: int, body: PersonIn,
                         user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Die Angaben zu EINER Person aendern — von ueberall her.

    Bisher ging das nur ueber „ganze Klasse speichern" (Klassenmaske) oder ueber
    den Kurs (E/G, Massnahmen). Wer im Notenbuch auf einen Namen klickte, sah
    die Angaben bestenfalls und konnte nichts davon aendern: E/G lag im Kurs,
    der Foerderschwerpunkt in der Klasse — zwei Orte fuer eine Person.

    Geschrieben wird auf ALLE Zeilen der Person (Geschwisterklassen), wie es
    der Kurs-Weg schon tut: sonst waere ein Kind in Mathe „E" und in Deutsch
    ohne Niveau. Die Massnahmen bleiben bewusst draussen — die haengen am Kurs
    (ein Zeitzuschlag in Mathe heisst nicht dasselbe wie in Sport) und laufen
    weiter ueber `/api/kurse/{id}/massnahmen`.
    """
    st = await _owned_student(db, user, student_id)
    rate_limit("student_patch", f"u{user.id}", 300, 60, "Zu viele Aenderungen. Bitte kurz warten.")
    ziele = await zeilen_der_person(db, st.name, [st.class_id]) or [st]
    for s in ziele:
        if body.niveau is not None:
            s.niveau = body.niveau
        if body.foerder is not None:
            s.foerder = list(body.foerder)
        if body.notizen is not None:
            s.notizen = body.notizen
        if body.klassenlehrer is not None:
            s.klassenlehrer = body.klassenlehrer.strip()[:120]
    werte = {k: getattr(ziele[0], k) for k in ("niveau", "foerder", "notizen", "klassenlehrer") if getattr(body, k) is not None}
    await angaben_an_person(db, ziele, werte)
    await db.commit()
    await db.refresh(st)
    return st


@router.post("/students/{student_id}/photo", response_model=StudentOut)
async def upload_student_photo(student_id: int, file: UploadFile = File(...),
                               user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    rate_limit("student_photo", f"u{user.id}", 120, 60, "Zu viele Uploads. Bitte kurz warten.")
    st = await _owned_student(db, user, student_id)
    data = await file.read()
    if not data:
        raise HTTPException(400, "Datei ist leer")
    if len(data) > _PHOTO_MAX:
        raise HTTPException(413, "Bild zu groß (max. 5 MB)")
    # Der vom Browser gemeldete Typ ist eine Behauptung: ein als "image/png"
    # deklariertes SVG kaeme spaeter mit genau diesem Typ zurueck und liefe im
    # eigenen Origin. Deshalb entscheiden die ersten Bytes.
    st.photo = data
    st.photo_mime = bildtyp(data)
    # Vorschaubild gleich mitbauen (im Threadpool: Pillow rechnet, das blockiert
    # sonst den Server). Klappt es nicht, bleibt es beim Original.
    from starlette.concurrency import run_in_threadpool
    st.photo_thumb = await run_in_threadpool(vorschaubild, data)
    await db.commit()
    await db.refresh(st)
    return st


@router.delete("/students/{student_id}/photo", response_model=StudentOut)
async def delete_student_photo(student_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    st = await _owned_student(db, user, student_id)
    st.photo = None
    st.photo_mime = ""
    st.photo_thumb = None
    await db.commit()
    await db.refresh(st)
    return st


@router.get("/students/{student_id}/photo")
async def get_student_photo(student_id: int, klein: bool = False,
                            user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Das Foto eines Kindes. `klein=true` liefert das Vorschaubild (256 px) —
    das nehmen Listen, Sitzplan und Ziehung, weil dort bis zu 30 Bilder auf
    einmal gebraucht werden. Ohne den Schalter kommt das Original.

    Fehlt das Vorschaubild (Foto von vor dieser Aenderung), wird es hier
    einmalig nachgebaut und behalten — kein Wartungsskript noetig.
    """
    await _owned_student(db, user, student_id)
    row = (await db.execute(select(Student.photo, Student.photo_mime, Student.photo_thumb)
                            .where(Student.id == student_id))).first()
    if not row or not row[0]:
        raise HTTPException(404, "Kein Foto")
    daten, mime, thumb = row[0], row[1] or "image/jpeg", row[2]
    if klein:
        if not thumb:
            from starlette.concurrency import run_in_threadpool
            thumb = await run_in_threadpool(vorschaubild, daten)
            if thumb:
                st = await db.get(Student, student_id)
                st.photo_thumb = thumb
                await db.commit()
        if thumb:
            daten, mime = thumb, "image/jpeg"
    return Response(content=daten, media_type=mime,
                    headers={"Cache-Control": "private, max-age=3600",
                             "ETag": f'"f{student_id}-{len(daten)}"'})

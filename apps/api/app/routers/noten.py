"""Modul Noten — Leistungsbewertung auf dem Nuvora-Kern.

Eigenstaendig (Regel 3). Der Kern liefert Klassen und Schueler.

Zwei Ebenen:
- ABSCHNITT (GradeSection): traegt das Gewicht, z.B. 'Klassenarbeiten' 50 %.
- SPALTE (GradeCategory): eine einzelne Arbeit/Test im Abschnitt, ohne eigenes
  Gewicht. Genau eine Note je Zelle.

Der Schnitt wird ueber die Abschnitte gewichtet; innerhalb eines Abschnitts
zaehlen die Spalten gleich. Beobachtungen zaehlen NIE — 'Anstrengungsbereitschaft'
ist kein Messwert.
"""
import re
from datetime import datetime, date as _date
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, field_validator
from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from ..besitz import eigene_klasse, eigenes, gehoert_optional, kurs_oder_klasse
from ..uploads import anhang_kopf
from ..scoring import note_aus_pct
from ..kursmitglieder import eigener_kurs, member_class_ids, member_student_ids, sibling_class_ids, kurs_der_klasse
from ..felder import ohne_leer, ohne_none
from ..pdfdruck import als_anhang, neue_seite
from ..database import get_db
# `roster_kurs` heisst hier unten schon ein Endpunkt — deshalb umbenannt
# importiert, sonst ueberdeckt der Endpunkt den Helfer.
from ..schueler import roster_klasse, roster_kurs as _kanon_kurs
from ..kurslabel import kurs_label
from ..importe import geprueft
from ..models import (
    Kurs, GradeCategory, GradeEntry, GradeSection, GradeOverride, QuartalDatum,
    Session as TestSession, SchoolClass, Student, User, CodeSession, WorkAnalysis, QuestionSet,
)
from .auth import rate_limit
from .modules import is_active, modul_pflicht
from .anwesenheit import summary as _att_summary
from .karten import progress as _card_progress

router = APIRouter(prefix="/api/noten", tags=["noten"])

MODULE_KEY = "auswertung"


require_module = modul_pflicht(MODULE_KEY)


# Frueher stand die strenge Klassenpruefung hier und in karten.py doppelt;
# jetzt eine Quelle (app/besitz.py).
_owned_class = eigene_klasse


async def _kurs_roster(db, user, class_id, kurs_id=None):
    """Kanonische SuS des Kurses (gleichnamige Fach-Klassen-SuS dedupliziert).
    Noten-Zeilen kommen aus dem Kurs; die Spalten bleiben pro Fach-Klasse.

    Mit kurs_id: der Roster des Kurses selbst — inkl. der EINZELN hinzugefügten
    SuS (Kurse aus Teilen von Klassen). Für normale Fach-Kurse identisch zum
    Klassen-Roster (die Klasse ist dort immer Mitglied); zusätzlich greifen die
    kurs_students-Teilmengen."""
    if kurs_id is not None:
        # Der Kurs gehoert geprueft. Ohne das reichte ein fremder kurs_id im
        # Query-Parameter, um die Namen fremder Schueler zu lesen — der
        # Parameter kam roh aus der Adresse, und `user` wurde hier gar nicht
        # benutzt. Betroffen waren summary, year, das Zeugnis-PDF und der
        # Export, also alle Wege, die eine Namensliste ausgeben.
        await eigener_kurs(db, user, kurs_id)
        return await _kanon_kurs(db, kurs_id)
    # Beide Zweige rechneten dieselbe kanonische Liste aus; sie steht jetzt in
    # app/schueler.py und wird auch von results.py und klassenarbeit.py benutzt.
    return await roster_klasse(db, class_id)


async def _student_in_kurs(db, class_id, student_id, kurs_id=None) -> bool:
    if kurs_id is not None:
        return student_id in await member_student_ids(db, kurs_id)
    sib = await sibling_class_ids(db, class_id)
    r = await db.execute(select(Student.id).where(Student.id == student_id, Student.class_id.in_(sib)))
    return r.scalar_one_or_none() is not None


async def _owned_section(db: AsyncSession, user: User, section_id: int) -> GradeSection:
    return await eigenes(db, GradeSection, section_id, user, "Abschnitt nicht gefunden")


async def _owned_category(db: AsyncSession, user: User, category_id: int) -> GradeCategory:
    return await eigenes(db, GradeCategory, category_id, user, "Spalte nicht gefunden")


# ─── Regeln, die Eingabe UND Import teilen ───
#
# Jede dieser Regeln stand zweimal im Modul: einmal an den In-Modellen der
# Oberflaeche, einmal wortgleich an den Import-Modellen weiter unten (mit dem
# Kommentar „gleiche Regel wie …" — der Hinweis war da, die Kopie auch). Jetzt
# ist es eine Funktion, die beide als Validator einhaengen: der Importweg kann
# nicht mehr aus Versehen mehr duerfen als die Maske.

def _pruefe_note(v):
    """Note: nichts oder 1,0 bis 6,0, auf zwei Stellen."""
    if v is None:
        return v
    if v < 1.0 or v > 6.0:
        raise ValueError("Note muss zwischen 1,0 und 6,0 liegen")
    return round(v, 2)


def _pruefe_gewicht(v: int) -> int:
    """Gewicht in Prozent."""
    if v < 0 or v > 100:
        raise ValueError("Gewicht muss zwischen 0 und 100 Prozent liegen")
    return v


def _pruefe_notiz(v: str) -> str:
    if len(v) > 2000:
        raise ValueError("Notiz zu lang (max. 2000 Zeichen)")
    return v


def _pflicht_spaltenname(v: str) -> str:
    """Name einer Notenspalte — stand dreimal wortgleich an den Uebernahme-Modellen."""
    v = (v or "").strip()
    if not v:
        raise ValueError("Spaltenname darf nicht leer sein")
    return v


def _pflichtname(v: str) -> str:
    """Name der Maske: leer ist ein Fehler, kein Ersatzwert."""
    v = v.strip()
    if not v:
        raise ValueError("Name darf nicht leer sein")
    return v


# ─── Abschnitte ───

class SectionIn(BaseModel):
    name: str
    weight: int = 0
    position: int = 0

    name_ok = field_validator("name")(_pflichtname)
    weight_ok = field_validator("weight")(_pruefe_gewicht)


class CategoryOut(BaseModel):
    id: int
    section_id: Optional[int]
    name: str
    position: int
    # Aus welcher CardVote-Session übernommen (für den Link zur Auswertung).
    source_session_id: Optional[int] = None
    source_kind: Optional[str] = None  # "cardvote" | "karten" | "codedetektiv" | ""
    # Mit einer Klassenarbeit verknuepft (Noten folgen der Arbeit).
    source_work_id: Optional[int] = None
    topic_id: Optional[int] = None
    # Tag der Leistung — Eigenschaft, kein Namensbestandteil (siehe models.py).
    date: Optional[str] = None
    optional: bool = False
    created_at: Optional[datetime] = None
    model_config = {"from_attributes": True}

    @field_validator("date", mode="before")
    @classmethod
    def datum_als_text(cls, v):
        return v.isoformat() if hasattr(v, "isoformat") else v


class SectionOut(BaseModel):
    id: int
    class_id: int
    term: str
    name: str
    weight: int
    position: int
    categories: List[CategoryOut] = []
    model_config = {"from_attributes": True}


# Die Zeilen bleiben schlank: Name und Nummer. Was zur PERSON gehoert
# (E/G, Foerderschwerpunkte, Notizen) holt der Schuelerdialog einzeln ueber
# `GET /api/classes/students/{id}` — eine Liste, die bei jedem Aufruf die
# Art-9-Angaben aller dreissig Kinder mitschickt, braucht niemand fuer eine
# Notentabelle.
def _person(s):
    return {"id": s.id, "card_id": s.card_id, "name": s.name, "class_id": s.class_id}


@router.get("/classes/{class_id}/students")
async def kurs_students(class_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Noten-Zeilen: die kanonischen SuS des Kurses (dedupliziert)."""
    await _owned_class(db, user, class_id)
    return [_person(s) for s in await _kurs_roster(db, user, class_id)]


async def _eigener_kurs(db, user, kurs_id):
    """Eine `kurs_id` aus der Anfrage ist eine fremde ID wie jede andere — ungeprueft
    geschrieben haengte sie eine eigene Zeile an den Kurs eines anderen Kontos."""
    await gehoert_optional(db, Kurs, kurs_id, user.id, pflicht=True, name="Kurs nicht gefunden")


def _sec_kurs_where(user, class_id, kurs_id):
    """Abschnitte haengen am Kurs (Fach); Fallback Klasse ohne Kurs.

    Die Schluesselregel steht seit dem Zusammenfuehren in
    `app/besitz.kurs_oder_klasse` — sie lag fuenfmal als eigenes `_key_where`
    herum und unterschied sich nur im Modell. Liste von WHERE-Bedingungen
    (unterschiedlich lang) — immer per * entpackt."""
    return kurs_oder_klasse(GradeSection, user, class_id, kurs_id)


@router.get("/classes/{class_id}/sections", response_model=List[SectionOut])
async def list_sections(class_id: int, term: str = "1", kurs_id: Optional[int] = None, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    await _owned_class(db, user, class_id)
    # term="all": alle Halbjahre (fuer die Import-Dialoge, die kein Halbjahr kennen —
    # sonst waeren im 2. Halbjahr keine Abschnitte waehlbar).
    where = [*_sec_kurs_where(user, class_id, kurs_id)]
    if term != "all":
        where.append(GradeSection.term == term)
    r = await db.execute(
        select(GradeSection)
        .where(*where)
        .options(selectinload(GradeSection.categories))
        .order_by(GradeSection.term, GradeSection.position, GradeSection.id)
    )
    return r.scalars().all()


@router.post("/classes/{class_id}/sections", response_model=SectionOut, status_code=201)
async def create_section(class_id: int, body: SectionIn, term: str = "1", kurs_id: Optional[int] = None, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    rate_limit("noten_sec", f"u{user.id}", 100, 60, "Zu viele Abschnitte in kurzer Zeit. Bitte kurz warten.")
    await _owned_class(db, user, class_id)
    await _eigener_kurs(db, user, kurs_id)
    sec = GradeSection(**body.model_dump(), term=term, class_id=class_id, kurs_id=kurs_id, owner_id=user.id)
    db.add(sec)
    await db.commit()
    await db.refresh(sec, ["categories"])
    return sec


class ReorderIn(BaseModel):
    ids: list[int]


@router.put("/classes/{class_id}/sections/reorder", status_code=204)
async def reorder_sections(class_id: int, body: ReorderIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Setzt die Reihenfolge der Abschnitte anhand der uebergebenen ID-Liste."""
    await _owned_class(db, user, class_id)
    result = await db.execute(
        select(GradeSection).where(GradeSection.class_id == class_id, GradeSection.owner_id == user.id)
    )
    secs = {s.id: s for s in result.scalars().all()}
    for pos, sid in enumerate(body.ids):
        sec = secs.get(sid)
        if sec is not None:
            sec.position = pos
    await db.commit()


def _strich_filter(class_id: int, term: str, kurs_id: Optional[int], user: User):
    bed = [QuartalDatum.class_id == class_id, QuartalDatum.owner_id == user.id, QuartalDatum.term == term]
    if kurs_id is not None:
        bed.append(or_(QuartalDatum.kurs_id == kurs_id, QuartalDatum.kurs_id.is_(None)))
    return bed


async def _strich_liste(db, class_id: int, term: str, kurs_id: Optional[int], user: User) -> list:
    rows = (await db.execute(select(QuartalDatum).where(*_strich_filter(class_id, term, kurs_id, user)))).scalars().all()
    return sorted({r.datum.isoformat() for r in rows})


@router.get("/classes/{class_id}/quartalsstriche")
async def list_quartalsstriche(class_id: int, term: str = "1", kurs_id: Optional[int] = None,
                               user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Quartalsstriche im Verlauf der Gesamtnoten: Daten („JJJJ-MM-TT"), aufsteigend. Rein optisch."""
    await _owned_class(db, user, class_id)
    return await _strich_liste(db, class_id, term, kurs_id, user)


class StrichIn(BaseModel):
    datum: str


def _tag(wert: str):
    from datetime import date as _d
    try:
        return _d.fromisoformat((wert or "")[:10])
    except ValueError:
        raise HTTPException(400, "Kein gültiges Datum (JJJJ-MM-TT)")


@router.post("/classes/{class_id}/quartalsstriche")
async def set_quartalsstrich(class_id: int, body: StrichIn, term: str = "1", kurs_id: Optional[int] = None,
                             user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Einen Strich an einem Datum setzen (gleicher Tag zweimal = einmal). Gibt die neue Liste zurück."""
    await _owned_class(db, user, class_id)
    await _eigener_kurs(db, user, kurs_id)
    tag = _tag(body.datum)
    schon = (await db.execute(select(QuartalDatum).where(
        *_strich_filter(class_id, term, kurs_id, user), QuartalDatum.datum == tag))).first()
    if not schon:
        db.add(QuartalDatum(class_id=class_id, owner_id=user.id, term=term, datum=tag,
                              kurs_id=kurs_id if kurs_id is not None else await kurs_der_klasse(db, class_id)))
        await db.commit()
    return await _strich_liste(db, class_id, term, kurs_id, user)


@router.delete("/classes/{class_id}/quartalsstriche")
async def delete_quartalsstrich(class_id: int, datum: str, term: str = "1", kurs_id: Optional[int] = None,
                                user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Den Strich an diesem Datum entfernen. Gibt die neue Liste zurück."""
    await _owned_class(db, user, class_id)
    tag = _tag(datum)
    for r in (await db.execute(select(QuartalDatum).where(
            *_strich_filter(class_id, term, kurs_id, user), QuartalDatum.datum == tag))).scalars().all():
        await db.delete(r)
    await db.commit()
    return await _strich_liste(db, class_id, term, kurs_id, user)


@router.put("/sections/{section_id}/categories/reorder", status_code=204)
async def reorder_categories(section_id: int, body: ReorderIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Setzt die Reihenfolge der Spalten eines Abschnitts anhand der ID-Liste."""
    await _owned_section(db, user, section_id)
    result = await db.execute(
        select(GradeCategory).where(GradeCategory.section_id == section_id, GradeCategory.owner_id == user.id)
    )
    cats = {c.id: c for c in result.scalars().all()}
    for pos, cid in enumerate(body.ids):
        cat = cats.get(cid)
        if cat is not None:
            cat.position = pos
    await db.commit()


@router.put("/sections/{section_id}", response_model=SectionOut)
async def update_section(section_id: int, body: SectionIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    sec = await _owned_section(db, user, section_id)
    for k, v in body.model_dump().items():
        setattr(sec, k, v)
    await db.commit()
    await db.refresh(sec, ["categories"])
    return sec


@router.delete("/sections/{section_id}", status_code=204)
async def delete_section(section_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Loescht den Abschnitt samt Spalten und Noten darin."""
    sec = await _owned_section(db, user, section_id)
    await db.delete(sec)
    await db.commit()


# ─── Spalten ───

class CategoryIn(BaseModel):
    name: str
    section_id: int
    position: int = 0
    topic_id: Optional[int] = None   # Thema der Spalte (z.B. was die Klassenarbeit abdeckt)
    date: Optional[str] = None       # "YYYY-MM-DD" — Tag der Leistung, optional
    # Freiwillige Spalte (Raketenaufgabe): fehlende Noten werden nicht hervorgehoben.
    # None = nicht angefasst (aeltere Clients schicken das Feld nicht mit).
    optional: Optional[bool] = None

    name_ok = field_validator("name")(_pflichtname)


def _parse_date(v: Optional[str]):
    """„YYYY-MM-DD" oder nichts. Unlesbares wird abgewiesen, nicht stillschweigend
    verworfen — sonst steht die Spalte am Ende ohne Termin da und niemand weiss,
    warum."""
    if not v:
        return None
    if isinstance(v, _date):
        return v
    v = str(v).strip()[:10]
    if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", v):
        raise HTTPException(400, "Ungültiges Datum (YYYY-MM-DD)")
    y, m, d = v.split("-")
    return _date(int(y), int(m), int(d))


async def _check_topic(db: AsyncSession, user_id: int, topic_id: Optional[int]) -> Optional[int]:
    """Themenbindung nur aufs eigene Thema; fremdes/unbekanntes -> None."""
    from ..models import Topic
    return await gehoert_optional(db, Topic, topic_id, user_id, pflicht=False)


@router.post("/categories", response_model=CategoryOut, status_code=201)
async def create_category(body: CategoryIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    rate_limit("noten_cat", f"u{user.id}", 200, 60, "Zu viele Spalten in kurzer Zeit. Bitte kurz warten.")
    sec = await _owned_section(db, user, body.section_id)
    tid = await _check_topic(db, user.id, body.topic_id)
    cat = GradeCategory(name=body.name, position=body.position, section_id=sec.id, class_id=sec.class_id,
                        owner_id=user.id, topic_id=tid, date=_parse_date(body.date))
    db.add(cat)
    await db.commit()
    await db.refresh(cat)
    return cat


@router.put("/categories/{category_id}", response_model=CategoryOut)
async def update_category(category_id: int, body: CategoryIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    cat = await _owned_category(db, user, category_id)
    sec = await _owned_section(db, user, body.section_id)
    cat.name = body.name
    cat.position = body.position
    cat.section_id = sec.id
    cat.class_id = sec.class_id
    cat.topic_id = await _check_topic(db, user.id, body.topic_id)
    cat.date = _parse_date(body.date)
    if body.optional is not None:
        cat.optional = bool(body.optional)
    await db.commit()
    await db.refresh(cat)
    return cat


@router.delete("/categories/{category_id}", status_code=204)
async def delete_category(category_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    cat = await _owned_category(db, user, category_id)
    await db.delete(cat)
    await db.commit()


# ─── Nachholbedarf: aus einer (themen-getaggten) Klassenarbeit ───
# Schwache SuS (Note schlechter als der Schwellwert) → deren Karten des Themas
# WIEDER FÄLLIG setzen, damit sie im Üben erneut auftauchen ("verschieben").
# Bridge (Zusatz, Regel 3): Karten-Modelle lazy importiert; ohne gelernte Karten
# passiert nichts. BESTEHENDE Noten werden nicht angefasst.

class NachholIn(BaseModel):
    threshold: float = 4.0   # Note > threshold gilt als Nachholbedarf


@router.post("/categories/{category_id}/nachholbedarf")
async def nachholbedarf(category_id: int, body: NachholIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    from datetime import timezone
    from sqlalchemy import update as _update
    from ..models import CardDeck, Card, CardReview
    cat = await _owned_category(db, user, category_id)
    if not cat.topic_id:
        raise HTTPException(400, "Die Spalte hat kein Thema — bitte zuerst ein Thema zuweisen.")
    rows = (await db.execute(select(GradeEntry).where(
        GradeEntry.category_id == category_id, GradeEntry.kind == "grade", GradeEntry.value.is_not(None)))).scalars().all()
    weak = sorted({r.student_id for r in rows if r.value is not None and r.value > body.threshold})
    requeued = 0
    if weak:
        deck_ids = (await db.execute(select(CardDeck.id).where(
            CardDeck.owner_id == user.id, CardDeck.topic_id == cat.topic_id, CardDeck.deleted_at.is_(None)))).scalars().all()
        if deck_ids:
            card_ids = (await db.execute(select(Card.id).where(Card.deck_id.in_(deck_ids)))).scalars().all()
            if card_ids:
                res = await db.execute(_update(CardReview).where(
                    CardReview.student_id.in_(weak), CardReview.card_id.in_(card_ids), CardReview.reps > 0
                ).values(due=datetime.now(timezone.utc)))
                requeued = res.rowcount or 0
        await db.commit()
    names = {}
    if weak:
        names = {s.id: s.name for s in (await db.execute(select(Student).where(Student.id.in_(weak)))).scalars().all()}
    return {"weak": len(weak), "cards_requeued": requeued, "student_names": sorted(names.values())}


# ─── Eintraege: Noten und Beobachtungen ───

class EntryIn(BaseModel):
    # Note: Spalte pflicht. Beobachtung: Spalte leer, dafuer class_id (und je
    # nach Kurs kurs_id/term) — sie zaehlt nie in einen Schnitt und braucht
    # deshalb keine Zelle, in der sie sitzt.
    category_id: Optional[int] = None
    class_id: Optional[int] = None
    kurs_id: Optional[int] = None
    term: str = ""
    student_id: int
    kind: str = "grade"
    value: Optional[float] = None
    tendency: Optional[int] = None
    note: str = ""
    date: Optional[datetime] = None

    @field_validator("kind")
    @classmethod
    def kind_ok(cls, v: str) -> str:
        if v not in ("grade", "observation"):
            raise ValueError("kind muss 'grade' oder 'observation' sein")
        return v

    value_ok = field_validator("value")(_pruefe_note)
    note_ok = field_validator("note")(_pruefe_notiz)

    @field_validator("tendency")
    @classmethod
    def tendency_ok(cls, v):
        if v is None:
            return v
        if v not in (-1, 0, 1):
            raise ValueError("Tendenz muss -1, 0 oder 1 sein")
        return v


class EntryOut(BaseModel):
    id: int
    category_id: Optional[int]
    class_id: Optional[int] = None
    kurs_id: Optional[int] = None
    term: str = ""
    student_id: int
    kind: str
    value: Optional[float]
    tendency: Optional[int]
    note: str
    date: datetime
    model_config = {"from_attributes": True}


async def _check_entry(db: AsyncSession, user: User, body: EntryIn) -> Optional[GradeCategory]:
    """Prüft Besitz und Zugehörigkeit — für beide Bauformen eines Eintrags.

    Mit Spalte (jede Note, Beobachtungen aus dem Bestand): Klasse und Kurs
    kommen über die Spalte und ihren Abschnitt. Ohne Spalte (neue
    Beobachtungen): sie stehen am Eintrag selbst und werden hier geprüft.
    """
    cat = None
    if body.category_id is not None:
        cat = await _owned_category(db, user, body.category_id)
        # Kurs (Fach) der Spalte über ihren Abschnitt — für Teilkurse (kurs_students).
        sec = await db.get(GradeSection, cat.section_id) if cat.section_id else None
        klasse_id, kurs_id = cat.class_id, (sec.kurs_id if sec else None)
    else:
        if body.kind != "observation":
            raise HTTPException(400, "Eine Note braucht eine Spalte")
        if body.class_id is None:
            raise HTTPException(400, "Eine Beobachtung braucht eine Klasse")
        await _owned_class(db, user, body.class_id)
        klasse_id, kurs_id = body.class_id, body.kurs_id
        if kurs_id is not None:
            await eigener_kurs(db, user, kurs_id)
    if not await _student_in_kurs(db, klasse_id, body.student_id, kurs_id):
        raise HTTPException(400, "Schüler gehört nicht zu diesem Kurs")
    if body.kind == "grade" and body.value is None:
        raise HTTPException(400, "Eine Note braucht einen Wert")
    if body.kind == "observation" and body.value is not None:
        raise HTTPException(400, "Eine Beobachtung ist keine Note und darf keinen Notenwert haben")
    # Eine Beobachtung ohne Text ist ein leerer Datensatz: sie traegt keinen
    # Wert (das ist ja der Punkt) und ohne Notiz auch keine Aussage.
    if body.kind == "observation" and not body.note.strip():
        raise HTTPException(400, "Eine Beobachtung braucht einen Text")
    return cat


def _obs_where(class_id, kurs_id, term: str = ""):
    """WHERE fuer spaltenlose Beobachtungen — dieselbe Schluesselregel wie bei
    den Abschnitten (`kurs_oder_klasse`), nur am Eintrag selbst."""
    w = [GradeEntry.category_id.is_(None), *kurs_oder_klasse_ohne_owner(class_id, kurs_id)]
    if term:
        # Eine Beobachtung OHNE Halbjahr gehoert zu keinem und faellt deshalb
        # in jedes: sie kommt aus Ansichten, die gar kein Halbjahr kennen (der
        # Klick auf ein Kind im Sitzplan), und war mit einem harten
        # `term == "1"` in der Notenliste nirgends zu sehen — geschrieben,
        # gespeichert, unsichtbar. Zweimal zu erscheinen ist der bessere
        # Fehler als zu verschwinden.
        w.append(or_(GradeEntry.term == term, GradeEntry.term == ""))
    return w


def kurs_oder_klasse_ohne_owner(class_id, kurs_id):
    # GradeEntry traegt kein owner_id (es haengt am Schueler bzw. an der
    # Klasse); den Besitz prueft der Aufrufer ueber die Klasse.
    if kurs_id is not None:
        return [GradeEntry.kurs_id == kurs_id]
    return [GradeEntry.class_id == class_id, GradeEntry.kurs_id.is_(None)]


@router.get("/classes/{class_id}/entries", response_model=List[EntryOut])
async def list_entries(class_id: int, kurs_id: Optional[int] = None, term: str = "", user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    await _owned_class(db, user, class_id)
    if kurs_id is not None:
        # Beobachtungen haengen ohne owner_id am Kurs — der Kurs gehoert geprueft,
        # sonst liest ein fremder kurs_id Freitexte ueber fremde Kinder.
        await eigener_kurs(db, user, kurs_id)
    # Noten hängen (über Spalte→Abschnitt) am Kurs (Fach): nur die des Kurses.
    r = await db.execute(
        select(GradeEntry)
        .join(GradeCategory, GradeEntry.category_id == GradeCategory.id)
        .join(GradeSection, GradeCategory.section_id == GradeSection.id)
        .where(GradeCategory.owner_id == user.id, *_sec_kurs_where(user, class_id, kurs_id))
        .order_by(GradeEntry.date.desc(), GradeEntry.id.desc())
    )
    mit_spalte = list(r.scalars().all())
    # Beobachtungen ohne Spalte kommen ueber ihren eigenen Schluessel; ein Join
    # ueber die Spalte wuerde sie stillschweigend weglassen.
    r2 = await db.execute(
        select(GradeEntry).where(*_obs_where(class_id, kurs_id, term))
        .order_by(GradeEntry.date.desc(), GradeEntry.id.desc())
    )
    return mit_spalte + list(r2.scalars().all())


@router.post("/entries", response_model=EntryOut, status_code=201)
async def create_entry(body: EntryIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    rate_limit("noten_entry", f"u{user.id}", 600, 60, "Zu viele Einträge in kurzer Zeit. Bitte kurz warten.")
    await _check_entry(db, user, body)
    data = body.model_dump()
    if data.get("date") is None:
        data.pop("date")

    # Genau EINE Note pro Zelle: existiert schon eine Note fuer diese Spalte und
    # Person, wird sie ersetzt statt eine zweite anzulegen. Beobachtungen
    # (kind="observation") duerfen dagegen mehrere sein.
    if body.kind == "grade":
        vorhanden = (await db.execute(
            select(GradeEntry).where(
                GradeEntry.category_id == body.category_id,
                GradeEntry.student_id == body.student_id,
                GradeEntry.kind == "grade",
            )
        )).scalar_one_or_none()
        if vorhanden:
            vorhanden.value = body.value
            vorhanden.note = body.note
            await db.commit()
            await db.refresh(vorhanden)
            return vorhanden

    entry = GradeEntry(**data)
    db.add(entry)
    await db.commit()
    await db.refresh(entry)
    return entry


class KommentarIn(BaseModel):
    category_id: int
    student_id: int
    text: str = ""


@router.put("/entries/comment", status_code=200)
async def set_comment(body: KommentarIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Kommentar an eine Notenzelle — auch ohne Note.

    Das frühere Modul „Beobachtungen" lag neben dem Notenbuch: man trug die
    Note hier ein und die Bemerkung dazu woanders. Jetzt hängt die Bemerkung an
    der Zelle, zu der sie gehört („Formel vergessen", „krank, nachgeschrieben").

    Sie zählt NIE in einen Schnitt — das ist dieselbe Trennung wie vorher, nur
    an der richtigen Stelle: gerechnet wird `value`, der Text steht daneben.
    Ein leerer Text löscht den Kommentar; eine Zelle, die dann weder Note noch
    Kommentar hat, verschwindet ganz.
    """
    rate_limit("noten_entry", f"u{user.id}", 600, 60, "Zu viele Einträge in kurzer Zeit. Bitte kurz warten.")
    spalte = await _owned_category(db, user, body.category_id)
    # Wie `create_entry`: die Zeile muss zur Klasse der Spalte gehoeren. Ohne
    # die Pruefung liess sich ein Kommentar auf eine FREMDE student_id schreiben.
    abschnitt = await _owned_section(db, user, spalte.section_id)
    if not await _student_in_kurs(db, abschnitt.class_id, body.student_id, abschnitt.kurs_id):
        raise HTTPException(404, "Schüler nicht in dieser Klasse")
    text_ = (body.text or "").strip()[:2000]
    vorhanden = (await db.execute(select(GradeEntry).where(
        GradeEntry.category_id == body.category_id,
        GradeEntry.student_id == body.student_id,
        GradeEntry.kind == "grade",
    ))).scalar_one_or_none()

    if vorhanden:
        vorhanden.note = text_
        # Weder Note noch Text: die Zelle ist leer, der Eintrag hat keinen Zweck.
        if not text_ and vorhanden.value is None:
            await db.delete(vorhanden)
        await db.commit()
        return {"ok": True}
    if not text_:
        return {"ok": True}          # nichts zu löschen
    db.add(GradeEntry(category_id=body.category_id, student_id=body.student_id,
                      kind="grade", value=None, note=text_))
    await db.commit()
    return {"ok": True}


@router.delete("/entries/{entry_id}", status_code=204)
async def delete_entry(entry_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    entry = await db.get(GradeEntry, entry_id)
    if not entry:
        raise HTTPException(404, "Eintrag nicht gefunden")
    # Besitz haengt an der Spalte — oder, bei spaltenlosen Beobachtungen, an der
    # Klasse. Ohne den zweiten Zweig liesse sich eine Beobachtung nie loeschen.
    if entry.category_id is not None:
        await _owned_category(db, user, entry.category_id)
    elif entry.class_id is not None:
        await _owned_class(db, user, entry.class_id)
    else:
        raise HTTPException(404, "Eintrag nicht gefunden")
    await db.delete(entry)
    await db.commit()


class BeobachtungAenderung(BaseModel):
    note: Optional[str] = None
    tendency: Optional[int] = None
    date: Optional[datetime] = None
    note_ok = field_validator("note")(lambda v: _pruefe_notiz(v) if v is not None else v)

    @field_validator("tendency")
    @classmethod
    def tendency_ok(cls, v):
        if v is not None and v not in (-1, 0, 1):
            raise ValueError("Tendenz muss -1, 0 oder 1 sein")
        return v


@router.patch("/entries/{entry_id}/beobachtung", response_model=EntryOut)
async def beobachtung_aendern(entry_id: int, body: BeobachtungAenderung, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Eine Beobachtung nachtraeglich aendern: Text, Tendenz, Tag. Nur Beobachtungen — eine Note aendert man in
    ihrer Zelle. Besitz wie beim Loeschen: ueber die Spalte, sonst ueber die Klasse."""
    entry = await db.get(GradeEntry, entry_id)
    if not entry or entry.kind != "observation":
        raise HTTPException(404, "Beobachtung nicht gefunden")
    if entry.category_id is not None:
        await _owned_category(db, user, entry.category_id)
    elif entry.class_id is not None:
        await _owned_class(db, user, entry.class_id)
    else:
        raise HTTPException(404, "Beobachtung nicht gefunden")
    if body.note is not None:
        if not body.note.strip():
            raise HTTPException(400, "Eine Beobachtung braucht einen Text")
        entry.note = body.note.strip()
    if body.tendency is not None:
        entry.tendency = body.tendency
    if body.date is not None:
        entry.date = body.date
    await db.commit()
    await db.refresh(entry)
    return entry


# ─── Manuelle Noten (Bereichs- und Endnote ueberschreiben) ───

class OverrideIn(BaseModel):
    class_id: int
    kurs_id: Optional[int] = None     # Kurs (Fach) — für die Endnote (section_id None) relevant
    student_id: int
    section_id: Optional[int] = None  # None = Endnote
    term: str = "1"                   # nur fuer die Endnote (section_id None) relevant
    value: float

    value_ok = field_validator("value")(_pruefe_note)


async def _find_override(db, user, class_id, student_id, section_id, term, kurs_id=None):
    q = select(GradeOverride).where(
        GradeOverride.owner_id == user.id,
        GradeOverride.class_id == class_id,
        GradeOverride.student_id == student_id,
    )
    if section_id is None:
        # Endnote hängt am Kurs (Fach).
        q = q.where(GradeOverride.section_id.is_(None), GradeOverride.term == term,
                    GradeOverride.kurs_id == kurs_id if kurs_id is not None else GradeOverride.kurs_id.is_(None))
    else:
        q = q.where(GradeOverride.section_id == section_id)
    return (await db.execute(q)).scalar_one_or_none()


@router.put("/overrides", status_code=204)
async def set_override(body: OverrideIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    rate_limit("noten_over", f"u{user.id}", 600, 60, "Zu viele Änderungen in kurzer Zeit. Bitte kurz warten.")
    await _owned_class(db, user, body.class_id)
    if body.kurs_id is not None:
        await eigener_kurs(db, user, body.kurs_id)
    if body.section_id is not None:
        await _owned_section(db, user, body.section_id)
    if not await _student_in_kurs(db, body.class_id, body.student_id, body.kurs_id):
        raise HTTPException(400, "Schüler gehört nicht zu diesem Kurs")
    ex = await _find_override(db, user, body.class_id, body.student_id, body.section_id, body.term, body.kurs_id)
    if ex:
        ex.value = body.value
    else:
        db.add(GradeOverride(owner_id=user.id, class_id=body.class_id, kurs_id=body.kurs_id, student_id=body.student_id,
                             section_id=body.section_id, term=body.term, value=body.value))
    await db.commit()


@router.delete("/overrides", status_code=204)
async def clear_override(class_id: int, student_id: int, section_id: Optional[int] = None, term: str = "1",
                         kurs_id: Optional[int] = None, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    await _owned_class(db, user, class_id)
    ex = await _find_override(db, user, class_id, student_id, section_id, term, kurs_id)
    if ex:
        await db.delete(ex)
        await db.commit()


# ─── Uebersicht ───

class StudentSummary(BaseModel):
    student_id: int
    name: str
    # Schnitt je Spalte (nur Noten), key = category_id als String.
    per_category: dict
    # Schnitt je Abschnitt, key = section_id als String.
    per_section: dict
    # Manuell gesetzte Bereichsnoten, key = section_id als String.
    section_overrides: dict
    # Effektive Bereichsnote (Override sonst Schnitt), key = section_id.
    section_effective: dict
    # Gewichteter Gesamtschnitt (rechnet mit den effektiven Bereichsnoten). Ist
    # kein Gewicht gesetzt, faellt es auf den ungewichteten Mittelwert zurueck.
    weighted: Optional[float]
    # Manuell gesetzte Endnote; ueberschreibt weighted in der Anzeige.
    total_override: Optional[float]
    # true = ungewichteter Rueckfall (keine Gewichte gesetzt).
    unweighted_fallback: bool
    # Foerderschwerpunkt Lernen („LE"): keine Gesamtnote, zaehlt nicht in Klassenwerten.
    le: bool = False
    # "E" | "G" | "F" | "" — steht an der Person, die Zeile ist nur der Rueckfall.
    niveau: str = ""
    observations: int
    # Klasse des Kindes (in gemischten Kursen sitzen mehrere Klassen in einer Tabelle).
    klasse: str = ""


def _spalten_tag(c):
    """Tag einer Spalte im Verlauf: Datum der Leistung, sonst Anlagedatum (wie `spaltenDatum` im Frontend)."""
    if c.date:
        return c.date
    return c.created_at.date() if c.created_at else None


def _agg(werte, mode):
    """Mehrere Noten zu einer zusammenfassen: Mittel oder Median. Die
    Abschnitts-Gewichtung bleibt davon unberuehrt — sie ist Fachkonferenz-Recht."""
    if not werte:
        return None
    if mode == "median":
        s = sorted(werte)
        n = len(s)
        m = n // 2
        return round(s[m] if n % 2 else (s[m - 1] + s[m]) / 2, 2)
    return round(sum(werte) / len(werte), 2)


async def _summarize(db, user, class_id, term, agg="mean", kurs_id=None, bis=None):
    """Berechnet die Uebersicht eines Halbjahrs. Gibt (sections, out) zurueck.
    agg steuert nur, wie mehrere Einzelnoten zusammengefasst werden.
    Abschnitte/Endnoten hängen am Kurs (Fach).

    `bis` (date): Stand zu einem Tag — nur Spalten mit Datum (Leistung, sonst Anlage) bis dahin, und OHNE die von
    Hand gesetzten Noten: die gelten dem ganzen Halbjahr, nicht einem Zwischenstand (Quartalsnote)."""
    if kurs_id is not None:
        # Beobachtungen haengen ohne owner_id am Kurs — der Kurs gehoert geprueft,
        # sonst liest ein fremder kurs_id Freitexte ueber fremde Kinder.
        await eigener_kurs(db, user, kurs_id)
    sections = (await db.execute(
        select(GradeSection).where(*_sec_kurs_where(user, class_id, kurs_id), GradeSection.term == term)
        .order_by(GradeSection.position, GradeSection.id)
    )).scalars().all()
    sec_weight = {s.id: s.weight for s in sections}
    sec_ids = {s.id for s in sections}

    # Nur Spalten der Abschnitte dieses Halbjahrs.
    cats = [c for c in (await db.execute(
        select(GradeCategory).where(GradeCategory.owner_id == user.id, GradeCategory.class_id == class_id)
    )).scalars().all() if c.section_id in sec_ids]
    if bis is not None:
        cats = [c for c in cats if (_spalten_tag(c) or bis) <= bis]
    cat_ids = {c.id for c in cats}

    students = await _kurs_roster(db, user, class_id, kurs_id)
    klassen_namen = {c.id: c.name for c in (await db.execute(
        select(SchoolClass).where(SchoolClass.id.in_({st.class_id for st in students}))
    )).scalars().all()} if students else {}

    entries = (await db.execute(
        select(GradeEntry)
        .join(GradeCategory, GradeEntry.category_id == GradeCategory.id)
        .where(GradeCategory.owner_id == user.id, GradeCategory.class_id == class_id)
    )).scalars().all()

    # Beobachtungen ohne Spalte (der Normalfall seit sie keine mehr brauchen).
    obs_frei = (await db.execute(
        select(GradeEntry).where(*_obs_where(class_id, kurs_id, term))
    )).scalars().all()

    overrides = (await db.execute(
        select(GradeOverride).where(GradeOverride.owner_id == user.id, GradeOverride.class_id == class_id)
    )).scalars().all()
    # (student_id, section_id) -> value; section_id None = Endnote
    if bis is not None:
        overrides = []
    sec_over = {(o.student_id, o.section_id): o.value for o in overrides if o.section_id in sec_ids}
    # Endnote-Override (section_id NULL) am Kurs: nur die des gewaehlten Kurses.
    total_over = {o.student_id: o.value for o in overrides
                  if o.section_id is None and o.term == term and (o.kurs_id == kurs_id if kurs_id is not None else o.kurs_id is None)}

    # LE (Foerderschwerpunkt Lernen): keine Gesamtnote. Die Angabe steht an der
    # Person, aelterer Bestand noch an der Zeile.
    from ..models import Person
    pids = [x.person_id for x in students if getattr(x, "person_id", None)]
    personen = {p.id: p for p in (await db.execute(select(Person).where(Person.id.in_(pids)))).scalars().all()} if pids else {}

    def _ist_le(x):
        p = personen.get(getattr(x, "person_id", None))
        # Person ODER Zeile: eine nichtleere Angabe an der Person (z. B. nur „LRS") darf ein „Lernen"
        # an der Zeile nicht verdecken — das Kind bekam dann trotzdem eine Note angezeigt.
        return "Lernen" in set((p.foerder or []) if p else []) | set(x.foerder or [])

    def _niveau(x):
        p = personen.get(getattr(x, "person_id", None))
        return (p.niveau if p else "") or x.niveau or ""

    out = []
    for st in students:
        eigene = [e for e in entries if e.student_id == st.id]
        grades = [e for e in eigene if e.kind == "grade" and e.value is not None and e.category_id in cat_ids]

        # Schnitt je Spalte
        per_cat = {}
        for c in cats:
            werte = [e.value for e in grades if e.category_id == c.id]
            if werte:
                per_cat[str(c.id)] = _agg(werte, agg)

        # Schnitt je Abschnitt: Mittel/Median ueber die SPALTEN des Abschnitts
        # (nicht ueber die Eintraege) — innerhalb eines Abschnitts zaehlen die
        # Spalten gleich. Haette eine Zelle zwei Eintraege (Altbestand,
        # JSON-Import), zoege sie den Abschnitt sonst doppelt.
        per_sec = {}
        for s in sections:
            werte = [per_cat[str(c.id)] for c in cats
                     if c.section_id == s.id and str(c.id) in per_cat]
            if werte:
                per_sec[str(s.id)] = _agg(werte, agg)

        # Effektive Bereichsnote: manuell gesetzte schlaegt den Schnitt.
        sec_ovr = {str(s.id): sec_over[(st.id, s.id)] for s in sections if (st.id, s.id) in sec_over}
        sec_eff = dict(per_sec)
        sec_eff.update(sec_ovr)

        # Gewichteter Gesamtschnitt ueber die effektiven Bereichsnoten
        wsum = sum(sec_weight.get(int(sid), 0) for sid in sec_eff)
        weighted = None
        fallback = False
        if wsum > 0:
            weighted = round(sum(sec_eff[sid] * sec_weight.get(int(sid), 0) for sid in sec_eff) / wsum, 2)
        elif sec_eff:
            # Kein Gewicht gesetzt: ungewichtete Zusammenfassung der Bereichsnoten.
            weighted = _agg(list(sec_eff.values()), agg)
            fallback = True
        elif grades:
            weighted = _agg([e.value for e in grades], agg)
            fallback = True

        out.append(StudentSummary(
            student_id=st.id, name=st.name, klasse=klassen_namen.get(st.class_id, ""),
            per_category=per_cat, per_section=per_sec,
            section_overrides=sec_ovr, section_effective=sec_eff,
            weighted=None if _ist_le(st) else weighted,
            total_override=None if _ist_le(st) else total_over.get(st.id),
            unweighted_fallback=fallback, le=_ist_le(st), niveau=_niveau(st),
            observations=(len([e for e in eigene if e.kind == "observation" and e.category_id in cat_ids])
                          + len([e for e in obs_frei if e.student_id == st.id])),
        ))
    return sections, out


@router.get("/classes/{class_id}/summary", response_model=List[StudentSummary])
async def summary(class_id: int, term: str = "1", agg: str = "mean", kurs_id: Optional[int] = None, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    await _owned_class(db, user, class_id)
    _, out = await _summarize(db, user, class_id, term, agg="median" if agg == "median" else "mean", kurs_id=kurs_id)
    return out


# ─── Jahresuebersicht: beide Halbjahre plus Jahresnote ───

class YearSection(BaseModel):
    term: str
    id: int
    name: str
    weight: int


class YearRow(BaseModel):
    student_id: int
    name: str
    # Effektive Bereichsnote je Abschnitt (beide Halbjahre), key = section_id.
    section_grades: dict
    # Halbjahres-Endnote, key = "1"/"2".
    term_ends: dict
    # Jahresnote: manuell gesetzt sonst Mittel der beiden Halbjahresnoten.
    year: Optional[float]
    year_override: Optional[float]


class YearOut(BaseModel):
    sections: List[YearSection]
    rows: List[YearRow]


@router.get("/classes/{class_id}/year", response_model=YearOut)
async def year_summary(class_id: int, agg: str = "mean", kurs_id: Optional[int] = None, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    await _owned_class(db, user, class_id)
    mode = "median" if agg == "median" else "mean"
    sec1, sum1 = await _summarize(db, user, class_id, "1", agg=mode, kurs_id=kurs_id)
    sec2, sum2 = await _summarize(db, user, class_id, "2", agg=mode, kurs_id=kurs_id)

    year_over = {o.student_id: o.value for o in (await db.execute(
        select(GradeOverride).where(
            GradeOverride.owner_id == user.id, GradeOverride.class_id == class_id,
            GradeOverride.section_id.is_(None), GradeOverride.term == "year",
            GradeOverride.kurs_id == kurs_id if kurs_id is not None else GradeOverride.kurs_id.is_(None),
        )
    )).scalars().all()}

    sections = [YearSection(term="1", id=s.id, name=s.name, weight=s.weight) for s in sec1] \
             + [YearSection(term="2", id=s.id, name=s.name, weight=s.weight) for s in sec2]

    by_id2 = {r.student_id: r for r in sum2}
    rows = []
    for r in sum1:  # sum1/sum2 haben dieselben Schueler in gleicher Reihenfolge
        sid = r.student_id
        r2 = by_id2.get(sid)
        end1 = r.total_override if r.total_override is not None else r.weighted
        end2 = (r2.total_override if r2.total_override is not None else r2.weighted) if r2 else None
        ends = [e for e in (end1, end2) if e is not None]
        year = year_over.get(sid)
        if year is None and ends:
            year = round(sum(ends) / len(ends), 2)
        sg = {}
        sg.update(r.section_effective)
        if r2:
            sg.update(r2.section_effective)
        rows.append(YearRow(
            student_id=sid, name=r.name, section_grades=sg,
            term_ends={"1": end1, "2": end2}, year=year, year_override=year_over.get(sid),
        ))
    return YearOut(sections=sections, rows=rows)


# ─── Vergleich eines Kindes: Quartale, Halbjahre, Jahr — und das Vorjahr ───
#
# Die Fragen beim Elterngespraech: „wie stand es zum Quartal?" und „wie war es letztes Jahr?". Beides steht schon
# in Nuvora, nur verstreut: die Quartalsstriche sind Daten im Verlauf, das Vorjahr ist der Vorgaengerkurs
# (`kurse.vorgaenger_id`). Gerechnet wird mit `_summarize` — dieselbe Rechnung wie die Tabelle, eine Wahrheit.
#   Quartalsnote = Stand der Gesamtnote am Tag des Strichs (alle Noten des Halbjahrs bis dahin, ohne die von
#   Hand gesetzten — die gelten dem Halbjahr). Das letzte Stueck eines Halbjahrs IST die Halbjahresnote.
#   Vorjahr = Jahresnote im Vorgaengerkurs, gefunden ueber die Person (sonst den Namen). Keine Note ohne Vorgaenger.

class VergleichPunkt(BaseModel):
    art: str                    # "quartal" | "halbjahr"
    term: str
    label: str                  # "Q1", "1. HJ", …
    bis: Optional[str] = None   # Tag des Strichs (nur Quartale)
    note: Optional[float] = None


class VorjahrOut(BaseModel):
    kurs: str
    schuljahr: str = ""
    halbjahre: dict
    jahr: Optional[float] = None


class VergleichOut(BaseModel):
    verlauf: List[VergleichPunkt]
    jahr: Optional[float] = None
    vorjahr: Optional[VorjahrOut] = None


def _end(r):
    return None if r is None else (r.total_override if r.total_override is not None else r.weighted)


async def _vorjahr(db, user, student: Student, kurs_id: int, mode: str) -> Optional[VorjahrOut]:
    from ..models import Kurs
    kurs = await eigener_kurs(db, user, kurs_id)
    if not kurs.vorgaenger_id:
        return None
    vor = await db.get(Kurs, kurs.vorgaenger_id)
    if vor is None or vor.owner_id != user.id or vor.deleted_at is not None:
        return None
    leer = VorjahrOut(kurs=kurs_label(vor), schuljahr=vor.schuljahr or "", halbjahre={"1": None, "2": None})
    # Wo liegt das Notenbuch des Vorjahrs? Am Kurs (Abschnitte mit kurs_id) — oder, beim Bestand von vor dem
    # Kurs-Umbau, noch an der KLASSE (Abschnitte ohne kurs_id). Beide Wege probieren; sonst blieb die Vorjahresnote
    # bei genau den alten Kursen leer, um die es beim Vergleich geht.
    am_kurs = sorted(set((await db.execute(select(GradeSection.class_id).where(
        GradeSection.owner_id == user.id, GradeSection.kurs_id == vor.id))).scalars().all()))
    klassen_vor = sorted(await member_class_ids(db, [vor.id]))
    wege = [(cid, vor.id) for cid in am_kurs] + [(cid, None) for cid in klassen_vor]
    if not wege:
        return leer
    # Dasselbe Kind: ueber die Person, sonst den Namen — und zwar JEDE seiner Zeilen (Fach-Klassen fuehren es je
    # einmal), denn die Notenzeile des Klassen-Wegs ist nicht unbedingt die kanonische des Kurses.
    pid = getattr(student, "person_id", None)
    name = (student.name or "").strip().lower()
    zeilen = (await db.execute(select(Student).where(Student.class_id.in_(set(am_kurs) | set(klassen_vor))))).scalars().all()
    ids = {z.id for z in zeilen if (pid and z.person_id == pid) or (z.name or "").strip().lower() == name}
    if not ids:
        return None     # das Kind war im Vorjahr nicht in dieser Gruppe
    for cid, kid in wege:
        y = await year_summary(cid, agg=mode, kurs_id=kid, user=user, db=db)
        row = next((r for r in y.rows if r.student_id in ids), None)
        if row and (row.year is not None or any(v is not None for v in row.term_ends.values())):
            return VorjahrOut(kurs=kurs_label(vor), schuljahr=vor.schuljahr or "", halbjahre=row.term_ends, jahr=row.year)
    return leer


@router.get("/classes/{class_id}/students/{student_id}/vergleich", response_model=VergleichOut)
async def vergleich(class_id: int, student_id: int, agg: str = "mean", kurs_id: Optional[int] = None,
                    user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    await _owned_class(db, user, class_id)
    mode = "median" if agg == "median" else "mean"
    if not await _student_in_kurs(db, class_id, student_id, kurs_id):
        raise HTTPException(404, "Schüler nicht gefunden")
    student = await db.get(Student, student_id)
    if student is None:
        raise HTTPException(404, "Schüler nicht gefunden")

    verlauf = []
    q = 0
    for term in ("1", "2"):
        for tag in await _strich_liste(db, class_id, term, kurs_id, user):
            _, out = await _summarize(db, user, class_id, term, agg=mode, kurs_id=kurs_id, bis=_date.fromisoformat(tag))
            q += 1
            r = next((x for x in out if x.student_id == student_id), None)
            verlauf.append(VergleichPunkt(art="quartal", term=term, label=f"Q{q}", bis=tag, note=r.weighted if r else None))
        _, out = await _summarize(db, user, class_id, term, agg=mode, kurs_id=kurs_id)
        r = next((x for x in out if x.student_id == student_id), None)
        q += 1
        verlauf.append(VergleichPunkt(art="halbjahr", term=term, label=f"{term}. HJ", note=_end(r)))

    y = await year_summary(class_id, agg=mode, kurs_id=kurs_id, user=user, db=db)
    jahr = next((r.year for r in y.rows if r.student_id == student_id), None)
    vorjahr = await _vorjahr(db, user, student, kurs_id, mode) if kurs_id is not None else None
    return VergleichOut(verlauf=verlauf, jahr=jahr, vorjahr=vorjahr)


# ─── CardVote-Testergebnis als Noten uebernehmen ───

class ImportGrade(BaseModel):
    card_id: int
    value: float

    @field_validator("value")
    @classmethod
    def v_ok(cls, v):
        if v < 1.0 or v > 6.0:
            raise ValueError("Note muss zwischen 1,0 und 6,0 liegen")
        return round(v, 1)


class ImportBody(BaseModel):
    session_id: int
    # Uebernahme legt eine NEUE Spalte im gewaehlten Abschnitt an.
    section_id: int
    column_name: str
    grades: List[ImportGrade]

    name_ok = field_validator("column_name")(_pflicht_spaltenname)


@router.post("/import-session", status_code=201)
async def import_session(body: ImportBody, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    rate_limit("noten_import", f"u{user.id}", 30, 60, "Zu viele Übernahmen in kurzer Zeit. Bitte kurz warten.")
    sess = await db.get(TestSession, body.session_id)
    if not sess or sess.owner_id != user.id:
        raise HTTPException(404, "Session nicht gefunden")
    if not sess.class_id:
        raise HTTPException(400, "Diese Session hat keine Klasse — keine Zuordnung möglich")

    if sess.question_set_id:
        quiz = await db.get(QuestionSet, sess.question_set_id)
        if quiz and quiz.unbenotet:
            raise HTTPException(409, "Dieses Quiz ist als nicht benotet markiert — es lässt sich nicht ins Notenbuch übernehmen.")

    sec = await _owned_section(db, user, body.section_id)
    if sec.class_id != sess.class_id:
        raise HTTPException(400, "Abschnitt und Session gehören zu verschiedenen Klassen")

    # Zweimal uebernommen stuende derselbe Test als zwei Spalten im Notenbuch
    # und zaehlte im Abschnitts-Schnitt doppelt. Wer neu uebernehmen will,
    # loescht die alte Spalte.
    schon = (await db.execute(select(GradeCategory).where(
        GradeCategory.owner_id == user.id, GradeCategory.source_session_id == sess.id,
        GradeCategory.class_id == sec.class_id))).scalars().first()
    if schon:
        raise HTTPException(409, f"Dieses Testergebnis wurde bereits übernommen (Spalte „{schon.name}“).")

    # Neue Spalte im Abschnitt anlegen (ans Ende).
    pos = len((await db.execute(
        select(GradeCategory).where(GradeCategory.section_id == sec.id)
    )).scalars().all())
    cat = GradeCategory(name=body.column_name, section_id=sec.id, class_id=sec.class_id, owner_id=user.id, position=pos, source_session_id=sess.id, source_kind="cardvote")
    db.add(cat)
    await db.flush()

    students = (await db.execute(select(Student).where(Student.class_id == sess.class_id))).scalars().all()
    by_card = {st.card_id: st.id for st in students}

    angelegt = 0
    for g in body.grades:
        sid = by_card.get(g.card_id)
        if not sid:
            continue
        db.add(GradeEntry(
            # Kein Kommentar „Aus Test: …": die Herkunft steht an der Spalte (Verweis auf die Auswertung), und
            # ein Kommentar in jeder Zelle markierte die ganze Spalte als kommentiert.
            category_id=cat.id, student_id=sid, kind="grade", value=g.value, note="",
        ))
        angelegt += 1
    if angelegt == 0:
        # Keine einzige Zuordnung -> leere Spalte waere nur Ballast.
        await db.rollback()
        raise HTTPException(400, "Keine Karte passte zu einem Schüler dieser Klasse")
    await db.commit()
    return {"imported": angelegt}


class GradeCell(BaseModel):
    student_id: int
    value: float

    @field_validator("value")
    @classmethod
    def value_ok(cls, v):
        if v < 1.0 or v > 6.0:
            raise ValueError("Note muss zwischen 1,0 und 6,0 liegen")
        return round(v, 1)


class ImportGradesBody(BaseModel):
    class_id: int
    kurs_id: Optional[int] = None
    section_id: int
    column_name: str
    note: str = ""
    source_kind: str = ""   # Herkunft, z.B. "karten" (fuer die Kennzeichnung im Notenbuch)
    # Klassenarbeit, mit der die Spalte VERKNUEPFT wird (siehe verknuepft_sync).
    source_work_id: Optional[int] = None
    grades: List[GradeCell]

    name_ok = field_validator("column_name")(_pflicht_spaltenname)


@router.post("/import-grades", status_code=201)
async def import_grades(body: ImportGradesBody, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Generische Notenspalte aus vorberechneten Werten (student_id → Note).

    Bewusst modulunabhaengig (Regel 3): Noten weiss nichts vom Karten-Modul.
    Der Aufrufer (z.B. Karten-Meisterung) rechnet den Wert selbst und liefert
    fertige Noten — die Note bleibt eine paedagogische Entscheidung, die Spalte
    ist frei editierbar."""
    rate_limit("noten_import", f"u{user.id}", 30, 60, "Zu viele Übernahmen in kurzer Zeit. Bitte kurz warten.")
    await _owned_class(db, user, body.class_id)
    sec = await _owned_section(db, user, body.section_id)
    if sec.class_id != body.class_id:
        raise HTTPException(400, "Abschnitt und Klasse passen nicht zusammen")

    work_id = None
    if body.source_work_id is not None:
        await eigenes(db, WorkAnalysis, body.source_work_id, user, "Arbeit nicht gefunden")
        work_id = body.source_work_id

    pos = len((await db.execute(
        select(GradeCategory).where(GradeCategory.section_id == sec.id)
    )).scalars().all())
    cat = GradeCategory(name=body.column_name, section_id=sec.id, class_id=sec.class_id, owner_id=user.id, position=pos,
                        source_kind=(body.source_kind or "")[:20], source_work_id=work_id)
    db.add(cat)
    await db.flush()

    roster = {s.id for s in await _kurs_roster(db, user, body.class_id, body.kurs_id)}
    angelegt = 0
    for g in body.grades:
        if g.student_id not in roster:
            continue
        db.add(GradeEntry(category_id=cat.id, student_id=g.student_id, kind="grade", value=g.value,
                         note="" if body.source_kind == "klassenarbeit" else (body.note or "")))
        angelegt += 1
    if angelegt == 0 and work_id is None:
        # Keine einzige Zuordnung -> leere Spalte waere nur Ballast. Eine
        # verknuepfte Spalte darf leer anfangen: sie fuellt sich beim Korrigieren.
        await db.rollback()
        raise HTTPException(400, "Kein Schüler der Übernahme gehört zu diesem Kurs")
    await db.commit()
    return {"imported": angelegt}


# ─── Verknuepfung Klassenarbeit -> Notenspalte ───
# Eine Uebernahme war ein Abzug: wer danach in der Arbeit weiter korrigierte,
# musste die Spalte loeschen und neu uebernehmen. Die verknuepfte Spalte folgt
# der Arbeit — die Klassenarbeit schickt nach jedem Speichern ihre Noten, und
# hier werden sie eingetragen. Gerechnet wird weiter in der Klassenarbeit
# (Punkte -> Note mit Tendenz), wie bei der einmaligen Uebernahme.
# Eine E/G-Arbeit hat zwei Blaetter; die Spalte haengt an einem von beiden und
# gilt fuer beide, deshalb die Suche ueber id UND partner_id.

async def _verknuepfte_spalten(db, user, work_id: int) -> list:
    w = await eigenes(db, WorkAnalysis, work_id, user, "Arbeit nicht gefunden")
    ids = [w.id] + [i for i in (w.partner_id, w.foerder_id) if i]
    return list((await db.execute(select(GradeCategory).where(
        GradeCategory.owner_id == user.id, GradeCategory.source_work_id.in_(ids),
    ).order_by(GradeCategory.id))).scalars().all())


@router.get("/verknuepft/{work_id}")
async def verknuepft(work_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    spalten = await _verknuepfte_spalten(db, user, work_id)
    sek = {}
    if spalten:
        sek = {x.id: x.name for x in (await db.execute(select(GradeSection).where(
            GradeSection.id.in_({c.section_id for c in spalten if c.section_id})))).scalars().all()}
    return [{"id": c.id, "name": c.name, "section_id": c.section_id, "section": sek.get(c.section_id, "")} for c in spalten]


class VerknuepftSyncBody(BaseModel):
    # Wer auf diesem Blatt steht: nur deren Noten werden angefasst. Ohne das
    # loeschte das G-Blatt beim Speichern die Noten der E-Kinder.
    student_ids: List[int]
    grades: List[GradeCell]
    note: str = ""
    # Kinder, die in dieser Arbeit nicht bewertet werden (NB): die Zelle bekommt
    # keinen Wert, aber den Vermerk „NB" — sonst gilt sie im Notenbuch als fehlend.
    nb_ids: List[int] = []


async def _spalten_folgen(db, spalten, werte: dict, bereich_ids, nb_ids, note: str = ""):
    """Verknuepfte Spalten auf einen Stand bringen (student_id -> Note).

    Eine Quelle fuer Klassenarbeit und CardVote: wer im Bereich steht und keine
    Note mehr hat, verliert seine Zelle; NB bekommt den Vermerk ohne Wert."""
    nb = {s for s in nb_ids if s not in werte}
    bereich = set(bereich_ids) | set(werte) | nb
    for cat in spalten:
        # Nur Kinder dieser Klassenfamilie — eine fremde student_id faellt still heraus.
        geschwister = await sibling_class_ids(db, cat.class_id)
        erlaubt = {sid for (sid,) in (await db.execute(select(Student.id).where(
            Student.id.in_(bereich), Student.class_id.in_(geschwister)))).all()} if bereich else set()
        vorhanden = {e.student_id: e for e in (await db.execute(select(GradeEntry).where(
            GradeEntry.category_id == cat.id, GradeEntry.kind == "grade",
            GradeEntry.student_id.in_(erlaubt)))).scalars().all()} if erlaubt else {}
        for sid in erlaubt:
            e = vorhanden.get(sid)
            if sid in werte:
                if e is None:
                    db.add(GradeEntry(category_id=cat.id, student_id=sid, kind="grade", value=werte[sid], note=note or ""))
                else:
                    if e.value != werte[sid]:
                        e.value = werte[sid]
                    # NB-Vermerk und der frühere Herkunftstext „Klassenarbeit" fallen weg.
                    if (e.note or "") in ("NB", "UB", "Klassenarbeit"):
                        e.note = note or ""
            elif sid in nb:
                if e is None:
                    db.add(GradeEntry(category_id=cat.id, student_id=sid, kind="grade", value=None, note="NB"))
                else:
                    e.value = None
                    e.note = "NB"
            elif e is not None:
                # Keine Note mehr (abwesend, Punkte geleert): die Zelle folgt.
                await db.delete(e)


@router.put("/verknuepft/{work_id}")
async def verknuepft_sync(work_id: int, body: VerknuepftSyncBody, user: User = Depends(require_module),
                          db: AsyncSession = Depends(get_db)):
    spalten = await _verknuepfte_spalten(db, user, work_id)
    if not spalten:
        return {"spalten": 0}
    await _spalten_folgen(db, spalten, {g.student_id: g.value for g in body.grades},
                          body.student_ids, body.nb_ids, body.note)
    await db.commit()
    return {"spalten": len(spalten)}


# ─── Verknuepfung CardVote-Auswertung -> Notenspalte ───
# Wie bei der Klassenarbeit: die uebernommene Spalte (source_session_id) folgt
# der Auswertung. Wer dort eine Antwort korrigiert, den Notenschluessel oder
# krank/anwesend aendert, schickt die neuen Noten — gerechnet wird weiter in
# der Auswertung (core/scoring.js), hier wird nur eingetragen.

async def _session_spalten(db, user, session_id: int):
    sess = await db.get(TestSession, session_id)
    if not sess or sess.owner_id != user.id:
        raise HTTPException(404, "Session nicht gefunden")
    spalten = list((await db.execute(select(GradeCategory).where(
        GradeCategory.owner_id == user.id, GradeCategory.source_session_id == sess.id,
    ).order_by(GradeCategory.id))).scalars().all())
    return sess, spalten


@router.get("/verknuepft-session/{session_id}")
async def verknuepft_session(session_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    _, spalten = await _session_spalten(db, user, session_id)
    sek = {}
    if spalten:
        sek = {x.id: x.name for x in (await db.execute(select(GradeSection).where(
            GradeSection.id.in_({c.section_id for c in spalten if c.section_id})))).scalars().all()}
    return [{"id": c.id, "name": c.name, "section_id": c.section_id, "section": sek.get(c.section_id, "")} for c in spalten]


class SessionSyncGrade(BaseModel):
    card_id: int
    value: float

    @field_validator("value")
    @classmethod
    def v_ok(cls, v):
        if v < 1.0 or v > 6.0:
            raise ValueError("Note muss zwischen 1,0 und 6,0 liegen")
        return round(v, 1)


class SessionSyncBody(BaseModel):
    grades: List[SessionSyncGrade]


@router.put("/verknuepft-session/{session_id}")
async def verknuepft_session_sync(session_id: int, body: SessionSyncBody, user: User = Depends(require_module),
                                  db: AsyncSession = Depends(get_db)):
    sess, spalten = await _session_spalten(db, user, session_id)
    if not spalten or not sess.class_id:
        return {"spalten": 0}
    if sess.question_set_id:
        quiz = await db.get(QuestionSet, sess.question_set_id)
        if quiz and quiz.unbenotet:
            return {"spalten": 0}
    if (sess.eval_config or {}).get("unbenotet"):
        return {"spalten": 0}
    # Dieselbe Zuordnung wie bei der Uebernahme: Karte -> Zeile der Klasse.
    zeilen = (await db.execute(select(Student).where(Student.class_id == sess.class_id))).scalars().all()
    by_card = {st.card_id: st.id for st in zeilen}
    werte = {by_card[g.card_id]: g.value for g in body.grades if g.card_id in by_card}
    # Bereich = alle Kinder der Klasse: wer keine Note mehr hat (krank), verliert die Zelle.
    await _spalten_folgen(db, spalten, werte, list(by_card.values()), [])
    await db.commit()
    return {"spalten": len(spalten)}


# ─── Code-Detektiv-Session als Notenspalte ───
# CD ist klassenlos: Schueler treten oeffentlich mit einem frei getippten Namen
# bei. Uebernahme matcht diesen Namen gegen die SuS des Kurses (normalisiert).
# Nicht zuordenbare Namen werden gemeldet, nicht geraten.

# Frueher stand die Standardskala hier noch einmal (mit Text-Schluesseln).
# `note_aus_pct` normalisiert die Schluessel ohnehin, gerechnet wird an einer
# Stelle — also auch nur eine Skala.
from ..scoring import DEFAULT_SCALE as _DEFAULT_SCALE  # noqa: E402


def _grade_from_pct(pct: float, scale: dict) -> float:
    """Duenner Durchgriff auf scoring.note_aus_pct — die eine Notenrechnung."""
    return note_aus_pct(pct, scale)


def _norm(name: str) -> str:
    return " ".join((name or "").strip().lower().split())


@router.get("/code-sessions")
async def list_code_sessions(user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Beendete Code-Detektiv-Sessions der Lehrkraft (Quelle fuer eine Notenspalte)."""
    rows = (await db.execute(
        select(CodeSession).where(CodeSession.owner_id == user.id, CodeSession.ended.is_(True))
        .order_by(CodeSession.created_at.desc())
    )).scalars().all()
    out = []
    for s in rows:
        names = {r.get("playerName") for r in (s.results or []) if r.get("playerName")}
        out.append({"id": s.id, "code": s.code, "puzzles": len(s.puzzles or []),
                    "players": len(names), "created_at": s.created_at})
    return out


class ImportCodeBody(BaseModel):
    code_session_id: int
    class_id: int
    kurs_id: Optional[int] = None
    section_id: int
    column_name: str

    name_ok = field_validator("column_name")(_pflicht_spaltenname)


@router.post("/import-code-session", status_code=201)
async def import_code_session(body: ImportCodeBody, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Aus einer CD-Session eine Notenspalte: je Spieler geloeste Raetsel / Anzahl
    -> Prozent -> Note (Skala der Lehrkraft). Name gegen den Kurs gematcht."""
    rate_limit("noten_import", f"u{user.id}", 30, 60, "Zu viele Übernahmen in kurzer Zeit. Bitte kurz warten.")
    sess = await db.get(CodeSession, body.code_session_id)
    if not sess or sess.owner_id != user.id:
        raise HTTPException(404, "Session nicht gefunden")
    await _owned_class(db, user, body.class_id)
    sec = await _owned_section(db, user, body.section_id)
    if sec.class_id != body.class_id:
        raise HTTPException(400, "Abschnitt und Klasse passen nicht zusammen")
    total = len(sess.puzzles or [])
    if total == 0:
        raise HTTPException(400, "Die Session hat keine Rätsel")

    # Je Spieler die Menge geloester Raetsel (distinct puzzleId mit solved).
    # Gezaehlt wird nur, was wirklich zu dieser Sitzung gehoert — die Meldungen
    # kommen ohne Anmeldung herein, eine erfundene puzzleId darf nicht zaehlen.
    gueltig = {str(p.get("id")) for p in (sess.puzzles or []) if isinstance(p, dict) and p.get("id") is not None}
    solved: dict[str, set] = {}
    for r in (sess.results or []):
        pn = r.get("playerName")
        if not pn:
            continue
        solved.setdefault(pn, set())
        if r.get("solved") and str(r.get("puzzleId")) in gueltig:
            solved[pn].add(str(r.get("puzzleId")))

    roster = await _kurs_roster(db, user, body.class_id, body.kurs_id)
    by_name = {}
    for st in roster:
        by_name.setdefault(_norm(st.name), st.id)

    scale = user.grade_scale or _DEFAULT_SCALE
    pos = len((await db.execute(select(GradeCategory).where(GradeCategory.section_id == sec.id))).scalars().all())
    cat = GradeCategory(name=body.column_name, section_id=sec.id, class_id=sec.class_id, owner_id=user.id, position=pos, source_kind="codedetektiv")
    db.add(cat)
    await db.flush()

    angelegt, unmatched = 0, []
    for pn, done in solved.items():
        sid = by_name.get(_norm(pn))
        if not sid:
            unmatched.append(pn)
            continue
        pct = min(100.0, (len(done) / total) * 100)
        db.add(GradeEntry(category_id=cat.id, student_id=sid, kind="grade",
                          value=_grade_from_pct(pct, scale), note="Aus Code-Detektiv (Vorschlag)"))
        angelegt += 1
    if angelegt == 0:
        # Keine einzige Zuordnung -> leere Spalte waere nur Ballast.
        await db.rollback()
        raise HTTPException(400, "Kein Spielername passte zu einem Schüler dieses Kurses")
    await db.commit()
    return {"imported": angelegt, "unmatched": sorted(set(unmatched))}


# ─── Export / Import je Klasse+Halbjahr (JSON-Sicherung) ───
# Portabel ueber Schueler card_id und Abschnitts-/Spalten-Indizes, damit ein
# Import auch in eine andere (deckungsgleiche) Klasse passt. Beobachtungen sind
# mit dabei; Foerderdaten der Schueler nie (die liegen im Kern, nicht hier).

@router.get("/classes/{class_id}/export")
async def export_noten(class_id: int, term: str = "1", kurs_id: Optional[int] = None, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    if kurs_id is not None:
        # Beobachtungen haengen ohne owner_id am Kurs — der Kurs gehoert geprueft,
        # sonst liest ein fremder kurs_id Freitexte ueber fremde Kinder.
        await eigener_kurs(db, user, kurs_id)
    await _owned_class(db, user, class_id)
    secs = (await db.execute(
        select(GradeSection).options(selectinload(GradeSection.categories))
        .where(*_sec_kurs_where(user, class_id, kurs_id), GradeSection.term == term).order_by(GradeSection.position)
    )).scalars().all()
    # Index-Zuordnung fuer Spalten.
    cat_index = {}   # category_id -> (s_idx, c_idx)
    out_secs = []
    for si, sec in enumerate(secs):
        cats = sorted(sec.categories, key=lambda c: c.position)
        for ci, c in enumerate(cats):
            cat_index[c.id] = (si, ci)
        out_secs.append({"name": sec.name, "weight": sec.weight, "position": sec.position,
                         "categories": [{"name": c.name, "position": c.position} for c in cats]})
    students = await _kurs_roster(db, user, class_id, kurs_id)
    sid2card = {s.id: s.card_id for s in students}
    cat_ids = list(cat_index.keys())
    entries = []
    if cat_ids:
        rows = (await db.execute(select(GradeEntry).where(GradeEntry.category_id.in_(cat_ids)))).scalars().all()
        for e in rows:
            if e.student_id not in sid2card:
                continue
            s_idx, c_idx = cat_index[e.category_id]
            entries.append({"card_id": sid2card[e.student_id], "s": s_idx, "c": c_idx, "kind": e.kind,
                            "value": e.value, "tendency": e.tendency, "note": e.note,
                            "date": e.date.isoformat() if e.date else None})
    # Beobachtungen ohne Spalte: s/c bleiben leer, sie haengen an Klasse/Kurs.
    for e in (await db.execute(select(GradeEntry).where(*_obs_where(class_id, kurs_id, term)))).scalars().all():
        if e.student_id not in sid2card:
            continue
        entries.append({"card_id": sid2card[e.student_id], "s": None, "c": None, "kind": e.kind,
                        "value": None, "tendency": e.tendency, "note": e.note,
                        "date": e.date.isoformat() if e.date else None})
    sec_idx = {sec.id: si for si, sec in enumerate(secs)}
    ov_rows = (await db.execute(select(GradeOverride).where(
        GradeOverride.class_id == class_id, GradeOverride.owner_id == user.id))).scalars().all()
    overrides = []
    for o in ov_rows:
        if o.student_id not in sid2card:
            continue
        if o.section_id is not None and o.section_id not in sec_idx:
            continue
        # Endnote gilt je Halbjahr; Bereichsnote haengt am Abschnitt.
        if o.section_id is None and o.term != term:
            continue
        overrides.append({"card_id": sid2card[o.student_id], "s": sec_idx.get(o.section_id), "value": o.value})
    strich_daten = await _strich_liste(db, class_id, term, kurs_id, user)
    return {"type": "nuvora_noten", "version": 1, "term": term, "sections": out_secs,
            "entries": entries, "overrides": overrides,
            "quartalsstriche": strich_daten}


class ImportSection(BaseModel):
    """Abschnitt aus der Datei — dieselben Regeln wie SectionIn (Name, Gewicht)."""
    name: str = "Abschnitt"
    weight: int = 0
    position: int = 0
    categories: List["ImportCategory"] = []

    # Aeltere Dateien schrieben fehlende Werte als null.
    _leer_name = field_validator("name", mode="before")(ohne_none(""))

    _leer_zahl = field_validator("weight", "position", mode="before")(ohne_leer(0))

    @field_validator("name")
    @classmethod
    def name_ok(cls, v: str) -> str:
        return (v or "").strip()[:120] or "Abschnitt"

    weight_ok = field_validator("weight")(_pruefe_gewicht)


class ImportCategory(BaseModel):
    name: str = "Spalte"
    position: int = 0

    _leer_name = field_validator("name", mode="before")(ohne_none(""))

    _leer_zahl = field_validator("position", mode="before")(ohne_leer(0))

    @field_validator("name")
    @classmethod
    def name_ok(cls, v: str) -> str:
        return (v or "").strip()[:120] or "Spalte"


ImportSection.model_rebuild()


def _weich_datum(v):
    """Datum bewusst weich: ein unlesbares Datum aus einer alten Datei kostet nur
    den Zeitstempel, nicht die Note. Frueher wurde es ebenso verworfen."""
    if v in (None, ""):
        return None
    if isinstance(v, datetime):
        return v
    try:
        return datetime.fromisoformat(str(v))
    except ValueError:
        return None


class ImportEntry(BaseModel):
    """Ein Noteneintrag aus der Datei — dieselben Regeln wie EntryIn.

    Hier lief frueher gar keine Pruefung: value/tendency gingen roh in die
    Datenbank, eine 99 oder ein Text als Note sprengte danach jeden gewichteten
    Schnitt. s/c durften Listen sein und rissen den Import in einen 500.
    """
    card_id: Optional[int] = None
    s: Optional[int] = None
    c: Optional[int] = None
    kind: str = "grade"
    value: Optional[float] = None
    tendency: Optional[int] = None
    note: str = ""
    date: Optional[datetime] = None

    _leer = field_validator("kind", "note", mode="before")(ohne_none(""))

    @field_validator("date", mode="before")
    @classmethod
    def _datum(cls, v):
        return _weich_datum(v)

    @field_validator("kind")
    @classmethod
    def kind_ok(cls, v: str) -> str:
        v = v or "grade"
        if v not in ("grade", "observation"):
            raise ValueError("muss 'grade' oder 'observation' sein")
        return v

    value_ok = field_validator("value")(_pruefe_note)
    note_ok = field_validator("note")(_pruefe_notiz)

    @field_validator("tendency")
    @classmethod
    def tendency_ok(cls, v):
        if v is not None and v not in (-1, 0, 1):
            raise ValueError("Tendenz muss -1, 0 oder 1 sein")
        return v


class ImportOverride(BaseModel):
    card_id: Optional[int] = None
    s: Optional[int] = None
    value: Optional[float] = None

    value_ok = field_validator("value")(_pruefe_note)


class ImportDivider(BaseModel):
    s: Optional[int] = None
    c: Optional[int] = None


class NotenImport(BaseModel):
    """Sicherungsdatei einer Klasse. Unbekannte Felder werden ignoriert, damit
    eine Datei aus einem NEUEREN Stand hier nicht scheitert."""
    type: str = ""
    version: int = 1
    term: Optional[str] = None
    sections: List[ImportSection] = []
    entries: List[ImportEntry] = []
    overrides: List[ImportOverride] = []
    dividers: List[ImportDivider] = []        # alte Ausgabe: Strich nach einer Spalte
    quartalsstriche: List[str] = []           # neue Ausgabe: Daten

    _leer = field_validator("sections", "entries", "overrides", "dividers", "quartalsstriche", mode="before")(ohne_none([]))


@router.post("/classes/{class_id}/import")
async def import_noten(class_id: int, body: dict, term: str = "1", kurs_id: Optional[int] = None, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Sicherung zurueckspielen. Die Datei wird gegen NotenImport geprueft —
    dieselben Regeln wie beim Tippen im Notenbuch (Note 1,0–6,0, Gewicht
    0–100 %). Ein falsches Feld gibt 400 samt Feldnamen, nie 500.

    `body: dict` in der Signatur ist Absicht: geprueft() liefert 400 mit
    deutscher Meldung, ein Modell in der Signatur nur FastAPIs englische 422."""
    rate_limit("noten_import", f"u{user.id}", 30, 60, "Zu viele Importe in kurzer Zeit. Bitte kurz warten.")
    if not isinstance(body, dict) or body.get("type") != "nuvora_noten":
        raise HTTPException(400, "Falsches Dateiformat")
    daten = geprueft(NotenImport, body, "Notendatei")
    await _owned_class(db, user, class_id)
    await _eigener_kurs(db, user, kurs_id)
    students = await _kurs_roster(db, user, class_id, kurs_id)
    card2sid = {s.card_id: s.id for s in students}
    # Abschnitte + Spalten neu anlegen, Index -> neue ID merken.
    cat_map = {}  # (s_idx, c_idx) -> category_id
    sec_map = {}  # s_idx -> section_id
    pos0 = (await db.execute(select(GradeSection).where(*_sec_kurs_where(user, class_id, kurs_id), GradeSection.term == term))).scalars().all()
    base = len(pos0)
    for si, sec in enumerate(daten.sections):
        gs = GradeSection(owner_id=user.id, class_id=class_id, kurs_id=kurs_id, term=term, name=sec.name,
                          weight=sec.weight, position=base + si)
        db.add(gs)
        await db.flush()
        sec_map[si] = gs.id
        for ci, c in enumerate(sec.categories):
            gc = GradeCategory(owner_id=user.id, class_id=class_id, section_id=gs.id,
                               name=c.name, position=ci)
            db.add(gc)
            await db.flush()
            cat_map[(si, ci)] = gc.id
    for e in daten.entries:
        sid = card2sid.get(e.card_id)
        cid = cat_map.get((e.s, e.c))
        if not sid:
            continue
        if cid is None:
            # Spaltenlose Beobachtung (der Normalfall). Eine NOTE ohne Spalte
            # gibt es nicht — die faellt wie bisher heraus.
            if e.kind != "observation":
                continue
            ge = GradeEntry(category_id=None, student_id=sid, kind="observation",
                            class_id=class_id, kurs_id=kurs_id, term=term,
                            tendency=e.tendency, note=e.note)
            if e.date:
                ge.date = e.date
            db.add(ge)
            continue
        ge = GradeEntry(category_id=cid, student_id=sid, kind=e.kind,
                        value=e.value, tendency=e.tendency, note=e.note)
        if e.date:
            ge.date = e.date
        db.add(ge)
    for o in daten.overrides:
        sid = card2sid.get(o.card_id)
        if not sid or o.value is None:
            continue
        section_id = sec_map.get(o.s) if o.s is not None else None
        if o.s is not None and section_id is None:
            continue
        db.add(GradeOverride(owner_id=user.id, class_id=class_id, kurs_id=(None if section_id is not None else kurs_id),
                             student_id=sid, section_id=section_id, term=term, value=o.value))
    from datetime import date as _date
    kid = await kurs_der_klasse(db, class_id)
    tage = set()
    for t in daten.quartalsstriche:
        try:
            tage.add(_date.fromisoformat(str(t)[:10]))
        except ValueError:
            continue
    for d in daten.dividers:                   # alte Datei: das Datum der Spalte
        cid = cat_map.get((d.s, d.c))
        cat = await db.get(GradeCategory, cid) if cid else None
        tag = (cat.date or (cat.created_at.date() if cat.created_at else None)) if cat else None
        if tag:
            tage.add(tag)
    for tag in sorted(tage):
        db.add(QuartalDatum(class_id=class_id, owner_id=user.id, term=term, kurs_id=kid, datum=tag))
    await db.commit()
    return {"imported": len(daten.sections)}


# ─── Zeugnis-/Eltern-Export: ein gebuendeltes PDF je Schueler ───

async def _zeugnis_pdf(class_id: int, term: str, agg: str, kurs_id: Optional[int],
                       student_id: Optional[int], user: User, db: AsyncSession):
    """Baut das Zeugnis-PDF und gibt (bytes, dateiname) zurueck. Genutzt vom
    PDF-Endpoint und vom gebuendelten ZIP-Export."""
    sc = await _owned_class(db, user, class_id)
    sections, summaries = await _summarize(db, user, class_id, term, agg="median" if agg == "median" else "mean", kurs_id=kurs_id)
    sum_by_id = {s.student_id: s for s in summaries}
    students = await _kurs_roster(db, user, class_id, kurs_id)
    if student_id is not None:  # nur ein Schueler (Einzel-Zeugnis)
        students = [s for s in students if s.id == student_id]
    halb = "1. Halbjahr" if term == "1" else "2. Halbjahr"

    # Optional: Fehlzeiten (Modul Orga/Anwesenheit) und Karten-Fortschritt.
    fehl: dict = {}
    if await is_active(db, user.id, "orga"):
        try:
            fehl = await _att_summary(class_id, user=user, db=db)
        except Exception:
            fehl = {}
    karten: dict = {}
    if await is_active(db, user.id, "karten"):
        try:
            for p in await _card_progress(class_id, user=user, db=db):
                karten[p.student_id] = {"reviewed": p.reviewed, "total": p.total}
        except Exception:
            karten = {}

    def build(buf):
        from reportlab.lib.units import mm
        # A4-Leinwand aus app/pdfdruck.py — dieselben Zeilen standen an acht Stellen.
        c, w, h = neue_seite(buf)
        for st in students:
            s = sum_by_id.get(st.id)
            y = h - 25 * mm
            c.setFont("Helvetica-Bold", 16)
            c.drawString(20 * mm, y, st.name[:60])
            c.setFont("Helvetica", 9)
            c.drawString(20 * mm, y - 6 * mm, f"{sc.name} · {halb} · erstellt am {datetime.now().strftime('%d.%m.%Y')} · Nuvora")
            y -= 18 * mm

            # Noten je Abschnitt
            c.setFont("Helvetica-Bold", 12)
            c.drawString(20 * mm, y, "Noten")
            y -= 8 * mm
            c.setFont("Helvetica", 10)
            eff = (s.section_effective if s else {}) or {}
            if sections:
                for sec in sections:
                    val = eff.get(str(sec.id))
                    txt = f"{val:.2f}".replace(".", ",") if val is not None else "–"
                    gew = f"  ({sec.weight} %)" if sec.weight else ""
                    if y < 30 * mm:
                        c.showPage(); y = h - 25 * mm; c.setFont("Helvetica", 10)
                    c.drawString(24 * mm, y, f"{sec.name[:48]}{gew}")
                    c.drawRightString(120 * mm, y, txt)
                    y -= 6 * mm
            else:
                c.drawString(24 * mm, y, "keine Abschnitte angelegt"); y -= 6 * mm
            y -= 2 * mm
            # Gewichteter Schnitt (Endnote-Override schlaegt den Schnitt)
            gesamt = None
            if s:
                gesamt = s.total_override if s.total_override is not None else s.weighted
            c.setFont("Helvetica-Bold", 11)
            gtxt = f"{gesamt:.2f}".replace(".", ",") if gesamt is not None else "–"
            hinweis = "" if (s and not s.unweighted_fallback) else "  (ungewichtet — keine Gewichte gesetzt)"
            c.drawString(24 * mm, y, "Gewichteter Schnitt")
            c.drawRightString(120 * mm, y, gtxt)
            if hinweis:
                c.setFont("Helvetica", 8); c.drawString(122 * mm, y, hinweis.strip())
            y -= 6 * mm
            c.setFont("Helvetica-Oblique", 8)
            c.drawString(24 * mm, y, "Der Schnitt ist eine Rechenhilfe. Die Zeugnisnote bleibt eine paedagogische Entscheidung.")
            y -= 12 * mm

            # Fehlzeiten
            if fehl:
                a = fehl.get(str(st.id), {"fehlt": 0, "spaet": 0, "entsch": 0})
                c.setFont("Helvetica-Bold", 12); c.drawString(20 * mm, y, "Fehlzeiten"); y -= 8 * mm
                c.setFont("Helvetica", 10)
                c.drawString(24 * mm, y, f"Fehltage: {a.get('fehlt', 0)}   davon entschuldigt: {a.get('entsch', 0)}   Verspaetungen: {a.get('spaet', 0)}")
                y -= 12 * mm

            # Karten-Fortschritt
            if karten:
                k = karten.get(st.id)
                if k:
                    c.setFont("Helvetica-Bold", 12); c.drawString(20 * mm, y, "Karteikarten"); y -= 8 * mm
                    c.setFont("Helvetica", 10)
                    c.drawString(24 * mm, y, f"Gelernt: {k['reviewed']} von {k['total']} Karten")
                    y -= 12 * mm

            c.showPage()
        # Leeres PDF vermeiden
        if not students:
            c.setFont("Helvetica", 12); c.drawString(20 * mm, h - 30 * mm, "Keine Schueler in dieser Klasse."); c.showPage()
        c.save()

    import io
    buf = io.BytesIO(); build(buf)
    safe = re.sub(r"[^\w-]+", "_", sc.name) or "klasse"
    return buf.getvalue(), f"Zeugnis_{safe}_{halb.replace('. ', '')}.pdf"


@router.get("/classes/{class_id}/zeugnis.pdf")
async def zeugnis_export(class_id: int, term: str = "1", agg: str = "mean", kurs_id: Optional[int] = None,
                         student_id: Optional[int] = None,
                         user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Gebuendelter Eltern-/Zeugnis-Export: je Schueler eine Seite mit Noten
    (gewichteter Schnitt + Abschnitte), Fehlzeiten und Karten-Fortschritt.
    Fehlzeiten/Karten nur, wenn die Module aktiv sind (Regel 3 — Noten laeuft
    ohne sie voll). Besonders schuetzenswerte Daten (foerder/notizen) sind
    bewusst NICHT enthalten."""
    pdf, name = await _zeugnis_pdf(class_id, term, agg, kurs_id, student_id, user, db)
    return als_anhang(pdf, name)


@router.get("/classes/{class_id}/export.zip")
async def export_bundle(class_id: int, term: str = "1", agg: str = "mean", kurs_id: Optional[int] = None,
                        user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Gebuendelter Noten-Export: die Daten (JSON, re-importierbar) UND das
    Zeugnis-PDF in einer ZIP. foerder/notizen bleiben aussen vor (wie im JSON/PDF)."""
    import io, json, zipfile
    from fastapi.responses import StreamingResponse
    sc = await _owned_class(db, user, class_id)
    data = await export_noten(class_id, term, kurs_id, user, db)
    pdf, pdf_name = await _zeugnis_pdf(class_id, term, agg, kurs_id, None, user, db)
    safe = re.sub(r"[^\w-]+", "_", sc.name) or "klasse"
    zbuf = io.BytesIO()
    with zipfile.ZipFile(zbuf, "w", zipfile.ZIP_DEFLATED) as z:
        z.writestr(f"noten-{safe}-hj{term}.json", json.dumps(data, ensure_ascii=False, indent=2))
        z.writestr(pdf_name, pdf)
    zbuf.seek(0)
    return StreamingResponse(zbuf, media_type="application/zip",
                             headers={"Content-Disposition": anhang_kopf(f"noten-{safe}-hj{term}.zip")})

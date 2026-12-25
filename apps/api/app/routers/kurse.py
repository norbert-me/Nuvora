"""Kurse (Lerngruppen).

Ein Kurs bündelt Fach-Klassen derselben Lerngruppe (Mathe 7.5, Lernzeit 7.5).
Klassen im selben Kurs teilen sich Schülerliste + Anwesenheit (per Name);
Karten/Noten bleiben pro Fach-Klasse.

Mitgliedschaft ist many-to-many (Tabelle kurs_tags): eine Klasse kann in
mehreren Kursen sein. Alle Mitglieder eines Kurses teilen — es gibt keinen
Unterschied „Sharing vs. Tag" mehr.
"""
import re
from typing import Union, List, Optional

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel
from sqlalchemy import select, delete, update, func
from sqlalchemy.ext.asyncio import AsyncSession

from datetime import datetime, timezone

from ..besitz import eigenes
from ..personen import angaben_an_person
from ..kursmitglieder import (
    class_kurs_ids,
    eigener_kurs as _owned_kurs,
    member_class_ids,
    member_student_ids,
    schuljahr_aus_name,
    sibling_class_ids,
)
from ..schueler import roster_kurs, sortiert
from ..database import get_db
from ..models import Kurs, KursTag, KursStudent, Person, SchoolClass, Student, User
from ..personen import sichere_personen
# Optimistisches Sperren (siehe app/versionierung.py).
from ..versionierung import VersionOut, pruefe, stand
from .auth import _verify_pw, get_current_user, rate_limit
from .classes import MASSNAHMEN_VALUES

# Die Mitgliedschafts-Fragen („welche Klassen, welche SuS, welche Geschwister?")
# stehen im Blatt `kursmitglieder.py`, nicht mehr hier — dieser Router ist die
# HTTP-Seite davon und ruft sie wie jeder andere auch.

router = APIRouter(prefix="/api/kurse", tags=["kurse"])


class KursIn(BaseModel):
    name: str
    niveau_aktiv: Optional[bool] = None
    karten_aktiv: Optional[bool] = None
    schuljahr: Optional[str] = None      # "2025/26" — Beschriftung, kein Zeitraum
    vorgaenger_id: Optional[int] = None  # dieselbe Lerngruppe im Vorjahr (0/None = keiner)
    # Fach — das Gegenstueck zu `topics.fach`. Erst dadurch ist „die Themen
    # dieses Kurses" eine Abfrage: der NAME ist frei („Mathe 7.5", „M7b",
    # „Mathe Gruppe rot"), und daraus einen Zusammenhang zu raten waere genau
    # der Fehler, den die Taxonomie vermeidet.
    fach: Optional[str] = None
    # Stufe („7", „7/8") — mit dem Fach zusammen „die Themen dieses Kurses".
    # Eine Zahl (alter Client) wird zu Text, wie am Thema.
    jahrgang: Optional[Union[str, int]] = None
    # Stammraum ("B204"). Der Kalender setzt ihn als Ort der Stunde ein.
    raum: Optional[str] = None
    # „Aus einem anderen Kurs entwickeln": dessen Kinder werden uebernommen.
    # Das ist der Normalfall im Schuljahr — die Lerngruppe bleibt, das Fach
    # wechselt (dieselben Kinder in Mathe und in der AG) oder das Jahr geht
    # weiter. Uebernommen werden PERSONEN, nicht Daten: Noten, Karten und
    # Anwesenheit des Vorbilds bleiben dort, wo sie entstanden sind.
    aus_kurs_id: Optional[int] = None


class NiveauIn(BaseModel):
    name: str            # Person (Anzeigename, kursweit eindeutig)
    niveau: str = ""     # "" | "E" | "G" | "F" (Foerder)


class ClassRef(BaseModel):
    id: int
    name: str


class KursOut(VersionOut):
    id: int
    name: str
    classes: List[ClassRef] = []
    niveau_aktiv: bool = False
    karten_aktiv: bool = True
    color: str = ""
    member_count: int = 0    # einzeln hinzugefügte SuS (Kurs aus Teilen von Klassen)
    kinder: int = 0          # alle Kinder des Kurses, egal auf welchem Weg (nur in der Liste gefuellt)
    schuljahr: str = ""
    fach: str = ""
    jahrgang: str = ""
    raum: str = ""
    vorgaenger_id: Optional[int] = None
    vorgaenger_name: str = ""       # damit die Liste nicht je Kurs nachfragen muss
    nachfolger_id: Optional[int] = None
    nachfolger_name: str = ""


async def _kette_ok(db, user, kurs_id: int, vorgaenger_id: int) -> None:
    """Ein Kurs darf nicht sein eigener Vorgaenger sein — auch nicht ueber Ecken.

    Ohne diese Pruefung laesst sich A→B→A bauen, und jede Anzeige, die der Kette
    folgt, dreht sich im Kreis (die Liste laedt dann bis zum Anschlag).
    """
    if vorgaenger_id == kurs_id:
        raise HTTPException(400, "Ein Kurs kann nicht sein eigenes Vorjahr sein")
    gesehen = {kurs_id}
    lauf = vorgaenger_id
    for _ in range(20):
        if lauf is None:
            return
        if lauf in gesehen:
            raise HTTPException(400, "Das ergäbe einen Kreis in der Jahresfolge")
        gesehen.add(lauf)
        k = await db.get(Kurs, lauf)
        if not k or k.owner_id != user.id:
            raise HTTPException(404, "Vorjahres-Kurs nicht gefunden")
        lauf = k.vorgaenger_id


async def _own_class(db, user, class_id) -> SchoolClass:
    # Besitz strikt wie in classes.py: eine Klasse ohne owner_id gehoert
    # niemandem und darf nicht in einen fremden Kurs wandern — ueber den Kurs
    # wuerden sonst Niveau und Massnahmen ihrer SuS geschrieben. Deshalb der
    # allgemeine `eigenes` und NICHT `besitz.klasse_oder_403`, das eine Klasse
    # ohne owner_id durchlaesst.
    return await eigenes(db, SchoolClass, class_id, user, "Klasse nicht gefunden")


async def _students_of_kurs(db, kurs_id, ordered: bool = False) -> list:
    """Alle SuS-Zeilen des Kurses; leere Liste, wenn keiner drin ist. Stand
    viermal fast wortgleich da (kurs_students, set_niveau, kurs_massnahmen,
    set_kurs_massnahmen) — Lesen und Schreiben MUESSEN dieselbe Menge treffen,
    sonst speichert eine Seite, was die andere nicht zeigt. Einziger
    Unterschied: `ordered` fuer die Anzeigereihenfolge der Leseseiten."""
    sids = list(await member_student_ids(db, kurs_id))
    if not sids:
        return []
    if ordered:
        return await sortiert(db, Student.id.in_(sids))
    return (await db.execute(select(Student).where(Student.id.in_(sids)))).scalars().all()


async def _rows_of_person(db, studs, name: str) -> list:
    """Alle Zeilen einer Person (gleicher Name) — die des Kurses und die aus den
    Geschwisterklassen, ohne Dubletten. War wortgleich in set_niveau und
    set_kurs_massnahmen: E/G wie Massnahmen haengen an der Person, nicht an der
    Fach-Klasse, und gehen deshalb auf jede ihrer Zeilen — eine Aufloesung
    statt zwei."""
    klassen = {s.class_id for s in studs if s.name.strip() == name}
    zwillinge = []
    if klassen:
        alle = set()
        for cid in klassen:
            alle |= await sibling_class_ids(db, cid)
        zwillinge = (await db.execute(select(Student).where(Student.class_id.in_(list(alle))))).scalars().all()
    return [s for s in {x.id: x for x in list(studs) + list(zwillinge)}.values()
            if s.name.strip() == name]


async def _classes_by_kurs(db, user, kurse):
    names = {c.id: c.name for c in (await db.execute(select(SchoolClass).where(
        SchoolClass.owner_id == user.id, SchoolClass.deleted_at.is_(None)))).scalars().all()}
    tags = (await db.execute(select(KursTag).where(KursTag.kurs_id.in_([k.id for k in kurse] or [-1])))).scalars().all()
    out = {}
    for tg in tags:
        if tg.class_id in names:
            out.setdefault(tg.kurs_id, []).append(ClassRef(id=tg.class_id, name=names[tg.class_id]))
    return out


@router.get("", response_model=List[KursOut])
async def list_kurse(archiviert: bool = False, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Aktive Kurse. `archiviert=true` liefert das Archiv (Schuljahresende).

    Archiv heisst: raus aus den Auswahllisten, Inhalte bleiben vollstaendig.
    Der Papierkorb kann das nicht — der loescht nach 30 Tagen.
    """
    zustand = Kurs.archived_at.is_not(None) if archiviert else Kurs.archived_at.is_(None)
    kurse = (await db.execute(select(Kurs).where(
        Kurs.owner_id == user.id, Kurs.deleted_at.is_(None), zustand).order_by(Kurs.name))).scalars().all()
    by = await _classes_by_kurs(db, user, kurse)
    mc = dict((await db.execute(
        select(KursStudent.kurs_id, func.count(KursStudent.id))
        .where(KursStudent.kurs_id.in_([k.id for k in kurse] or [-1])).group_by(KursStudent.kurs_id)
    )).all())
    anzahl = {k.id: len(await roster_kurs(db, k.id)) for k in kurse}
    # Namen der Nachbarn in der Jahresfolge mitgeben — auch die des Vorjahres,
    # das meist im ARCHIV liegt und in dieser Liste sonst gar nicht vorkaeme.
    alle = dict((await db.execute(
        select(Kurs.id, Kurs.name).where(Kurs.owner_id == user.id, Kurs.deleted_at.is_(None))
    )).all())
    nachfolger = {}   # vorgaenger_id -> (id, name) des Folgejahres
    for k2 in (await db.execute(select(Kurs.id, Kurs.name, Kurs.vorgaenger_id).where(
            Kurs.owner_id == user.id, Kurs.deleted_at.is_(None), Kurs.vorgaenger_id.is_not(None)))).all():
        nachfolger[k2[2]] = (k2[0], k2[1])
    return [KursOut(id=k.id, name=k.name, classes=by.get(k.id, []), niveau_aktiv=k.niveau_aktiv, karten_aktiv=k.karten_aktiv,
                    color=k.color, member_count=int(mc.get(k.id, 0)), kinder=anzahl[k.id],
                    schuljahr=k.schuljahr, fach=k.fach or "", jahrgang=k.jahrgang or "",
                    raum=k.raum or "", vorgaenger_id=k.vorgaenger_id,
                    vorgaenger_name=alle.get(k.vorgaenger_id, "") if k.vorgaenger_id else "",
                    **stand(k),
                    nachfolger_id=(nachfolger.get(k.id) or (None, ""))[0],
                    nachfolger_name=(nachfolger.get(k.id) or (None, ""))[1]) for k in kurse]


@router.post("/{kurs_id}/archive", response_model=KursOut)
async def archive_kurs(kurs_id: int, mit_klassen: bool = True, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Kurs ins Archiv (oder zurueck). Standardmaessig ziehen seine Fach-Klassen
    mit: am Schuljahresende ist der ganze Kurs vorbei, und eine Klasse allein in
    den Listen zu lassen waere genau die halbe Arbeit, die man vergisst."""
    k = await _owned_kurs(db, user, kurs_id)
    jetzt = None if k.archived_at else datetime.now(timezone.utc)
    k.archived_at = jetzt
    if mit_klassen:
        klassen = (await db.execute(select(SchoolClass).where(
            SchoolClass.owner_id == user.id, SchoolClass.kurs_id == kurs_id,
            SchoolClass.deleted_at.is_(None)))).scalars().all()
        for c in klassen:
            c.archived_at = jetzt
    await db.commit()
    await db.refresh(k)
    return KursOut(id=k.id, name=k.name, classes=[], niveau_aktiv=k.niveau_aktiv, karten_aktiv=k.karten_aktiv, color=k.color)


@router.get("/trash", response_model=List[KursOut])
async def list_kurs_trash(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    kurse = (await db.execute(select(Kurs).where(
        Kurs.owner_id == user.id, Kurs.deleted_at.is_not(None)).order_by(Kurs.deleted_at.desc()))).scalars().all()
    return [KursOut(id=k.id, name=k.name, classes=[], niveau_aktiv=k.niveau_aktiv, karten_aktiv=k.karten_aktiv, color=k.color) for k in kurse]


@router.post("", response_model=KursOut, status_code=201)
async def create_kurs(body: KursIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    name = (body.name or "").strip()
    if not name:
        raise HTTPException(400, "Name darf nicht leer sein")
    # Neu angelegte Kurse bekommen das Schuljahr aus ihrem Namen, falls es
    # dort steht — dieselbe Regel wie beim Backfill der Bestandskurse.
    k = Kurs(owner_id=user.id, name=name[:100], schuljahr=schuljahr_aus_name(name))
    db.add(k)
    await db.flush()

    # Aus einem anderen Kurs entwickeln: seine Kinder mitnehmen. Kopiert werden
    # die MITGLIEDSCHAFTEN, nicht die Kinder — dieselbe Person sitzt danach in
    # beiden Kursen, mit einer Geschichte statt zweier halber.
    uebernommen = 0
    if body.aus_kurs_id:
        vorbild = await _owned_kurs(db, user, body.aus_kurs_id)
        # Beide Wege der Zugehoerigkeit zaehlen: einzeln hinzugefuegte Kinder
        # (kurs_students) und die ueber eine ganze Klasse (kurs_tags).
        sids = set((await db.execute(select(KursStudent.student_id).where(
            KursStudent.kurs_id == vorbild.id))).scalars().all())
        cids = (await db.execute(select(KursTag.class_id).where(
            KursTag.kurs_id == vorbild.id))).scalars().all()
        if cids:
            sids |= set((await db.execute(select(Student.id).where(
                Student.class_id.in_(list(cids))))).scalars().all())
        for sid in sorted(sids):
            db.add(KursStudent(kurs_id=k.id, student_id=sid))
            uebernommen += 1

    await db.commit()
    await db.refresh(k)
    return KursOut(id=k.id, name=k.name, classes=[], niveau_aktiv=k.niveau_aktiv, karten_aktiv=k.karten_aktiv, color=k.color,
                   member_count=uebernommen)


@router.put("/{kurs_id}", response_model=KursOut)
async def rename_kurs(kurs_id: int, body: KursIn, request: Request = None, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    k = await _owned_kurs(db, user, kurs_id)
    pruefe(request, k)
    name = (body.name or "").strip()
    if name:
        k.name = name[:100]
    if body.niveau_aktiv is not None:
        k.niveau_aktiv = bool(body.niveau_aktiv)
    if body.karten_aktiv is not None:
        k.karten_aktiv = bool(body.karten_aktiv)
    if body.schuljahr is not None:
        k.schuljahr = (body.schuljahr or "").strip()[:9]
    if body.vorgaenger_id is not None:
        neu_id = body.vorgaenger_id or None
        if neu_id:
            await _kette_ok(db, user, k.id, neu_id)
        k.vorgaenger_id = neu_id
    if body.fach is not None:
        k.fach = (body.fach or "").strip()[:60]
    if body.jahrgang is not None:
        k.jahrgang = str(body.jahrgang).strip()[:20]
    if body.raum is not None:
        k.raum = (body.raum or "").strip()[:60]
    await db.commit()
    return KursOut(id=k.id, name=k.name, classes=[], niveau_aktiv=k.niveau_aktiv, karten_aktiv=k.karten_aktiv, color=k.color,
                   schuljahr=k.schuljahr, fach=k.fach or "", jahrgang=k.jahrgang or "",
                   raum=k.raum or "", vorgaenger_id=k.vorgaenger_id, **stand(k))


class ColorIn(BaseModel):
    color: str = ""


@router.put("/{kurs_id}/color", response_model=KursOut)
async def set_kurs_color(kurs_id: int, body: ColorIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Kursfarbe (Stundenplan/Kalender). Alle Fach-Klassen des Kurses teilen sie."""
    k = await _owned_kurs(db, user, kurs_id)
    c = (body.color or "").strip()[:9]
    k.color = c if (c.startswith("#") and len(c) in (4, 7, 9)) else ""
    await db.commit()
    return KursOut(id=k.id, name=k.name, classes=[], niveau_aktiv=k.niveau_aktiv, karten_aktiv=k.karten_aktiv, color=k.color)


@router.post("/{kurs_id}/classes/{class_id}", status_code=204)
async def add_member(kurs_id: int, class_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Klasse dem Kurs hinzufügen. Eine Klasse darf in mehreren Kursen sein."""
    await _owned_kurs(db, user, kurs_id)
    await _own_class(db, user, class_id)
    exists = (await db.execute(select(KursTag).where(KursTag.kurs_id == kurs_id, KursTag.class_id == class_id))).scalar_one_or_none()
    if not exists:
        db.add(KursTag(kurs_id=kurs_id, class_id=class_id))
        await db.commit()


@router.delete("/{kurs_id}/classes/{class_id}", status_code=204)
async def remove_member(kurs_id: int, class_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Klasse aus diesem Kurs entfernen (bleibt in ihren anderen Kursen)."""
    await _owned_kurs(db, user, kurs_id)
    await db.execute(delete(KursTag).where(KursTag.kurs_id == kurs_id, KursTag.class_id == class_id))
    # Auch die alte 1:1-Spalte loesen. Jede neue Klasse traegt sie auf ihren
    # eigenen Kurs; ohne das blieb die Klasse trotz Entfernen Mitglied und
    # teilte weiter SuS, Anwesenheit und Massnahmen.
    await db.execute(update(SchoolClass).where(
        SchoolClass.id == class_id, SchoolClass.kurs_id == kurs_id).values(kurs_id=None))
    await db.execute(update(Student).where(
        Student.class_id == class_id, Student.kurs_id == kurs_id).values(kurs_id=None))
    await db.commit()


# ─── Kinder im Kurs pflegen ───
#
# Der Kurs wird die Bedienebene (Umbau vom 06.09.2026): Kinder werden dort
# angelegt, sortiert und beschrieben, wo man mit ihnen arbeitet — nicht mehr in
# einer Klassenmaske daneben.
#
# Traeger bleibt vorerst die Klasse: `students.class_id` ist NOT NULL und haengt
# an allem (Noten, Karten, Scans). Ein Kurs ohne Klasse bekommt deshalb beim
# ersten Kind eine — sie heisst wie der Kurs und ist im Alltag unsichtbar. Diese
# Kruecke faellt in Etappe 4, wenn `kurs_id` die Klasse ersetzt hat; bis dahin
# waere ihr Entfernen ein Datenverlust auf Raten.


class KindIn(BaseModel):
    name: str = ""


# Was in der Kursliste als „Förder“ erscheint: die Förderschwerpunkte im engeren Sinn.
# Das Vokabular (`FOERDER_VALUES`) mischt sie mit Teilleistungsstörungen und
# Beobachtungen — LRS trägt ein eigenes Kürzel; „Lernen“ ist ein Förderschwerpunkt und trägt
# zusätzlich das Kürzel LE (keine Noten); „Auditive Wahrnehmung“,
# Dyskalkulie, Konzentration, Lesen oder DaZ sind keine Förderschwerpunkte. Ein Kürzel
# „Förder“ für alles wäre bei fast jedem Kind zu sehen und sagte nichts mehr.
FOERDERSCHWERPUNKTE = {"Lernen", "Sehen", "Hören", "Sprache", "Sozial-Emotional", "Motorik"}


class KindOut(BaseModel):
    student_id: int
    person_id: Optional[int] = None
    name: str
    card_id: int
    position: int = 0
    niveau: str = ""
    has_photo: bool = False
    # Nur DASS ein Nachteilsausgleich vereinbart ist, nie welcher. Die Liste
    # beantwortet damit die Frage, die man an sie stellt („bei wem muss ich
    # etwas beachten?"), ohne Art-9-Inhalte in eine Uebersicht zu ziehen — der
    # Text steht weiter nur im Dialog des einzelnen Kindes.
    nta: bool = False
    # Nur die zwei Sonderfaelle, die die Benotung betreffen: „LRS" (Rechtschreibung
    # zaehlt nicht) und „LE" (= Foerderschwerpunkt Lernen: keine Noten). Kuerzel
    # statt Freitext, wie `nta` ein blosses Ja/Nein — mehr gehoert nicht in eine Liste.
    sonder: List[str] = []
    # Ein Foerderschwerpunkt im engeren Sinn (`FOERDERSCHWERPUNKTE`; LRS und Lernen
    # tragen eigene Kuerzel): nur DASS es einen gibt, nie welchen.
    foerder: bool = False


async def _traegerklasse(db: AsyncSession, user: User, kurs: Kurs) -> SchoolClass:
    """Die Klasse, in die neue Kinder dieses Kurses geschrieben werden."""
    cid = (await db.execute(select(KursTag.class_id).where(
        KursTag.kurs_id == kurs.id).limit(1))).scalar_one_or_none()
    if cid:
        c = await db.get(SchoolClass, cid)
        if c and c.deleted_at is None:
            return c
    c = SchoolClass(name=kurs.name, owner_id=user.id, kurs_id=kurs.id, color=kurs.color or "")
    db.add(c)
    await db.flush()
    db.add(KursTag(kurs_id=kurs.id, class_id=c.id))
    return c


@router.get("/{kurs_id}/kinder", response_model=List[KindOut])
async def list_kinder(kurs_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Die Kinder dieses Kurses, in ihrer Reihenfolge."""
    await _owned_kurs(db, user, kurs_id)
    zeilen = await roster_kurs(db, kurs_id)
    personen = {}
    pids = [z.person_id for z in zeilen if z.person_id]
    if pids:
        personen = {p.id: p for p in (await db.execute(
            select(Person).where(Person.id.in_(pids)))).scalars().all()}
    out = []
    for z in zeilen:
        p = personen.get(z.person_id)
        # Gilt fuer DIESEN Kurs: fachbezogene Massnahmen tragen ihre kurs_id,
        # aeltere ohne gelten ueberall.
        nta = any(m.get("kurs_id") in (None, kurs_id) for m in (z.massnahmen or []))
        foerder = set((p.foerder or []) if p else []) | set(z.foerder or [])
        sonder = [k for w, k in (("LRS", "LRS"), ("Lernen", "LE")) if w in foerder]
        out.append(KindOut(student_id=z.id, person_id=z.person_id, name=z.name,
                           card_id=z.card_id, position=z.position or 0, sonder=sonder,
                           foerder=bool(foerder & FOERDERSCHWERPUNKTE),
                           niveau=(p.niveau if p else z.niveau) or "",
                           has_photo=bool((p and p.has_photo) or z.has_photo),
                           nta=nta))
    return out


@router.post("/{kurs_id}/kinder", response_model=KindOut, status_code=201)
async def add_kind(kurs_id: int, body: KindIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Ein Kind in diesem Kurs anlegen — Person inklusive."""
    kurs = await _owned_kurs(db, user, kurs_id)
    name = (body.name or "").strip()
    if not name:
        raise HTTPException(400, "Name darf nicht leer sein")
    klasse = await _traegerklasse(db, user, kurs)
    bestand = await roster_kurs(db, kurs_id)
    # Kartennummer und Platz haengen an der LISTE, nicht am Kind: die naechste
    # freie Nummer, ans Ende.
    naechste = max([z.card_id for z in bestand] or [0]) + 1
    z = Student(class_id=klasse.id, kurs_id=kurs.id, name=name[:200],
                card_id=naechste, position=len(bestand))
    db.add(z)
    await db.flush()
    db.add(KursStudent(kurs_id=kurs.id, student_id=z.id))
    await sichere_personen(db, [z], user.id)
    await db.commit()
    await db.refresh(z)
    return KindOut(student_id=z.id, person_id=z.person_id, name=z.name, card_id=z.card_id,
                   position=z.position or 0, niveau=z.niveau or "", has_photo=z.has_photo)


class KinderImportIn(BaseModel):
    """Mehrere Kinder auf einmal — eine Zeile je Name.

    Der Alltag beim Anlegen eines Kurses ist eine Namensliste aus der
    Schulverwaltung: kopieren, einfuegen, fertig. Ohne diesen Weg tippt man
    dreissig Namen einzeln, und genau dafuer gab es bisher nur den Umweg ueber
    die Klassenmaske.
    """
    text: str = ""


@router.post("/{kurs_id}/kinder/import", response_model=List[KindOut], status_code=201)
async def import_kinder(kurs_id: int, body: KinderImportIn,
                        user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    kurs = await _owned_kurs(db, user, kurs_id)
    namen = []
    for zeile in (body.text or "").splitlines():
        # Aus Tabellen kommt oft „Meyer<TAB>Anna" oder „Meyer, Anna" — beides
        # ist EIN Kind, kein zweites.
        # Nur normale Leerzeichen zusammenfassen (das geschuetzte U+00A0 haelt einen Doppel-Nachnamen zusammen).
        name = " ".join(w for w in re.split(r"[ \t\r\n]+", zeile.strip()) if w)
        if name and name not in namen:
            namen.append(name)
    if not namen:
        raise HTTPException(400, "Keine Namen gefunden")
    if len(namen) > 200:
        raise HTTPException(400, "Zu viele Zeilen auf einmal (max. 200)")

    klasse = await _traegerklasse(db, user, kurs)
    bestand = await roster_kurs(db, kurs_id)
    schon = {" ".join((z.name or "").split()).casefold() for z in bestand}
    naechste = max([z.card_id for z in bestand] or [0])
    platz = len(bestand)
    neue = []
    for name in namen:
        if name.casefold() in schon:
            continue                       # doppelte Namen ueberspringen, nicht verdoppeln
        naechste += 1
        z = Student(class_id=klasse.id, kurs_id=kurs.id, name=name[:200],
                    card_id=naechste, position=platz)
        platz += 1
        db.add(z)
        neue.append(z)
    await db.flush()
    for z in neue:
        db.add(KursStudent(kurs_id=kurs.id, student_id=z.id))
    await sichere_personen(db, neue, user.id)
    await db.commit()
    return [KindOut(student_id=z.id, person_id=z.person_id, name=z.name, card_id=z.card_id,
                    position=z.position or 0, niveau=z.niveau or "", has_photo=z.has_photo)
            for z in neue]


class ReihenfolgeIn(BaseModel):
    student_ids: List[int]


@router.put("/{kurs_id}/kinder/reihenfolge", status_code=204)
async def set_reihenfolge(kurs_id: int, body: ReihenfolgeIn,
                          user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Reihenfolge setzen — `position`, NICHT die Kartennummer.

    Die Kartennummer steht auf einer gedruckten Karte und wird von jedem Scan
    referenziert; sie beim Sortieren mitzuziehen ordnete alte Ergebnisse dem
    falschen Kind zu (siehe CLAUDE.md).
    """
    await _owned_kurs(db, user, kurs_id)
    erlaubt = {z.id for z in await roster_kurs(db, kurs_id)}
    for platz, sid in enumerate(body.student_ids):
        if sid in erlaubt:
            await db.execute(update(Student).where(Student.id == sid).values(position=platz))
    await db.commit()


@router.delete("/{kurs_id}/kinder/{student_id}", status_code=204)
async def remove_kind(kurs_id: int, student_id: int,
                      user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Das Kind aus diesem Kurs nehmen.

    Zwei Faelle, und sie sind wirklich verschieden:

    * Das Kind haengt EINZELN am Kurs (kurs_students) oder sitzt in der
      Traegerklasse dieses Kurses — dann ist der Kurs sein einziger Ort, und
      Entfernen heisst: die Zeile geht, mit allem, was an ihr haengt (Noten,
      Karten-Fortschritt). Die Oberflaeche fragt vorher; ein „entfernt" ohne
      Wirkung waere die schlechtere Antwort.
    * Es kommt ueber eine ganze FREMDE Klasse in den Kurs (sie gehoert noch
      anderen Kursen). Dann gehoert die Entscheidung dorthin: 409 mit Grund.
    """
    kurs = await _owned_kurs(db, user, kurs_id)
    zeile = await _own_student(db, user, student_id)
    klasse = await db.get(SchoolClass, zeile.class_id)
    # Traegerklasse heisst: sie haengt an genau diesem Kurs und an keinem
    # anderen. Nur dann ist die Zeile hier zu Hause.
    andere = await class_kurs_ids(db, zeile.class_id)
    eigen = klasse is not None and (klasse.kurs_id == kurs.id or andere == {kurs.id})

    # Erst pruefen, dann anfassen: ein Rollback mitten in der Anfrage laesst
    # geladene Objekte abgelaufen zurueck, und der naechste Zugriff darauf
    # scheitert an einer Stelle, die mit der Sache nichts zu tun hat.
    if not eigen and zeile.class_id in await member_class_ids(db, [kurs_id]):
        raise HTTPException(409, "Dieses Kind gehört über seine Klasse zum Kurs — "
                                 "dort entfernen, nicht hier.")
    await db.execute(delete(KursStudent).where(
        KursStudent.kurs_id == kurs_id, KursStudent.student_id == student_id))
    if eigen:
        await db.delete(zeile)
    await db.commit()


# ─── Einzelne SuS im Kurs (Kurse aus Teilen von Klassen) ───

async def _own_student(db, user, student_id) -> Student:
    s = await db.get(Student, student_id)
    if s:
        c = await db.get(SchoolClass, s.class_id)
        if c and (not c.owner_id or c.owner_id == user.id):
            return s
    raise HTTPException(404, "Schüler nicht gefunden")


@router.get("/{kurs_id}/members")
async def list_student_members(kurs_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Einzeln hinzugefügte SuS des Kurses (mit Herkunftsklasse).

    Hier ausnahmsweise nach Namen: das ist kein Roster, sondern die Verwaltung
    der Mitglieder — eine Wolke aus mehreren Klassen, in der man eine Person
    sucht. position gilt je Klasse und würde quer über Klassen nichts ordnen."""
    await _owned_kurs(db, user, kurs_id)
    sids = (await db.execute(select(KursStudent.student_id).where(KursStudent.kurs_id == kurs_id))).scalars().all()
    if not sids:
        return []
    rows = (await db.execute(
        select(Student.id, Student.name, Student.class_id, SchoolClass.name)
        .join(SchoolClass, Student.class_id == SchoolClass.id)
        .where(Student.id.in_(list(sids)))
    )).all()
    # Der Name steht verschluesselt in der Datenbank: sortiert wird hier, nicht in SQL.
    rows = sorted(rows, key=lambda r: (r[1] or "").casefold())
    return [{"student_id": sid, "name": n, "class_id": cid, "class_name": cn} for (sid, n, cid, cn) in rows]


@router.post("/{kurs_id}/members/{student_id}", status_code=204)
async def add_student_member(kurs_id: int, student_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Einzelnen Schüler dem Kurs hinzufügen (Teilmenge einer Klasse)."""
    await _owned_kurs(db, user, kurs_id)
    await _own_student(db, user, student_id)
    exists = (await db.execute(select(KursStudent).where(KursStudent.kurs_id == kurs_id, KursStudent.student_id == student_id))).scalar_one_or_none()
    if not exists:
        db.add(KursStudent(kurs_id=kurs_id, student_id=student_id))
        await db.commit()


@router.delete("/{kurs_id}/members/{student_id}", status_code=204)
async def remove_student_member(kurs_id: int, student_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Einzelnen Schüler aus dem Kurs entfernen."""
    await _owned_kurs(db, user, kurs_id)
    await db.execute(delete(KursStudent).where(KursStudent.kurs_id == kurs_id, KursStudent.student_id == student_id))
    await db.commit()


# ─── E-/G-Niveau (pro Kurs gepflegt, betrifft die Person) ───

@router.get("/{kurs_id}/students")
async def kurs_students(kurs_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """SuS des Kurses (per Name dedupliziert) mit ihrem E/G-Niveau. E/G ist eine
    Eigenschaft der Person, nicht der Fach-Klasse — darum hier gepflegt."""
    await _owned_kurs(db, user, kurs_id)
    out = {}
    for s in await _students_of_kurs(db, kurs_id, ordered=True):
        n = s.name.strip()
        if not n:
            continue
        if n not in out:
            out[n] = {"name": n, "niveau": s.niveau or ""}
        elif not out[n]["niveau"] and s.niveau:
            out[n]["niveau"] = s.niveau
    return list(out.values())


@router.put("/{kurs_id}/niveau", status_code=204)
async def set_niveau(kurs_id: int, body: NiveauIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """E/G einer Person im Kurs setzen — wirkt auf ALLE ihre Fach-Klassen-Zeilen
    (gleicher Name), damit z.B. Karten je Niveau überall greifen."""
    await _owned_kurs(db, user, kurs_id)
    niveau = body.niveau if body.niveau in ("E", "G", "F") else ""
    name = (body.name or "").strip()
    if not name:
        raise HTTPException(400, "Name fehlt")
    # Dieselbe Menge wie beim Lesen (kurs_students): SuS der Mitgliedsklassen
    # UND einzeln hinzugefuegte. Ueber member_class_ids allein blieb ein Kurs
    # aus Teilen von Klassen ohne Treffer — gespeichert wurde dann nichts.
    studs = await _students_of_kurs(db, kurs_id)
    if not studs:
        return
    # Auf alle Fach-Klassen-Zeilen der Person schreiben (gleicher Name) — E/G
    # ist eine Eigenschaft der Person, nicht der einzelnen Fach-Klasse.
    zeilen = await _rows_of_person(db, studs, name)
    for s in zeilen:
        s.niveau = niveau
    await angaben_an_person(db, zeilen, {"niveau": niveau})
    await db.commit()


# ─── Fördermaßnahmen (pro Kurs gepflegt) ───
# Ein Nachteilsausgleich wirkt fachbezogen: mehr Zeit in Mathe heißt nicht
# dasselbe wie in Sport. Er hängt deshalb am Kurs, nicht an der Klasse — die
# Klasse sind die Schüler. Gespeichert wird er weiterhin an der Person
# (students.massnahmen), jeder Eintrag trägt seine kurs_id.


class MassnahmenIn(BaseModel):
    name: str
    massnahmen: List[dict] = []


@router.get("/{kurs_id}/massnahmen")
async def kurs_massnahmen(kurs_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """SuS des Kurses (per Name dedupliziert) mit ihren Maßnahmen FÜR DIESEN
    Kurs. Altbestand ohne kurs_id gilt weiter überall und wird mitgezeigt."""
    await _owned_kurs(db, user, kurs_id)
    out = {}
    for s in await _students_of_kurs(db, kurs_id, ordered=True):
        n = s.name.strip()
        if not n:
            continue
        eigene = [m for m in (s.massnahmen or []) if m.get("kurs_id") in (None, kurs_id)]
        if n not in out:
            out[n] = {"name": n, "massnahmen": eigene}
        elif eigene and not out[n]["massnahmen"]:
            out[n]["massnahmen"] = eigene
    return list(out.values())


@router.put("/{kurs_id}/massnahmen", status_code=204)
async def set_kurs_massnahmen(kurs_id: int, body: MassnahmenIn, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Maßnahmen einer Person IN DIESEM Kurs setzen. Einträge anderer Kurse
    bleiben unberührt; geschrieben wird auf alle Fach-Klassen-Zeilen der Person
    (gleicher Name), damit jede Ansicht dieselben Daten sieht."""
    await _owned_kurs(db, user, kurs_id)
    name = (body.name or "").strip()
    if not name:
        raise HTTPException(400, "Name fehlt")
    if len(body.massnahmen) > 20:
        raise HTTPException(400, "Zu viele Fördermaßnahmen (max. 20)")
    neu = []
    for m in body.massnahmen:
        art = (m.get("art") or "").strip()
        if art not in MASSNAHMEN_VALUES:
            raise HTTPException(400, f"Unbekannte Fördermaßnahme: {art}")
        detail = (m.get("detail") or "").strip()
        if len(detail) > 300:
            raise HTTPException(400, "Beschreibung zu lang (max. 300 Zeichen)")
        eintrag = {"art": art, "detail": detail, "arbeit": bool(m.get("arbeit")), "kurs_id": kurs_id}
        if isinstance(m.get("nta"), int) and not isinstance(m.get("nta"), bool):
            eintrag["nta"] = m["nta"]        # Marke des NTA-Verfahrens erhalten
        neu.append(eintrag)

    # Dieselbe Menge wie beim Lesen: SuS der Mitgliedsklassen UND einzeln
    # hinzugefügte. Über member_class_ids allein blieb ein Kurs aus Teilen von
    # Klassen ohne Treffer — gespeichert wurde dann nichts.
    studs = await _students_of_kurs(db, kurs_id)
    if not studs:
        return
    # Auf alle Fach-Klassen-Zeilen der Person schreiben (gleicher Name), damit
    # jede Ansicht dieselben Daten sieht — auch die des Kalenders, der über die
    # Geschwisterklassen der Termin-Klasse sucht.
    for s in await _rows_of_person(db, studs, name):
        fremd = [m for m in (s.massnahmen or []) if m.get("kurs_id") not in (None, kurs_id)]
        s.massnahmen = (fremd + neu) or None
    await db.commit()


# ─── Kurs löschen / Papierkorb ───

@router.delete("/{kurs_id}", status_code=204)
async def delete_kurs(kurs_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """In den Papierkorb (30 Tage). Die Mitgliedschaften werden entfernt (die
    Klassen bleiben, ggf. in ihren anderen Kursen); Restore stellt sie wieder her."""
    k = await _owned_kurs(db, user, kurs_id)
    # Auch Mitglieder im Papierkorb merken: sonst waere ihre Mitgliedschaft
    # verloren, sobald die Klasse spaeter wiederhergestellt wird.
    members = list(await member_class_ids(db, [kurs_id], mit_geloeschten=True))
    k.deleted_members = members
    await db.execute(delete(KursTag).where(KursTag.kurs_id == kurs_id))
    await db.execute(update(SchoolClass).where(SchoolClass.kurs_id == kurs_id).values(kurs_id=None))
    k.deleted_at = datetime.now(timezone.utc)
    await db.commit()


@router.post("/{kurs_id}/restore", response_model=KursOut)
async def restore_kurs(kurs_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    k = await _owned_kurs(db, user, kurs_id)
    for cid in (k.deleted_members or []):
        c = await db.get(SchoolClass, cid)
        # Auch Klassen im Papierkorb bekommen ihre Mitgliedschaft zurueck —
        # sie zaehlt erst wieder, wenn die Klasse selbst zurueckgeholt wird.
        if c and c.owner_id == user.id:
            exists = (await db.execute(select(KursTag).where(KursTag.kurs_id == kurs_id, KursTag.class_id == cid))).scalar_one_or_none()
            if not exists:
                db.add(KursTag(kurs_id=kurs_id, class_id=cid))
    k.deleted_at = None
    k.deleted_members = None
    await db.commit()
    by = await _classes_by_kurs(db, user, [k])
    return KursOut(id=k.id, name=k.name, classes=by.get(k.id, []), niveau_aktiv=k.niveau_aktiv, karten_aktiv=k.karten_aktiv, color=k.color)


@router.delete("/{kurs_id}/purge", status_code=204)
async def purge_kurs(kurs_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    k = await _owned_kurs(db, user, kurs_id)
    if k.deleted_at is None:
        raise HTTPException(400, "Kurs ist nicht im Papierkorb")
    await db.delete(k)
    await db.commit()


# ─── Kurse zusammenfuehren ───
# Zwei Kurse sind dieselbe Gruppe (Untis-Import und von Hand angelegt, „M 7.5" und
# „7.5 Mathematik"): alles, was am Quellkurs haengt, wandert in den Zielkurs; der Quellkurs
# kommt in den Papierkorb. Verschoben wird jede Tabelle mit `kurs_id` (zur Laufzeit aus den
# Modellen gezaehlt — ein neues Modul braucht hier keinen Eintrag). NICHTS wird zusammengelegt:
# zwei Notenbereiche „Muendlich" stehen danach nebeneinander, die Lehrkraft raeumt auf. Nur
# Zeilen mit Eindeutigkeit (Klasse im Kurs, Kind im Kurs, Stapel im Kurs) werden nicht verdoppelt.

MAX_QUELLEN = 5
_EINDEUTIG = {"kurs_tags": "class_id", "kurs_students": "student_id", "card_deck_kurse": "deck_id"}


def _kurs_tabellen() -> list:
    from ..models import Base
    return [t for t in Base.metadata.sorted_tables if t.name != "kurse" and "kurs_id" in t.c]


def _passwort_bestaetigt(user, password: str):
    """Eigenes Passwort — eine Zusammenfuehrung ist nicht mit einem Klick umkehrbar."""
    if not _verify_pw(password or "", user.password_hash):
        raise HTTPException(400, "Passwort falsch")


async def _zusammen_pruefen(db, user, kurs_id: int, quellen: List[int]):
    quellen = list(dict.fromkeys(quellen))
    if not quellen or len(quellen) > MAX_QUELLEN:
        raise HTTPException(400, f"Zwischen 1 und {MAX_QUELLEN} Kurse auswählen")
    if kurs_id in quellen:
        raise HTTPException(400, "Der Zielkurs kann nicht gleichzeitig Quelle sein")
    ziel = await _owned_kurs(db, user, kurs_id)
    qs = [await _owned_kurs(db, user, q) for q in quellen]
    if ziel.deleted_at or any(q.deleted_at for q in qs):
        raise HTTPException(400, "Kurse im Papierkorb lassen sich nicht zusammenführen")
    return ziel, qs


async def _zusammen_zaehlen(db, quelle_id: int) -> dict:
    out = {}
    for t in _kurs_tabellen():
        n = (await db.execute(select(func.count()).select_from(t).where(t.c.kurs_id == quelle_id))).scalar() or 0
        if n:
            out[t.name] = n
    return out


@router.get("/{kurs_id}/zusammenfuehren")
async def zusammenfuehren_vorschau(kurs_id: int, quellen: str, user: User = Depends(get_current_user),
                                   db: AsyncSession = Depends(get_db)):
    """Was wuerde verschoben? Schreibt nichts."""
    ids = [int(x) for x in quellen.split(",") if x.strip().isdigit()]
    _, qs = await _zusammen_pruefen(db, user, kurs_id, ids)
    return [{"id": q.id, "name": q.name, "zeilen": await _zusammen_zaehlen(db, q.id)} for q in qs]


class ZusammenIn(BaseModel):
    quellen: List[int]
    password: str = ""


@router.post("/{kurs_id}/zusammenfuehren")
async def zusammenfuehren(kurs_id: int, body: ZusammenIn, user: User = Depends(get_current_user),
                          db: AsyncSession = Depends(get_db)):
    """Die Quellkurse in den Zielkurs verschieben. Verlangt das Passwort (wie jede Massenaenderung);
    die Quellkurse landen im Papierkorb, ihre Daten stehen danach beim Ziel."""
    rate_limit("kurse_zusammen", f"u{user.id}", 10, 3600, "Zu viele Zusammenführungen in kurzer Zeit.")
    _passwort_bestaetigt(user, body.password)
    ziel, qs = await _zusammen_pruefen(db, user, kurs_id, body.quellen)
    bewegt = {}
    for q in qs:
        for t in _kurs_tabellen():
            spalte = _EINDEUTIG.get(t.name)
            if spalte:
                schon = select(t.c[spalte]).where(t.c.kurs_id == ziel.id)
                await db.execute(delete(t).where(t.c.kurs_id == q.id, t.c[spalte].in_(schon)))
            res = await db.execute(update(t).where(t.c.kurs_id == q.id).values(kurs_id=ziel.id))
            if res.rowcount:
                bewegt[t.name] = bewegt.get(t.name, 0) + res.rowcount
        # Wer die Quelle als Vorjahr fuehrte, fuehrt jetzt das Ziel.
        await db.execute(update(Kurs).where(Kurs.vorgaenger_id == q.id, Kurs.id != ziel.id).values(vorgaenger_id=ziel.id))
        if ziel.vorgaenger_id == q.id:
            ziel.vorgaenger_id = None
        q.deleted_members = []
        q.deleted_at = datetime.now(timezone.utc)
    await db.commit()
    return {"ziel": ziel.id, "verschoben": bewegt, "quellen": [q.id for q in qs]}

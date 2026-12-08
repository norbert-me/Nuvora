"""Kern-Sicht auf EIN Kind — ueber alle Kurse hinweg.

Das ist der Grund, warum es die Personen-Ebene gibt: „wie steht Anna da?" liess
sich bisher nur je Liste beantworten. In Mathe sah man die Mathe-Noten, in
Deutsch die Deutsch-Noten, und dass beides dasselbe Kind ist, wusste nur, wer
die Namen verglich.

Regel 3 gilt auch hier: jede Quelle wird einzeln gefragt (`is_active`), ein
fehlendes Modul laesst seinen Teil weg — es gibt kein 403 und keine leere
Seite, nur weniger Zeilen.
"""
import re
from datetime import datetime
from typing import List, Optional

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..models import Kurs, KursTag, Person, SchoolClass, Student, User
from .auth import get_current_user
from .modules import is_active

router = APIRouter(prefix="/api/personen", tags=["personen"])


class PersonOut(BaseModel):
    id: int
    name: str
    niveau: str = ""
    kurse: List[str] = []
    has_photo: bool = False
    # Nur DASS ein Foerderschwerpunkt oder eine Massnahme vermerkt ist, nie welche
    # (Art. 9) — damit der Foerderplan nur Kinder mit Bedarf anbieten kann.
    foerderbedarf: bool = False
    model_config = {"from_attributes": True}


async def _eigene(db: AsyncSession, person_id: int, user: User) -> Person:
    p = await db.get(Person, person_id)
    if not p or p.owner_id != user.id or p.deleted_at is not None:
        raise HTTPException(404, "Person nicht gefunden")
    return p


async def _zeilen(db: AsyncSession, person: Person) -> List[Student]:
    """Alle Listenzeilen dieser Person — die Bruecke zu allem Bestehenden.

    Noten, Karten-Fortschritt und Scans haengen weiter an `students`; solange
    das so ist, ist diese Liste der Weg von der Person zu ihren Daten.
    """
    return list((await db.execute(
        select(Student).where(Student.person_id == person.id))).scalars().all())


async def _kurse_je_zeile(db: AsyncSession, zeilen: List[Student], klassen: dict, kurse: dict) -> dict:
    """Alle Kurse jeder Listenzeile — auf allen Wegen, ohne Doppelte.

    Eine Zeile gehoert auf drei Arten zu einem Kurs: ueber die alte Spalte
    `students.kurs_id`, ueber ihre Klasse (`kurs_tags`, ersatzweise deren alte
    `kurs_id`) und ueber die EINZELNE Mitgliedschaft (`kurs_students`). Der
    dritte Weg ist kein Sonderfall: „aus einem anderen Kurs entwickeln" legt
    genau ihn an — die Zeile bleibt, wo sie war, nur die Mitgliedschaft kommt
    dazu. Wer nur `kurs_id` liest, sieht den neuen Kurs nie.

    Steht hier und nicht zweimal, weil Liste und Detailsicht dieselbe Frage
    stellen: zwei Fassungen waren zwei Antworten, und genau daran fehlte in der
    Detailsicht ein Kurs, den die Liste darueber schon zeigte.
    """
    from ..models import KursStudent

    einzeln: dict = {}
    ueber_klasse: dict = {}
    sids = [z.id for z in zeilen]
    cids = [z.class_id for z in zeilen if z.class_id]
    if sids:
        for kid, sid in (await db.execute(select(KursStudent.kurs_id, KursStudent.student_id)
                                          .where(KursStudent.student_id.in_(sids)))).all():
            einzeln.setdefault(sid, []).append(kid)
    if cids:
        for kid, cid in (await db.execute(select(KursTag.kurs_id, KursTag.class_id)
                                          .where(KursTag.class_id.in_(cids)))).all():
            ueber_klasse.setdefault(cid, []).append(kid)

    out: dict = {}
    for z in zeilen:
        kandidaten = [z.kurs_id, getattr(klassen.get(z.class_id), "kurs_id", None)]
        kandidaten += einzeln.get(z.id, [])
        kandidaten += ueber_klasse.get(z.class_id, [])
        liste, gesehen = [], set()
        for kid in kandidaten:
            k = kurse.get(kid)
            if k and k.id not in gesehen:
                gesehen.add(k.id)
                liste.append(k)
        out[z.id] = liste
    return out


@router.get("", response_model=List[PersonOut])
async def list_personen(user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Alle Kinder dieser Lehrkraft — einmal je Kind, nicht je Liste."""
    leute = (await db.execute(select(Person).where(
        Person.owner_id == user.id, Person.deleted_at.is_(None)))).scalars().all()
    # Nach NACHNAMEN — so steht jede Klassenliste, und so sucht man ein Kind.
    # „Nachname" ist das letzte Wort; mehr gibt ein freier Namenstext nicht her,
    # und ein Konto, das „Meyer, Anna" schreibt, bekommt dasselbe Ergebnis.
    def _sortier(p: Person):
        teile = (p.name or "").replace(",", " ").split()
        return ((teile[-1] if teile else "").casefold(), (p.name or "").casefold())

    leute.sort(key=_sortier)
    if not leute:
        return []
    # Kurse je Person: ueber die Zeilen und deren Klassen. Zwei Wege fuehren
    # dorthin (Kurs an der Zeile, Kurs an der Klasse) — beide zaehlen, doppelt
    # zaehlt nichts.
    zeilen = (await db.execute(select(Student).where(
        Student.person_id.in_([p.id for p in leute])))).scalars().all()
    klassen = {c.id: c for c in (await db.execute(select(SchoolClass).where(
        SchoolClass.owner_id == user.id))).scalars().all()}
    kurse = {k.id: k for k in (await db.execute(select(Kurs).where(
        Kurs.owner_id == user.id, Kurs.deleted_at.is_(None)))).scalars().all()}
    # Ein Kind sitzt in MEHREREN Kursen, und auf mehreren Wegen dorthin —
    # `_kurse_je_zeile` kennt sie alle.
    je_zeile = await _kurse_je_zeile(db, zeilen, klassen, kurse)
    je_person = {}
    for z in zeilen:
        namen = je_person.setdefault(z.person_id, [])
        for k in je_zeile.get(z.id, []):
            if k.name not in namen:
                namen.append(k.name)
    bedarf = {p.id for p in leute if p.foerder or p.massnahmen}
    bedarf |= {z.person_id for z in zeilen if z.foerder or z.massnahmen}
    return [PersonOut(id=p.id, name=p.name, niveau=p.niveau or "", foerderbedarf=p.id in bedarf,
                      kurse=je_person.get(p.id, []), has_photo=p.has_photo) for p in leute]


class PersonNeu(BaseModel):
    name: str


@router.post("", response_model=PersonOut, status_code=201)
async def create_person(body: PersonNeu, user: User = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)):
    """Ein Kind anlegen, ohne es zuerst in eine Liste zu schreiben.

    Bisher entstand eine Person nur als Nebenwirkung: man legte eine Zeile in
    einem Kurs an, und die Uebernahme machte daraus ein Kind. Wer ein neues Kind
    hat, das noch in keinem Kurs sitzt (Zuzug mitten im Halbjahr), musste sich
    also erst einen Kurs aussuchen. Die Zugehoerigkeiten kommen danach
    (POST /api/personen/{id}/kurse/{kurs_id}).
    """
    name = (body.name or "").strip()
    if not name:
        raise HTTPException(400, "Name darf nicht leer sein")
    p = Person(owner_id=user.id, name=name[:200])
    db.add(p)
    await db.commit()
    await db.refresh(p)
    return PersonOut(id=p.id, name=p.name, niveau=p.niveau or "", has_photo=p.has_photo)


@router.post("/{person_id}/kurse/{kurs_id}", status_code=204)
async def in_kurs(person_id: int, kurs_id: int, user: User = Depends(get_current_user),
                  db: AsyncSession = Depends(get_db)):
    """Die Person in einen Kurs aufnehmen.

    Traeger bleibt vorerst die KLASSE (students.class_id ist NOT NULL und haengt
    an Noten, Karten und Scans) — deshalb dieselbe Mechanik wie beim Anlegen im
    Kurs: `_traegerklasse` holt oder legt sie, und die Zeile bekommt ihre
    Kartennummer ans Ende. Nachgebaut wird nichts: die Funktionen kommen aus
    dem Kurs-Router, wie der Papierkorb seine Modul-Funktionen ruft.
    """
    from ..kursmitglieder import eigener_kurs
    from ..models import KursStudent
    from ..schueler import roster_kurs
    from .kurse import _traegerklasse

    p = await _eigene(db, person_id, user)
    kurs = await eigener_kurs(db, user, kurs_id)
    # Schon drin? Dann ist nichts zu tun — zweimal geklickt heisst nicht zweimal
    # dasselbe Kind in derselben Liste.
    bestand = await roster_kurs(db, kurs_id)
    if any(z.person_id == p.id for z in bestand):
        return
    klasse = await _traegerklasse(db, user, kurs)
    naechste = max([z.card_id for z in bestand] or [0]) + 1
    z = Student(class_id=klasse.id, kurs_id=kurs.id, name=p.name[:200],
                card_id=naechste, position=len(bestand), person_id=p.id,
                niveau=p.niveau or "")
    db.add(z)
    await db.flush()
    db.add(KursStudent(kurs_id=kurs.id, student_id=z.id))
    await db.commit()


@router.get("/{person_id}/photo")
async def photo(person_id: int, klein: bool = False,
                user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Das Foto der Person. Personenbezogen — nie in Export oder Marktplatz.

    Eigener Endpunkt statt des Umwegs ueber eine Listenzeile: das Bild gehoert
    dem Kind, nicht einer seiner Zugehoerigkeiten.
    """
    from fastapi import Response
    from sqlalchemy.orm import undefer

    p = (await db.execute(select(Person).where(Person.id == person_id)
                          .options(undefer(Person.photo), undefer(Person.photo_thumb)))).scalar_one_or_none()
    if not p or p.owner_id != user.id:
        raise HTTPException(404, "Person nicht gefunden")
    daten = (p.photo_thumb if klein and p.photo_thumb else p.photo)
    if not daten:
        raise HTTPException(404, "Kein Foto")
    return Response(content=daten, media_type=(("image/jpeg" if klein and p.photo_thumb else p.photo_mime) or "image/jpeg"),
                    headers={"Cache-Control": "private, max-age=300"})


class PersonPatch(BaseModel):
    """Was der PERSON gehoert — nicht ihrer Zugehoerigkeit zu einer Liste."""
    name: Optional[str] = None
    niveau: Optional[str] = None
    notizen: Optional[str] = None
    klassenlehrer: Optional[str] = None


@router.patch("/{person_id}", response_model=PersonOut)
async def update_person(person_id: int, body: PersonPatch,
                        user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Angaben der Person aendern — nur gesetzte Felder.

    Der Name wandert MIT auf alle Listenzeilen: sie tragen ihn heute noch
    selbst, und ein Kind, das im Kurs „Anna Meyer" heisst und im Notenbuch
    „Anna M.", waere derselbe Bruch, den die Personen-Ebene beseitigen soll.
    Die uebrigen Angaben stehen ab jetzt nur noch hier.
    """
    p = await _eigene(db, person_id, user)
    if body.name is not None:
        # Nur normale Leerzeichen zusammenfassen: ein geschuetztes (U+00A0) haelt einen Nachnamen aus zwei Woertern
        # zusammen („Klein Müller") — str.split() ohne Argument wuerde es mit zerlegen.
        neu_name = " ".join(w for w in re.split(r"[ \t\r\n]+", (body.name or "").strip()) if w)[:200]
        if not neu_name:
            raise HTTPException(400, "Name darf nicht leer sein")
        p.name = neu_name
        for z in await _zeilen(db, p):
            z.name = neu_name
    for feld in ("niveau", "notizen", "klassenlehrer"):
        wert = getattr(body, feld)
        if wert is not None:
            setattr(p, feld, wert)
    await db.commit()
    await db.refresh(p)
    return PersonOut(id=p.id, name=p.name, niveau=p.niveau or "", has_photo=p.has_photo)


@router.delete("/{person_id}", status_code=204)
async def delete_person(person_id: int, user: User = Depends(get_current_user),
                        db: AsyncSession = Depends(get_db)):
    """Eine Person loeschen — aber nur, solange nichts mehr an ihr haengt.

    Entschieden am 14.09.2026. Die bequemere Fassung („alles mit, 30 Tage in den
    Papierkorb") waere ein Knopf, hinter dem Noten, Karten und Anwesenheit aus
    JEDEM Kurs verschwinden — und zwar leise, denn wer ihn drueckt, sieht die
    Kurse gerade nicht. Die Loesung ist deshalb zweistufig: erst aus den Kursen
    entfernen (dort steht, was dabei verloren geht), dann die Person loeschen.

    Weich geloescht wie alles im Haus (`deleted_at`), damit ein Fehlgriff
    umkehrbar bleibt; das Foto bleibt an der Zeile, bis der Aufraeumjob sie holt.
    """
    p = await _eigene(db, person_id, user)
    zeilen = await _zeilen(db, p)
    if zeilen:
        # Die Kurse NENNEN, nicht nur zaehlen: „noch in 2 Kursen" schickt die
        # Lehrkraft suchen, „noch in WP8 und Mathe 7.5" nicht.
        klassen = {c.id: c for c in (await db.execute(select(SchoolClass).where(
            SchoolClass.owner_id == user.id))).scalars().all()}
        kurse = {k.id: k for k in (await db.execute(select(Kurs).where(
            Kurs.owner_id == user.id, Kurs.deleted_at.is_(None)))).scalars().all()}
        je_zeile = await _kurse_je_zeile(db, zeilen, klassen, kurse)
        namen = []
        for z in zeilen:
            for k in je_zeile.get(z.id, []):
                if k.name not in namen:
                    namen.append(k.name)
        wo = ", ".join(namen) if namen else str(len(zeilen))
        raise HTTPException(409, f"Diese Person ist noch in Kursen: {wo}. "
                                 "Erst dort entfernen, dann löschen.")
    p.deleted_at = datetime.now()
    await db.commit()


# ── Papierkorb ──
#
# Weich geloescht war sie seit jeher — sichtbar war sie nirgends: `persons`
# stand im Aufraeumjob (`PAPIERKORB_TABELLEN`), aber in keiner Liste des
# Papierkorbs. Eine geloeschte Person verschwand also spurlos und wurde nach
# 30 Tagen endgueltig entfernt, ohne dass sie je jemand haette zurueckholen
# koennen. Die beiden Funktionen holt `trash.py` sich hier ab, damit die
# Semantik nur einmal existiert.

async def restore_person(person_id: int, user: User, db: AsyncSession) -> None:
    p = await db.get(Person, person_id)
    if p and p.owner_id == user.id:
        p.deleted_at = None
        await db.commit()


async def purge_person(person_id: int, user: User, db: AsyncSession) -> None:
    p = await db.get(Person, person_id)
    if p and p.owner_id == user.id:
        await db.delete(p)
        await db.commit()


@router.post("/{person_id}/photo", response_model=PersonOut)
async def upload_photo(person_id: int, file: UploadFile = File(...),
                       user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    """Das Foto gehoert dem KIND, nicht einer seiner Listen.

    Frueher hing es an der Zeile: dasselbe Kind hatte in Mathe ein Bild und in
    Deutsch keins, weil dort eine andere Zeile stand. Hochgeladen wird deshalb
    hierher — und die Listenzeilen bekommen es mit, solange sie es noch selbst
    fuehren (Sitzplan und Klassenliste lesen weiter von dort).
    """
    from starlette.concurrency import run_in_threadpool

    from ..uploads import bildtyp, vorschaubild
    from .auth import rate_limit

    rate_limit("person_photo", f"u{user.id}", 120, 60, "Zu viele Uploads. Bitte kurz warten.")
    p = await _eigene(db, person_id, user)
    daten = await file.read()
    if not daten:
        raise HTTPException(400, "Datei ist leer")
    if len(daten) > 5 * 1024 * 1024:
        raise HTTPException(413, "Bild zu groß (max. 5 MB)")
    # Der gemeldete Typ ist eine Behauptung — die ersten Bytes entscheiden.
    p.photo = daten
    p.photo_mime = bildtyp(daten)
    p.photo_thumb = await run_in_threadpool(vorschaubild, daten)
    for z in await _zeilen(db, p):
        z.photo, z.photo_mime, z.photo_thumb = p.photo, p.photo_mime, p.photo_thumb
    await db.commit()
    await db.refresh(p)
    return PersonOut(id=p.id, name=p.name, niveau=p.niveau or "", has_photo=p.has_photo)


@router.delete("/{person_id}/photo", response_model=PersonOut)
async def delete_photo(person_id: int, user: User = Depends(get_current_user), db: AsyncSession = Depends(get_db)):
    p = await _eigene(db, person_id, user)
    p.photo, p.photo_mime, p.photo_thumb = None, "", None
    for z in await _zeilen(db, p):
        z.photo, z.photo_mime, z.photo_thumb = None, "", None
    await db.commit()
    await db.refresh(p)
    return PersonOut(id=p.id, name=p.name, niveau=p.niveau or "", has_photo=p.has_photo)


@router.get("/{person_id}/auswertung")
async def auswertung(person_id: int, user: User = Depends(get_current_user),
                     db: AsyncSession = Depends(get_db)):
    """Ein Kind quer ueber seine Kurse: Themenstand und Notenverlauf je Liste.

    Gerechnet wird NICHT hier — beides gibt es laengst (themenprofil,
    notenverlauf), und eine zweite Rechnung waere eine zweite Wahrheit. Diese
    Sicht sammelt nur ein.
    """
    person = await _eigene(db, person_id, user)
    zeilen = await _zeilen(db, person)
    klassen = {c.id: c for c in (await db.execute(select(SchoolClass).where(
        SchoolClass.owner_id == user.id))).scalars().all()}
    kurse = {k.id: k for k in (await db.execute(select(Kurs).where(
        Kurs.owner_id == user.id, Kurs.deleted_at.is_(None)))).scalars().all()}

    aus = {"id": person.id, "name": person.name, "niveau": person.niveau or "",
           # Art. 9 — nur hier, bei EINEM Kind, nie in einer Liste (dieselbe
           # Regel wie bei GET /api/classes/students/{id}).
           "foerder": list(person.foerder or []),
           "massnahmen": list(person.massnahmen or []),
           "notizen": person.notizen or "",
           "klassenlehrer": person.klassenlehrer or "",
           # `photo` ist deferred — `has_photo` ist die Spalte, die es ohne
           # Nachladen beantwortet (async duerfte hier gar nicht nachladen).
           "has_photo": bool(person.has_photo),
           "teile": []}
    # Die Module werden EINMAL gefragt, nicht je Zeile.
    cardvote = await is_active(db, user.id, "cardvote")
    auswertung_an = await is_active(db, user.id, "auswertung")
    karten = await is_active(db, user.id, "karten")
    orga = await is_active(db, user.id, "orga")

    # Der Themenstand wird nicht nachgebaut, sondern geholt: dieselbe Rechnung
    # wie auf der Schuelerseite (results.themenprofil, Kern-Router). Eine
    # zweite Fassung waere eine zweite Wahrheit — derselbe Grund, aus dem
    # trash.py die Modul-Funktionen aufruft statt sie abzuschreiben.
    from .results import themenprofil as _themenstand

    # EIN Teil je KURS, nicht je Listenzeile. Dieselbe Zeile ist oft in
    # mehreren Kursen Mitglied — beim Entwickeln eines Kurses aus einem anderen
    # entsteht genau das: die Zeile bleibt mit ihrer alten `kurs_id` stehen,
    # dazu kommt nur eine Mitgliedschaft. Wer je Zeile EINEN Kurs bestimmt,
    # zeigt hier deshalb weniger Kurse als die Liste eine Ebene darueber, und
    # der neue Kurs „wird nicht angezeigt".
    #
    # Doppelte fallen weg: derselbe Kurs kann ueber zwei Zeilen der Person
    # erreichbar sein (Fach-Klassen), gemeint ist er einmal. Eine Zeile ohne
    # jeden Kurs behaelt ihren alten Platz mit dem Klassennamen.
    je_zeile = await _kurse_je_zeile(db, zeilen, klassen, kurse)
    paare, gesehen = [], set()
    for z in zeilen:
        for kurs in (je_zeile.get(z.id) or [None]):
            marke = ("kurs", kurs.id) if kurs else ("klasse", z.class_id)
            if marke in gesehen:
                continue
            gesehen.add(marke)
            paare.append((z, kurs))

    for z, kurs in paare:
        teil = {"student_id": z.id, "class_id": z.class_id,
                # Die Kurs-ID gehoert dazu: an ihr haengen die
                # Nachteilsausgleiche (mehr Zeit in Mathe heisst nicht dasselbe
                # wie in Sport), und ohne sie koennte die Personenseite sie
                # zeigen, aber nicht schreiben.
                "kurs_id": kurs.id if kurs else None,
                "kurs": kurs.name if kurs else (getattr(klassen.get(z.class_id), "name", "") or ""),
                "themen": [], "verlauf": []}
        if cardvote or auswertung_an or karten:
            try:
                stand = await _themenstand(z.class_id, student_id=z.id, user=user, db=db)
                teil["themen"] = (stand or {}).get("themen") or (stand or {}).get("schueler") or []
            except Exception:
                teil["themen"] = []       # eine stumme Quelle darf die Sicht nicht kippen
        # Noten je Halbjahr — geholt, nicht nachgerechnet: `_summarize` ist
        # dieselbe Funktion, aus der das Notenbuch seine Zahlen nimmt. Zwei
        # Rechnungen waeren zwei Wahrheiten, und die Endnote ist die Zahl, um
        # die es beim Blick auf ein Kind geht.
        if auswertung_an:
            from .noten import _summarize
            for hj in ("1", "2"):
                try:
                    # Der Kurs DIESES Teils, nicht der an der Zeile: die Noten
                    # sollen zu der Ueberschrift gehoeren, unter der sie stehen.
                    _sec, zeilen_ = await _summarize(db, user, z.class_id, hj,
                                                     kurs_id=kurs.id if kurs else None)
                except Exception:
                    continue          # eine stumme Quelle darf die Sicht nicht kippen
                # `_summarize` liefert StudentSummary-Objekte, keine Dicts —
                # ein Zugriff mit [] wirft dort TypeError, und der landete
                # unbemerkt im `except` daneben.
                treffer = next((r for r in zeilen_ if r.student_id == z.id), None)
                if not treffer:
                    continue
                note = treffer.total_override
                if note is None:
                    note = treffer.weighted
                if note is not None:
                    teil.setdefault("noten", {})[hj] = round(float(note), 2)
                # Woraus die Note entstand: je Oberkategorie (Abschnitt) ihr
                # Gewicht und die wirksame Bereichsnote. „2,3" allein sagt
                # nicht, ob die Arbeiten oder die Mitarbeit sie tragen — und
                # genau das ist die Frage beim Blick auf ein Kind.
                zus = [{"name": sec.name, "gewicht": sec.weight or 0,
                        "note": treffer.section_effective.get(str(sec.id))}
                       for sec in (_sec or [])]
                if any(x["note"] is not None for x in zus):
                    teil.setdefault("zusammensetzung", {})[hj] = zus
                if treffer.observations:
                    teil["beobachtungen"] = treffer.observations
            # Der Notenverlauf wird geholt, nicht nachgebaut: dieselbe Rechnung
            # wie in der Klassensicht (app/notenverlauf.py), die Klassenarbeiten
            # und CardVote-Quizze auf EINER Achse fuehrt.
            try:
                from .. import notenverlauf as _nv
                v = await _nv.klasse(db, user, z.class_id, cardvote=cardvote,
                                     auswertung=auswertung, student_id=z.id)
                teil["verlauf"] = ((v or {}).get("schueler") or [{}])[0].get("werte") or []
            except Exception:
                teil["verlauf"] = []
        # Fehlzeiten und Verspaetungen dieses Kurses — geholt, nicht gezaehlt:
        # `anwesenheit.summary` kennt die Regeln, die man beim Nachbauen
        # verliert (Ferien zaehlen nicht, mehrere Stunden am selben Tag sind
        # EINE Abwesenheit, und die Zeilen liegen kursweit am kanonischen Kind).
        if orga:
            from .anwesenheit import summary as _anwesenheit
            try:
                alle = await _anwesenheit(z.class_id, user=user, db=db)
            except Exception:
                alle = {}
            zahlen = (alle or {}).get(str(z.id)) or {}
            if any(zahlen.get(k) for k in ("fehlt", "spaet", "entsch")):
                teil["anwesenheit"] = zahlen
        # Der ausgeteilte Zugang (QR): derselbe Zettel, den das Kind im Ordner
        # hat. Er stirbt mit seinen Modulen — ohne sie gibt es hier auch keinen
        # Code zu zeigen (Regel 3, und `_student_by_token` prueft ohnehin).
        if (karten or cardvote) and getattr(z, "karten_token", ""):
            teil["token"] = z.karten_token
        aus["teile"].append(teil)
    return aus

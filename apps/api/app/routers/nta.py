"""Modul Nachteilsausgleich — das Verfahren je Kind.

Vorlage ist der Ablauf einer Schule (Antrag → Beobachtung durch die
Fachlehrkraefte → Klassenkonferenz → Entscheidung der Schulleitung →
Information der Eltern → Dokumentation). Das Modul fuehrt ein Verfahren je Kind
und zeigt, wo es steht und was faellig ist.

* **Der Server kennt die Form, nicht den Inhalt** (wie bei Foerderplan und PAP):
  bekannte Felder, Laengen, Mengen, Datumsform. Welche Formen es gibt, steht im
  Frontend (`core/ntaKatalog.js`); eine freie Beschreibung bleibt gueltig.
* **Alles Inhaltliche liegt verschluesselt in EINEM Feld** (`inhalt`). Anlass und
  Stand sind Spalten — die Liste braucht sie zum Sortieren und enthaelt sonst
  nur Zahlen.
* **Ein gewaehrter NTA wirkt in Nuvora** (`_uebernehmen`): bei Anlass „LRS“ steht das Kind
  danach als LRS in den Foerderangaben, und die Formen stehen als Massnahmen
  (`students.massnahmen`/`persons.massnahmen`, mit `kurs_id`) in den gewaehlten Kursen —
  **ein NTA gilt je Fach**, nicht pauschal. Der Kalender zeigt sie am Klassenarbeitstermin.
  Endet das Verfahren oder wird es geloescht, gehen ihre Massnahmen wieder; die LRS-Marke
  bleibt (die Diagnose ist nicht an das Verfahren gebunden).
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..kurslabel import kurs_label
from ..kursmitglieder import class_kurs_ids, student_kurs_ids
from ..models import Kurs, NtaVerfahren, Person, Student, User
from ..zeit import jetzt, schul_datum
from .modules import modul_pflicht

MODULE_KEY = "nta"
require_module = modul_pflicht(MODULE_KEY)

router = APIRouter(prefix="/api/nta", tags=["nta"])

ANLAESSE = ("lrs", "ass", "sprache", "hoer_seh", "erkrankung", "dyskalkulie", "adhs", "sonstiges")
STATUS = ("antrag", "beobachtung", "konferenz", "entscheidung", "gewaehrt", "abgelehnt", "beendet")
FORMEN = ("zeitlich", "technisch", "raeumlich", "personell")
ANTRAG_VON = ("", "eltern", "lehrkraft")
MAX_BEOBACHTUNGEN = 100
MAX_FORMEN = 30


def _t(x, n=4000) -> str:
    return x.strip()[:n] if isinstance(x, str) else ""


def _datum(s) -> str:
    """JJJJ-MM-TT oder leer — ein Tippfehler im Datum verwirft nicht das Verfahren."""
    s = (s or "").strip()[:10] if isinstance(s, str) else ""
    if len(s) == 10 and s[4] == "-" and s[7] == "-" and (s[:4] + s[5:7] + s[8:]).isdigit():
        return s
    return ""


def _inhalt(roh) -> dict:
    """Die Form pruefen und kuerzen — Inhalte nie bewerten."""
    if roh is None:
        roh = {}
    if not isinstance(roh, dict):
        raise HTTPException(400, "Inhalt muss ein Objekt sein")
    antrag = roh.get("antrag") if isinstance(roh.get("antrag"), dict) else {}
    konf = roh.get("konferenz") if isinstance(roh.get("konferenz"), dict) else {}
    entsch = roh.get("entscheidung") if isinstance(roh.get("entscheidung"), dict) else {}
    beo = roh.get("beobachtungen") or []
    formen = roh.get("formen") or []
    if not isinstance(beo, list) or len(beo) > MAX_BEOBACHTUNGEN:
        raise HTTPException(400, f"Höchstens {MAX_BEOBACHTUNGEN} Beobachtungen je Verfahren")
    if not isinstance(formen, list) or len(formen) > MAX_FORMEN:
        raise HTTPException(400, f"Höchstens {MAX_FORMEN} Maßnahmen je Verfahren")
    return {
        "antrag": {"von": antrag.get("von") if antrag.get("von") in ANTRAG_VON else "",
                   "datum": _datum(antrag.get("datum")), "text": _t(antrag.get("text"))},
        "auftrag_datum": _datum(roh.get("auftrag_datum")),
        "beobachtungen": [{"datum": _datum(b.get("datum")), "fach": _t(b.get("fach"), 60), "text": _t(b.get("text"), 2000)}
                          for b in beo if isinstance(b, dict) and _t(b.get("text"), 2000)],
        # `kurs_id`: nur in diesem Fach (Kurs) — abweichend von der allgemeinen Angabe (+25 % in
        # Deutsch, +10 % in Mathe). Ohne gilt die Form in allen gewaehlten Faechern.
        "formen": [{"form": f.get("form"), "option": _t(f.get("option"), 200), "detail": _t(f.get("detail"), 300),
                    "kurs_id": f.get("kurs_id") if isinstance(f.get("kurs_id"), int) and not isinstance(f.get("kurs_id"), bool) else None}
                   for f in formen if isinstance(f, dict) and f.get("form") in FORMEN],
        "rechtschreibung_ausgesetzt": bool(roh.get("rechtschreibung_ausgesetzt")),
        "konferenz": {"datum": _datum(konf.get("datum")), "ergebnis": _t(konf.get("ergebnis"))},
        "entscheidung": {"datum": _datum(entsch.get("datum")), "text": _t(entsch.get("text"))},
        "eltern_informiert": _datum(roh.get("eltern_informiert")),
        "beratung": _t(roh.get("beratung")),
        "foerderunterricht": bool(roh.get("foerderunterricht")),
        # Fuer welche Kurse (Faecher) der NTA gilt: alle des Kindes oder eine Auswahl.
        "alle_kurse": roh.get("alle_kurse") is not False,
        "kurse": [k for k in (roh.get("kurse") or []) if isinstance(k, int) and not isinstance(k, bool)][:60]
                 if isinstance(roh.get("kurse"), list) else [],
        "notiz": _t(roh.get("notiz")),
    }


class VerfahrenIn(BaseModel):
    person_id: Optional[int] = None
    anlass: str = "lrs"
    status: str = "antrag"
    von: str = ""
    bis: str = ""
    pruefung: str = ""
    inhalt: Optional[dict] = None


class VerfahrenOut(BaseModel):
    id: int
    person_id: int
    person_name: str = ""
    anlass: str
    status: str
    von: str = ""
    bis: str = ""
    pruefung: str = ""
    # Nur Zahlen und Fristen fuer die Uebersicht — der Inhalt kommt einzeln.
    beobachtungen: int = 0
    auftrag_datum: str = ""
    inhalt: Optional[dict] = None


def _out(v: NtaVerfahren, name: str, voll: bool) -> VerfahrenOut:
    inh = _inhalt(v.inhalt)
    return VerfahrenOut(id=v.id, person_id=v.person_id, person_name=name, anlass=v.anlass, status=v.status,
                        von=v.von or "", bis=v.bis or "", pruefung=v.pruefung or "",
                        beobachtungen=len(inh["beobachtungen"]), auftrag_datum=inh["auftrag_datum"],
                        inhalt=inh if voll else None)


def _pruefen(body: VerfahrenIn):
    if body.anlass not in ANLAESSE:
        raise HTTPException(400, "Unbekannter Anlass")
    if body.status not in STATUS:
        raise HTTPException(400, "Unbekannter Stand")


async def _person(db: AsyncSession, user: User, pid: Optional[int]) -> Person:
    p = await db.get(Person, pid) if pid else None
    if not p or p.owner_id != user.id or p.deleted_at is not None:
        raise HTTPException(404, "Kind nicht gefunden")
    return p


async def _eigenes(db: AsyncSession, user: User, nta_id: int) -> NtaVerfahren:
    v = await db.get(NtaVerfahren, nta_id)
    if not v or v.owner_id != user.id:
        raise HTTPException(404, "Verfahren nicht gefunden")
    return v


# Formen -> Massnahmen im Vokabular des Kerns (`MASSNAHMEN_VALUES` in classes.py). Hier eine
# eigene Zuordnung, weil ein Router den anderen nicht importieren darf.
_ART_JE_FORM = {"zeitlich": "Zeitzuschlag", "technisch": "Hilfsmittel", "raeumlich": "Eigener Raum", "personell": "Assistenz"}
_ART_JE_OPTION = {"Verlängerung der Pausenzeiten": "Zusätzliche Pausen", "Vorlesen von Aufgaben": "Vorlesen"}


def _massnahmen_aus(inhalt: dict, kurs_id: int) -> list:
    """[(art, detail)] fuer EINEN Kurs: die allgemeinen Formen, ausser eine gilt hier abweichend,
    dazu die Formen dieses Fachs allein; plus „Rechtschreibung nicht bewertet“."""
    formen = inhalt["formen"]
    eigene = {(f["form"], f["option"]) for f in formen if f.get("kurs_id") == kurs_id}
    out = []
    for f in formen:
        if f.get("kurs_id") not in (None, kurs_id):
            continue
        if f.get("kurs_id") is None and (f["form"], f["option"]) in eigene:
            continue                   # in diesem Fach ueberschrieben
        art = _ART_JE_OPTION.get(f["option"]) or _ART_JE_FORM[f["form"]]
        detail = " — ".join(x for x in (f["option"], f["detail"]) if x)[:300]
        out.append((art, detail))
    if inhalt["rechtschreibung_ausgesetzt"]:
        out.append(("Rechtschreibung nicht bewertet", ""))
    return out


async def _kurse_des_kindes(db: AsyncSession, user: User, person_id: int) -> list:
    zeilen = (await db.execute(select(Student).where(Student.person_id == person_id))).scalars().all()
    ids = set()
    for z in zeilen:
        # Drei Wege in einen Kurs: einzeln, ueber die Klasse, ueber die alte Spalte.
        ids |= await student_kurs_ids(db, z.id)
        if z.class_id:
            ids |= await class_kurs_ids(db, z.class_id)
        if z.kurs_id:
            ids.add(z.kurs_id)
    if not ids:
        return []
    kurse = (await db.execute(select(Kurs).where(Kurs.id.in_(ids), Kurs.owner_id == user.id,
                                                 Kurs.deleted_at.is_(None)))).scalars().all()
    return sorted(kurse, key=lambda k: kurs_label(k).casefold())


async def _uebernehmen(db: AsyncSession, user: User, v: NtaVerfahren, person: Person, aktiv: bool) -> None:
    """Das Verfahren in die Angaben des Kindes schreiben (aktiv) oder daraus nehmen.

    Geschrieben wird auf die Person UND auf jede ihrer Listenzeilen — die Ansichten lesen
    verschieden —, je Kurs ein Eintrag mit `kurs_id` und der Marke `nta`. Ersetzt wird NUR,
    was die Marke dieses Verfahrens traegt: von Hand gepflegte Eintraege und die anderer
    Verfahren (LRS und Dyskalkulie koennen beide einen Zeitzuschlag haben) bleiben stehen und
    gehen nicht mit, wenn dieses Verfahren endet. Die Masken erhalten die Marke (`MassnahmeIn.nta`).
    """
    inh = _inhalt(v.inhalt)
    zeilen = (await db.execute(select(Student).where(Student.person_id == person.id))).scalars().all()
    kurse = await _kurse_des_kindes(db, user, person.id)
    wahl = {k.id for k in kurse} if inh["alle_kurse"] else {k.id for k in kurse} & set(inh["kurse"])
    neu = []
    if aktiv:
        for kid in sorted(wahl):
            for art, detail in _massnahmen_aus(inh, kid):
                neu.append({"art": art, "detail": detail, "arbeit": True, "kurs_id": kid, "nta": v.id})
    def umbauen(alt):
        rest = [m for m in (alt or []) if m.get("nta") != v.id]
        return (rest + neu) or None

    for ziel in [person, *zeilen]:
        ziel.massnahmen = umbauen(ziel.massnahmen)
        if aktiv and v.anlass == "lrs" and "LRS" not in (ziel.foerder or []):
            ziel.foerder = [*(ziel.foerder or []), "LRS"]


@router.get("/kurse")
async def kurse_des_kindes(person_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Die Kurse (Faecher) eines Kindes — dort kann ein NTA gelten."""
    p = await _person(db, user, person_id)
    return [{"id": k.id, "name": kurs_label(k)} for k in await _kurse_des_kindes(db, user, p.id)]


@router.get("", response_model=List[VerfahrenOut])
async def liste(person_id: Optional[int] = None, user: User = Depends(require_module),
                db: AsyncSession = Depends(get_db)):
    """Die Verfahren der Lehrkraft — ohne Inhalt. Kinder im Papierkorb erscheinen nicht."""
    q = (select(NtaVerfahren, Person.name).join(Person, Person.id == NtaVerfahren.person_id)
         .where(NtaVerfahren.owner_id == user.id, Person.deleted_at.is_(None)))
    if person_id:
        q = q.where(NtaVerfahren.person_id == person_id)
    # Der Name liegt verschluesselt: sortiert wird erst nach dem Lesen.
    zeilen = sorted((await db.execute(q)).all(), key=lambda z: (z[1].casefold(), z[0].id))
    # Die Geltung endet von selbst: ein gewaehrter NTA, dessen „bis“ verstrichen ist, steht sonst
    # weiter als Massnahme am Kind und am Klassenarbeitstermin, bis jemand ihn von Hand beendet.
    heute = schul_datum(jetzt())
    abgelaufen = [(v, n) for v, n in zeilen if v.status == "gewaehrt" and v.bis and v.bis < heute.isoformat()]
    for v, n in abgelaufen:
        p = await db.get(Person, v.person_id)
        v.status = "beendet"
        if p:
            await _uebernehmen(db, user, v, p, False)
    if abgelaufen:
        await db.commit()
    return [_out(v, n, False) for v, n in zeilen]


@router.post("", response_model=VerfahrenOut, status_code=201)
async def anlegen(body: VerfahrenIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    p = await _person(db, user, body.person_id)
    _pruefen(body)
    v = NtaVerfahren(owner_id=user.id, person_id=p.id, anlass=body.anlass, status=body.status,
                     von=_datum(body.von), bis=_datum(body.bis), pruefung=_datum(body.pruefung),
                     inhalt=_inhalt(body.inhalt))
    db.add(v)
    await db.flush()
    await _uebernehmen(db, user, v, p, v.status == "gewaehrt")
    await db.commit()
    await db.refresh(v)
    return _out(v, p.name, True)


@router.get("/{nta_id}", response_model=VerfahrenOut)
async def lesen(nta_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    v = await _eigenes(db, user, nta_id)
    p = await db.get(Person, v.person_id)
    return _out(v, p.name if p else "", True)


@router.put("/{nta_id}", response_model=VerfahrenOut)
async def aendern(nta_id: int, body: VerfahrenIn, user: User = Depends(require_module),
                  db: AsyncSession = Depends(get_db)):
    v = await _eigenes(db, user, nta_id)
    _pruefen(body)
    v.anlass, v.status = body.anlass, body.status
    v.von, v.bis, v.pruefung = _datum(body.von), _datum(body.bis), _datum(body.pruefung)
    if body.inhalt is not None:
        v.inhalt = _inhalt(body.inhalt)
    p = await db.get(Person, v.person_id)
    if p:
        await _uebernehmen(db, user, v, p, v.status == "gewaehrt")
    await db.commit()
    await db.refresh(v)
    return _out(v, p.name if p else "", True)


@router.get("/{nta_id}/pdf")
async def pdf(nta_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Die Mitteilung an die Erziehungsberechtigten als PDF — Ausgabe auf Wunsch, nie in einem Sammelexport."""
    from ..nta_pdf import nta_pdf
    from ..pdfdruck import als_anhang
    v = await _eigenes(db, user, nta_id)
    p = await db.get(Person, v.person_id)
    name = p.name if p else ""
    inh = _inhalt(v.inhalt)
    ids = set(inh["kurse"]) | {f["kurs_id"] for f in inh["formen"] if f.get("kurs_id")}
    kurse = {}
    if ids:
        for k in (await db.execute(select(Kurs).where(Kurs.id.in_(ids), Kurs.owner_id == user.id))).scalars().all():
            kurse[k.id] = kurs_label(k)
    daten = nta_pdf(name, v.anlass, v.status, v.von, v.bis, v.pruefung, inh, kurse)
    return als_anhang(daten, f"Nachteilsausgleich-{name.replace(' ', '_')}.pdf")


@router.delete("/{nta_id}", status_code=204)
async def loeschen(nta_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Hart und sofort (nach Rueckfrage in der Oberflaeche): Gesundheits- und Foerderdaten
    liegen nicht 30 Tage im Papierkorb."""
    v = await _eigenes(db, user, nta_id)
    p = await db.get(Person, v.person_id)
    if p:
        await _uebernehmen(db, user, v, p, False)
    await db.delete(v)
    await db.commit()

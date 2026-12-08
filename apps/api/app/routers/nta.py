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
* Gewaehrte NTAs wirken in Nuvora (noch) nicht von selbst: die Massnahmen je Kurs
  pflegt weiter der Kurs, der Kalender zeigt sie am Klassenarbeitstermin.
"""
from typing import List, Optional

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..models import NtaVerfahren, Person, User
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
        "formen": [{"form": f.get("form"), "option": _t(f.get("option"), 200), "detail": _t(f.get("detail"), 300)}
                   for f in formen if isinstance(f, dict) and f.get("form") in FORMEN],
        "rechtschreibung_ausgesetzt": bool(roh.get("rechtschreibung_ausgesetzt")),
        "konferenz": {"datum": _datum(konf.get("datum")), "ergebnis": _t(konf.get("ergebnis"))},
        "entscheidung": {"datum": _datum(entsch.get("datum")), "text": _t(entsch.get("text"))},
        "eltern_informiert": _datum(roh.get("eltern_informiert")),
        "beratung": _t(roh.get("beratung")),
        "foerderunterricht": bool(roh.get("foerderunterricht")),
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


@router.get("", response_model=List[VerfahrenOut])
async def liste(person_id: Optional[int] = None, user: User = Depends(require_module),
                db: AsyncSession = Depends(get_db)):
    """Die Verfahren der Lehrkraft — ohne Inhalt. Kinder im Papierkorb erscheinen nicht."""
    q = (select(NtaVerfahren, Person.name).join(Person, Person.id == NtaVerfahren.person_id)
         .where(NtaVerfahren.owner_id == user.id, Person.deleted_at.is_(None)))
    if person_id:
        q = q.where(NtaVerfahren.person_id == person_id)
    zeilen = (await db.execute(q.order_by(Person.name, NtaVerfahren.id))).all()
    return [_out(v, n, False) for v, n in zeilen]


@router.post("", response_model=VerfahrenOut, status_code=201)
async def anlegen(body: VerfahrenIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    p = await _person(db, user, body.person_id)
    _pruefen(body)
    v = NtaVerfahren(owner_id=user.id, person_id=p.id, anlass=body.anlass, status=body.status,
                     von=_datum(body.von), bis=_datum(body.bis), pruefung=_datum(body.pruefung),
                     inhalt=_inhalt(body.inhalt))
    db.add(v)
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
    await db.commit()
    await db.refresh(v)
    p = await db.get(Person, v.person_id)
    return _out(v, p.name if p else "", True)


@router.delete("/{nta_id}", status_code=204)
async def loeschen(nta_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    """Hart und sofort (nach Rueckfrage in der Oberflaeche): Gesundheits- und Foerderdaten
    liegen nicht 30 Tage im Papierkorb."""
    v = await _eigenes(db, user, nta_id)
    await db.delete(v)
    await db.commit()

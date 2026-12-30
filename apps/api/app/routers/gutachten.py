"""Modul Gutachten — Gutachten ueber Lehrkraefte in Ausbildung (LiA) schreiben.

* LiA sind Erwachsene, keine Personen des Kerns. Das Modul haengt von keinem anderen ab
  (auch nicht von „Ausbildungsbeauftragte“, das nur die Abgabe verfolgt).
* **Alles liegt verschluesselt in EINEM Feld** (`daten`). **Der Server kennt die Form, nicht den
  Inhalt**: die Ueberschriften der Abschnitte sind frei.
* Geloescht wird hart (nach Rueckfrage): Beurteilungen Dritter liegen nicht im Papierkorb.
"""
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..models import Gutachten, User
from .modules import modul_pflicht

MODULE_KEY = "gutachten"
require_module = modul_pflicht(MODULE_KEY)

router = APIRouter(prefix="/api/gutachten", tags=["gutachten"])

MAX_GUTACHTEN = 500
MAX_ABSCHNITTE = 30


def _t(x, n=120) -> str:
    return x.strip()[:n] if isinstance(x, str) else ""


def _datum(s) -> str:
    s = _t(s, 10)
    if len(s) == 10 and s[4] == "-" and s[7] == "-" and (s[:4] + s[5:7] + s[8:]).isdigit():
        return s
    return ""


def _daten(roh: dict) -> dict:
    name = _t(roh.get("name"))
    if not name:
        raise HTTPException(400, "Name fehlt")
    abschnitte = roh.get("abschnitte") or []
    if not isinstance(abschnitte, list) or len(abschnitte) > MAX_ABSCHNITTE:
        raise HTTPException(400, f"Höchstens {MAX_ABSCHNITTE} Abschnitte")
    return {
        "name": name, "fach": _t(roh.get("fach"), 80), "verfasser": _t(roh.get("verfasser")),
        "schule": _t(roh.get("schule")), "anrede": _t(roh.get("anrede")),
        "von": _datum(roh.get("von")), "bis": _datum(roh.get("bis")),
        "abschnitte": [{"titel": _t(a.get("titel")), "text": _t(a.get("text"), 8000)}
                       for a in abschnitte if isinstance(a, dict)],
    }


class GutachtenIn(BaseModel):
    name: str = ""
    fach: str = ""
    verfasser: str = ""
    schule: str = ""
    anrede: str = ""
    von: str = ""
    bis: str = ""
    abschnitte: List[dict] = []


def _out(z: Gutachten) -> dict:
    return {"id": z.id, **(z.daten or {})}


async def _eigenes(db: AsyncSession, user: User, gid: int) -> Gutachten:
    z = await db.get(Gutachten, gid)
    if not z or z.owner_id != user.id:
        raise HTTPException(404, "Nicht gefunden")
    return z


@router.get("")
async def liste(user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    zeilen = (await db.execute(select(Gutachten).where(Gutachten.owner_id == user.id))).scalars().all()
    return sorted((_out(z) for z in zeilen), key=lambda x: (x.get("name", "").casefold(), x["id"]))


@router.post("", status_code=201)
async def anlegen(body: GutachtenIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    da = (await db.execute(select(Gutachten.id).where(Gutachten.owner_id == user.id))).scalars().all()
    if len(da) >= MAX_GUTACHTEN:
        raise HTTPException(400, f"Höchstens {MAX_GUTACHTEN} Gutachten")
    z = Gutachten(owner_id=user.id, daten=_daten(body.model_dump()))
    db.add(z)
    await db.commit()
    await db.refresh(z)
    return _out(z)


@router.put("/{gutachten_id}")
async def aendern(gutachten_id: int, body: GutachtenIn, user: User = Depends(require_module),
                  db: AsyncSession = Depends(get_db)):
    z = await _eigenes(db, user, gutachten_id)
    z.daten = _daten(body.model_dump())
    await db.commit()
    return _out(z)


@router.delete("/{gutachten_id}", status_code=204)
async def loeschen(gutachten_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    await db.delete(await _eigenes(db, user, gutachten_id))
    await db.commit()

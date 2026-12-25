"""Modul Ausbildungsbeauftragte (ABB) — Gutachten ueber Lehramtsanwaerter:innen (LAA).

Je LAA zwei Ausbildungsfaecher und je Mentorin oder Mentor ein Zeitraum, fuer den ein
Gutachten faellig ist: digital und auf Papier abgegeben? Die Lueckenpruefung rechnet das
Frontend (`core/abb.js`).

* LAA sind Erwachsene, keine Schueler — sie gehoeren NICHT in die Personen des Kerns.
* **Alles liegt verschluesselt in EINEM Feld** (`daten`): Namen Dritter, sonst gibt es
  nichts zu suchen. **Der Server kennt die Form, nicht den Inhalt.**
* Geloescht wird hart (nach Rueckfrage): Personalangaben Dritter liegen nicht im Papierkorb.
"""
from typing import List

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from ..database import get_db
from ..models import AbbLaa, User
from .modules import modul_pflicht

MODULE_KEY = "abb"
require_module = modul_pflicht(MODULE_KEY)

router = APIRouter(prefix="/api/abb", tags=["abb"])

MAX_EINTRAEGE = 100
MAX_LAA = 200
MAX_TERMINE = 30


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
    eintraege = roh.get("eintraege") or []
    if not isinstance(eintraege, list) or len(eintraege) > MAX_EINTRAEGE:
        raise HTTPException(400, f"Höchstens {MAX_EINTRAEGE} Gutachten-Zeiträume")
    faecher = roh.get("faecher") if isinstance(roh.get("faecher"), list) else []
    fl = roh.get("fachleitungen") if isinstance(roh.get("fachleitungen"), list) else []
    termine = roh.get("termine") or []
    if not isinstance(termine, list) or len(termine) > MAX_TERMINE:
        raise HTTPException(400, f"Höchstens {MAX_TERMINE} Termine")
    return {
        "name": name,
        "faecher": [_t(faecher[i], 80) if i < len(faecher) else "" for i in range(2)],
        "von": _datum(roh.get("von")),
        "bis": _datum(roh.get("bis")),
        "seminar": _t(roh.get("seminar")),
        "kernseminar": _t(roh.get("kernseminar")),
        "fachleitungen": [_t(fl[i]) if i < len(fl) else "" for i in range(2)],
        "termine": [{"art": _t(x.get("art")), "datum": _datum(x.get("datum"))}
                    for x in termine if isinstance(x, dict)],
        "eintraege": [{"fach": 1 if e.get("fach") == 1 else 0, "mentor": _t(e.get("mentor")),
                       "von": _datum(e.get("von")), "bis": _datum(e.get("bis")),
                       "digital": bool(e.get("digital")), "papier": bool(e.get("papier"))}
                      for e in eintraege if isinstance(e, dict)],
    }


class LaaIn(BaseModel):
    name: str = ""
    faecher: List[str] = []
    von: str = ""
    bis: str = ""
    eintraege: List[dict] = []
    seminar: str = ""
    kernseminar: str = ""
    fachleitungen: List[str] = []
    termine: List[dict] = []


def _out(z: AbbLaa) -> dict:
    return {"id": z.id, **(z.daten or {})}


async def _eigene(db: AsyncSession, user: User, laa_id: int) -> AbbLaa:
    z = await db.get(AbbLaa, laa_id)
    if not z or z.owner_id != user.id:
        raise HTTPException(404, "Nicht gefunden")
    return z


@router.get("")
async def liste(user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    zeilen = (await db.execute(select(AbbLaa).where(AbbLaa.owner_id == user.id))).scalars().all()
    return sorted((_out(z) for z in zeilen), key=lambda x: (x.get("name", "").casefold(), x["id"]))


@router.post("", status_code=201)
async def anlegen(body: LaaIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    da = (await db.execute(select(AbbLaa.id).where(AbbLaa.owner_id == user.id))).scalars().all()
    if len(da) >= MAX_LAA:
        raise HTTPException(400, f"Höchstens {MAX_LAA} LAA")
    z = AbbLaa(owner_id=user.id, daten=_daten(body.model_dump()))
    db.add(z)
    await db.commit()
    await db.refresh(z)
    return _out(z)


@router.put("/{laa_id}")
async def aendern(laa_id: int, body: LaaIn, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    z = await _eigene(db, user, laa_id)
    z.daten = _daten(body.model_dump())
    await db.commit()
    return _out(z)


@router.delete("/{laa_id}", status_code=204)
async def loeschen(laa_id: int, user: User = Depends(require_module), db: AsyncSession = Depends(get_db)):
    await db.delete(await _eigene(db, user, laa_id))
    await db.commit()

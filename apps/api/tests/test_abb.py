"""Modul ABB: Besitz, Form, Verschluesselung."""
import pytest
from fastapi import HTTPException
from sqlalchemy import text

from app.models import User
from app.routers import abb as A


async def _konto(s, mail):
    u = User(email=mail, password_hash="x", name="L")
    s.add(u)
    await s.commit()
    return u


@pytest.mark.asyncio
async def test_anlegen_lesen_nur_eigene(s):
    a, b = await _konto(s, "a@b.de"), await _konto(s, "c@d.de")
    z = await A.anlegen(A.LaaIn(name=" Kim Muster ", faecher=["Geschichte"], von="2026-11-01", bis="kaputt",
                                eintraege=[{"fach": 7, "mentor": "Alex Probe", "von": "2026-11-01", "digital": 1}]), a, s)
    assert z["name"] == "Kim Muster" and z["faecher"] == ["Geschichte", ""] and z["bis"] == ""
    assert z["eintraege"] == [{"fach": 0, "mentor": "Alex Probe", "von": "2026-11-01", "bis": "",
                               "digital": True, "papier": False}]
    assert await A.liste(b, s) == []
    with pytest.raises(HTTPException):
        await A.loeschen(z["id"], b, s)
    with pytest.raises(HTTPException):
        await A.anlegen(A.LaaIn(name="  "), a, s)
    roh = (await s.execute(text("select daten from abb_laa"))).scalar_one()
    assert "Kim" not in roh and "Alex" not in roh
    await A.loeschen(z["id"], a, s)
    assert await A.liste(a, s) == []

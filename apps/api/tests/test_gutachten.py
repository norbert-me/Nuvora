"""Modul Gutachten: Besitz, Form, Verschluesselung."""
import pytest
from fastapi import HTTPException
from sqlalchemy import text

from app.models import User
from app.routers import gutachten as G


@pytest.mark.asyncio
async def test_anlegen_nur_eigene_verschluesselt(s):
    a, b = User(email="a@b.de", password_hash="x", name="L"), User(email="c@d.de", password_hash="x", name="L")
    s.add_all([a, b])
    await s.commit()
    z = await G.anlegen(G.GutachtenIn(name=" Kim Muster ", von="x", abschnitte=[{"titel": "Unterrichten", "text": "Plant klar."}]), a, s)
    assert z["name"] == "Kim Muster" and z["von"] == "" and z["abschnitte"][0]["text"] == "Plant klar."
    assert await G.liste(b, s) == []
    with pytest.raises(HTTPException):
        await G.aendern(z["id"], G.GutachtenIn(name="x"), b, s)
    roh = (await s.execute(text("select daten from gutachten"))).scalar_one()
    assert "Kim" not in roh and "Plant" not in roh
    await G.loeschen(z["id"], a, s)
    assert await G.liste(a, s) == []

"""Modul Nachteilsausgleich: Form-Pruefung, Besitz, Verschluesselung, Liste ohne Inhalt."""
from datetime import datetime, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import text

from app.models import Person, User, UserModule
from app.routers import nta as N


async def _konto(s, mail="n@b.de", module=("nta",)):
    u = User(email=mail, password_hash="x", name="L")
    s.add(u)
    await s.flush()
    for m in module:
        s.add(UserModule(user_id=u.id, module_key=m))
    p = Person(owner_id=u.id, name="Ben Test")
    s.add(p)
    await s.commit()
    return u, p


def _neu(p, **kw):
    inh = {"antrag": {"von": "eltern", "datum": "2026-10-01", "text": "Rechtschreibung fällt schwer"},
           "auftrag_datum": "2026-10-05",
           "beobachtungen": [{"datum": "2026-11-02", "fach": "Deutsch", "text": "Diktat: viele Auslassungen"}],
           "formen": [{"form": "zeitlich", "option": "Verlängerung der Arbeitszeit", "detail": "+25 %"}],
           "rechtschreibung_ausgesetzt": True}
    return N.VerfahrenIn(person_id=p.id, anlass="lrs", inhalt=inh, **kw)


@pytest.mark.asyncio
async def test_ohne_modul_dicht(s):
    u, _ = await _konto(s, module=())
    with pytest.raises(HTTPException) as f:
        await N.require_module(user=u, db=s)
    assert f.value.status_code == 403


@pytest.mark.asyncio
async def test_anlegen_lesen_aendern(s):
    u, p = await _konto(s)
    v = await N.anlegen(_neu(p), user=u, db=s)
    d = await N.lesen(v.id, user=u, db=s)
    assert d.person_name == "Ben Test" and d.status == "antrag" and d.beobachtungen == 1
    assert d.inhalt["formen"][0]["detail"] == "+25 %" and d.inhalt["rechtschreibung_ausgesetzt"] is True
    d.inhalt["konferenz"] = {"datum": "2026-12-01", "ergebnis": "zugestimmt"}
    neu = await N.aendern(v.id, N.VerfahrenIn(anlass="lrs", status="gewaehrt", von="2026-12-02", bis="2027-07-31",
                                              pruefung="2027-01-25", inhalt=d.inhalt), user=u, db=s)
    assert neu.status == "gewaehrt" and neu.pruefung == "2027-01-25"
    assert neu.inhalt["konferenz"]["ergebnis"] == "zugestimmt"


@pytest.mark.asyncio
async def test_form_wird_geprueft_inhalt_nicht(s):
    u, p = await _konto(s)
    for kaputt in (N.VerfahrenIn(person_id=p.id, anlass="gibtsnicht"), N.VerfahrenIn(person_id=p.id, status="irgendwas")):
        with pytest.raises(HTTPException) as f:
            await N.anlegen(kaputt, user=u, db=s)
        assert f.value.status_code == 400
    with pytest.raises(HTTPException):
        await N.anlegen(N.VerfahrenIn(person_id=p.id, inhalt={"beobachtungen": [{"text": "x"}] * (N.MAX_BEOBACHTUNGEN + 1)}), user=u, db=s)
    v = await N.anlegen(N.VerfahrenIn(person_id=p.id, von="bald", inhalt={
        "antrag": {"von": "nachbar", "datum": "kaputt"}, "formen": [{"form": "magisch"}, {"form": "raeumlich", "option": "x" * 500}],
        "beobachtungen": [{"text": "  "}, {"text": "echt", "datum": "2026-02-30x"}], "fremd": 1}), user=u, db=s)
    d = await N.lesen(v.id, user=u, db=s)
    assert d.von == "" and d.inhalt["antrag"] == {"von": "", "datum": "", "text": ""}
    assert [f["form"] for f in d.inhalt["formen"]] == ["raeumlich"] and len(d.inhalt["formen"][0]["option"]) == 200
    assert [b["text"] for b in d.inhalt["beobachtungen"]] == ["echt"] and "fremd" not in d.inhalt


@pytest.mark.asyncio
async def test_fremdes_kind_und_fremdes_verfahren(s):
    u, p = await _konto(s)
    v_, q = await _konto(s, mail="m@b.de")
    with pytest.raises(HTTPException) as f:
        await N.anlegen(_neu(q), user=u, db=s)
    assert f.value.status_code == 404
    v = await N.anlegen(_neu(p), user=u, db=s)
    for aufruf in (N.lesen(v.id, user=v_, db=s), N.loeschen(v.id, user=v_, db=s)):
        with pytest.raises(HTTPException) as f:
            await aufruf
        assert f.value.status_code == 404
    assert await N.liste(user=v_, db=s) == []


@pytest.mark.asyncio
async def test_inhalt_liegt_verschluesselt_und_liste_zeigt_nur_zahlen(s):
    u, p = await _konto(s)
    v = await N.anlegen(_neu(p), user=u, db=s)
    roh = (await s.execute(text("SELECT inhalt FROM nta_verfahren WHERE id = :i"), {"i": v.id})).scalar_one()
    assert roh.startswith("enc1:") and "Auslassungen" not in roh and "Rechtschreibung" not in roh
    liste = await N.liste(user=u, db=s)
    assert len(liste) == 1 and liste[0].inhalt is None and liste[0].beobachtungen == 1 and liste[0].auftrag_datum == "2026-10-05"
    p.deleted_at = datetime.now(timezone.utc)
    await s.commit()
    assert await N.liste(user=u, db=s) == [], "Kinder im Papierkorb erscheinen nicht"

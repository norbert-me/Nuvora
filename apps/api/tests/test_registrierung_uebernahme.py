"""Eine fremde Registrierung darf das Konto der echten Besitzerin nicht kapern.

Angriff: jemand registriert lehrerin@schule.de mit SEINEM Passwort. Die echte
Lehrerin registriert sich danach selbst und klickt den Link in ihrer Mail —
frueher bestaetigte sie damit das Konto des anderen, samt dessen Passwort.

Lauf:  cd apps/api && pip install -r requirements-dev.txt && pytest
"""
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import select, update

from app.krypto import suchwert
from app.models import SchoolClass, User
from app.routers import auth as A


class _Req:
    client = type("C", (), {"host": "127.0.0.9"})()
    headers = {}


@pytest.mark.asyncio
async def test_zweite_registrierung_gilt_und_alte_links_verfallen(s, monkeypatch):
    mails = []

    async def _merke(u):
        mails.append(A._make_verify_token(u))
    monkeypatch.setattr(A, "_send_verify_mail", _merke)
    A._buckets.clear()

    body = lambda pw, name: A.RegisterBody(email="lehrerin@schule.de", password=pw, name=name)
    await A.register(body("Angreifer-Passwort-1", "X"), _Req(), db=s)
    link_angreifer = mails[-1]
    await A.register(body("Echtes-Passwort-2", "Lehrerin"), _Req(), db=s)
    link_echt = mails[-1]

    u = (await s.execute(select(User).where(User.email_idx == suchwert("lehrerin@schule.de")))).scalar_one()
    assert A._verify_pw("Echtes-Passwort-2", u.password_hash)
    assert not A._verify_pw("Angreifer-Passwort-1", u.password_hash)
    assert u.name == "Lehrerin"

    with pytest.raises(HTTPException):
        await A.verify_email(A.VerifyEmailBody(token=link_angreifer), _Req(), db=s)
    await A.verify_email(A.VerifyEmailBody(token=link_echt), _Req(), db=s)
    await s.refresh(u)
    assert u.email_verified


@pytest.mark.asyncio
async def test_beispiele_erst_nach_bestaetigung_und_nur_einmal(s, monkeypatch):
    mails = []

    async def _merke(u):
        mails.append(A._make_verify_token(u))
    monkeypatch.setattr(A, "_send_verify_mail", _merke)
    A._buckets.clear()

    await A.register(A.RegisterBody(email="neu@schule.de", password="Ein-Passwort-12", name="N"), _Req(), db=s)
    assert not (await s.execute(select(SchoolClass))).first()
    await A.verify_email(A.VerifyEmailBody(token=mails[-1]), _Req(), db=s)
    await A.verify_email(A.VerifyEmailBody(token=mails[-1]), _Req(), db=s)
    assert len((await s.execute(select(SchoolClass))).all()) == 1


@pytest.mark.asyncio
async def test_unbestaetigte_konten_sind_gedeckelt(s, monkeypatch):
    async def _nichts(u):
        pass
    monkeypatch.setattr(A, "_send_verify_mail", _nichts)
    monkeypatch.setattr(A, "MAX_UNBESTAETIGT", 2)
    A._buckets.clear()

    async def anmelden(nr):
        await A.register(A.RegisterBody(email=f"x{nr}@schule.de", password="Ein-Passwort-12", name="X"), _Req(), db=s)

    async def anzahl():
        return len((await s.execute(select(User.id))).all())

    await anmelden(1)
    await anmelden(2)
    # Beide frisch: es wird nichts verdraengt, die dritte Anmeldung wartet.
    with pytest.raises(HTTPException) as e:
        await anmelden(3)
    assert e.value.status_code == 429 and await anzahl() == 2
    # Aelter als die Schonfrist: das aelteste Konto weicht.
    await s.execute(update(User).values(created_at=datetime.now(timezone.utc) - timedelta(days=1)))
    await s.commit()
    await anmelden(3)
    assert await anzahl() == 2


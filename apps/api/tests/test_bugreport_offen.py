"""Fehlermeldung von den Schuelerseiten: ohne Konto, nur mit Erlaubnis."""
import pytest
from fastapi import HTTPException
from sqlalchemy import select

from app.main import BugBody, bugreport_offen, bugreport_offen_status
from app.models import AppSetting, BugReport, BugReportAnhang


class _Anfrage:
    headers = {"user-agent": "Testbrowser", "X-Real-IP": "203.0.113.77"}
    client = None


async def _melden(s, **felder):
    return await bugreport_offen(BugBody(**felder), _Anfrage(), db=s)


@pytest.mark.asyncio
async def test_ohne_erlaubnis_zu(s):
    assert (await bugreport_offen_status(db=s)) == {"an": False}
    with pytest.raises(HTTPException) as e:
        await _melden(s, message="geht nicht")
    assert e.value.status_code == 403


@pytest.mark.asyncio
async def test_erlaubt_ohne_anhang_und_gekuerzt(s):
    s.add(AppSetting(key="bugreport_sus", value="1"))
    await s.commit()
    await _melden(s, message="x" * 5000, anhang_name="a.png", anhang_daten="aGk=")
    r = (await s.execute(select(BugReport))).scalar_one()
    assert r.user_id is None and r.email == "" and len(r.message) == 1000
    assert r.browser == ""  # ohne Haekchen keine Browser-Kennung
    assert (await s.execute(select(BugReportAnhang))).first() is None


@pytest.mark.asyncio
async def test_hauptschalter_schlaegt_alles(s):
    s.add_all([AppSetting(key="bugreport_sus", value="1"), AppSetting(key="bugreport_aus", value="1")])
    await s.commit()
    assert (await bugreport_offen_status(db=s)) == {"an": False}

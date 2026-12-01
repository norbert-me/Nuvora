"""Rueckmeldung einer Klassenarbeit hinter dem QR-Code: erst nach Freigabe,
nur das eigene Blatt, ohne Note bei UB/LE, beide Blaetter einer E/G-Arbeit."""
import pytest
from fastapi import HTTPException

from app import arbeitswertung as aw
from app import models as m
from app.routers import karten as K
from app.routers import klassenarbeit as KA


class FakeWork:
    def __init__(self, tasks, results, fehler=None, absent=None):
        self.tasks, self.results, self.fehler = tasks, results, fehler
        self.absent, self.wechsel, self._alt = absent or [], None, []


T = [{"id": "t1", "max": 4, "topic_id": 1}, {"id": "t2", "max": 6, "topic_id": 2}]


def test_rueckmeldung_sass_offen_und_haupt():
    w = FakeWork(T, {"1": {"t1": 4, "t2": 1}}, fehler={"1": {"t2": "rechnen", "t1": "ansatz"}})
    r = aw.rueckmeldung_kind(w, "1", label=lambda t: f"T{t}")
    assert r["punkte"] == 5 and r["max"] == 10 and r["pct"] == 50
    assert [x["label"] for x in r["sass"]] == ["T1"]
    assert [x["label"] for x in r["offen"]] == ["T2"]
    # volle Punkte in t1: die Angabe dort zaehlt nicht
    assert r["haupt"] == "rechnen"
    assert r["note"]
    assert aw.rueckmeldung_kind(w, "1", ohne_note=True)["note"] is None


def test_erfasst():
    assert aw.erfasst(FakeWork(T, {"1": {"t1": 0}}), "1")
    assert not aw.erfasst(FakeWork(T, {"1": {}}), "1")
    assert not aw.erfasst(FakeWork(T, {"1": "abwesend"}), "1")
    assert not aw.erfasst(FakeWork(T, {"1": {"t1": 2}}, absent=["1"]), "1")


async def _aufbau(s, module=("auswertung",)):
    u = m.User(email="ka@s.de", password_hash="x", name="L", email_verified=True)
    s.add(u)
    await s.flush()
    for k in module:
        s.add(m.UserModule(user_id=u.id, module_key=k))
    c = m.SchoolClass(owner_id=u.id, name="7a")
    s.add(c)
    await s.flush()
    st = m.Student(class_id=c.id, card_id=1, name="Anna", karten_token="tok-ka")
    s.add(st)
    await s.flush()
    t = m.Topic(owner_id=u.id, name="Brüche")
    s.add(t)
    await s.flush()
    w = m.WorkAnalysis(owner_id=u.id, class_id=c.id, name="KA 1",
                       tasks=[{"id": "t1", "max": 4, "topic_id": t.id}],
                       results={str(st.id): {"t1": 1}})
    g = m.WorkAnalysis(owner_id=u.id, class_id=c.id, name="KA 1", niveau="G", tasks=[], results={})
    s.add_all([w, g])
    await s.flush()
    w.partner_id, g.partner_id = g.id, w.id
    await s.commit()
    return u, st, w, g


@pytest.mark.asyncio
async def test_erst_nach_freigabe_und_fuer_beide_blaetter(s):
    u, st, w, g = await _aufbau(s)
    assert await K.student_arbeiten("tok-ka", db=s) == []
    await KA.freigabe(w.id, KA.FreigabeIn(an=True), user=u, db=s)
    await s.refresh(g)
    assert g.freigegeben_at is not None
    r = await K.student_arbeiten("tok-ka", db=s)
    assert len(r) == 1 and r[0]["name"] == "KA 1" and r[0]["punkte"] == 1
    assert [x["label"] for x in r[0]["offen"]] == ["Brüche"]
    # kein Klassenvergleich im Blatt
    assert not {"schnitt", "rang", "klasse"} & set(r[0])
    await KA.freigabe(w.id, KA.FreigabeIn(an=False), user=u, db=s)
    assert await K.student_arbeiten("tok-ka", db=s) == []


@pytest.mark.asyncio
async def test_ub_ohne_note(s):
    u, st, w, g = await _aufbau(s)
    w.unbewertet = [str(st.id)]
    await s.commit()
    await KA.freigabe(w.id, KA.FreigabeIn(an=True), user=u, db=s)
    r = await K.student_arbeiten("tok-ka", db=s)
    assert r[0]["note"] is None and r[0]["unbenotet"]


@pytest.mark.asyncio
async def test_modul_aus_leer_toter_zugang_401(s):
    u, st, w, g = await _aufbau(s, module=("karten",))
    assert await K.student_arbeiten("tok-ka", db=s) == []
    with pytest.raises(HTTPException) as e:
        await K.student_arbeiten("gibt-es-nicht", db=s)
    assert e.value.status_code == 401

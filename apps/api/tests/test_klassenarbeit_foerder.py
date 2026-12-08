"""Das dritte Blatt einer Arbeit: „Foerder“ (niveau F, foerder_id).

Es ist KEIN Partner (partner_id bleibt E <-> G, dort haengen die Wahlaufgaben dran), sondern ein
eigenes Blatt mit eigenen Aufgaben und eigenen Kindern, das an einem E-/G-Blatt haengt. Festgehalten:
die Verbindungen, dass Umbenennen und Freigabe alle drei treffen, dass die Notenspalte alle drei
kennt, und dass F in den Niveau-Regeln der anderen Module wie G rechnet.
"""
import pytest
from fastapi import HTTPException

from app.models import GradeCategory, SchoolClass, Student, User, WorkAnalysis
from app.routers import klassenarbeit as KA


async def _grund(s):
    u = User(email="fo@b.de", password_hash="x", name="L"); s.add(u); await s.flush()
    c = SchoolClass(name="8a", owner_id=u.id); s.add(c); await s.commit()
    e = await KA.create_work(KA.WorkIn(class_id=c.id, name="2. KA", niveau="E"), user=u, db=s)
    g = await KA.create_work(KA.WorkIn(class_id=c.id, niveau="G", partner_id=e.id), user=u, db=s)
    return u, c, e, g


@pytest.mark.asyncio
async def test_foerder_blatt_haengt_an_der_arbeit_ohne_partner_zu_werden(s):
    u, c, e, g = await _grund(s)
    f = await KA.create_work(KA.WorkIn(class_id=c.id, name="egal", niveau="F", foerder_id=e.id), user=u, db=s)
    assert f.niveau == "F" and f.name == "2. KA" and f.partner_id is None and f.foerder_id == e.id
    for blatt in (e, g):
        assert (await s.get(WorkAnalysis, blatt.id)).foerder_id == f.id, "E und G zeigen auf F"
    assert (await s.get(WorkAnalysis, e.id)).partner_id == g.id, "E <-> G bleibt wie es war"
    # Es gibt nur EIN Foerder-Blatt je Arbeit, und es braucht ein E-/G-Blatt, an dem es haengt.
    with pytest.raises(HTTPException):
        await KA.create_work(KA.WorkIn(class_id=c.id, niveau="F", foerder_id=g.id), user=u, db=s)
    with pytest.raises(HTTPException):
        await KA.create_work(KA.WorkIn(class_id=c.id, niveau="F"), user=u, db=s)
    ohne = await KA.create_work(KA.WorkIn(class_id=c.id, name="Alle"), user=u, db=s)
    with pytest.raises(HTTPException):
        await KA.create_work(KA.WorkIn(class_id=c.id, niveau="F", foerder_id=ohne.id), user=u, db=s)
    with pytest.raises(HTTPException):
        await KA.create_work(KA.WorkIn(class_id=c.id, niveau="G", foerder_id=e.id), user=u, db=s)


@pytest.mark.asyncio
async def test_umbenennen_und_freigabe_gelten_allen_drei_blaettern(s):
    u, c, e, g = await _grund(s)
    f = await KA.create_work(KA.WorkIn(class_id=c.id, niveau="F", foerder_id=g.id), user=u, db=s)
    await KA.update_work(f.id, KA.WorkPut(name="Bruchrechnung"), user=u, db=s)
    for blatt in (e, g, f):
        assert (await s.get(WorkAnalysis, blatt.id)).name == "Bruchrechnung"
    await KA.freigabe(e.id, KA.FreigabeIn(an=True), user=u, db=s)
    for blatt in (e, g, f):
        await s.refresh(await s.get(WorkAnalysis, blatt.id))
        assert (await s.get(WorkAnalysis, blatt.id)).freigegeben_at is not None, "auch das Foerder-Blatt"


@pytest.mark.asyncio
async def test_notenspalte_der_arbeit_kennt_auch_das_foerder_blatt(s):
    from app.routers import noten as NO
    u, c, e, g = await _grund(s)
    f = await KA.create_work(KA.WorkIn(class_id=c.id, niveau="F", foerder_id=e.id), user=u, db=s)
    cat = GradeCategory(owner_id=u.id, class_id=c.id, name="KA", source_work_id=f.id)
    s.add(cat); await s.commit()
    for blatt in (e, g, f):
        assert [x.id for x in await NO._verknuepfte_spalten(s, u, blatt.id)] == [cat.id], "von jedem Blatt aus gefunden"


@pytest.mark.asyncio
async def test_foerder_blatt_zeigt_in_der_liste_seine_verbindung(s):
    u, c, e, g = await _grund(s)
    f = await KA.create_work(KA.WorkIn(class_id=c.id, niveau="F", foerder_id=e.id), user=u, db=s)
    liste = {w.id: w for w in await KA.list_works(c.id, user=u, db=s)}
    assert liste[e.id].foerder_id == f.id and liste[g.id].foerder_id == f.id and liste[f.id].foerder_id == e.id


@pytest.mark.asyncio
async def test_niveau_f_am_kind_und_in_den_regeln_der_anderen_module(s):
    from app import scoring
    from app.routers import classes as CL
    from app.routers.karten import _sichtbar_karte
    assert CL.PersonIn(niveau="F").niveau == "F"
    with pytest.raises(ValueError):
        CL.PersonIn(niveau="X")
    fragen = [{"id": 1, "correct_answer": "A", "niveau": ""}, {"id": 2, "correct_answer": "B", "niveau": "E"}]
    antworten = {1: "A", 2: "B"}
    kw = dict(niveau_aktiv=True)
    assert scoring.bewerte(fragen, antworten, niveau="F", **kw) == scoring.bewerte(fragen, antworten, niveau="G", **kw), "F rechnet wie G"
    assert _sichtbar_karte("F", "G", "", True) is True and _sichtbar_karte("F", "E", "", True) is False
    assert _sichtbar_karte("F", "", "G", True) is True and _sichtbar_karte("F", "", "E", True) is False

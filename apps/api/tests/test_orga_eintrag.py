"""Checkliste: Abgabedatum aenderbar, Notiz je Kind."""
from datetime import date

import pytest

from app.models import OrgaItem, SchoolClass, Student, User
from app.routers.orga import EintragIn, eintrag


@pytest.mark.asyncio
async def test_datum_und_notiz(s):
    u = User(email="o@t.de", password_hash="x", name="O")
    s.add(u)
    await s.flush()
    c = SchoolClass(owner_id=u.id, name="7a")
    s.add(c)
    await s.flush()
    k = Student(class_id=c.id, name="Anna", card_id=1)
    it = OrgaItem(owner_id=u.id, class_id=c.id, name="Zettel", done=[])
    s.add_all([k, it])
    await s.commit()

    # Nur Notiz: kein Haken.
    out = await eintrag(it.id, EintragIn(student_id=k.id, notiz="fehlt noch"), user=u, db=s)
    assert out.done == [] and out.notizen == {str(k.id): "fehlt noch"}
    # Datum hakt ab; leere Notiz loescht sie.
    out = await eintrag(it.id, EintragIn(student_id=k.id, datum=date(2026, 1, 15)), user=u, db=s)
    assert out.done == [k.id] and out.done_at == {str(k.id): "2026-01-15"} and out.notizen == {}

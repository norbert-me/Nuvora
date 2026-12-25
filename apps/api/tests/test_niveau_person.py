"""E/G, an der Listenzeile gesetzt, muss an der Person ankommen (dort liest die Kursliste)."""
import pytest

from app.models import Person, SchoolClass, Student, User
from app.routers import classes as C


@pytest.mark.asyncio
async def test_niveau_landet_an_der_person(s):
    u = User(email="n@b.de", password_hash="x", name="L")
    s.add(u)
    await s.flush()
    k = SchoolClass(owner_id=u.id, name="7a")
    p = Person(owner_id=u.id, name="Ben Test")
    s.add_all([k, p])
    await s.flush()
    st = Student(class_id=k.id, person_id=p.id, name="Ben Test", card_id=1)
    s.add(st)
    await s.commit()
    await C.update_student(st.id, C.PersonIn(niveau="E"), u, s)
    await s.refresh(p)
    assert p.niveau == "E"

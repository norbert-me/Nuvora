"""Modul Foerderplan: Form-Pruefung, Besitz, Verschluesselung, Fortschreiben."""
import pytest
from fastapi import HTTPException
from sqlalchemy import text

from app.models import Kurs, Person, User, UserModule
from app.routers import foerderplan as F


async def _konto(s, mail="f@b.de", module=("foerderplan",)):
    u = User(email=mail, password_hash="x", name="L")
    s.add(u)
    await s.flush()
    for m in module:
        s.add(UserModule(user_id=u.id, module_key=m))
    p = Person(owner_id=u.id, name="Anna Test")
    s.add(p)
    await s.commit()
    return u, p


def _plan(p, **kw):
    inh = {"staerken": "Kopfrechnen", "ziele": [{"bereich": "Brüche", "ausgangslage": "38 %", "ziel": "kürzen",
                                                  "massnahme": "Partner", "zeitraum": "6 Wochen"}]}
    return F.PlanIn(person_id=p.id, art="fach", fach="Mathematik", von="2026-09-01", bis="2027-01-31",
                    inhalt=inh, **kw)


@pytest.mark.asyncio
async def test_ohne_modul_dicht(s):
    u, _ = await _konto(s, module=())
    with pytest.raises(HTTPException) as f:
        await F.require_module(user=u, db=s)
    assert f.value.status_code == 403


@pytest.mark.asyncio
async def test_anlegen_lesen_aendern(s):
    u, p = await _konto(s)
    pl = await F.anlegen(_plan(p), user=u, db=s)
    d = await F.lesen(pl.id, user=u, db=s)
    assert d.person_name == "Anna Test" and d.fach == "Mathematik"
    assert d.inhalt["ziele"][0]["ziel"] == "kürzen" and d.inhalt["staerken"] == "Kopfrechnen"
    d.inhalt["ziele"][0]["erreicht"] = "ja"
    neu = await F.aendern(pl.id, F.PlanIn(art="allgemein", fach="ignoriert", inhalt=d.inhalt), user=u, db=s)
    assert neu.art == "allgemein" and neu.fach == "", "ein allgemeiner Plan hat kein Fach"
    assert neu.erreicht == 1 and neu.ziele == 1


@pytest.mark.asyncio
async def test_form_wird_geprueft_inhalt_nicht(s):
    u, p = await _konto(s)
    with pytest.raises(HTTPException) as f:
        await F.anlegen(F.PlanIn(person_id=p.id, art="irgendwas"), user=u, db=s)
    assert f.value.status_code == 400
    with pytest.raises(HTTPException):
        await F.anlegen(F.PlanIn(person_id=p.id, inhalt={"ziele": [{}] * (F.MAX_ZIELE + 1)}), user=u, db=s)
    pl = await F.anlegen(F.PlanIn(person_id=p.id, fach="Latein", von="morgen",
                                  inhalt={"ziele": [{"erreicht": "vielleicht", "ziel": "x" * 5000}], "fremd": "weg"}),
                         user=u, db=s)
    d = await F.lesen(pl.id, user=u, db=s)
    assert d.fach == "Latein", "ein frei getipptes Fach bleibt gültig"
    assert d.von == "", "ein Tippfehler im Datum verwirft nicht den Plan"
    assert d.inhalt["ziele"][0]["erreicht"] == "" and len(d.inhalt["ziele"][0]["ziel"]) == 2000
    assert "fremd" not in d.inhalt


@pytest.mark.asyncio
async def test_fremdes_kind_und_fremder_plan(s):
    u, p = await _konto(s)
    v, q = await _konto(s, mail="g@b.de")
    with pytest.raises(HTTPException) as f:
        await F.anlegen(_plan(q), user=u, db=s)
    assert f.value.status_code == 404
    pl = await F.anlegen(_plan(p), user=u, db=s)
    for aufruf in (F.lesen(pl.id, user=v, db=s), F.loeschen(pl.id, user=v, db=s)):
        with pytest.raises(HTTPException) as f:
            await aufruf
        assert f.value.status_code == 404
    assert await F.liste(user=v, db=s) == []
    k = Kurs(owner_id=v.id, name="fremd")
    s.add(k)
    await s.commit()
    with pytest.raises(HTTPException):
        await F.anlegen(_plan(p, kurs_id=k.id), user=u, db=s)


@pytest.mark.asyncio
async def test_inhalt_liegt_verschluesselt(s):
    u, p = await _konto(s)
    pl = await F.anlegen(_plan(p), user=u, db=s)
    roh = (await s.execute(text("SELECT inhalt FROM foerderplaene WHERE id = :i"), {"i": pl.id})).scalar_one()
    assert roh.startswith("enc1:") and "Kopfrechnen" not in roh and "kürzen" not in roh


@pytest.mark.asyncio
async def test_liste_ohne_inhalt_und_ohne_geloeschtes_kind(s):
    from datetime import datetime, timezone
    u, p = await _konto(s)
    await F.anlegen(_plan(p), user=u, db=s)
    liste = await F.liste(user=u, db=s)
    assert len(liste) == 1 and liste[0].inhalt is None and liste[0].ziele == 1
    p.deleted_at = datetime.now(timezone.utc)
    await s.commit()
    assert await F.liste(user=u, db=s) == [], "Kinder im Papierkorb erscheinen nicht"


@pytest.mark.asyncio
async def test_fortschreiben_leert_ergebnisse(s):
    u, p = await _konto(s)
    pl = await F.anlegen(F.PlanIn(person_id=p.id, inhalt={"ziele": [
        {"ziel": "a", "ergebnis": "geschafft", "erreicht": "ja"}], "eltern": {"datum": "2026-10-01", "weg": "telefon"}}),
        user=u, db=s)
    k = await F.kopie(pl.id, user=u, db=s)
    z = k.inhalt["ziele"][0]
    assert z["ziel"] == "a" and z["ergebnis"] == "" and z["erreicht"] == ""
    assert k.inhalt["eltern"] == {"datum": "", "weg": ""} and k.id != pl.id


@pytest.mark.asyncio
async def test_beobachtungen_mit_datum_leere_fallen_weg_und_gehoeren_zur_fassung(s):
    u, p = await _konto(s)
    pl = await F.anlegen(F.PlanIn(person_id=p.id, inhalt={"beobachtungen": [
        {"datum": "2026-10-05", "text": "Hat die Aufgabe allein gelöst"}, {"datum": "kaputt", "text": "ohne Datum"},
        {"datum": "2026-10-06", "text": "   "}]}), user=u, db=s)
    d = await F.lesen(pl.id, user=u, db=s)
    assert d.inhalt["beobachtungen"] == [{"datum": "2026-10-05", "text": "Hat die Aufgabe allein gelöst"},
                                         {"datum": "", "text": "ohne Datum"}]
    k = await F.kopie(pl.id, user=u, db=s)
    assert k.inhalt["beobachtungen"] == []
    with pytest.raises(HTTPException):
        await F.anlegen(F.PlanIn(person_id=p.id, inhalt={"beobachtungen": [{"text": "x"}] * (F.MAX_BEOBACHTUNGEN + 1)}), user=u, db=s)


@pytest.mark.asyncio
async def test_einschaetzung_nur_gueltige_stufen(s):
    u, p = await _konto(s)
    pl = await F.anlegen(F.PlanIn(person_id=p.id, inhalt={"lernstand": "Note 3,1", "einschaetzung": {
        "Brüche|kürzen": 0, "Brüche|erweitern": 2, "x": 7, "y": True, "z": "ja"}}), user=u, db=s)
    d = await F.lesen(pl.id, user=u, db=s)
    assert d.inhalt["einschaetzung"] == {"Brüche|kürzen": 0, "Brüche|erweitern": 2}
    assert d.inhalt["lernstand"] == "Note 3,1"


@pytest.mark.asyncio
async def test_pdf_ist_ein_pdf_mit_umlauten_und_fremden_zeichen(s):
    u, p = await _konto(s)
    pl = await F.anlegen(_plan(p, ), user=u, db=s)
    d = await F.lesen(pl.id, user=u, db=s)
    d.inhalt["staerken"] = "Größe ä ö ü ß – „Zitat“ und ć Ж"
    await F.aendern(pl.id, F.PlanIn(art="fach", fach="Mathematik", inhalt=d.inhalt), user=u, db=s)
    antwort = await F.pdf(pl.id, user=u, db=s)
    daten = b"".join([c async for c in antwort.body_iterator])
    assert daten.startswith(b"%PDF") and len(daten) > 1500
    assert "Foerderplan-Anna_Test-Mathematik.pdf" in antwort.headers["content-disposition"]
    v, q = await _konto(s, mail="g@b.de")
    with pytest.raises(HTTPException):
        await F.pdf(pl.id, user=v, db=s)


@pytest.mark.asyncio
async def test_wiedervorlage_und_klassenarbeits_absprachen(s):
    from app.models import KursTag, SchoolClass, Student
    u, p = await _konto(s)
    k = Kurs(owner_id=u.id, name="7a", fach="Mathe")
    s.add(k)
    await s.flush()
    c = SchoolClass(name="7a", owner_id=u.id)
    s.add(c)
    await s.flush()
    s.add(KursTag(kurs_id=k.id, class_id=c.id))
    s.add(Student(card_id=1, name="Anna Test", class_id=c.id, person_id=p.id))
    await s.commit()
    inh = {"arbeit_hinweise": ["bearbeitet die Hälfte der Aufgaben", "  ", 5, "x" * 400]}
    pl = await F.anlegen(F.PlanIn(person_id=p.id, fach="Mathematik", pruefung="2027-01-15", inhalt=inh), user=u, db=s)
    d = await F.lesen(pl.id, user=u, db=s)
    assert d.pruefung == "2027-01-15"
    assert d.inhalt["arbeit_hinweise"][0] == "bearbeitet die Hälfte der Aufgaben"
    assert len(d.inhalt["arbeit_hinweise"]) == 2 and len(d.inhalt["arbeit_hinweise"][1]) == 300, "leere und Nicht-Texte fallen weg, Länge gekappt"
    assert (await F.liste(user=u, db=s))[0].pruefung == "2027-01-15"
    assert (await F.aendern(pl.id, F.PlanIn(fach="Mathematik", pruefung="kein Datum"), user=u, db=s)).pruefung == ""
    h = await F.hinweise(kurs_id=k.id, user=u, db=s)
    assert [x.name for x in h] == ["Anna Test"] and h[0].hinweise[0].startswith("bearbeitet")
    # offene Ziele kommen mit, erreichte nicht, und nur aus der juengsten Fassung
    await F.anlegen(F.PlanIn(person_id=p.id, fach="Mathematik", inhalt={
        "ziele": [{"ziel": "meldet sich 3x je Stunde"}, {"ziel": "alt", "erreicht": "ja"}]}), user=u, db=s)
    h = await F.hinweise(kurs_id=k.id, user=u, db=s)
    assert len(h) == 1 and h[0].ziele == ["meldet sich 3x je Stunde"] and h[0].hinweise == []
    # fremder Kurs: 404
    u2, _ = await _konto(s, mail="g@b.de")
    with pytest.raises(HTTPException) as f:
        await F.hinweise(kurs_id=k.id, user=u2, db=s)
    assert f.value.status_code == 404


@pytest.mark.asyncio
async def test_eigene_bausteine_und_vorlagen(s):
    u, _ = await _konto(s)
    b = await F.vorlage_anlegen(F.VorlageIn(art="baustein", inhalt={"feld": "ziel", "text": " liest täglich "}), user=u, db=s)
    assert b.inhalt == {"feld": "ziel", "text": "liest täglich"}
    v = await F.vorlage_anlegen(F.VorlageIn(art="plan", inhalt={
        "name": "Brüche", "plan_art": "fach", "fach": "Mathematik", "staerken": "Annas Stärke",
        "ziele": [{"bereich": "Brüche", "ziel": "kürzen", "massnahme": "Partner", "ausgangslage": "38 %", "ergebnis": "ok", "erreicht": "ja"}],
    }), user=u, db=s)
    assert v.inhalt["ziele"] == [{"bereich": "Brüche", "ziel": "kürzen", "massnahme": "Partner", "zeitraum": ""}]
    assert "staerken" not in v.inhalt, "Angaben zum Kind gehören nicht in eine Vorlage"
    for schlecht in ({"feld": "unbekannt", "text": "x"}, {"feld": "ziel", "text": " "}):
        with pytest.raises(HTTPException):
            await F.vorlage_anlegen(F.VorlageIn(art="baustein", inhalt=schlecht), user=u, db=s)
    fremd, _ = await _konto(s, mail="g@b.de")
    assert await F.vorlagen(user=fremd, db=s) == []
    with pytest.raises(HTTPException) as f:
        await F.vorlage_loeschen(b.id, user=fremd, db=s)
    assert f.value.status_code == 404
    await F.vorlage_loeschen(b.id, user=u, db=s)
    assert [x.art for x in await F.vorlagen(user=u, db=s)] == ["plan"]


@pytest.mark.asyncio
async def test_massnahmen_uebersicht_je_kurs(s):
    from app.models import KursTag, SchoolClass, Student
    u, p = await _konto(s)
    k = Kurs(owner_id=u.id, name="7a", fach="Mathe")
    c = SchoolClass(name="7a", owner_id=u.id)
    s.add_all([k, c])
    await s.flush()
    s.add(KursTag(kurs_id=k.id, class_id=c.id))
    s.add(Student(card_id=1, name="Anna Test", class_id=c.id, person_id=p.id, massnahmen=[
        {"art": "Zeitzuschlag", "detail": "+25 %", "arbeit": True, "kurs_id": k.id, "nta": 3},
        {"art": "Vorlesen", "detail": "", "arbeit": False, "kurs_id": k.id + 99}]))
    s.add(Student(card_id=2, name="Ben Ohne", class_id=c.id))
    await s.commit()
    await F.anlegen(F.PlanIn(person_id=p.id, fach="Mathematik", inhalt={"ziele": [{"massnahme": "alte Fassung"}]}), user=u, db=s)
    await F.anlegen(F.PlanIn(person_id=p.id, fach="Mathematik", inhalt={
        "ziele": [{"massnahme": "Partner"}, {"massnahme": "fertig", "erreicht": "ja"}],
        "arbeit_hinweise": ["Hälfte der Aufgaben"]}), user=u, db=s)
    zeilen = await F.uebersicht(kurs_id=k.id, user=u, db=s)
    assert [z["name"] for z in zeilen] == ["Anna Test"]
    z = zeilen[0]
    assert [m["art"] for m in z["kurs"]] == ["Zeitzuschlag"] and z["kurs"][0]["nta"]
    assert [x["massnahme"] for x in z["ziele"]] == ["Partner"], "nur jüngste Fassung, Erreichtes fällt weg"
    assert z["hinweise"] == ["Hälfte der Aufgaben"]
    fremd, _ = await _konto(s, mail="g@b.de")
    with pytest.raises(HTTPException):
        await F.uebersicht(kurs_id=k.id, user=fremd, db=s)

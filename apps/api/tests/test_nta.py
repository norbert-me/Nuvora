"""Modul Nachteilsausgleich: Form-Pruefung, Besitz, Verschluesselung, Liste ohne Inhalt."""
from datetime import datetime, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import text

from app.models import Kurs, KursTag, Person, SchoolClass, Student, User, UserModule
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


async def _mit_kursen(s):
    u, p = await _konto(s)
    k1, k2 = Kurs(owner_id=u.id, name="7a", fach="Deutsch"), Kurs(owner_id=u.id, name="7a", fach="Mathe")
    s.add_all([k1, k2])
    await s.flush()
    zeilen = []
    for k in (k1, k2):
        c = SchoolClass(name=f"7a {k.fach}", owner_id=u.id)
        s.add(c)
        await s.flush()
        s.add(KursTag(kurs_id=k.id, class_id=c.id))
        z = Student(card_id=1, name="Ben Test", class_id=c.id, person_id=p.id)
        s.add(z)
        zeilen.append(z)
    await s.commit()
    return u, p, k1, k2, zeilen


@pytest.mark.asyncio
async def test_gewaehrter_nta_markiert_lrs_und_schreibt_massnahmen_je_kurs(s):
    u, p, k1, k2, zeilen = await _mit_kursen(s)
    assert [k["id"] for k in await N.kurse_des_kindes(p.id, user=u, db=s)] == [k1.id, k2.id]
    inh = {"formen": [{"form": "zeitlich", "option": "Verlängerung der Arbeitszeit", "detail": "+25 %"},
                      {"form": "personell", "option": "Vorlesen von Aufgaben"}],
           "rechtschreibung_ausgesetzt": True, "alle_kurse": False, "kurse": [k1.id]}
    v = await N.anlegen(N.VerfahrenIn(person_id=p.id, anlass="lrs", status="beobachtung", inhalt=inh), user=u, db=s)
    await s.refresh(p)
    assert not p.massnahmen and "LRS" not in (p.foerder or []), "vor der Entscheidung wirkt nichts"
    await N.aendern(v.id, N.VerfahrenIn(anlass="lrs", status="gewaehrt", inhalt=inh), user=u, db=s)
    for ziel in [p, *zeilen]:
        await s.refresh(ziel)
        assert "LRS" in ziel.foerder
        arten = sorted((m["art"], m["kurs_id"]) for m in ziel.massnahmen)
        assert arten == sorted([("Zeitzuschlag", k1.id), ("Vorlesen", k1.id), ("Rechtschreibung nicht bewertet", k1.id)]), "nur im gewaehlten Fach"
        assert all(m["arbeit"] and m["nta"] == v.id for m in ziel.massnahmen)
    z = [m for m in p.massnahmen if m["art"] == "Zeitzuschlag"][0]
    assert z["detail"] == "Verlängerung der Arbeitszeit — +25 %"


@pytest.mark.asyncio
async def test_alle_kurse_dupliziert_nicht_fremdes_bleibt_und_ende_nimmt_nur_eigenes_weg(s):
    u, p, k1, k2, zeilen = await _mit_kursen(s)
    p.massnahmen = [{"art": "Zeitzuschlag", "detail": "von Hand", "arbeit": False, "kurs_id": k2.id},
                    {"art": "Hilfsmittel", "detail": "Taschenrechner", "arbeit": True, "kurs_id": k2.id}]
    await s.commit()
    inh = {"formen": [{"form": "zeitlich", "option": "Verlängerung der Arbeitszeit", "detail": "+25 %"}]}
    v = await N.anlegen(N.VerfahrenIn(person_id=p.id, anlass="sprache", status="gewaehrt", inhalt=inh), user=u, db=s)
    await N.aendern(v.id, N.VerfahrenIn(anlass="sprache", status="gewaehrt", inhalt=inh), user=u, db=s)   # zweimal speichern
    await s.refresh(p)
    zeit = [m for m in p.massnahmen if m["art"] == "Zeitzuschlag"]
    assert sorted(m["kurs_id"] for m in zeit) == sorted([k1.id, k2.id, k2.id]), "je Kurs einer vom Verfahren, der handgeschriebene bleibt"
    assert [m["detail"] for m in zeit if not m.get("nta")] == ["von Hand"]
    assert "LRS" not in (p.foerder or []), "LRS nur beim Anlass LRS"
    # ein zweites Verfahren mit demselben Zeitzuschlag verdraengt das erste nicht
    v2 = await N.anlegen(N.VerfahrenIn(person_id=p.id, anlass="adhs", status="gewaehrt", inhalt=inh), user=u, db=s)
    await s.refresh(p)
    assert len([m for m in p.massnahmen if m.get("nta") == v.id]) == 2 and len([m for m in p.massnahmen if m.get("nta") == v2.id]) == 2
    await N.aendern(v.id, N.VerfahrenIn(anlass="sprache", status="beendet", inhalt=inh), user=u, db=s)
    await s.refresh(p)
    assert not [m for m in p.massnahmen if m.get("nta") == v.id], "beendet nimmt die Massnahmen DIESES Verfahrens weg"
    assert len([m for m in p.massnahmen if m.get("nta") == v2.id]) == 2 and any(m["detail"] == "von Hand" for m in p.massnahmen)
    await N.loeschen(v2.id, user=u, db=s)
    await s.refresh(p)
    assert sorted(m["art"] for m in p.massnahmen) == ["Hilfsmittel", "Zeitzuschlag"], "nur Handgepflegtes bleibt"


@pytest.mark.asyncio
async def test_die_marke_ueberlebt_die_kurs_maske(s):
    from app.routers import kurse as KU
    u, p, k1, k2, zeilen = await _mit_kursen(s)
    v = await N.anlegen(N.VerfahrenIn(person_id=p.id, anlass="lrs", status="gewaehrt",
                        inhalt={"formen": [{"form": "zeitlich", "option": "Verlängerung der Arbeitszeit", "detail": "+25 %"}]}), user=u, db=s)
    await s.refresh(p)
    eintraege = [dict(m) for m in p.massnahmen if m["kurs_id"] == k1.id]
    await KU.set_kurs_massnahmen(k1.id, KU.MassnahmenIn(name="Ben Test", massnahmen=eintraege), user=u, db=s)
    for z in zeilen:
        await s.refresh(z)
    assert any(m.get("nta") == v.id for z in zeilen for m in (z.massnahmen or []) if m["kurs_id"] == k1.id), "Marke erhalten"
    await N.aendern(v.id, N.VerfahrenIn(anlass="lrs", status="beendet", inhalt=v and {"formen": []}), user=u, db=s)
    for z in zeilen:
        await s.refresh(z)
        assert not [m for m in (z.massnahmen or []) if m.get("nta") == v.id]


@pytest.mark.asyncio
async def test_form_je_fach_ueberschreibt_die_allgemeine_nur_dort(s):
    u, p, k1, k2, zeilen = await _mit_kursen(s)
    inh = {"formen": [{"form": "zeitlich", "option": "Verlängerung der Arbeitszeit", "detail": "+25 %"},
                      {"form": "zeitlich", "option": "Verlängerung der Arbeitszeit", "detail": "+10 %", "kurs_id": k2.id},
                      {"form": "raeumlich", "option": "Separater Raum", "detail": "", "kurs_id": k2.id}]}
    await N.anlegen(N.VerfahrenIn(person_id=p.id, anlass="lrs", status="gewaehrt", inhalt=inh), user=u, db=s)
    await s.refresh(p)
    je = {}
    for m in p.massnahmen:
        je.setdefault(m["kurs_id"], []).append((m["art"], m["detail"]))
    assert je[k1.id] == [("Zeitzuschlag", "Verlängerung der Arbeitszeit — +25 %")], "Deutsch: allgemein"
    assert sorted(je[k2.id]) == [("Eigener Raum", "Separater Raum"), ("Zeitzuschlag", "Verlängerung der Arbeitszeit — +10 %")], "Mathe: eigene Angabe und nur dort der Raum"


@pytest.mark.asyncio
async def test_abgelaufene_geltung_beendet_das_verfahren_beim_lesen(s):
    u, p, k1, k2, zeilen = await _mit_kursen(s)
    inh = {"formen": [{"form": "zeitlich", "option": "Verlängerung der Arbeitszeit", "detail": "+25 %"}]}
    v = await N.anlegen(N.VerfahrenIn(person_id=p.id, anlass="lrs", status="gewaehrt", bis="2020-07-31", inhalt=inh), user=u, db=s)
    await s.refresh(p)
    assert p.massnahmen, "beim Gewaehren steht sie da"
    liste = await N.liste(user=u, db=s)
    assert liste[0].status == "beendet"
    await s.refresh(p)
    assert not p.massnahmen, "abgelaufen: die Massnahmen gehen von selbst"
    v2 = await N.anlegen(N.VerfahrenIn(person_id=p.id, anlass="lrs", status="gewaehrt", bis="2999-07-31", inhalt=inh), user=u, db=s)
    assert [x.status for x in await N.liste(user=u, db=s) if x.id == v2.id] == ["gewaehrt"]


@pytest.mark.asyncio
async def test_pdf_mitteilung_ist_ein_pdf_und_nur_fuer_den_eigenen(s):
    u, p, k1, k2, zeilen = await _mit_kursen(s)
    inh = {"formen": [{"form": "zeitlich", "option": "Verlängerung der Arbeitszeit", "detail": "+25 %"},
                      {"form": "raeumlich", "option": "Separater Raum", "kurs_id": k2.id}],
           "rechtschreibung_ausgesetzt": True, "alle_kurse": False, "kurse": [k2.id],
           "konferenz": {"datum": "2026-11-20"}, "entscheidung": {"datum": "2026-11-25"}, "foerderunterricht": True}
    v = await N.anlegen(N.VerfahrenIn(person_id=p.id, anlass="lrs", status="gewaehrt", von="2026-12-01", bis="2027-07-31", pruefung="2027-01-25", inhalt=inh), user=u, db=s)
    antwort = await N.pdf(v.id, user=u, db=s)
    daten = b"".join([c async for c in antwort.body_iterator])
    assert daten.startswith(b"%PDF") and len(daten) > 1500
    assert "Nachteilsausgleich-Ben_Test.pdf" in antwort.headers["content-disposition"]
    fremd, _ = await _konto(s, mail="x@b.de")
    with pytest.raises(HTTPException):
        await N.pdf(v.id, user=fremd, db=s)

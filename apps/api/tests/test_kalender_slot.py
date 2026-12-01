"""Modul Kalender: der Stundenplan-Slot merkt sich den GEWÄHLTEN Kurs (kurs_id),
nicht nur die Fach-Klasse. Eine Klasse kann in mehreren Kursen liegen — ohne
kurs_id riete die Anzeige den falschen Kurs (Bug: Kurs „mathe 7.5" gewählt,
Plan zeigt Klassenname „7.5 LZ").
"""
import pytest

from app.models import User, SchoolClass, Kurs, KursTag, UserModule
from app.routers import kalender as KAL


def test_expand_rrule_common_cases():
    """Wiederkehrende externe Termine (RRULE) werden im Fenster expandiert:
    WEEKLY/BYDAY mit UNTIL + EXDATE, DAILY/INTERVAL/COUNT, MONTHLY/COUNT."""
    from datetime import date
    from app.routers.kalender import _expand_rrule
    ws, we = date(2026, 5, 1), date(2026, 9, 1)
    wk = _expand_rrule(date(2026, 6, 1), "FREQ=WEEKLY;BYDAY=MO,WE;UNTIL=20260701T000000Z", {"20260610"}, ws, we)
    assert len(wk) == 9 and wk[0] == date(2026, 6, 1) and wk[-1] == date(2026, 7, 1)
    assert date(2026, 6, 10) not in wk           # EXDATE ausgenommen
    dl = _expand_rrule(date(2026, 6, 1), "FREQ=DAILY;INTERVAL=3;COUNT=4", None, ws, we)
    assert [x.day for x in dl] == [1, 4, 7, 10]
    mo = _expand_rrule(date(2026, 6, 15), "FREQ=MONTHLY;COUNT=3", None, ws, we)
    assert [x.month for x in mo] == [6, 7, 8]


@pytest.mark.asyncio
async def test_slot_behaelt_kurs(s):
    u = User(email="a@b.de", password_hash="x", name="L"); s.add(u); await s.flush()
    cls = SchoolClass(name="7.5 LZ", owner_id=u.id); s.add(cls); await s.flush()
    kurs = Kurs(owner_id=u.id, name="mathe 7.5"); s.add(kurs); await s.flush()
    s.add(KursTag(kurs_id=kurs.id, class_id=cls.id)); await s.commit()

    body = KAL.SlotIn(weekday=0, period=1, class_id=cls.id, kurs_id=kurs.id)
    out = await KAL.upsert_slot(body, user=u, db=s)
    assert out.class_id == cls.id and out.kurs_id == kurs.id

    tt = await KAL.get_timetable(user=u, db=s)
    slot = tt["slots"][0]
    assert slot.kurs_id == kurs.id   # Anzeige kann so „mathe 7.5" auflösen

    # Fremder Kurs wird abgewiesen (Owner-Check).
    v = User(email="v@b.de", password_hash="x", name="V"); s.add(v); await s.flush()
    fremd = Kurs(owner_id=v.id, name="fremd"); s.add(fremd); await s.commit()
    with pytest.raises(Exception):
        await KAL.upsert_slot(KAL.SlotIn(weekday=1, period=1, class_id=cls.id, kurs_id=fremd.id), user=u, db=s)


@pytest.mark.asyncio
async def test_slot_edit_versioned_from_today(s):
    """Stundenplan-Änderung wirkt ab HEUTE: die alte Version wird bis gestern
    eingefroren, eine neue ab heute angelegt — vergangene Tage bleiben unverändert.
    Löschen entfernt ab heute, behält aber die Vergangenheit."""
    from datetime import date, timedelta
    from app.models import TimetableSlot
    from sqlalchemy import select
    u = User(email="tt@d.de", password_hash="x", name="L"); s.add(u); await s.flush()
    c1 = SchoolClass(name="7a", owner_id=u.id); c2 = SchoolClass(name="7b", owner_id=u.id)
    s.add_all([c1, c2]); await s.commit()
    today = date.today()

    # Neue Stunde: gilt ab heute.
    out = await KAL.upsert_slot(KAL.SlotIn(weekday=0, period=1, class_id=c1.id), user=u, db=s)
    assert out.valid_from == today and out.valid_to is None

    # Für einen früheren Zustand tun, als hätte die Stunde schon länger gegolten.
    out.valid_from = today - timedelta(days=30); await s.commit()

    # Ändern (andere Klasse): alte Version endet gestern, neue ab heute.
    await KAL.upsert_slot(KAL.SlotIn(weekday=0, period=1, class_id=c2.id), user=u, db=s)
    rows = (await s.execute(select(TimetableSlot).where(TimetableSlot.owner_id == u.id).order_by(TimetableSlot.id))).scalars().all()
    assert len(rows) == 2
    alt = next(r for r in rows if r.class_id == c1.id)
    neu = next(r for r in rows if r.class_id == c2.id)
    assert alt.valid_to == today - timedelta(days=1)   # Vergangenheit eingefroren
    assert neu.valid_from == today and neu.valid_to is None

    # Materialisierung: gestern noch c1, heute c2.
    assert KAL._slot_active_on(alt, today - timedelta(days=1)) and not KAL._slot_active_on(alt, today)
    assert KAL._slot_active_on(neu, today) and not KAL._slot_active_on(neu, today - timedelta(days=1))

    # Löschen der heute begonnenen Version: sie hatte keine Vergangenheit -> ganz
    # weg; die eingefrorene alte Version (c1) bleibt für frühere Tage erhalten.
    await KAL.delete_slot(neu.id, user=u, db=s)
    rows = (await s.execute(select(TimetableSlot).where(TimetableSlot.owner_id == u.id))).scalars().all()
    assert len(rows) == 1 and rows[0].class_id == c1.id
    assert await s.get(TimetableSlot, neu.id) is None

    # Eine Version MIT Vergangenheit wird beim Löschen nur bis gestern begrenzt.
    alt2 = await s.get(TimetableSlot, alt.id)
    alt2.valid_to = None; await s.commit()   # tun, als wäre sie wieder aktiv
    await KAL.delete_slot(alt2.id, user=u, db=s)
    alt3 = await s.get(TimetableSlot, alt.id)
    assert alt3 is not None and alt3.valid_to == today - timedelta(days=1)


@pytest.mark.asyncio
async def test_ics_freie_uhrzeit(s):
    """Eintrag mit freier Uhrzeit wird als getakteter VEVENT exportiert
    (DTSTART/DTEND mit Zeit), nicht als Ganztags-Termin."""
    from datetime import datetime, timezone
    from app.models import CalendarEntry
    u = User(email="c@d.de", password_hash="x", name="L", calendar_token="tok123"); s.add(u); await s.flush()
    # Der Feed verstummt mit dem Modul (Regel „ausgeteilte Zugaenge"),
    # also muss es fuer den Abruf laufen.
    s.add(UserModule(user_id=u.id, module_key="kalender"))
    # 12:00-verankertes Datum (wie das Frontend jetzt sendet).
    s.add(CalendarEntry(owner_id=u.id, date=datetime(2025, 9, 3, 10, 0, tzinfo=timezone.utc),
                        title="Konferenz", start_time="07:55", end_time="12:40"))
    await s.commit()
    resp = await KAL.ics_feed("tok123", db=s)
    body = resp.body.decode() if hasattr(resp.body, "decode") else resp.body
    assert "DTSTART:20250903T075500" in body
    assert "DTEND:20250903T124000" in body
    assert "SUMMARY:Konferenz" in body


@pytest.mark.asyncio
async def test_external_calendars_and_hide(s, monkeypatch):
    """Mehrere externe Kalender speichern (webcal→https, Hex-Farbe validiert),
    Altbestand migriert, und einzelne Ereignisse aus-/wieder einblenden."""
    # Fehlende Namen holt der Server aus dem Kalender — im Test ohne Netz.
    def _kein_netz(url):
        raise OSError("kein Netz im Test")
    monkeypatch.setattr(KAL, "_fetch_ics", _kein_netz)
    u = User(email="x@y.de", password_hash="p", name="L"); s.add(u); await s.flush()
    # Altbestand (Einzel-URL) wird als erster Kalender migriert.
    u.external_ics_url = "https://old.example.com/f.ics"; u.external_ics_color = "#123456"; await s.commit()
    got = await KAL.get_external(user=u)
    assert got["calendars"] == [{"url": "https://old.example.com/f.ics", "color": "#123456", "name": "",
                                 "export": False}]

    # Zwei Kalender setzen: webcal→https, ungültige Farbe wird geleert.
    body = KAL.ExtCalsIn(calendars=[
        KAL.ExtCalIn(url="webcal://a.example.com/x.ics", color="#ff8800", name="A"),
        KAL.ExtCalIn(url="https://b.example.com/y.ics", color="rot"),
        KAL.ExtCalIn(url="  ", color=""),  # leer -> raus
    ])
    out = await KAL.set_external(body, user=u, db=s)
    assert [c["url"] for c in out["calendars"]] == ["https://a.example.com/x.ics", "https://b.example.com/y.ics"]
    assert out["calendars"][0]["color"] == "#ff8800" and out["calendars"][1]["color"] == ""
    assert u.external_ics_url == "https://a.example.com/x.ics"  # Altfeld mitgezogen
    assert out["calendars"][1]["name"] == "b.example.com", "ohne Namen und ohne Netz: der Rechnername"

    # Ungültige URL -> Fehler.
    with pytest.raises(Exception):
        await KAL.set_external(KAL.ExtCalsIn(calendars=[KAL.ExtCalIn(url="ftp://nope")]), user=u, db=s)

    # Ereignis aus-/wieder einblenden.
    await KAL.hide_external_event(KAL.ExtHideIn(key="uid-1|2026-09-18"), user=u, db=s)
    await KAL.hide_external_event(KAL.ExtHideIn(key="uid-1|2026-09-18"), user=u, db=s)  # idempotent
    assert (await KAL.get_external(user=u))["hidden"] == ["uid-1|2026-09-18"]
    await KAL.unhide_external_event(KAL.ExtHideIn(key="uid-1|2026-09-18"), user=u, db=s)
    assert (await KAL.get_external(user=u))["hidden"] == []


@pytest.mark.asyncio
async def test_slot_cancellation(s):
    """Stundenausfall: anlegen (idempotent), listen, löschen."""
    from datetime import datetime, timezone
    u = User(email="sc@d.de", password_hash="x", name="L"); s.add(u); await s.commit()
    d = datetime(2026, 9, 3, 12, 0, tzinfo=timezone.utc)
    await KAL.add_slot_cancellation(KAL.SlotCancelIn(date=d, period=2), user=u, db=s)
    await KAL.add_slot_cancellation(KAL.SlotCancelIn(date=d, period=2), user=u, db=s)  # idempotent
    lst = await KAL.list_slot_cancellations(user=u, db=s)
    assert len(lst) == 1 and lst[0]["period"] == 2
    await KAL.del_slot_cancellation(KAL.SlotCancelIn(date=d, period=2), user=u, db=s)
    assert await KAL.list_slot_cancellations(user=u, db=s) == []


@pytest.mark.asyncio
async def test_release_deck_via_kurs(s):
    """Kalender-Auto-Freischaltung: ein Stapel am KURS wird auch dann freigeschaltet,
    wenn der Eintrag eine ANDERE Fach-Klasse desselben Kurses hat (Bug: nur exakt
    dieselbe class_id matchte, Kurs-Decks blieben unverbunden)."""
    from datetime import datetime, timezone
    from app.models import Kurs, KursTag, Topic, CardDeck, CalendarEntry, UserModule
    u = User(email="k@d.de", password_hash="x", name="L"); s.add(u); await s.flush()
    s.add(UserModule(user_id=u.id, module_key="karten"))  # Auto-Freischaltung nur bei aktivem Modul
    a = SchoolClass(name="7a", owner_id=u.id); b = SchoolClass(name="7b", owner_id=u.id); s.add(a); s.add(b); await s.flush()
    kurs = Kurs(owner_id=u.id, name="Mathe"); s.add(kurs); await s.flush()
    s.add(KursTag(kurs_id=kurs.id, class_id=a.id)); s.add(KursTag(kurs_id=kurs.id, class_id=b.id))
    topic = Topic(name="Brüche", owner_id=u.id); s.add(topic); await s.flush()
    # Deck hängt an Klasse 7a + Kurs Mathe, Thema Brüche, noch Entwurf.
    deck = CardDeck(owner_id=u.id, class_id=a.id, kurs_id=kurs.id, topic_id=topic.id, name="D", released_at=None); s.add(deck)
    # Eintrag hat die ANDERE Fach-Klasse 7b (gleicher Kurs) + gleiches Thema.
    e = CalendarEntry(owner_id=u.id, date=datetime(2026, 9, 3, 12, tzinfo=timezone.utc), class_id=b.id, topic_id=topic.id)
    s.add(e); await s.commit()

    await KAL._release_matching_decks(s, u, e)
    await s.refresh(deck); await s.refresh(e)
    assert deck.released_at is not None       # über den Kurs verbunden + freigeschaltet
    assert e.karten_deck_id == deck.id        # automatisch am Eintrag verknüpft


@pytest.mark.asyncio
async def test_deck_created_after_entry_schedules(s):
    """Wird das Deck NACH dem Kalender-Eintrag angelegt, plant die Deck-Seite die
    Freischaltung auf den Eintragstag und verlinkt den Eintrag (Gegenstück zur
    Kalender-Seite). Freigeschaltet wird ab TAGESBEGINN, nicht zur Uhrzeit des
    Eintrags — sonst sieht die erste Stunde den Stapel noch nicht."""
    from datetime import datetime, timezone
    from app.models import Topic, CalendarEntry, UserModule
    from app.routers import karten as KR
    u = User(email="d@e.de", password_hash="x", name="L"); s.add(u); await s.flush()
    s.add(UserModule(user_id=u.id, module_key="karten"))
    s.add(UserModule(user_id=u.id, module_key="kalender"))
    a = SchoolClass(name="7a", owner_id=u.id); s.add(a); await s.flush()
    topic = Topic(name="Winkel", owner_id=u.id); s.add(topic); await s.flush()
    e = CalendarEntry(owner_id=u.id, date=datetime(2026, 9, 14, 7, tzinfo=timezone.utc), class_id=a.id, topic_id=topic.id)
    s.add(e); await s.commit()

    # create_deck antwortet mit dem Schema (DeckOut) — der Stapel selbst kommt
    # dafuer frisch aus der Datenbank.
    from app.models import CardDeck as _CD
    aus = await KR.create_deck(a.id, KR.DeckIn(name="D", topic_id=topic.id), kurs_id=None, user=u, db=s)
    deck = await s.get(_CD, aus.id)
    await s.refresh(deck); await s.refresh(e)
    # ab Beginn des Termintags (SQLite gibt den Zeitstempel ohne Zeitzone zurueck)
    assert deck.released_at.replace(tzinfo=None) == datetime(2026, 9, 14)
    assert e.karten_deck_id == deck.id         # Eintrag verlinkt


@pytest.mark.asyncio
async def test_exam_crud_and_overview(s):
    """Klassenarbeit anlegen/listen/löschen; Übersicht zählt Stundenplan-Stunden
    bis zum Termin (>=1 bei passendem Slot)."""
    from datetime import datetime, timezone, timedelta
    from app.models import UserModule, TimetableSlot
    from app.routers import kalender as K
    u = User(email="ex@d.de", password_hash="x", name="L"); s.add(u); await s.flush()
    s.add(UserModule(user_id=u.id, module_key="kalender"))
    a = SchoolClass(name="7a", owner_id=u.id); s.add(a); await s.commit()
    d = datetime.now(timezone.utc) + timedelta(days=20)
    ex = await K.create_exam(K.ExamIn(date=d, title="Vokabeltest", class_id=a.id), user=u, db=s)
    assert len(await K.list_exams(user=u, db=s)) == 1
    # Automatisch erzeugter ganztägiger Kalendereintrag.
    from app.models import CalendarEntry
    assert ex.entry_id is not None
    entry = await s.get(CalendarEntry, ex.entry_id)
    assert entry is not None and entry.period is None and "Klassenarbeit" in entry.title
    # Stunde am Wochentag des Termins -> in 20 Tagen mehrfach, mind. eine vor dem Termin.
    s.add(TimetableSlot(owner_id=u.id, weekday=d.weekday(), period=1, class_id=a.id)); await s.commit()
    ov = await K.exam_overview(user=u, db=s)
    assert len(ov) == 1 and isinstance(ov[0]["stunden"], int) and ov[0]["stunden"] >= 1
    await K.delete_exam(ex.id, user=u, db=s)
    assert await K.list_exams(user=u, db=s) == []
    assert await s.get(CalendarEntry, ex.entry_id) is None  # Eintrag mitgelöscht


@pytest.mark.asyncio
async def test_exam_auto_creates_work_when_module_active(s):
    """Bei aktivem Modul „Klassenarbeit" entsteht zum Termin automatisch eine leere
    Auswertung; ohne das Modul nicht. Eine leere wird beim Löschen mitgenommen,
    eine befüllte bleibt (Live-Daten)."""
    from datetime import datetime, timezone, timedelta
    from app.models import UserModule, WorkAnalysis
    from app.routers import kalender as K
    u = User(email="w@d.de", password_hash="x", name="L"); s.add(u); await s.flush()
    s.add(UserModule(user_id=u.id, module_key="kalender"))
    a = SchoolClass(name="7a", owner_id=u.id); s.add(a); await s.commit()
    d = datetime.now(timezone.utc) + timedelta(days=10)

    # Modul NICHT aktiv -> keine Auswertung.
    ex1 = await K.create_exam(K.ExamIn(date=d, title="Ohne", class_id=a.id), user=u, db=s)
    assert ex1.work_id is None

    # Modul aktiv -> Auswertung automatisch, leer, gleicher Name.
    s.add(UserModule(user_id=u.id, module_key="auswertung")); await s.commit()
    ex2 = await K.create_exam(K.ExamIn(date=d, title="Bruchrechnung", class_id=a.id), user=u, db=s)
    assert ex2.work_id is not None
    w = await s.get(WorkAnalysis, ex2.work_id)
    assert w is not None and w.name == "Bruchrechnung" and (w.tasks or []) == []

    # Leere Auswertung wird beim Löschen des Termins mitgenommen.
    await K.delete_exam(ex2.id, user=u, db=s)
    assert await s.get(WorkAnalysis, w.id) is None

    # Befüllte Auswertung bleibt.
    ex3 = await K.create_exam(K.ExamIn(date=d, title="Terme", class_id=a.id), user=u, db=s)
    w3 = await s.get(WorkAnalysis, ex3.work_id)
    w3.tasks = [{"id": "t1", "label": "x", "topic_id": None}]; await s.commit()
    await K.delete_exam(ex3.id, user=u, db=s)
    assert await s.get(WorkAnalysis, w3.id) is not None


@pytest.mark.asyncio
async def test_exam_edit_syncs_and_recreates_work(s):
    """Edit des Termins: der leere Auto-Datensatz zieht Kurs mit; zeigt work_id ins
    Leere (Auswertung geloescht), wird beim Speichern neu angelegt."""
    from datetime import datetime, timezone, timedelta
    from app.models import UserModule, WorkAnalysis, Kurs
    from app.routers import kalender as K
    u = User(email="s2@d.de", password_hash="x", name="L"); s.add(u); await s.flush()
    s.add_all([UserModule(user_id=u.id, module_key="kalender"), UserModule(user_id=u.id, module_key="auswertung")])
    a = SchoolClass(name="7.5 LZ", owner_id=u.id); s.add(a); await s.flush()
    k1 = Kurs(name="7.5 LZ", owner_id=u.id); k2 = Kurs(name="7.5", owner_id=u.id)
    s.add_all([k1, k2]); await s.commit()
    d = datetime.now(timezone.utc) + timedelta(days=10)

    # Anlegen mit falschem Kurs, dann per Edit auf den richtigen umtragen.
    ex = await K.create_exam(K.ExamIn(date=d, title="A", class_id=a.id, kurs_id=k1.id), user=u, db=s)
    w = await s.get(WorkAnalysis, ex.work_id)
    assert w.kurs_id == k1.id
    await K.update_exam(ex.id, K.ExamIn(date=d, title="A", class_id=a.id, kurs_id=k2.id), user=u, db=s)
    w = await s.get(WorkAnalysis, ex.work_id)
    assert w.kurs_id == k2.id  # leerer Auto-Datensatz zog den Kurs mit

    # Auswertung löschen (Verknüpfung ins Leere), dann Edit -> neue Auswertung.
    old = ex.work_id
    await s.delete(w); await s.commit()
    ex = await s.get(K.ExamDate, ex.id); ex.work_id = old  # verwaiste Verknüpfung simulieren
    await s.commit()
    r = await K.update_exam(ex.id, K.ExamIn(date=d, title="A", class_id=a.id, kurs_id=k2.id), user=u, db=s)
    assert r.work_id is not None
    nw = await s.get(WorkAnalysis, r.work_id)
    assert nw is not None and nw.kurs_id == k2.id and (nw.tasks or []) == []  # frisch angelegt


@pytest.mark.asyncio
async def test_exam_overview_calendar_overrides(s):
    """Stundenzählung folgt dem Kalender: ein konkreter Eintrag ERSETZT den
    wiederkehrenden Slot dieser Stunde. Wird der Kurs im Eintrag geändert, zählt
    die Stunde nicht mehr für den alten Kurs (kein Doppel-/Fehlzählen). Zusätzlich
    hinzugefügte Stunden zählen mit."""
    from datetime import datetime, timezone, timedelta
    from app.models import UserModule, TimetableSlot, CalendarEntry
    from app.routers import kalender as K
    u = User(email="ov@d.de", password_hash="x", name="L"); s.add(u); await s.flush()
    s.add(UserModule(user_id=u.id, module_key="kalender"))
    a = SchoolClass(name="7a", owner_id=u.id); s.add(a); await s.flush()
    kA = Kurs(name="Mathe 7a", owner_id=u.id)
    kB = Kurs(name="Physik 7a", owner_id=u.id)
    s.add_all([kA, kB]); await s.commit()

    # Termin für Kurs A an einem Montag, gut in der Zukunft.
    # Mittags: um 23:36 UTC ist in Berlin schon der naechste Tag (schul_datum) — der
    # Eintrag lag dann auf Dienstag und ersetzte den Montags-Slot nicht (CI rot nachts).
    base = (datetime.now(timezone.utc) + timedelta(days=30)).replace(hour=12, minute=0, second=0, microsecond=0)
    while base.weekday() != 0:  # nächster Montag
        base += timedelta(days=1)
    exd = base + timedelta(days=14)  # KA zwei Wochen später, ebenfalls Montag
    ex = await K.create_exam(K.ExamIn(date=exd, title="Arbeit", class_id=a.id, kurs_id=kA.id), user=u, db=s)

    # Wiederkehrender Montags-Slot Stunde 1 für Kurs A -> zwei Montage vor der KA.
    s.add(TimetableSlot(owner_id=u.id, weekday=0, period=1, class_id=a.id, kurs_id=kA.id)); await s.commit()
    base_cnt = (await K.exam_overview(user=u, db=s))[0]["stunden"]
    assert base_cnt >= 2  # mehrere Montage bis zur KA

    # Ersten (base-)Montag umwidmen: Eintrag Stunde 1 = Kurs B. Kalender zeigt dort
    # B, also darf Kurs A diese Stunde NICHT mehr zählen -> genau eine weniger.
    s.add(CalendarEntry(owner_id=u.id, date=base, period=1, class_id=a.id, kurs_id=kB.id, title="Physik")); await s.commit()
    assert (await K.exam_overview(user=u, db=s))[0]["stunden"] == base_cnt - 1

    # Zusätzliche Stunde für Kurs A am Dienstag drauf (nicht im Raster) zählt mit.
    s.add(CalendarEntry(owner_id=u.id, date=base + timedelta(days=1), period=3, class_id=a.id, kurs_id=kA.id, title="Extra")); await s.commit()
    assert (await K.exam_overview(user=u, db=s))[0]["stunden"] == base_cnt
    await K.delete_exam(ex.id, user=u, db=s)


@pytest.mark.asyncio
async def test_stundenplan_gilt_je_halbjahr(s):
    """Ein Stundenplan gehört zu einem Halbjahr — das ist der Takt, in dem
    Schulen ihn neu machen. Ohne Zeitraum am Slot schriebe das zweite Halbjahr
    den Plan des ersten um, und die vergangenen Wochen sähen rückwirkend
    anders aus."""
    from datetime import date as _date
    u = User(email="hj@b.de", password_hash="x", name="L",
             hj1_start=_date(2026, 8, 10), hj2_start=_date(2027, 2, 1),
             jahr_ende=_date(2027, 7, 10))
    s.add(u); await s.flush()
    a = SchoolClass(name="7a", owner_id=u.id); b = SchoolClass(name="7b", owner_id=u.id)
    s.add_all([a, b]); await s.commit()

    erst = await KAL.upsert_slot(KAL.SlotIn(weekday=0, period=1, class_id=a.id, term="1"), user=u, db=s)
    assert str(erst.valid_from) == "2026-08-10" and str(erst.valid_to) == "2027-01-31"

    zweit = await KAL.upsert_slot(KAL.SlotIn(weekday=0, period=1, class_id=b.id, term="2"), user=u, db=s)
    assert zweit.id != erst.id
    assert str(zweit.valid_from) == "2027-02-01" and str(zweit.valid_to) == "2027-07-10"

    # Der Plan des ersten Halbjahrs bleibt, wie er war.
    tt = await KAL.get_timetable(user=u, db=s)
    erste = [x for x in tt["slots"] if KAL._slot_active_on(x, _date(2026, 9, 1))]
    zweite = [x for x in tt["slots"] if KAL._slot_active_on(x, _date(2027, 3, 1))]
    assert [x.class_id for x in erste] == [a.id]
    assert [x.class_id for x in zweite] == [b.id]


@pytest.mark.asyncio
async def test_nullte_stunde_hat_eigene_zeit(s):
    """Die 0. Stunde ist der Vorspann vor der ersten — mit eigener Uhrzeit.

    Sie darf die Liste der Stunden 1..n NICHT verschieben: sonst haette jede
    schon gespeicherte Stundennummer nachtraeglich eine andere Zeit.
    """
    from app.caldav import stundenzeit
    u = User(email="null@b.de", password_hash="x", name="L"); s.add(u); await s.commit()

    tt = await KAL.set_times(KAL.TimesIn(
        times=[{"start": "08:00", "end": "08:45"}, {"start": "08:50", "end": "09:35"}],
        zero={"start": "07:10", "end": "07:55"}), user=u, db=s)
    assert tt["zero"] == {"start": "07:10", "end": "07:55"}
    assert tt["times"][0]["start"] == "08:00"

    # Eine Stunde als 0. anlegen geht jetzt (vorher: period >= 1).
    out = await KAL.upsert_slot(KAL.SlotIn(weekday=0, period=0, title="Frueh"), user=u, db=s)
    assert out.period == 0

    times = [{"start": "08:00", "end": "08:45"}]
    assert stundenzeit(times, {"start": "07:10", "end": "07:55"}, 0) == ("07:10", "07:55")
    assert stundenzeit(times, None, 0) == ("", "")       # keine 0. Stunde eingerichtet
    assert stundenzeit(times, None, 1) == ("08:00", "08:45")

    # Abschalten heisst: die Zeit ist weg, die uebrigen bleiben.
    tt = await KAL.set_times(KAL.TimesIn(times=times, zero=None), user=u, db=s)
    assert tt["zero"] is None and tt["times"] == times


@pytest.mark.asyncio
async def test_stunde_in_der_pause(s):
    """Ein Kurs kann in der Pause liegen (AG, Aufsicht): Nummer PAUSE_BASIS + n
    heisst „nach der n. Stunde", die Zeit ist die der Pause, und sortiert wird
    sie zwischen n und n + 1."""
    from app.caldav import PAUSE_BASIS, ist_pause, stunden_rang, stundenzeit
    times = [{"start": "08:00", "end": "08:45"}, {"start": "09:05", "end": "09:50"}]
    assert stundenzeit(times, None, PAUSE_BASIS + 1) == ("08:45", "09:05")
    assert stundenzeit(times, {"start": "07:10", "end": "07:55"}, PAUSE_BASIS) == ("07:55", "08:00")
    assert ist_pause(PAUSE_BASIS + 2) and not ist_pause(2)
    assert sorted([2, PAUSE_BASIS + 1, 1], key=stunden_rang) == [1, PAUSE_BASIS + 1, 2]

    u = User(email="pause@b.de", password_hash="x", name="L"); s.add(u); await s.commit()
    out = await KAL.upsert_slot(KAL.SlotIn(weekday=1, period=PAUSE_BASIS + 1, title="AG"), user=u, db=s)
    assert out.period == PAUSE_BASIS + 1
    with pytest.raises(Exception):
        KAL.SlotIn(weekday=1, period=50, title="x")


def test_stundenzeit_bleibt_billig_bei_riesigen_nummern():
    """Eine beliebige Nummer darf nichts kosten: die Pause rechnete sich frueher
    rekursiv, und period=5000 legte die API minutenlang lahm."""
    import time
    from app.caldav import stunde_gueltig, stundenzeit
    t0 = time.perf_counter()
    for p in (5000, 10**9, 199, -3):
        stundenzeit([{"start": "08:00", "end": "08:45"}], None, p)
    assert time.perf_counter() - t0 < 0.1
    assert not stunde_gueltig(5000) and not stunde_gueltig(17) and stunde_gueltig(116)
    with pytest.raises(Exception):
        KAL.ExamIn(date="2026-09-01T08:00:00", period=5000)


@pytest.mark.asyncio
async def test_klassenarbeit_ersetzt_die_stunde(s):
    """Eine Arbeit in der 1. Stunde lässt den Unterricht dieser Stunde entfallen —
    und holt ihn zurück, sobald die Arbeit gelöscht oder das Häkchen entfernt
    wird. „Entfällt" bleibt dabei ein SlotCancellation: eine Bauform, nicht zwei."""
    from datetime import datetime

    from sqlalchemy import select

    from app.models import SlotCancellation
    from app.routers import kalender as kal

    u = User(email="ka@d.de", password_hash="x", name="L"); s.add(u); await s.flush()
    c = SchoolClass(name="7c", owner_id=u.id); s.add(c); await s.commit()
    tag = datetime(2026, 9, 10, 8, 0)
    e = await kal.create_exam(kal.ExamIn(date=tag, title="Nr. 1", class_id=c.id, period=1),
                              user=u, db=s)
    aus = (await s.execute(select(SlotCancellation))).scalars().all()
    assert len(aus) == 1 and aus[0].period == 1

    # Häkchen weg: die Stunde findet wieder statt.
    await kal.update_exam(e.id, kal.ExamIn(date=tag, title="Nr. 1", class_id=c.id, period=1,
                                           ersetzt_stunde=False), user=u, db=s)
    assert (await s.execute(select(SlotCancellation))).scalars().all() == []

    # Wieder an, dann löschen: nichts bleibt liegen.
    await kal.update_exam(e.id, kal.ExamIn(date=tag, title="Nr. 1", class_id=c.id, period=1,
                                           ersetzt_stunde=True), user=u, db=s)
    assert len((await s.execute(select(SlotCancellation))).scalars().all()) == 1
    await kal.delete_exam(e.id, user=u, db=s)
    assert (await s.execute(select(SlotCancellation))).scalars().all() == []


@pytest.mark.asyncio
async def test_spaetere_version_im_halbjahr_wird_ueberschrieben(s):
    """Liegt im Halbjahr schon eine Fassung, die erst NACH seinem Anfang
    beginnt (angelegt, bevor das Schuljahr gepflegt war: „ab heute"), muss
    ein neuer Stand sie treffen. Vorher suchte die Abfrage nur eine Fassung,
    die schon am Halbjahresanfang galt, fand keine und legte eine zweite
    daneben — die alte ohne Kurs blieb sichtbar (Untis-Import: „Kurs
    angegeben, Stunde hat keinen")."""
    from datetime import date as _date
    from app.models import TimetableSlot
    u = User(email="spaet@b.de", password_hash="x", name="L",
             hj1_start=_date(2026, 8, 10), hj2_start=_date(2027, 2, 1),
             jahr_ende=_date(2027, 7, 10))
    s.add(u); await s.flush()
    k = Kurs(name="Mathe 7.5", owner_id=u.id); s.add(k); await s.flush()
    alt = TimetableSlot(owner_id=u.id, weekday=0, period=2, title="M 7.5",
                        valid_from=_date(2026, 9, 20), valid_to=None)
    s.add(alt); await s.commit()

    neu = await KAL.upsert_slot(KAL.SlotIn(weekday=0, period=2, kurs_id=k.id, title="M 7.5", term="1"), user=u, db=s)
    tt = await KAL.get_timetable(user=u, db=s)
    for tag in (_date(2026, 8, 17), _date(2026, 9, 28)):
        an = [x for x in tt["slots"] if x.weekday == 0 and x.period == 2 and KAL._slot_active_on(x, tag)]
        assert [x.kurs_id for x in an] == [k.id], tag
    assert str(neu.valid_from) == "2026-08-10"

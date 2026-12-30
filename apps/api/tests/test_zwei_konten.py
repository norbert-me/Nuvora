"""Konto B ueber ALLE Routen gegen die IDs von Konto A.

Bisher pruefte das `test_tenant_isolation.py` / `test_fremde_ids.py`
stichprobenartig. Die gefaehrliche Luecke ist aber die Route, die morgen jemand
hinzufuegt. Deshalb baut dieser Test zwei vollstaendige Welten (dieselbe wie in
`test_keine_lecks.py`) und feuert als B jede gemountete Route ab — mit A-IDs in
Pfad, Query und Rumpf. Fuenf Dinge muessen halten:

  1. Fremde ID im Pfad: 403 oder 404.
  2. B sieht nichts von A (Markierung „ZZ-Leck").
  3. Keine Zeile von A ist danach veraendert oder weg.
  4. Keine Zeile haengt an beiden Konten (die ID aus dem Rumpf wurde ungeprueft
     in eine eigene Zeile geschrieben — der Umweg um die Mandantentrennung).
  5. Keine neue Zeile von B enthaelt Inhalte von A (Kopieren ueber fremde ID).

Rumpf und Query entstehen aus dem OpenAPI-Schema: jedes Feld, das auf `_id` /
`_ids` endet, bekommt die passende ID von A.
"""
import json
import re

import pytest
import pytest_asyncio
from fastapi import Depends
from sqlalchemy import event, select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

import test_keine_lecks as L
from app.database import get_db
from app.main import _global_hits, app
from app.models import Base, Material, User, UserModule
from app.routers.auth import _buckets, _hash_pw, get_current_user
from app.routers.modules import REGISTRY

# Routen, die nur das eigene Konto betreffen oder es zerstoeren — B wuerde sich
# mitten im Lauf selbst abschaffen.
AUSGELASSEN = (
    "/api/auth/", "/api/admin/", "/api/selftest", "/api/trash/empty",
    "/api/wiederherstellung", "/api/me/delete",
    # CalDAV: Basic-Auth mit Geraete-Passwort, geprueft in test_caldav.py.
    "/api/caldav/",
)

# Fremde ID im Pfad, aber eine andere Antwort als 403/404 ist richtig. Je mit Grund.
ANDERE_ANTWORT: dict[tuple[str, str], str] = {
    ("DELETE", "/api/codedetektiv/puzzles/{client_id}"):
        "client_id gilt je Konto: B loescht nur unter eigenem Namen (hier nichts), 204 wie beim zweiten Klick. "
        "Dass A's Raetsel stehen bleibt, prueft der Vorher/Nachher-Vergleich.",
}


async def _neu(methode, pfad, body=None, query=""):
    r = await L._ruf(methode, pfad, body, query)
    assert r.status < 300, f"Aufbau {methode} {pfad}: {r.status} {r.body[:200]!r}"
    return r.json() if r.body else {}


async def _mehr_anlegen(ids: dict):
    """Die Datensaetze, fuer die `test_keine_lecks` keine ID braucht (keine GET-Route) —
    ohne sie wuerden ihre PUT/DELETE-Routen nie angefragt."""
    ids["laa_id"] = (await _neu("POST", "/api/abb", {"name": "ZZ-Leck LAA"}))["id"]
    ids["gutachten_id"] = (await _neu("POST", "/api/gutachten", {"name": "ZZ-Leck Gutachten"}))["id"]
    ids["vorlage_id"] = (await _neu("POST", "/api/foerderplan/vorlagen", {"art": "plan", "inhalt": {"name": "ZZ-Leck", "staerken": "ZZ-Leck"}}))["id"]
    ids["ausleihe_id"] = (await _neu("POST", "/api/ausleihe/items", {"name": "ZZ-Leck Zirkel"}))["id"]
    ids["loan_id"] = (await _neu("POST", "/api/ausleihe/loans", {"item_id": ids["ausleihe_id"], "borrower": "ZZ-Leck"}))["id"]
    ids["orga_id"] = (await _neu("POST", f"/api/orga/{ids['class_id']}", {"title": "ZZ-Leck Zettel", "name": "ZZ-Leck Zettel"}))["id"]
    ids["zugang_id"] = (await _neu("POST", "/api/caldav-zugaenge", {"name": "ZZ-Leck Telefon"}))["id"]
    ids["client_id"] = f"zz-{ids['user_id']}"
    await _neu("PUT", "/api/codedetektiv/puzzles", {"client_id": ids["client_id"], "title": "ZZ-Leck", "payload": {}})
    ids["break_id"] = (await _neu("POST", "/api/kalender/breaks", {"start_date": "2026-03-02", "end_date": "2026-03-06", "label": "ZZ-Leck"}))["id"]
    ids["cal_id"] = (await _neu("POST", "/api/kalender/entries", {"date": "2026-01-15", "title": "ZZ-Leck Stunde", "class_id": ids["class_id"]}))["id"]
    ids["exam_id"] = (await _neu("POST", "/api/kalender/klassenarbeiten", {"date": "2026-01-20", "title": "ZZ-Leck KA", "class_id": ids["class_id"]}))["id"]
    ids["slot_id"] = (await _neu("PUT", "/api/kalender/timetable/slot", {"weekday": 0, "period": 1, "class_id": ids["class_id"]}))["id"]
    ids["note_id"] = (await _neu("POST", "/api/notizblock", {"title": "ZZ-Leck", "content": "ZZ-Leck"}))["id"]
    ids["todo_id"] = (await _neu("POST", "/api/todo", {"text": "ZZ-Leck"}))["id"]
    ids["stunde_id"] = (await _neu("POST", f"/api/reihen/{ids['reihe_id']}/stunden", {"titel": "ZZ-Leck"}))["id"]
    sections = await _neu("GET", f"/api/noten/classes/{ids['class_id']}/sections")
    ids["section_id"] = sections[0]["id"]
    ids["noten_entry_id"] = (await _neu("POST", "/api/noten/entries", {
        "category_id": ids["category_id"], "student_id": ids["student_id"], "kind": "grade", "value": 3.0}))["id"]
    weg = await _neu("POST", "/api/classes", {"name": "ZZ-Leck Papierkorb", "students": []})
    await _neu("DELETE", f"/api/classes/{weg['id']}")
    ids["kind"], ids["obj_id"] = "class", weg["id"]


# Pfadparameter, deren Name je nach Route etwas anderes meint.
MEHRDEUTIG = (
    ("/api/ausleihe/items/", "item_id", "ausleihe_id"),
    ("/api/orga/item/", "item_id", "orga_id"),
    ("/api/kalender/entries/", "entry_id", "cal_id"),
    ("/api/noten/entries/", "entry_id", "noten_entry_id"),
)


def _fuellen(pfad: str, ids: dict):
    for praefix, name, quelle in MEHRDEUTIG:
        if pfad.startswith(praefix):
            ids = {**ids, name: ids[quelle]}
    return L._pfad_fuellen(pfad, ids)


def _routen():
    def lauf(traeger, tiefe=0):
        if tiefe > 5:
            return
        for r in getattr(traeger, "routes", []):
            if getattr(r, "path", "").startswith("/api/") and hasattr(r, "dependant"):
                yield r
            inner = getattr(r, "original_router", None) or getattr(r, "router", None)
            if inner is not None and inner is not traeger:
                yield from lauf(inner, tiefe + 1)

    return list(lauf(app))


def _angemeldet(route) -> bool:
    def namen(d):
        for x in d.dependencies:
            yield getattr(x.call, "__qualname__", "")
            yield from namen(x)

    return any("get_current_user" in n for n in namen(route.dependant))


PASSWORT = "ein-langes-testpasswort"

# Feldname -> Schluessel in der Testwelt, wo er abweicht.
ALIAS = {
    "set_id": "set_id", "question_set_id": "set_id", "aus_kurs_id": "kurs_id", "klasse_id": "class_id",
    "parent_id": "folder_id", "from_class_id": "class_id", "ladder": "ladder_id", "kurs": "kurs_id",
    "partner_id": "work_id", "foerder_id": "work_id", "source_id": "deck_id", "target_id": "class_id",
}


def _wert(name: str, schema: dict, ids: dict, komponenten: dict, tiefe=0):
    """Ein gueltiger Wert zum Schema; ID-Felder bekommen die ID der fremden Welt."""
    if "$ref" in schema:
        schema = komponenten[schema["$ref"].rsplit("/", 1)[-1]]
    for k in ("anyOf", "oneOf", "allOf"):
        if k in schema:
            erste = [s for s in schema[k] if s.get("type") != "null"]
            return _wert(name, erste[0], ids, komponenten, tiefe) if erste else None
    if name.endswith("_id") or name in ALIAS:
        return ids.get(ALIAS.get(name, name), ids.get("class_id"))
    if "enum" in schema:
        return schema["enum"][0]
    typ = schema.get("type")
    if typ == "array":
        if name.endswith("_ids") or name in ("ids", "order"):
            return [ids.get(ALIAS.get(name[:-1], name[:-1]), ids.get("student_id"))]
        return [_wert(name, schema.get("items", {}), ids, komponenten, tiefe + 1)] if tiefe < 3 else []
    if typ == "object" or "properties" in schema:
        if "properties" not in schema:
            return {}
        return {n: _wert(n, s, ids, komponenten, tiefe + 1) for n, s in schema["properties"].items()} if tiefe < 3 else {}
    if typ == "integer":
        return 1
    if typ == "number":
        return 1.0
    if typ == "boolean":
        return False
    if schema.get("format") == "date" or name in ("date", "datum", "von", "bis", "ab"):
        return "2026-01-15"
    if schema.get("format") == "date-time":
        return "2026-01-15T10:00:00"
    if "color" in name or "farbe" in name:
        return "#2563eb"
    return "B-Probe"


def _anfrage(route, methode: str, ids: dict, spec: dict):
    """(Query, Rumpf) zur Route, ID-Felder mit `ids` gefuellt."""
    op = spec["paths"].get(route.path, {}).get(methode.lower(), {})
    komponenten = spec.get("components", {}).get("schemas", {})
    query = []
    # Quelle != Ziel, sonst 400 vor der Besitzpruefung.
    if route.path.endswith("/zusammenfuehren") and methode == "GET":
        return "quellen=999999", None
    for p in op.get("parameters", []):
        if p["in"] == "query":
            v = _wert(p["name"], p.get("schema", {}), ids, komponenten)
            for x in (v if isinstance(v, list) else [v]):
                if x is not None:
                    query.append(f"{p['name']}={x}")
    rumpf = None
    inhalt = op.get("requestBody", {}).get("content", {}).get("application/json")
    if inhalt:
        rumpf = _wert("", inhalt["schema"], ids, komponenten)
        if rumpf == {} or rumpf is None:
            # Freie dict-Ruempfe (Gutachten & Co.): die ueblichen ID-Felder mitschicken.
            rumpf = {k: ids.get(k) for k in ("class_id", "student_id", "kurs_id", "topic_id", "person_id")}
    # Wo das Schema zu wenig sagt und die Anfrage sonst vor der Besitzpruefung an 422 scheitert.
    if isinstance(rumpf, dict):
        _gueltig(rumpf, ids)
    if route.path.endswith("/question-layout"):
        rumpf = [{"question_id": ids["question_id"], "choices": {}}]
    if route.path.endswith("/noten/classes/{class_id}/import"):
        rumpf = {"type": "nuvora_noten", "sections": [], "entries": [], "overrides": []}
    return "&".join(query), rumpf


def _gueltig(rumpf: dict, ids: dict):
    for k, v in list(rumpf.items()):
        if k not in rumpf:
            continue
        if k == "niveau":
            rumpf[k] = "E"
        elif k == "question_type":
            rumpf[k] = "mc"
        elif k == "correct_answer":
            rumpf[k] = "A"
        elif k in ("foerder", "massnahmen"):
            rumpf[k] = []
        elif k in ("image_url", "choice_images", "image_layout", "start_time", "end_time", "rrule", "end_date"):
            rumpf.pop(k)
        elif k == "num_choices":
            rumpf[k] = 4
        elif k == "choices":
            rumpf[k] = {"A": "a", "B": "b", "C": "c", "D": "d"}
        elif k == "password":
            rumpf[k] = PASSWORT
        elif k == "quellen":
            rumpf[k] = [999999]
        elif k == "students" and isinstance(v, list):
            rumpf[k] = [{"card_id": 1, "name": "B-Probe"}]
        elif isinstance(v, dict):
            _gueltig(v, ids)


def _datei(op: dict):
    """Name des Datei-Feldes, wenn die Route eine Datei erwartet."""
    inhalt = op.get("requestBody", {}).get("content", {}).get("multipart/form-data")
    return "file" if inhalt else None


async def _hochladen(methode: str, pfad: str, query: str, feld: str):
    grenze = "zzgrenze"
    rumpf = (f"--{grenze}\r\nContent-Disposition: form-data; name=\"{feld}\"; filename=\"b.png\"\r\n"
             "Content-Type: image/png\r\n\r\n").encode() + b"\x89PNG\r\n\x1a\n" + f"\r\n--{grenze}--\r\n".encode()
    scope = {"type": "http", "asgi": {"version": "3.0"}, "http_version": "1.1", "method": methode, "scheme": "http",
             "path": pfad, "raw_path": pfad.encode(), "query_string": query.encode(), "root_path": "",
             "client": ("127.0.0.1", 1), "server": ("testserver", 80),
             "headers": [(b"host", b"testserver"), (b"content-length", str(len(rumpf)).encode()),
                         (b"content-type", f"multipart/form-data; boundary={grenze}".encode())]}
    aus = {"status": 500, "body": b""}

    async def receive():
        return {"type": "http.request", "body": rumpf, "more_body": False}

    async def send(m):
        if m["type"] == "http.response.start":
            aus["status"] = m["status"]
        elif m["type"] == "http.response.body":
            aus["body"] += m.get("body", b"")

    await app(scope, receive, send)
    return L.Antwort(aus["status"], aus["body"], {})


@pytest_asyncio.fixture
async def zwei(tmp_path, monkeypatch):
    engine = create_async_engine(f"sqlite+aiosqlite:///{tmp_path / 'zwei.db'}")

    @event.listens_for(engine.sync_engine, "connect")
    def _fk_on(c, _):
        c.execute("PRAGMA foreign_keys=ON")

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    Sitzung = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)
    _buckets.clear()
    _global_hits.clear()

    konten = {}
    async with Sitzung() as s:
        for wer in ("a", "b"):
            u = User(email=f"{wer}@test.de", password_hash=_hash_pw(PASSWORT), name=wer, email_verified=True)
            s.add(u)
            await s.commit()
            for m in REGISTRY:
                s.add(UserModule(user_id=u.id, module_key=m.key))
            await s.commit()
            konten[wer] = u.id
    wer_ist = {"id": konten["a"]}

    async def _db():
        async with Sitzung() as s:
            yield s

    async def _user(db: AsyncSession = Depends(get_db)):
        return await db.get(User, wer_ist["id"])

    app.dependency_overrides[get_db] = _db
    app.dependency_overrides[get_current_user] = _user
    try:
        a = await L._daten_anlegen(Sitzung, konten["a"])
        await _mehr_anlegen(a)
        # B bekommt dieselbe Welt unter anderem Namen — sonst liesse sich nicht
        # sagen, wessen Daten eine Antwort zeigt.
        wer_ist["id"] = konten["b"]
        original = L._ruf

        async def _als_b(method, pfad, body=None, query=""):
            if body is not None:
                body = json.loads(json.dumps(body).replace("ZZ-Leck", "ZZ-Bee"))
            return await original(method, pfad, body, query)

        monkeypatch.setattr(L, "_ruf", _als_b)
        _buckets.clear()
        b = await L._daten_anlegen(Sitzung, konten["b"])
        await _mehr_anlegen(b)
        monkeypatch.setattr(L, "_ruf", original)
        async with Sitzung() as s:   # am Router vorbei angelegt, daher hier umbenannt
            (await s.get(Material, b["material_id"])).filename = "ZZ-Bee.png"
            await s.commit()
        yield {"a": a, "b": b, "konten": konten, "Sitzung": Sitzung}
    finally:
        app.dependency_overrides.clear()
        await engine.dispose()


async def _abzug(Sitzung) -> dict:
    """{(Tabelle, Primaerschluessel): Zeile} der ganzen Datenbank."""
    alles = {}
    async with Sitzung() as s:
        for t in Base.metadata.sorted_tables:
            for z in (await s.execute(select(t))).mappings():
                pk = tuple(z[c.name] for c in t.primary_key.columns)
                alles[(t.name, pk)] = dict(z)
    return alles


def _besitzer(abzug: dict) -> dict:
    """Zu jeder Zeile die Konten, an denen sie haengt: eigener owner_id/user_id
    und alles, worauf ihre Fremdschluessel zeigen."""
    besitzer = {k: set() for k in abzug}
    for (tabelle, pk), z in abzug.items():
        if tabelle == "users":
            besitzer[(tabelle, pk)] = {pk[0]}
        for spalte in ("owner_id", "user_id"):
            if z.get(spalte):
                besitzer[(tabelle, pk)].add(z[spalte])
    for _ in range(8):  # tiefste Kette im Schema ist kuerzer
        for (tabelle, pk), z in abzug.items():
            for fk in Base.metadata.tables[tabelle].foreign_keys:
                ziel = (fk.column.table.name, (z.get(fk.parent.name),))
                if ziel in besitzer and ziel[0] != "users":
                    besitzer[(tabelle, pk)] |= besitzer[ziel]
    return besitzer


# Der Marktplatz ist die eine Stelle, an der ein Konto mit fremden Eintraegen
# verknuepft sein darf (Bewertungen, Meldungen, Uebernahmen).
OEFFENTLICH = ("marketplace_",)


@pytest.mark.asyncio
async def test_konto_b_kommt_an_nichts_von_konto_a(zwei):
    a, b, konten, Sitzung = zwei["a"], zwei["b"], zwei["konten"], zwei["Sitzung"]
    A, B = konten["a"], konten["b"]
    vorher = await _abzug(Sitzung)
    besitz_vorher = _besitzer(vorher)
    spec = app.openapi()

    aufrufe = []
    for route in _routen():
        if route.path.startswith(AUSGELASSEN) or not _angemeldet(route):
            continue
        # Marktplatz: oeffentlich ist er absichtlich (Uebernahmen kopieren fremde Inhalte).
        # Veroeffentlichen darf man aber nur Eigenes — das laeuft mit.
        if route.path.startswith("/api/marketplace") and not route.path.startswith("/api/marketplace/publish"):
            continue
        for methode in sorted(route.methods - {"HEAD", "OPTIONS"}):
            aufrufe.append((methode, route))
    # Loeschen zuletzt: ein Treffer soll die anderen Proben nicht mit leerer Welt taeuschen.
    aufrufe.sort(key=lambda x: (x[0] == "DELETE", x[1].path.count("{") == 0, x[1].path))

    befunde, proben, ohne_id = [], 0, set()
    for methode, route in aufrufe:
        hat_id = "{" in route.path
        # (Pfad-IDs, Rumpf-IDs): fremd im Pfad; und eigener Pfad mit fremden IDs im Rumpf.
        varianten = [(a, a)]
        if hat_id and methode != "DELETE":
            varianten.append((b, a))
        for pfad_ids, rumpf_ids in varianten:
            ziel = _fuellen(route.path, pfad_ids)
            if ziel is None:
                ohne_id.add(route.path)
                continue
            query, rumpf = _anfrage(route, methode, rumpf_ids, spec)
            _buckets.clear()
            _global_hits.clear()
            feld = _datei(spec["paths"].get(route.path, {}).get(methode.lower(), {}))
            try:
                r = await (_hochladen(methode, ziel, query, feld) if feld else L._ruf(methode, ziel, rumpf, query))
            except Exception as e:  # ein 500er kommt hier als Ausnahme an
                befunde.append(f"ABSTURZ {methode} {route.path}: {type(e).__name__}: {str(e)[:120]}")
                continue
            proben += 1
            # Nur wenn der Pfad wirklich eine ID von A traegt, die nicht auch B gehoert.
            fremd_im_pfad = hat_id and pfad_ids is a and ziel != _fuellen(route.path, b)
            if fremd_im_pfad and r.status not in (403, 404) and (methode, route.path) not in ANDERE_ANTWORT:
                befunde.append(f"STATUS {methode} {ziel} -> {r.status} {r.body[:100]!r}")
            if "ZZ-Leck" in L._lesbar(r):
                befunde.append(f"LECK {methode} {ziel}?{query} -> {r.status}")

    nachher = await _abzug(Sitzung)
    for k, z in vorher.items():
        if besitz_vorher[k] == {A} and nachher.get(k) != z:
            was = "geloescht" if k not in nachher else sorted(n for n in z if z[n] != nachher[k][n])
            befunde.append(f"VERAENDERT {k[0]}{k[1]}: {was}")
    besitz_nachher = _besitzer(nachher)
    for k, z in nachher.items():
        if k not in vorher and B in besitz_nachher[k] and "ZZ-Leck" in repr(z):
            befunde.append(f"KOPIERT {k[0]}{k[1]}: {repr(z)[:150]}")
    for k, wer in besitz_nachher.items():
        if {A, B} <= wer and not k[0].startswith(OEFFENTLICH):
            befunde.append(f"VERKNUEPFT {k[0]}{k[1]}: {({n: v for n, v in nachher[k].items() if n.endswith('_id')})}")

    # /modules/{key}: der Schluessel meint ein Modul, keinen Datensatz eines Kontos.
    offen = sorted(p for p in ohne_id - L.OHNE_TEST_ID if not p.startswith("/api/modules/"))
    assert not offen, f"Ohne Test-ID, also nie angefragt: {offen}"
    assert proben > 300, f"Nur {proben} Proben — der Rundlauf greift nicht mehr."
    assert not befunde, f"{len(befunde)} Befunde:\n" + "\n".join(befunde)

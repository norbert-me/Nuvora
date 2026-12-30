"""Die Umwandlung fremder Dateien bleibt vom Rest getrennt."""
import threading
from http.server import ThreadingHTTPServer
from pathlib import Path

import pytest
import yaml

from app import wandler

COMPOSE = Path(__file__).parents[3] / "docker-compose.yml"


@pytest.fixture
def dienst(monkeypatch):
    server = ThreadingHTTPServer(("127.0.0.1", 0), wandler.Dienst)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    monkeypatch.setenv(wandler.ENV, f"http://127.0.0.1:{server.server_port}")
    yield
    server.shutdown()


def test_aufruf_und_dienst_verstehen_sich(dienst, monkeypatch):
    monkeypatch.setattr(wandler, "nach_pdf_hier", lambda daten, name: b"PDF " + daten + Path(name).suffix.encode())
    monkeypatch.setattr(wandler, "verkleinern_hier", lambda pdf: pdf[:3])
    assert wandler.erreichbar()
    assert wandler.nach_pdf(b"abc", "Arbeit 7b.DOCX") == b"PDF abc.DOCX"
    assert wandler.verkleinern(b"123456") == b"123"


def test_fehler_kommt_mit_status_an(dienst, monkeypatch):
    def kaputt(daten, name):
        raise wandler.WandlerFehler(504, "zu lange")
    monkeypatch.setattr(wandler, "nach_pdf_hier", kaputt)
    with pytest.raises(wandler.WandlerFehler) as fehler:
        wandler.nach_pdf(b"x", "a.docx")
    assert (fehler.value.status, fehler.value.text) == (504, "zu lange")


def test_ohne_dienst_kein_rueckfall_in_den_eigenen_prozess(monkeypatch):
    monkeypatch.setenv(wandler.ENV, "http://127.0.0.1:1")
    monkeypatch.setattr(wandler, "nach_pdf_hier", lambda *a: pytest.fail("lief im API-Prozess"))
    monkeypatch.setattr(wandler, "verkleinern_hier", lambda *a: pytest.fail("lief im API-Prozess"))
    with pytest.raises(wandler.WandlerFehler):
        wandler.nach_pdf(b"x", "a.docx")
    assert wandler.verkleinern(b"pdf") == b"pdf"


def test_wandler_container_hat_weder_geheimnisse_noch_daten():
    plan = yaml.safe_load(COMPOSE.read_text())
    dienst = plan["services"]["wandler"]
    assert not {"environment", "env_file", "volumes", "ports"} & set(dienst)
    assert dienst["networks"] == ["wandler"] and plan["networks"]["wandler"]["internal"] is True
    assert dienst["read_only"] is True and dienst["cap_drop"] == ["ALL"]
    assert "wandler" not in plan["services"]["db"].get("networks", [])

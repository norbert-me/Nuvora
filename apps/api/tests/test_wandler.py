"""Die Umwandlung fremder Dateien bleibt vom Rest getrennt."""
import tempfile
import threading
from pathlib import Path

import pytest
import yaml

from app import wandler

COMPOSE = Path(__file__).parents[3] / "docker-compose.yml"


@pytest.fixture
def dienst(monkeypatch):
    with tempfile.TemporaryDirectory(dir="/tmp") as ordner:   # Socket-Pfade sind laengenbegrenzt
        server = wandler.server(ordner + "/w.sock")
        threading.Thread(target=server.serve_forever, daemon=True).start()
        monkeypatch.setenv(wandler.ENV, server.server_address)
        yield
        server.shutdown()
        server.server_close()


def test_aufruf_und_dienst_verstehen_sich(dienst, monkeypatch):
    monkeypatch.setattr(wandler, "nach_pdf_hier", lambda daten, name: b"%PDF-" + daten + Path(name).suffix.encode())
    monkeypatch.setattr(wandler, "verkleinern_hier", lambda pdf: pdf[:8])
    assert wandler.erreichbar()
    assert wandler.nach_pdf(b"abc", "Arbeit 7b.DOCX") == b"%PDF-abc.DOCX"
    assert wandler.verkleinern(b"%PDF-123456") == b"%PDF-123"


def test_fehler_kommt_mit_status_an(dienst, monkeypatch):
    def kaputt(daten, name):
        raise wandler.WandlerFehler(504, "zu lange")
    monkeypatch.setattr(wandler, "nach_pdf_hier", kaputt)
    with pytest.raises(wandler.WandlerFehler) as fehler:
        wandler.nach_pdf(b"x", "a.docx")
    assert (fehler.value.status, fehler.value.text) == (504, "zu lange")


def test_ohne_dienst_kein_rueckfall_in_den_eigenen_prozess(monkeypatch):
    monkeypatch.setenv(wandler.ENV, "/nirgends/w.sock")
    monkeypatch.setattr(wandler, "nach_pdf_hier", lambda *a: pytest.fail("lief im API-Prozess"))
    monkeypatch.setattr(wandler, "verkleinern_hier", lambda *a: pytest.fail("lief im API-Prozess"))
    with pytest.raises(wandler.WandlerFehler):
        wandler.nach_pdf(b"x", "a.docx")
    assert wandler.verkleinern(b"pdf") == b"pdf"


def test_antwort_die_kein_pdf_ist_wird_verworfen(dienst, monkeypatch):
    monkeypatch.setattr(wandler, "nach_pdf_hier", lambda *a: b"<script>")
    with pytest.raises(wandler.WandlerFehler):
        wandler.nach_pdf(b"x", "a.docx")


def test_aufraeumen_toetet_nur_im_container(monkeypatch):
    monkeypatch.setattr(wandler.os, "kill", lambda *a: pytest.fail("kill(-1) ausserhalb des Containers"))
    wandler.aufraeumen("/tmp/w.sock")


def test_wandler_container_hat_weder_netz_noch_geheimnisse_noch_daten():
    plan = yaml.safe_load(COMPOSE.read_text())
    dienst = plan["services"]["wandler"]
    assert not {"environment", "env_file", "ports", "networks"} & set(dienst)
    assert dienst["network_mode"] == "none"
    assert dienst["volumes"] == ["wandler-socket:/app/socket"]
    assert dienst["read_only"] is True and dienst["cap_drop"] == ["ALL"]
    assert plan["networks"]["default"]["driver_opts"]["com.docker.network.bridge.name"] == "nuvora0"

"""Fremde Dateien wandeln — im Betrieb in einem eigenen, abgeschotteten Container.

LibreOffice und Ghostscript oeffnen, was irgendwer hochlaedt. Im API-Container
laegen dabei Datenschluessel, Sicherungen, Uploads und die Datenbank in
Reichweite. Der Dienst `wandler` (docker-compose.yml) bekommt nichts davon:
keine Umgebung mit Geheimnissen, keine Daten, nur lesbares Dateisystem und GAR
KEIN Netz. API und Wandler reden ueber einen Unix-Socket in einem Volume, das
sonst nichts enthaelt. Er wandelt eine Datei nach der anderen; danach beendet er
alle uebrigen Prozesse und leert die beschreibbaren Ordner, damit eine
boesartige Datei nichts fuer die naechste hinterlassen kann.

Ist `NUVORA_WANDLER` gesetzt, geht jede Umwandlung dorthin — und faellt NICHT
auf den API-Container zurueck, wenn der Dienst fehlt. Ohne die Variable
(Tests, lokale Installation) laeuft die Umwandlung im eigenen Prozess.

Diese Datei importiert nichts aus `app`: der Wandler startet sie allein
(`python -I app/wandler.py`), ohne Datenbank und ohne Schluessel.
"""
import contextlib
import ctypes
import http.client
import os
import shutil
import signal
import socket
import socketserver
import subprocess
import sys
import tempfile
from http.server import BaseHTTPRequestHandler
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

ENV = "NUVORA_WANDLER"
SOCKET = "/app/socket/wandler.sock"
SCHREIBBAR = ("/tmp", "/dev/shm")
MAX_BYTES = 100 * 1024 * 1024
# Die Endung wird Teil eines Dateinamens: nur aus dieser Liste, nie aus der Anfrage.
ENDUNGEN = (".docx", ".doc", ".xlsx", ".xls", ".pptx", ".ppt", ".odt", ".ods", ".odp", ".rtf")


class WandlerFehler(Exception):
    def __init__(self, status: int, text: str):
        super().__init__(text)
        self.status, self.text = status, text


def _umgebung(tmp: str) -> dict:
    # Keine geerbte Umgebung: sonst saehe ein Makro in einer hochgeladenen Datei
    # alles, was der Prozess kennt.
    return {"PATH": os.environ.get("PATH", "/usr/bin:/bin"), "HOME": tmp, "LANG": "C.UTF-8"}


def verkleinern_hier(pdf: bytes) -> bytes:
    """Leichtere PDF-Fassung (Ghostscript). Bei jedem Fehler bleibt das Original."""
    gs = shutil.which("gs")
    if not gs:
        return pdf
    with tempfile.TemporaryDirectory() as tmp:
        quelle = Path(tmp) / "gross.pdf"
        ziel = Path(tmp) / "klein.pdf"
        quelle.write_bytes(pdf)
        try:
            subprocess.run(
                [gs, "-sDEVICE=pdfwrite", "-dCompatibilityLevel=1.5", "-dPDFSETTINGS=/ebook",
                 "-dNOPAUSE", "-dBATCH", "-dQUIET", "-dSAFER",
                 f"-sOutputFile={ziel}", str(quelle)],
                check=True, timeout=60, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                env=_umgebung(tmp),
            )
        except Exception:
            return pdf
        if not ziel.exists():
            return pdf
        klein = ziel.read_bytes()
        # Nur nehmen, wenn es wirklich kleiner ist — bei reinen Textdateien
        # kommt manchmal eine groessere Datei heraus.
        return klein if 0 < len(klein) < len(pdf) else pdf


def nach_pdf_hier(daten: bytes, dateiname: str) -> bytes:
    """Office-Datei nach PDF (LibreOffice, im Tempordner).

    Eigenes Profilverzeichnis je Aufruf: zwei gleichzeitige Umwandlungen mit
    demselben Profil blockieren einander, der zweite haengt bis zum Timeout.
    """
    soffice = shutil.which("soffice") or shutil.which("libreoffice")
    if not soffice:
        raise WandlerFehler(501, "Umwandlung nicht verfügbar: LibreOffice fehlt im Server-Image.")

    gefragt = Path(dateiname or "datei").suffix.lower()
    endung = next((e for e in ENDUNGEN if e == gefragt), ".docx")
    with tempfile.TemporaryDirectory() as tmp:
        quelle = Path(tmp) / f"eingabe{endung}"
        quelle.write_bytes(daten)
        profil = Path(tmp) / "profil"
        try:
            subprocess.run(
                [soffice, "--headless", "--norestore", "--nolockcheck", "--nodefault",
                 f"-env:UserInstallation=file://{profil}",
                 "--convert-to", "pdf", "--outdir", tmp, str(quelle)],
                check=True, timeout=90, stdout=subprocess.PIPE, stderr=subprocess.PIPE,
                env=_umgebung(tmp),
            )
        except subprocess.TimeoutExpired:
            raise WandlerFehler(504, "Die Umwandlung hat zu lange gedauert.")
        except subprocess.CalledProcessError as e:
            raise WandlerFehler(500, f"Die Datei liess sich nicht umwandeln: {(e.stderr or b'')[:200].decode(errors='replace')}")
        ziel = Path(tmp) / "eingabe.pdf"
        if not ziel.exists():
            raise WandlerFehler(500, "Die Umwandlung hat kein PDF erzeugt.")
        return ziel.read_bytes()


# ── Aufrufer (API) ───────────────────────────────────────────────────────────
def adresse() -> str:
    """Pfad zum Socket des Wandlers; leer = im eigenen Prozess wandeln."""
    return os.environ.get(ENV, "").strip()


class _Leitung(http.client.HTTPConnection):
    def __init__(self, pfad: str, frist: int):
        super().__init__("wandler", timeout=frist)
        self.pfad = pfad

    def connect(self):
        self.sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
        self.sock.settimeout(self.timeout)
        self.sock.connect(self.pfad)


def _rufe(pfad: str, daten: bytes = None, frist: int = 300) -> bytes:
    leitung = _Leitung(adresse(), frist)
    try:
        leitung.request("POST" if daten is not None else "GET", pfad, body=daten)
        antwort = leitung.getresponse()
        rumpf = antwort.read(MAX_BYTES + 1)
    except (OSError, http.client.HTTPException):
        raise WandlerFehler(503, "Umwandlung gerade nicht erreichbar.")
    finally:
        leitung.close()
    # Der Wandler gilt als nicht vertrauenswuerdig: nur erwartete Antworten.
    if len(rumpf) > MAX_BYTES:
        raise WandlerFehler(502, "Antwort der Umwandlung zu gross.")
    if antwort.status != 200:
        status = antwort.status if antwort.status in (413, 500, 501, 504) else 500
        raise WandlerFehler(status, rumpf[:400].decode(errors="replace"))
    return rumpf


def erreichbar() -> bool:
    try:
        return bool(adresse()) and _rufe("/health", frist=5) == b"ok"
    except WandlerFehler:
        return False


def _nur_pdf(rumpf: bytes) -> bytes:
    if not rumpf.startswith(b"%PDF-"):
        raise WandlerFehler(500, "Die Umwandlung hat kein PDF erzeugt.")
    return rumpf


def nach_pdf(daten: bytes, dateiname: str) -> bytes:
    if not adresse():
        return nach_pdf_hier(daten, dateiname)
    return _nur_pdf(_rufe("/pdf?name=" + quote(Path(dateiname or "").suffix), daten))


def verkleinern(pdf: bytes) -> bytes:
    if not adresse():
        return verkleinern_hier(pdf)
    try:
        return _nur_pdf(_rufe("/klein", pdf))
    except WandlerFehler:
        return pdf   # eine langsamere Vorschau ist besser als gar keine


# ── Dienst (Wandler-Container) ───────────────────────────────────────────────
def aufraeumen(socket_pfad: str) -> None:
    """Nichts von einer Datei darf die naechste erleben.

    Nur im Container (Prozess 1): `kill(-1)` trifft ALLE uebrigen Prozesse.
    """
    if os.getpid() != 1:
        return
    with contextlib.suppress(ProcessLookupError):   # es laeuft nichts mehr
        os.kill(-1, signal.SIGKILL)
    with contextlib.suppress(ChildProcessError):    # alle Kinder eingesammelt
        while os.waitpid(-1, 0):
            continue
    try:
        for ordner in (*SCHREIBBAR, os.path.dirname(socket_pfad)):
            for eintrag in os.scandir(ordner):
                if eintrag.path == socket_pfad:
                    continue
                if eintrag.is_dir(follow_symlinks=False):
                    shutil.rmtree(eintrag.path)
                else:
                    os.unlink(eintrag.path)
    except OSError:
        os._exit(1)   # Neustart leert das tmpfs


class Dienst(BaseHTTPRequestHandler):
    timeout = 60

    def _antworte(self, status: int, rumpf: bytes):
        self.send_response(status)
        self.send_header("Content-Length", str(len(rumpf)))
        self.end_headers()
        self.wfile.write(rumpf)

    def do_GET(self):
        self._antworte(200 if self.path == "/health" else 404, b"ok" if self.path == "/health" else b"")

    def do_POST(self):
        ziel = urlsplit(self.path)
        laenge = int(self.headers.get("Content-Length") or 0)
        if not 0 < laenge <= MAX_BYTES:
            self._antworte(413, "Datei zu gross.".encode())
            return
        daten = self.rfile.read(laenge)
        status, rumpf = 404, b""
        try:
            if ziel.path == "/pdf":
                status, rumpf = 200, nach_pdf_hier(daten, "datei" + (parse_qs(ziel.query).get("name") or [""])[0])
            elif ziel.path == "/klein":
                status, rumpf = 200, verkleinern_hier(daten)
        except WandlerFehler as e:
            status, rumpf = e.status, e.text.encode()
        aufraeumen(self.server.server_address)
        self._antworte(status, rumpf)

    def log_message(self, *args):
        pass   # keine Zugriffszeilen


def server(socket_pfad: str) -> socketserver.UnixStreamServer:
    """Bewusst ohne Threads: eine Datei nach der anderen."""
    if os.path.exists(socket_pfad):
        os.unlink(socket_pfad)
    return socketserver.UnixStreamServer(socket_pfad, Dienst)


if __name__ == "__main__":
    if sys.argv[1:] == ["--pruefen"]:   # Healthcheck im Container
        os.environ[ENV] = SOCKET
        sys.exit(0 if erreichbar() else 1)
    # Kinder sollen den Dienst weder auslesen noch veraendern koennen.
    ctypes.CDLL(None).prctl(4, 0, 0, 0, 0)   # PR_SET_DUMPABLE = 0
    signal.signal(signal.SIGTERM, lambda *a: sys.exit(0))
    server(SOCKET).serve_forever()

"""Fremde Dateien wandeln — im Betrieb in einem eigenen, abgeschotteten Container.

LibreOffice und Ghostscript oeffnen, was irgendwer hochlaedt. Im API-Container
laegen dabei Datenschluessel, Sicherungen, Uploads und die Datenbank in
Reichweite. Der Dienst `wandler` (docker-compose.yml) bekommt nichts davon:
keine Umgebung mit Geheimnissen, keine Volumes, nur lesbares Dateisystem, ein
internes Netz ohne Weg nach draussen.

Ist `NUVORA_WANDLER` gesetzt, geht jede Umwandlung dorthin — und faellt NICHT
auf den API-Container zurueck, wenn der Dienst fehlt. Ohne die Variable
(Tests, lokale Installation) laeuft die Umwandlung im eigenen Prozess.

Diese Datei importiert nichts aus `app`: der Wandler startet sie allein
(`python -I app/wandler.py`), ohne Datenbank und ohne Schluessel. Der Aufruf
geht an den eigenen Nachbardienst, deshalb nicht ueber `netz.py` (das private
Adressen ablehnt).
"""
import os
import shutil
import subprocess
import tempfile
import urllib.error
import urllib.request
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import parse_qs, quote, urlsplit

ENV = "NUVORA_WANDLER"
PORT = 8000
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
    return os.environ.get(ENV, "").strip().rstrip("/")


def _rufe(pfad: str, daten: bytes = None, frist: int = 130) -> bytes:
    oeffner = urllib.request.build_opener(urllib.request.ProxyHandler({}))
    try:
        with oeffner.open(urllib.request.Request(adresse() + pfad, data=daten), timeout=frist) as antwort:
            return antwort.read()
    except urllib.error.HTTPError as e:
        raise WandlerFehler(e.code, e.read()[:400].decode(errors="replace"))
    except OSError:
        raise WandlerFehler(503, "Umwandlung gerade nicht erreichbar.")


def erreichbar() -> bool:
    try:
        return bool(adresse()) and _rufe("/health", frist=5) == b"ok"
    except WandlerFehler:
        return False


def nach_pdf(daten: bytes, dateiname: str) -> bytes:
    if not adresse():
        return nach_pdf_hier(daten, dateiname)
    return _rufe("/pdf?name=" + quote(Path(dateiname or "").suffix), daten)


def verkleinern(pdf: bytes) -> bytes:
    if not adresse():
        return verkleinern_hier(pdf)
    try:
        return _rufe("/klein", pdf)
    except WandlerFehler:
        return pdf   # eine langsamere Vorschau ist besser als gar keine


# ── Dienst (Wandler-Container) ───────────────────────────────────────────────
class Dienst(BaseHTTPRequestHandler):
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
            return self._antworte(413, "Datei zu gross.".encode())
        daten = self.rfile.read(laenge)
        try:
            if ziel.path == "/pdf":
                return self._antworte(200, nach_pdf_hier(daten, "datei" + (parse_qs(ziel.query).get("name") or [""])[0]))
            if ziel.path == "/klein":
                return self._antworte(200, verkleinern_hier(daten))
            return self._antworte(404, b"")
        except WandlerFehler as e:
            return self._antworte(e.status, e.text.encode())

    def log_message(self, *args):
        pass   # keine Zugriffszeilen


if __name__ == "__main__":
    ThreadingHTTPServer(("0.0.0.0", PORT), Dienst).serve_forever()

"""Zwei Routen, die still kaputt waren (gefunden vom Rundlauf `test_zwei_konten.py`)."""
from app.main import app
from app.routers import export_import


def test_fragenreihenfolge_nimmt_json():
    """`body: list` ohne `Body()` liest FastAPI als Formular — die Oberflaeche
    schickt JSON, und die gemerkte Reihenfolge wurde nie gespeichert."""
    op = app.openapi()["paths"]["/api/sessions/{session_id}/question-layout"]["put"]
    assert list(op["requestBody"]["content"]) == ["application/json"]


def test_quiz_excel_wird_nicht_vom_json_export_verdeckt():
    pfade = [r.path for r in export_import.router.routes]
    assert pfade.index("/api/export/question-set/{set_id}.xlsx") < pfade.index("/api/export/question-set/{set_id}")

"""Namen und Noten ausserhalb der Haupttabellen liegen ebenfalls verschluesselt."""
import ast
import pathlib

import pytest

from app import krypto
from app.models import (Base, BugReport, BugReportAnhang, CalendarEntry, CodeSession, ExamDate, ExternalEventArchive, GradeOverride, LearningLadder, Material, MaterialLoan, PlanWeek, ReiheStunde, SeatingPlan, TafelBoard, TimetableSlot)


@pytest.mark.parametrize("modell,spalte", [
    (CodeSession, "players"),
    (CodeSession, "results"),
    (MaterialLoan, "borrower"),
    (GradeOverride, "value"),
    (Material, "filename"),
    (Material, "data"),
    (Material, "pdf_data"),
    (BugReport, "anhang_name"),
    (BugReport, "anhang"),
    (BugReportAnhang, "name"),
    (BugReportAnhang, "daten"),
    (CalendarEntry, "title"),
    (CalendarEntry, "notes"),
    (ExamDate, "title"),
    (ExamDate, "notiz"),
    (SeatingPlan, "name"),
    (SeatingPlan, "data"),
    (TafelBoard, "items"),
    (PlanWeek, "notiz"),
    (LearningLadder, "notizen"),
    (ReiheStunde, "notizen"),
    (ReiheStunde, "naechstes_mal"),
    (TimetableSlot, "title"),
    (ExternalEventArchive, "title"),
    (ExternalEventArchive, "location"),
    (ExternalEventArchive, "description"),
])
def test_spalte_ist_verschluesselt(modell, spalte):
    assert krypto.ist_enc(modell.__table__.c[spalte])


def test_keine_sql_suche_oder_sortierung_auf_verschluesselten_spalten():
    """Jede Zelle hat eine eigene Nonce: ein Vergleich in SQL findet still nichts,
    eine Sortierung ist zufaellig. Gesucht und sortiert wird nach dem Lesen."""
    enc = {(m.class_.__name__, a.key) for m in Base.registry.mappers
           for a in m.column_attrs if krypto.ist_enc(a.columns[0])}

    def spalte(x):
        return isinstance(x, ast.Attribute) and isinstance(x.value, ast.Name) and (x.value.id, x.attr) in enc

    funde = []
    for datei in (pathlib.Path(__file__).parents[1] / "app").rglob("*.py"):
        for n in ast.walk(ast.parse(datei.read_text())):
            treffer = isinstance(n, ast.Compare) and any(spalte(x) for x in [n.left, *n.comparators])
            if isinstance(n, ast.Call) and isinstance(n.func, ast.Attribute):
                if n.func.attr in ("order_by", "group_by", "distinct"):
                    treffer = any(spalte(x) for a in n.args for x in ast.walk(a))
                elif n.func.attr in ("like", "ilike", "in_", "startswith", "contains"):
                    treffer = spalte(n.func.value)
            if treffer:
                funde.append(f"{datei.name}:{n.lineno}")
    assert not funde, funde

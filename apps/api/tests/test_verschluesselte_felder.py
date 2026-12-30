"""Namen und Noten ausserhalb der Haupttabellen liegen ebenfalls verschluesselt."""
import pytest

from app import krypto
from app.models import CodeSession, GradeOverride, MaterialLoan


@pytest.mark.parametrize("modell,spalte", [
    (CodeSession, "players"),
    (CodeSession, "results"),
    (MaterialLoan, "borrower"),
    (GradeOverride, "value"),
])
def test_spalte_ist_verschluesselt(modell, spalte):
    assert krypto.ist_enc(modell.__table__.c[spalte])

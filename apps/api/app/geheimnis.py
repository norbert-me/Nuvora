"""Altformat des Untis-Mobile-Zugangs lesen — nur noch für die Umstellung.

Bis 4.7 lag der Zugang mit einem selbstgebauten Verfahren verschlüsselt
(HMAC-SHA256 als Schlüsselstrom plus HMAC-Siegel, Schlüssel aus
`GEHEIMNIS_SECRET`/`TOKEN_SECRET`): `cryptography` war damals nicht
freigegeben. Seit 4.8 ist `users.untis_mobil` eine verschlüsselte Spalte
(`EncStr`, AES-256-GCM mit dem Datenschlüssel, app/krypto.py) — ein Verfahren
für alles, und der Schlüsselwechsel erfasst sie mit. Beim Start schreibt
`verschluesselung.geheimnisse_umstellen` jeden Wert mit dem Präfix „v1." um;
dafür steht hier nur noch das Lesen.
"""
import base64
import hashlib
import hmac
import os
import secrets

ALT_PRAEFIX = _VERSION = "v1."


def _schluessel() -> tuple:
    basis = (os.environ.get("GEHEIMNIS_SECRET") or os.environ.get("TOKEN_SECRET") or "").encode()
    if not basis:
        raise RuntimeError("Weder GEHEIMNIS_SECRET noch TOKEN_SECRET gesetzt")
    return (hmac.new(basis, b"nuvora-geheimnis-enc", hashlib.sha256).digest(),
            hmac.new(basis, b"nuvora-geheimnis-mac", hashlib.sha256).digest())


def _strom(schluessel: bytes, nonce: bytes, laenge: int) -> bytes:
    out, i = b"", 0
    while len(out) < laenge:
        out += hmac.new(schluessel, nonce + i.to_bytes(8, "big"), hashlib.sha256).digest()
        i += 1
    return out[:laenge]


def alt_entschluesseln(token: str):
    """Der Klartext, oder None bei jedem Fehler (kaputt, veraendert, falscher Schluessel)."""
    try:
        if not token or not token.startswith(_VERSION):
            return None
        roh = base64.urlsafe_b64decode(token[len(_VERSION):].encode())
        nonce, ct, siegel = roh[:16], roh[16:-32], roh[-32:]
        enc, mac = _schluessel()
        soll = hmac.new(mac, _VERSION.encode() + nonce + ct, hashlib.sha256).digest()
        if not hmac.compare_digest(siegel, soll):
            return None
        return bytes(a ^ b for a, b in zip(ct, _strom(enc, nonce, len(ct)))).decode("utf-8")
    except Exception:
        return None

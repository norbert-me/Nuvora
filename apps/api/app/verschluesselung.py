"""Beim Start: Spalten auf Text umstellen, Bestand verschlüsseln, Schlüssel prüfen.

Läuft nach `create_all`/`_ensure_columns` und ist **idempotent**: was schon
`enc1:` trägt, wird nicht angefasst. Ein halber Lauf (Abbruch mitten drin) setzt
beim nächsten Start einfach fort — gelesen wird ohnehin beides (siehe krypto.py).

Reihenfolge, und warum:
  1. Schlüssel-Prüfwert (`app_settings.krypto_pruefwert`): passt der Schlüssel
     nicht zu dem, mit dem die Datenbank beschrieben wurde, bricht der Start
     LAUT ab. Sonst würde ein vertippter oder ersetzter Schlüssel stumm neue
     Daten unter einem zweiten Schlüssel anlegen — danach ist beides kaputt.
  2. Spaltentypen (nur Postgres): JSON/Float/Integer/varchar → TEXT. SQLite ist
     typlos genug und braucht das nicht.
  3. Suchwert der E-Mail nachtragen (aus dem noch lesbaren Bestand).
  4. Bestand verschlüsseln, Spalte für Spalte in kleinen Paketen.
"""
from __future__ import annotations

import base64
import json

from sqlalchemy import bindparam, func, select, text, update

from . import krypto
from .models import AppSetting, Base, User

PRUEFWERT = "krypto_pruefwert"
PRUEFTEXT = "nuvora-datenschluessel-ok"
PAKET = 200


def enc_spalten() -> list[tuple]:
    """(Tabelle, Spalte) aller verschlüsselten Spalten — aus den Modellen, nicht von Hand."""
    return [(t, c) for t in Base.metadata.sorted_tables for c in t.c if krypto.ist_enc(c)]


async def pruefwert_pruefen(db) -> str:
    """'neu' beim ersten Start, 'ok' wenn der Schlüssel passt. Sonst Ausnahme."""
    krypto._lade()  # fehlender Schlüssel → klare Meldung
    zeile = await db.get(AppSetting, PRUEFWERT)
    if zeile is None:
        db.add(AppSetting(key=PRUEFWERT, value=krypto.text_verschluesseln(PRUEFTEXT, PRUEFWERT)))
        await db.commit()
        return "neu"
    try:
        klar = krypto.text_entschluesseln(zeile.value, PRUEFWERT)
    except krypto.DatenschluesselFehler as e:
        raise krypto.DatenschluesselFehler(
            f"{krypto.ENV} passt nicht zu dieser Datenbank. Start abgebrochen, damit nichts "
            f"unter einem zweiten Schlüssel überschrieben wird. Den richtigen Schlüssel "
            f"eintragen (Kopie: .deploy.env bzw. Passwortmanager).") from e
    if klar != PRUEFTEXT:
        raise krypto.DatenschluesselFehler("Prüfwert des Datenschlüssels stimmt nicht.")
    return "ok"


def spaltentypen_umstellen(sync_conn) -> list[str]:
    """Postgres: Spalten, die verschlüsselt werden, auf TEXT bringen (idempotent)."""
    if sync_conn.dialect.name != "postgresql":
        return []
    getan = []
    # Eindeutigkeit und Index auf der verschlüsselten E-Mail sind sinnlos (jede Zelle
    # hat eine eigene Nonce) und würden an der Länge scheitern — der Suchwert übernimmt.
    sync_conn.execute(text("DROP INDEX IF EXISTS ix_users_email"))
    sync_conn.execute(text("ALTER TABLE users DROP CONSTRAINT IF EXISTS users_email_key"))
    for t, c in enc_spalten():
        if isinstance(c.type, krypto.EncBytes):
            continue
        typ = sync_conn.execute(text(
            "SELECT data_type FROM information_schema.columns "
            "WHERE table_name = :t AND column_name = :c"), {"t": t.name, "c": c.name}).scalar()
        if typ is None or typ == "text":
            continue
        sync_conn.execute(text(f'ALTER TABLE "{t.name}" ALTER COLUMN "{c.name}" TYPE TEXT USING "{c.name}"::text'))
        getan.append(f"{t.name}.{c.name}: {typ} → text")
    sync_conn.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_users_email_idx ON users (email_idx)"))
    return getan


def _als_text(v) -> str:
    """Klartext aus einer Rohspalte als der Text, den der Typ später erwartet."""
    if isinstance(v, str):
        return v
    if isinstance(v, bool):
        return json.dumps(v)
    if isinstance(v, (int, float)):
        return repr(float(v)) if isinstance(v, float) else str(v)
    return json.dumps(v, ensure_ascii=False)


async def email_suchwerte(db) -> int:
    """Suchwert für Konten ohne — vor dem Verschlüsseln, solange die Adresse lesbar ist."""
    n = 0
    for u in (await db.execute(select(User).where(User.email_idx.is_(None)))).scalars().all():
        if u.email:
            u.email_idx = krypto.suchwert(u.email)
            n += 1
    if n:
        await db.commit()
    return n


async def bestand_verschluesseln(engine) -> dict:
    """Alles Unverschlüsselte in den Enc-Spalten umschreiben. Gibt Zahlen je Spalte zurück."""
    zaehlung: dict[str, int] = {}
    for t, c in enc_spalten():
        roh = krypto.roh_tabelle(t)
        rc = roh.c[c.name]
        bytes_spalte = isinstance(c.type, krypto.EncBytes)
        label = c.type.label
        fertig = 0
        while True:
            async with engine.begin() as conn:
                if bytes_spalte:
                    bedingung = func.substr(rc, 1, 4) != krypto.PRAEFIX_B
                else:
                    bedingung = ~rc.like(krypto.PRAEFIX + "%")
                zeilen = (await conn.execute(
                    select(roh.c.id, rc).where(rc.is_not(None), bedingung).order_by(roh.c.id).limit(PAKET))).all()
                if not zeilen:
                    break
                werte = []
                for pk, v in zeilen:
                    if bytes_spalte:
                        neu = krypto.PRAEFIX_B + krypto.verschluessle(bytes(v), label)
                    else:
                        neu = krypto.text_verschluesseln(_als_text(v), label)
                    werte.append({"b_id": pk, "b_wert": neu})
                await conn.execute(
                    update(roh).where(roh.c.id == bindparam("b_id")).values({c.name: bindparam("b_wert")}), werte)
                fertig += len(zeilen)
        if fertig:
            zaehlung[f"{t.name}.{c.name}"] = fertig
    return zaehlung


async def geheimnisse_umstellen(engine) -> int:
    """Untis-Mobile-Zugang (`users.untis_mobil`) vom alten, selbstgebauten Verfahren
    (`geheimnis.py`, HMAC-Schlüsselstrom, Schlüssel aus TOKEN_SECRET) auf AES-256-GCM
    mit dem Datenschlüssel. Idempotent: nur Werte mit dem alten Präfix „v1.".
    Was sich nicht mehr lesen lässt (TOKEN_SECRET gewechselt), wird geleert — die
    Verbindung wird dann neu eingerichtet, wie bisher auch."""
    from . import geheimnis
    roh = krypto.roh_tabelle(User.__table__)
    rc = roh.c.untis_mobil
    n = 0
    async with engine.begin() as conn:
        zeilen = (await conn.execute(select(roh.c.id, rc).where(rc.like(geheimnis.ALT_PRAEFIX + "%")))).all()
        for pk, v in zeilen:
            klar = geheimnis.alt_entschluesseln(v)
            neu = krypto.text_verschluesseln(klar, "users.untis_mobil") if klar is not None else None
            await conn.execute(update(roh).where(roh.c.id == pk).values(untis_mobil=neu))
            n += 1
    return n


async def schluessel_wechseln(engine) -> dict:
    """Alles, was noch unter einem ALTEN Schlüssel (NUVORA_DATENSCHLUESSEL_ALT) liegt,
    mit dem aktuellen neu schreiben — dazu Prüfwert und E-Mail-Suchwerte.

    Läuft nur, wenn alte Schlüssel gesetzt sind, und ist idempotent: was sich
    schon mit dem aktuellen Schlüssel lesen lässt, bleibt liegen. Ein Abbruch
    mittendrin schadet nicht — gelesen wird mit beiden, der nächste Start macht weiter."""
    if not krypto.alte_schluessel():
        return {}
    zaehlung: dict[str, int] = {}
    for t, c in enc_spalten():
        roh = krypto.roh_tabelle(t)
        rc = roh.c[c.name]
        bytes_spalte = isinstance(c.type, krypto.EncBytes)
        label = c.type.label or type(c.type).__name__
        letzte, fertig = 0, 0
        while True:
            async with engine.begin() as conn:
                zeilen = (await conn.execute(select(roh.c.id, rc).where(
                    rc.is_not(None), roh.c.id > letzte).order_by(roh.c.id).limit(PAKET))).all()
                if not zeilen:
                    break
                letzte = zeilen[-1][0]
                werte = []
                for pk, v in zeilen:
                    if bytes_spalte:
                        b = bytes(v)
                        if b[:4] != krypto.PRAEFIX_B:
                            continue
                        klar, aktuell = krypto.entschluessle_mit_info(b[4:], label)
                        if not aktuell:
                            werte.append({"b_id": pk, "b_wert": krypto.PRAEFIX_B + krypto.verschluessle(klar, label)})
                    else:
                        if not (isinstance(v, str) and v.startswith(krypto.PRAEFIX)):
                            continue
                        klar, aktuell = krypto.entschluessle_mit_info(base64.b64decode(v[len(krypto.PRAEFIX):]), label)
                        if not aktuell:
                            werte.append({"b_id": pk, "b_wert": krypto.text_verschluesseln(klar.decode("utf-8"), label)})
                if werte:
                    await conn.execute(
                        update(roh).where(roh.c.id == bindparam("b_id")).values({c.name: bindparam("b_wert")}), werte)
                    fertig += len(werte)
        if fertig:
            zaehlung[f"{t.name}.{c.name}"] = fertig
    # Prüfwert und Suchwerte hängen am aktuellen Schlüssel.
    from sqlalchemy.ext.asyncio import AsyncSession
    async with AsyncSession(engine, expire_on_commit=False) as db:
        zeile = await db.get(AppSetting, PRUEFWERT)
        if zeile is not None:
            zeile.value = krypto.text_verschluesseln(PRUEFTEXT, PRUEFWERT)
        n = 0
        for u in (await db.execute(select(User))).scalars().all():
            soll = krypto.suchwert(u.email) if u.email else None
            if u.email_idx != soll:
                u.email_idx = soll
                n += 1
        await db.commit()
    if n:
        zaehlung["users.email_idx"] = n
    return zaehlung

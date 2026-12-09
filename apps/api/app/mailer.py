import asyncio
import logging
import os
import smtplib
import ssl
from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from html import escape

logger = logging.getLogger("cardvote.mail")


def _fuer_log(wert: str, max_len: int = 120) -> str:
    """Adresse logtauglich machen.

    Die Adresse kommt aus dem Formular. Mit einem Zeilenumbruch darin liesse
    sich eine komplette zusaetzliche Logzeile einschleusen ("Anmeldung
    erfolgreich" o. ae.) — genau das Log soll im Zweifel eine
    Datenschutz-Auskunft belegen. Umbrueche und Steuerzeichen fliegen raus,
    die Adresse bleibt lesbar.
    """
    # Umbrueche ausdruecklich zuerst — nicht nur der Lesbarkeit wegen: die
    # Pruefwerkzeuge (CodeQL) erkennen erst diese Form als Bereinigung an und
    # melden die Stelle sonst weiter als Log-Injektion. Die anschliessende
    # Schleife raeumt die uebrigen Steuerzeichen weg.
    text = (wert or "").replace("\r", " ").replace("\n", " ")
    text = "".join(" " if ord(c) < 32 or ord(c) == 127 else c for c in text)
    text = text.strip()
    if len(text) > max_len:
        text = text[:max_len] + "…"
    return text or "(leer)"


def email_configured() -> bool:
    return bool(os.environ.get("SMTP_HOST") and os.environ.get("SMTP_FROM"))


# Wie gross eine Mail werden darf, die wir selbst verschicken. Viele Postfaecher
# nehmen 10–25 MB, manche Weiterleitung deutlich weniger — und eine Mail, die
# der Server annimmt und der naechste verwirft, kommt nirgends an und meldet es
# niemandem. 4 MB ist die Groesse, die praktisch ueberall durchgeht; base64
# blaeht einen Anhang um ein Drittel auf, die Grenze gilt fuer die ROHDATEN.
ANHANG_MAX = 3 * 1024 * 1024


def vorlage(anrede: str, absaetze: list[str], knopf: str = "", link: str = "", fuss: str = "",
            titel: str = "", liste: list[str] | None = None) -> tuple[str, str]:
    """Eine Mail in zwei Fassungen: Klartext und schlichtes HTML (Tabellen, Inline-Stile, keine Bilder —
    mehr vertragen die Mailprogramme nicht, und ein Bild kaeme als „extern nachladen“ im Spam an).
    Der Klartext bleibt vollwertig: der Link steht dort ausgeschrieben. `anrede` und alle Texte
    kommen als Klartext; HTML-Zeichen werden hier entschaerft (der Name kommt aus dem Formular)."""
    liste = liste or []
    text = ([titel, ""] if titel else []) + [f"Hallo {anrede}," if anrede else "Hallo,", ""]
    for a in absaetze:
        text += [a, ""]
    if liste:
        text += [f"  • {x}" for x in liste] + [""]
    if link:
        text += [f"{knopf}:" if knopf else "", link, ""]
    if fuss:
        text += [fuss, ""]
    text += ["Viele Grüße", "dein Nuvora-Team"]
    k = (f'<p style="margin:24px 0"><a href="{escape(link, quote=True)}" style="background:#4f46e5;color:#ffffff;'
         f'text-decoration:none;padding:12px 22px;border-radius:8px;font-weight:600;display:inline-block">'
         f'{escape(knopf or "Öffnen")}</a></p>'
         f'<p style="font-size:13px;color:#6b7280;margin:0 0 8px">Funktioniert der Knopf nicht? Diesen Link in den Browser kopieren:<br>'
         f'<span style="word-break:break-all">{escape(link)}</span></p>') if link else ""
    ps = "".join(f'<p style="margin:0 0 14px">{escape(a)}</p>' for a in absaetze)
    if liste:
        ps += ('<ul style="margin:0 0 14px;padding-left:20px;color:#374151">'
               + "".join(f'<li style="margin:0 0 6px">{escape(x)}</li>' for x in liste) + "</ul>")
    f = f'<p style="font-size:13px;color:#6b7280;margin:18px 0 0">{escape(fuss)}</p>' if fuss else ""
    html = (
        '<!DOCTYPE html><html lang="de"><body style="margin:0;padding:24px 12px;background:#f3f4f6">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center">'
        '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;'
        'border-radius:12px;font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;font-size:15px;line-height:1.6;color:#111827">'
        '<tr><td style="padding:24px 28px;background:#4f46e5;border-radius:12px 12px 0 0;color:#ffffff">'
        '<div style="font-size:15px;font-weight:600;letter-spacing:.5px;opacity:.9">Nuvora</div>'
        + (f'<div style="font-size:24px;font-weight:700;line-height:1.3;margin-top:6px">{escape(titel)}</div>' if titel else "")
        + '</td></tr>'
        f'<tr><td style="padding:24px 28px 28px"><p style="margin:0 0 14px">{escape("Hallo " + anrede + "," if anrede else "Hallo,")}</p>'
        f'{ps}{k}{f}<p style="margin:24px 0 0">Viele Grüße<br>dein Nuvora-Team</p></td></tr>'
        '</table></td></tr></table></body></html>')
    return "\n".join(text), html


def _send_sync(to: str, subject: str, body: str, reply_to: str = "",
               anhang: tuple | None = None, html: str = "") -> bool:
    host = os.environ.get("SMTP_HOST")
    port = int(os.environ.get("SMTP_PORT", "465"))
    user = os.environ.get("SMTP_USER")
    password = os.environ.get("SMTP_PASSWORD")
    sender = os.environ.get("SMTP_FROM")
    from_name = os.environ.get("SMTP_FROM_NAME", "Nuvora")
    if not host or not sender:
        return False

    msg = EmailMessage()
    msg["From"] = f"{from_name} <{sender}>" if from_name else sender
    msg["To"] = to
    # Spam-Filter werten fehlende Kopfzeilen: ohne Date und Message-ID setzt manch ein Server 1–2 Punkte
    # (smtplib ergaenzt beides NICHT). Auto-Submitted kennzeichnet eine Systemmail — Antwortautomaten
    # und Filter behandeln sie dann als Transaktionsmail, nicht als Werbung.
    msg["Date"] = formatdate(localtime=False)
    msg["Message-ID"] = make_msgid(domain=sender.rpartition("@")[2] or None)
    msg["Auto-Submitted"] = "auto-generated"
    if reply_to:
        msg["Reply-To"] = reply_to
    msg["Subject"] = subject
    msg.set_content(body)
    if html:
        msg.add_alternative(html, subtype="html")
    # Anhang: (Dateiname, MIME-Typ, Bytes). Der Typ kommt vom Aufrufer geprueft;
    # hier wird nur noch angehaengt.
    if anhang:
        name, typ, daten = anhang
        haupt, _, unter = (typ or "application/octet-stream").partition("/")
        msg.add_attachment(daten, maintype=haupt or "application", subtype=unter or "octet-stream",
                           filename=name or "anhang")

    ctx = ssl.create_default_context()
    if port == 465:
        with smtplib.SMTP_SSL(host, port, context=ctx, timeout=15) as s:
            if user:
                s.login(user, password or "")
            s.send_message(msg)
    else:
        with smtplib.SMTP(host, port, timeout=15) as s:
            s.ehlo()
            s.starttls(context=ctx)
            if user:
                s.login(user, password or "")
            s.send_message(msg)
    return True


def _adresse_kurz(adresse: str) -> str:
    """Adresse fuers Serverprotokoll: bereinigt UND gekuerzt („no…@schule.de").
    Fuer „an wen ging es nicht raus?" genuegt der Anfang — dieselbe Regel wie
    bei den CalDAV-Zugriffen (`routers/caldav._log_kennung`)."""
    roh = _fuer_log(adresse)
    name, _, domain = roh.partition("@")
    return f"{name[:2]}…@{domain}" if domain else (name[:3] + "…")


async def send_email(to: str, subject: str, body: str, reply_to: str = "",
                     anhang: tuple | None = None, html: str = "") -> bool:
    """Versendet best-effort — wirft nie, blockiert nie den Request (läuft im Threadpool)."""
    if not email_configured():
        logger.info("SMTP nicht konfiguriert — E-Mail an %s übersprungen", _adresse_kurz(to))
        return False
    try:
        return await asyncio.to_thread(_send_sync, to, subject, body, reply_to, anhang, html)
    except Exception as e:
        logger.warning("E-Mail-Versand an %s fehlgeschlagen: %s", _adresse_kurz(to), _fuer_log(str(e), 300))
        return False


def config_status() -> dict:
    return {
        "host": os.environ.get("SMTP_HOST") or "",
        "port": os.environ.get("SMTP_PORT", "465"),
        "user_set": bool(os.environ.get("SMTP_USER")),
        "password_set": bool(os.environ.get("SMTP_PASSWORD")),
        "from": os.environ.get("SMTP_FROM") or "",
        "configured": email_configured(),
    }


async def send_test(to: str):
    """Diagnose: versucht Versand, gibt echten Fehler zurück statt zu schlucken."""
    if not email_configured():
        return {"ok": False, "error": "SMTP nicht konfiguriert (SMTP_HOST oder SMTP_FROM leer)", "config": config_status()}
    try:
        await asyncio.to_thread(_send_sync, to, "Nuvora — Test-E-Mail", "Test erfolgreich. SMTP funktioniert.")
        return {"ok": True, "config": config_status()}
    except Exception as e:
        return {"ok": False, "error": f"{type(e).__name__}: {e}", "config": config_status()}

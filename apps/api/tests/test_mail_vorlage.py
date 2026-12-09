"""Die Kontomails: Klartext vollwertig, HTML entschärft."""
from app import mailer


def test_vorlage_klartext_und_html():
    text, html = mailer.vorlage("Anna", ["Satz eins."], "Bestätigen", "https://x.de/v?token=abc", "Fuß")
    assert text.startswith("Hallo Anna,") and "https://x.de/v?token=abc" in text and "Fuß" in text
    assert 'href="https://x.de/v?token=abc"' in html and "Bestätigen" in html


def test_vorlage_entschaerft_name_und_link():
    text, html = mailer.vorlage('<script>x</script>', ["a & b"], "Los", 'https://x.de/"><b>')
    assert "<script>" not in html and "&lt;script&gt;" in html
    assert '"><b>' not in html and "a &amp; b" in html


def test_titel_und_liste():
    text, html = mailer.vorlage("Anna", ["a"], titel="Willkommen", liste=["eins", "<zwei>"])
    assert "Willkommen" in text and "WILLKOMMEN" not in text and "  • eins" in text
    assert "Willkommen" in html and "<li" in html and "&lt;zwei&gt;" in html


def test_ohne_name_und_link():
    text, html = mailer.vorlage("", ["nur Text"])
    assert text.startswith("Hallo,") and "href" not in html


def test_kopfzeilen_gegen_spamfilter(monkeypatch):
    """Date, Message-ID und Auto-Submitted gehoeren an jede Systemmail; Klartext kommt vor HTML."""
    from app import mailer as M
    gesendet = []

    class S:
        def __init__(self, *a, **k): pass
        def __enter__(self): return self
        def __exit__(self, *a): return False
        def login(self, *a): pass
        def send_message(self, msg): gesendet.append(msg)

    monkeypatch.setenv("SMTP_HOST", "h"); monkeypatch.setenv("SMTP_FROM", "welcome@beispiel.de")
    monkeypatch.setattr(M.smtplib, "SMTP_SSL", S)
    text, html = M.vorlage("Anna", ["x"], "Los", "https://x.de/a")
    M._send_sync("a@b.de", "Betreff", text, html=html)
    m = gesendet[0]
    assert m["Date"] and m["Message-ID"].endswith("@beispiel.de>") and m["Auto-Submitted"] == "auto-generated"
    assert [p.get_content_type() for p in m.iter_parts()] == ["text/plain", "text/html"]

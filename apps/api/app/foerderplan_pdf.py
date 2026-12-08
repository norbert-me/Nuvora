"""PDF eines Foerderplans — Aufbau wie die Hessische Mustervorlage.

Ein Blatt ohne Router-Importe (wie `pdfdruck.py`): bekommt den Plan als Woerterbuch
und liefert Bytes. Gesetzt wird mit Platypus, damit lange Tabellenzeilen ueber
Seiten umbrechen. Die eingebaute Schrift (Helvetica) kennt nur Latin-1/Windows-
Zeichen; alles darueber wird zu „?“ statt zu einem leeren Kaestchen.
"""
from __future__ import annotations

import io
from xml.sax.saxutils import escape

SPALTEN_FACH = (("bereich", "Bereich"), ("ausgangslage", "Ausgangslage"), ("ziel", "Ziel"),
                ("massnahme", "Maßnahme"), ("zeitraum", "Zeitraum"), ("ergebnis", "Veränderung / Ergebnis"))
# Allgemeiner Plan nach dem Muster der Entwicklungsplanung: Datum zuerst,
# Beobachtungen statt Ausgangslage, „Entwicklungsziel“ statt „Ziel“.
SPALTEN_ALLGEMEIN = (("zeitraum", "Datum / Klassenstufe"), ("bereich", "Entwicklungsbereiche (höchstens 2)"),
                     ("ausgangslage", "Beobachtungen"), ("ziel", "Entwicklungsziele"),
                     ("massnahme", "Maßnahmen zur Erreichung"), ("ergebnis", "Ergebnis"))
ERREICHT = {"ja": "erreicht", "teilweise": "teilweise", "nein": "nicht erreicht"}
WEGE = {"persoenlich": "persönlich", "telefon": "Telefon", "schriftlich": "schriftlich"}


def _l1(s) -> str:
    """Auf Zeichen beschraenken, die Helvetica zeichnen kann."""
    return str(s or "").encode("cp1252", "replace").decode("cp1252")


def _p(s) -> str:
    return escape(_l1(s)).replace("\n", "<br/>")


def _tag(iso: str) -> str:
    if len(iso or "") == 10 and iso[4] == "-" and iso[7] == "-":
        return f"{iso[8:]}.{iso[5:7]}.{iso[:4]}"
    return iso or ""


def foerderplan_pdf(name: str, art: str, fach: str, von: str, bis: str, inhalt: dict) -> bytes:
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    inh = inhalt or {}
    fachplan = art == "fach"
    basis = getSampleStyleSheet()["Normal"]
    norm = ParagraphStyle("n", parent=basis, fontName="Helvetica", fontSize=9.5, leading=12.5)
    klein = ParagraphStyle("k", parent=norm, fontSize=8.5, leading=11)
    kopf = ParagraphStyle("kopf", parent=norm, fontName="Helvetica-Bold", fontSize=9.5)
    titel = ParagraphStyle("t", parent=norm, fontName="Helvetica-Bold", fontSize=18, leading=22, alignment=1)
    unter = ParagraphStyle("u", parent=norm, fontSize=11.5, leading=15, alignment=1)

    puffer = io.BytesIO()
    doc = SimpleDocTemplate(puffer, pagesize=A4, leftMargin=16 * mm, rightMargin=16 * mm,
                            topMargin=14 * mm, bottomMargin=14 * mm, title="Förderplan", author="Nuvora")
    f = []
    zeitraum = f"{_tag(von)} – {_tag(bis)}" if (von or bis) else ""
    f.append(Paragraph(_p(zeitraum), klein))
    f.append(Paragraph("Förderplan", titel))
    f.append(Paragraph(f"<b>{_p(name)}</b> · {_p(fach) if fachplan and fach else 'allgemein'}", unter))
    f.append(Spacer(1, 6 * mm))

    def block(ueberschrift, text):
        if (text or "").strip():
            f.append(KeepTogether([Paragraph(_p(ueberschrift), kopf), Paragraph(_p(text), norm), Spacer(1, 3 * mm)]))

    if not fachplan:
        block("Interessen und Vorlieben", inh.get("interessen"))
    block("Stärken in diesem Fach" if fachplan else "Besondere Stärken", inh.get("staerken"))
    if not fachplan:
        block("Besonderheiten", inh.get("besonderheiten"))
    if fachplan:
        block("Lernstand", inh.get("lernstand"))
        block("Förderbereiche in diesem Fach", inh.get("foerderbereiche"))
    else:
        block("Familiäre Situation", inh.get("familie"))
        block("Zusammenarbeit mit den Eltern", inh.get("zusammenarbeit_eltern"))
        block("Bisherige schulische Maßnahmen", inh.get("bisherige_massnahmen"))

    ziele = inh.get("ziele") or []
    if ziele:
        spalten = SPALTEN_FACH if fachplan else SPALTEN_ALLGEMEIN
        zeilen = [[Paragraph(_p(t), kopf) for _, t in spalten]]
        for z in ziele:
            zeile = []
            for k, _ in spalten:
                text = z.get(k) or ""
                if k == "ergebnis" and z.get("erreicht"):
                    text = f"[{ERREICHT.get(z['erreicht'], '')}] {text}".strip()
                zeile.append(Paragraph(_p(text), klein))
            zeilen.append(zeile)
        breite = A4[0] - 32 * mm
        tab = Table(zeilen, colWidths=[breite / len(spalten)] * len(spalten), repeatRows=1)
        tab.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.6, colors.HexColor("#444444")),
                                 ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e6e6e6")),
                                 ("VALIGN", (0, 0), (-1, -1), "TOP"),
                                 ("LEFTPADDING", (0, 0), (-1, -1), 4), ("RIGHTPADDING", (0, 0), (-1, -1), 4)]))
        f.append(tab)
        f.append(Spacer(1, 5 * mm))

    beo = [b for b in (inh.get("beobachtungen") or []) if b.get("text")]
    if beo:
        block("Beobachtungen", "\n".join(f"{_tag(b.get('datum')) or '–'}: {b['text']}" for b in beo))
    if fachplan:
        block("Welche Unterstützung leistet die Lehrkraft?", inh.get("absprache_lehrkraft"))
        block("Was tut die Schülerin oder der Schüler?", inh.get("absprache_kind"))
    block("Außerschulische Maßnahmen", inh.get("ausserschulisch"))

    e = inh.get("eltern") or {}
    wege = " ".join(f"[{'x' if e.get('weg') == k else ' '}] {v}" for k, v in WEGE.items())
    f.append(Paragraph(_p(f"Die Eltern wurden informiert am {_tag(e.get('datum')) or '……………………'}   {wege}"), norm))
    f.append(Spacer(1, 16 * mm))
    namen = ["Unterschrift Lehrkraft"] + (["Unterschrift Schüler/in"] if fachplan else []) + ["Kenntnisnahme Klassenleitung"]
    breite = A4[0] - 32 * mm
    sig = Table([[Paragraph(_p(n), klein) for n in namen]], colWidths=[breite / len(namen)] * len(namen))
    sig.setStyle(TableStyle([("LINEABOVE", (0, 0), (-1, 0), 0.8, colors.black), ("LEFTPADDING", (0, 0), (-1, -1), 2)]))
    f.append(KeepTogether([sig]))
    doc.build(f)
    return puffer.getvalue()

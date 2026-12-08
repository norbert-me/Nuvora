"""PDF zum Nachteilsausgleich: die Mitteilung an die Erziehungsberechtigten.

Ein Blatt ohne Router-Importe (wie `foerderplan_pdf.py`, dessen Hilfen es nutzt). Die Mitteilung
nennt den Stand des Verfahrens, bei gewaehrtem NTA die Formen je Fach, die Geltung und die
Ueberpruefung, und traegt Unterschriftszeilen fuer Schulleitung und Kenntnisnahme der Eltern.
Ausgabe auf Wunsch der Lehrkraft — das PDF nennt das Kind beim Namen und steht in keinem Sammelexport.
"""
from __future__ import annotations

import io

from .foerderplan_pdf import _p, _tag

ANLAESSE = {"lrs": "Lese-/Rechtschreibschwierigkeiten", "ass": "Autismus-Spektrum-Störung", "sprache": "Förderschwerpunkt Sprache",
            "hoer_seh": "Hör-/Sehbeeinträchtigung", "erkrankung": "kurzfristige Erkrankung", "dyskalkulie": "Dyskalkulie",
            "adhs": "ADS/ADHS", "sonstiges": "besondere Beeinträchtigung"}
FORMEN = {"zeitlich": "Zeitlich", "technisch": "Technisch", "raeumlich": "Räumlich", "personell": "Personell"}
STAND = {"antrag": "Der Antrag auf einen Nachteilsausgleich ist eingegangen.",
         "beobachtung": "Zum Antrag auf einen Nachteilsausgleich beobachten die Fachlehrkräfte derzeit die Leistungen Ihres Kindes.",
         "konferenz": "Die Klassenkonferenz berät über den Antrag auf einen Nachteilsausgleich.",
         "entscheidung": "Die Schulleitung entscheidet über den Antrag auf einen Nachteilsausgleich.",
         "gewaehrt": "Für Ihr Kind wurde ein Nachteilsausgleich gewährt.",
         "abgelehnt": "Der Antrag auf einen Nachteilsausgleich wurde nicht bewilligt.",
         "beendet": "Der Nachteilsausgleich für Ihr Kind ist beendet."}


def nta_pdf(name: str, anlass: str, status: str, von: str, bis: str, pruefung: str, inhalt: dict, kurse: dict) -> bytes:
    """kurse: {kurs_id: Anzeigename} — fuer „gilt in …“ und die Formen je Fach."""
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import ParagraphStyle, getSampleStyleSheet
    from reportlab.lib.units import mm
    from reportlab.platypus import KeepTogether, Paragraph, SimpleDocTemplate, Spacer, Table, TableStyle

    inh = inhalt or {}
    basis = getSampleStyleSheet()["Normal"]
    norm = ParagraphStyle("n", parent=basis, fontName="Helvetica", fontSize=10.5, leading=14.5)
    klein = ParagraphStyle("k", parent=norm, fontSize=9, leading=12)
    fett = ParagraphStyle("f", parent=norm, fontName="Helvetica-Bold")
    titel = ParagraphStyle("t", parent=norm, fontName="Helvetica-Bold", fontSize=16, leading=20)

    puffer = io.BytesIO()
    doc = SimpleDocTemplate(puffer, pagesize=A4, leftMargin=22 * mm, rightMargin=22 * mm, topMargin=18 * mm,
                            bottomMargin=16 * mm, title="Nachteilsausgleich", author="Nuvora")
    f = []
    f.append(Paragraph(_p(_tag((inh.get("entscheidung") or {}).get("datum") or "")), klein))
    f.append(Spacer(1, 4 * mm))
    f.append(Paragraph("Mitteilung zum Nachteilsausgleich", titel))
    f.append(Spacer(1, 6 * mm))
    f.append(Paragraph("Sehr geehrte Erziehungsberechtigte,", norm))
    f.append(Spacer(1, 3 * mm))
    f.append(Paragraph(_p(f"zu {name} ({ANLAESSE.get(anlass, 'besondere Beeinträchtigung')}): {STAND.get(status, '')}"), norm))
    f.append(Spacer(1, 4 * mm))

    def zeile(titel_, text):
        if (text or "").strip():
            f.append(Paragraph(f"<b>{_p(titel_)}</b> {_p(text)}", norm))

    zeile("Klassenkonferenz:", _tag((inh.get("konferenz") or {}).get("datum")))
    zeile("Entscheidung der Schulleitung:", _tag((inh.get("entscheidung") or {}).get("datum")))

    if status == "gewaehrt":
        alle = inh.get("alle_kurse") is not False
        gilt = "in allen Fächern" if alle else "in: " + ", ".join(kurse.get(k, "") for k in (inh.get("kurse") or []) if kurse.get(k))
        f.append(Spacer(1, 3 * mm))
        f.append(Paragraph(_p(f"Der Nachteilsausgleich gilt {gilt}."), norm))
        f.append(Spacer(1, 2 * mm))
        formen = inh.get("formen") or []
        if formen or inh.get("rechtschreibung_ausgesetzt"):
            zeilen = [[Paragraph("Form", fett), Paragraph("Maßnahme", fett), Paragraph("Fach", fett)]]
            for x in formen:
                text = " — ".join(t for t in (x.get("option"), x.get("detail")) if t)
                zeilen.append([Paragraph(_p(FORMEN.get(x.get("form"), "")), klein), Paragraph(_p(text), klein),
                               Paragraph(_p(kurse.get(x.get("kurs_id"), "alle gewählten") if x.get("kurs_id") else "alle gewählten"), klein)])
            if inh.get("rechtschreibung_ausgesetzt"):
                zeilen.append([Paragraph("Bewertung", klein), Paragraph("Die Rechtschreibung wird nicht bewertet (längstens bis Ende Klasse 8).", klein), Paragraph("alle gewählten", klein)])
            breite = A4[0] - 44 * mm
            tab = Table(zeilen, colWidths=[breite * 0.18, breite * 0.57, breite * 0.25], repeatRows=1)
            tab.setStyle(TableStyle([("GRID", (0, 0), (-1, -1), 0.6, colors.HexColor("#444444")),
                                     ("BACKGROUND", (0, 0), (-1, 0), colors.HexColor("#e6e6e6")), ("VALIGN", (0, 0), (-1, -1), "TOP")]))
            f.append(tab)
            f.append(Spacer(1, 3 * mm))
        zeile("Gültig:", " bis ".join(x for x in (f"ab {_tag(von)}" if von else "", _tag(bis)) if x))
        zeile("Nächste Überprüfung:", _tag(pruefung))
        if inh.get("foerderunterricht"):
            f.append(Paragraph("Die Teilnahme am Förderunterricht ist verpflichtend.", norm))

    f.append(Spacer(1, 6 * mm))
    f.append(Paragraph("Bei Fragen sprechen Sie uns gern an.", norm))
    f.append(Spacer(1, 4 * mm))
    f.append(Paragraph("Mit freundlichen Grüßen", norm))
    f.append(Spacer(1, 18 * mm))
    breite = A4[0] - 44 * mm
    sig = Table([[Paragraph("Unterschrift Schulleitung", klein), Paragraph("Kenntnis genommen — Datum, Unterschrift Erziehungsberechtigte", klein)]],
                colWidths=[breite / 2, breite / 2])
    sig.setStyle(TableStyle([("LINEABOVE", (0, 0), (-1, 0), 0.8, colors.black), ("LEFTPADDING", (0, 0), (-1, -1), 2)]))
    f.append(KeepTogether([sig]))
    doc.build(f)
    return puffer.getvalue()

"""Regressionstest der E/G-Wertung (app/scoring.py).

Die Regeln stehen doppelt — hier in Python, im Frontend in core/scoring.js.
Dieser Test hält die Python-Seite fest; wer sie ändert, muss die JS-Seite
mitziehen.
"""
import pytest

from app.scoring import DEFAULT_SCALE, bewerte, gefehlt_von, naechste_stufe, status_of

# 4 Fragen der Anforderung (G) + 3 Zusatzfragen (E), alle richtig = "A".
QUESTIONS = (
    [{"id": i, "correct_answer": "A", "niveau": ""} for i in range(1, 5)]
    + [{"id": i, "correct_answer": "A", "niveau": "E"} for i in range(5, 8)]
)
# 3 von 4 G richtig, 2 von 3 E richtig.
ANTWORTEN = {1: "A", 2: "A", 3: "A", 4: "B", 5: "A", 6: "A", 7: "B"}


def test_g_kurs_zaehlt_nur_g_fragen():
    w = bewerte(QUESTIONS, ANTWORTEN, niveau="G", niveau_aktiv=True)
    assert w["max_score"] == 4      # die E-Fragen sind nicht Teil der 100 %
    assert w["base_pct"] == 75.0


def test_e_kurs_zaehlt_alle_fragen():
    w = bewerte(QUESTIONS, ANTWORTEN, niveau="E", niveau_aktiv=True)
    assert w["max_score"] == 7
    assert w["bonus_pct"] == 0.0    # kein Bonus, alles ist Anforderung


def test_eine_richtige_e_antwort_zaehlt_schon_anteilig():
    """Frueher lag hier eine harte Schwelle bei zwei richtigen — wer eine von
    drei Anforderungsfragen konnte, bekam denselben Bonus wie jemand, der keine
    konnte. Jetzt zaehlt sie anteilig."""
    eine = {1: "A", 2: "A", 3: "A", 4: "B", 5: "A"}   # 1 von 3 E richtig, keine falsch
    w = bewerte(QUESTIONS, eine, niveau="G", niveau_aktiv=True)
    assert w["bonus_pct"] > 0
    voll = bewerte(QUESTIONS, {1: "A", 2: "A", 3: "A", 4: "B", 5: "A", 6: "A", 7: "A"},
                   niveau="G", niveau_aktiv=True)
    # Anteilig heisst: ein Drittel der Fragen ergibt ein Drittel des Bonus.
    assert w["bonus_pct"] == pytest.approx(voll["bonus_pct"] / 3, abs=0.2)


def test_eine_einzige_e_frage_hebt_nur_eine_halbe_stufe():
    """Der Ratefall: bei genau EINER Anforderungsfrage waere ein voller
    Notenstufen-Sprung zu viel — eine A-D-Frage ist zu einem Viertel geraten.
    Geteilt wird deshalb durch mindestens zwei."""
    fragen = ([{"id": i, "correct_answer": "A", "niveau": ""} for i in range(1, 5)]
              + [{"id": 5, "correct_answer": "A", "niveau": "E"}])
    w = bewerte(fragen, {1: "A", 2: "A", 3: "A", 4: "B", 5: "A"}, niveau="G", niveau_aktiv=True)
    stufe = naechste_stufe(w["base_pct"], DEFAULT_SCALE)
    assert w["bonus_pct"] == pytest.approx(stufe / 2, abs=0.2)


def test_mehr_falsche_als_richtige_e_antworten_geben_keinen_bonus():
    keine = {**ANTWORTEN, 6: "B"}   # 1 richtig, 2 falsch -> netto 0
    assert bewerte(QUESTIONS, keine, niveau="G", niveau_aktiv=True)["bonus_pct"] == 0.0


def test_bonus_hebt_hoechstens_eine_notenstufe():
    alle_e = {1: "A", 2: "A", 3: "A", 4: "B", 5: "A", 6: "A", 7: "A"}
    w = bewerte(QUESTIONS, alle_e, niveau="G", niveau_aktiv=True)
    # 75 % liegt in der Stufe ab 73; voller Bonus hebt genau auf 87 (nächste Stufe).
    assert w["pct"] == 87.0


def test_falsche_e_antworten_zehren_nur_den_bonus():
    w = bewerte(QUESTIONS, ANTWORTEN, niveau="G", niveau_aktiv=True)
    assert w["base_pct"] == 75.0    # Basis bleibt unangetastet
    assert w["e_wrong"] == 1
    assert w["bonus_pct"] < 12.0    # weniger als der volle Bonus


def test_minuspunkte_nie_unter_null():
    alles_falsch = {i: "B" for i in range(1, 8)}
    w = bewerte(QUESTIONS, alles_falsch, niveau="G", niveau_aktiv=True, minuspunkte=True)
    assert w["score"] == 0.0
    assert w["pct"] == 0.0


def test_ohne_flag_zaehlen_alle_fragen_regulaer():
    w = bewerte(QUESTIONS, ANTWORTEN, niveau="G", niveau_aktiv=False)
    assert w["max_score"] == 7
    assert w["bonus_pct"] == 0.0


def test_keine_abgabe_ist_null_punkte():
    w = bewerte(QUESTIONS, {}, niveau="G", niveau_aktiv=True)
    assert w["score"] == 0.0 and w["pct"] == 0.0


def test_status_ohne_abgabe_gilt_als_krank_und_ist_umschaltbar():
    assert status_of(3, False, {}) == "krank"
    assert status_of(3, False, {"anwesend": [3]}) == "anwesend"
    assert status_of(3, True, {}) == "anwesend"
    assert status_of(3, True, {"krank": [3]}) == "krank"


# --- „Bei dem Thema gefehlt" -------------------------------------------------
# Fragen zu einem verpassten Thema zaehlen nicht zur Basis, geben aber Bonus wie
# eine E-Frage — und Minuspunkte greifen dort nie.

def _fragen_mit_thema():
    return [
        {"id": 1, "correct_answer": "A", "niveau": "", "topic_id": 10},
        {"id": 2, "correct_answer": "A", "niveau": "", "topic_id": 10},
        {"id": 3, "correct_answer": "A", "niveau": "", "topic_id": 20},
        {"id": 4, "correct_answer": "A", "niveau": "", "topic_id": 20},
    ]


def test_verpasstes_thema_zaehlt_nicht_zur_basis():
    fragen = _fragen_mit_thema()
    antworten = {1: "A", 2: "A", 3: "B", 4: "B"}
    ohne = bewerte(fragen, antworten)
    assert ohne["max_score"] == 4 and ohne["base_pct"] == 50.0
    mit = bewerte(fragen, antworten, gefehlt_topics=[20])
    # Nur noch die zwei Fragen zu Thema 10 bilden die Basis — beide richtig.
    assert mit["max_score"] == 2
    assert mit["base_pct"] == 100.0
    assert mit["gefehlt_total"] == 2


def test_verpasstes_thema_gibt_bonus_und_deckelt_bei_einer_stufe():
    fragen = _fragen_mit_thema()
    # Basis (Thema 10) halb richtig, das verpasste Thema ganz richtig.
    antworten = {1: "A", 2: "B", 3: "A", 4: "A"}
    w = bewerte(fragen, antworten, gefehlt_topics=[20])
    assert w["base_pct"] == 50.0
    assert w["bonus_pct"] > 0
    # Hoechstens eine Notenstufe besser — nie darueber hinaus.
    assert w["bonus_pct"] <= naechste_stufe(w["base_pct"], DEFAULT_SCALE) + 0.05


def test_verpasstes_thema_kostet_keine_minuspunkte():
    fragen = _fragen_mit_thema()
    antworten = {1: "A", 2: "A", 3: "B", 4: "B"}   # im verpassten Thema alles falsch
    w = bewerte(fragen, antworten, minuspunkte=True, gefehlt_topics=[20])
    assert w["score"] == 2.0        # kein Abzug fuer die falschen Antworten dort
    assert w["base_pct"] == 100.0


def test_alle_fragen_verpasst_zaehlt_regulaer():
    # Ohne Basis haengt der Bonus an nichts — dann wird regulaer gewertet,
    # statt eine Wertung aus lauter Bonus zu bauen.
    fragen = _fragen_mit_thema()
    antworten = {1: "A", 2: "A", 3: "A", 4: "B"}
    w = bewerte(fragen, antworten, gefehlt_topics=[10, 20])
    assert w["max_score"] == 4
    assert w["base_pct"] == 75.0
    assert w["bonus_pct"] == 0.0


def test_gefehlt_von_liest_die_konfiguration():
    cfg = {"gefehlt": {"7": [10, "20"], "8": "unsinn"}}
    assert gefehlt_von(7, cfg) == [10, 20]
    assert gefehlt_von("7", cfg) == [10, 20]
    assert gefehlt_von(8, cfg) == []
    assert gefehlt_von(9, cfg) == []
    assert gefehlt_von(9, None) == []


# ── Wie zaehlen Anforderungsfragen fuer ein G-Kind? (eval_config.e_modus) ─────
# Die Entscheidung gehoert der einzelnen Auswertung: dasselbe Quiz kann einmal
# als Lernstand und einmal als Leistung gewertet werden.

def test_e_modus_keine_gibt_keinen_bonus_aber_auch_keine_last():
    w = bewerte(QUESTIONS, ANTWORTEN, niveau="G", niveau_aktiv=True, e_modus="keine")
    assert w["bonus_pct"] == 0.0
    assert w["max_score"] == 4       # gemessen wird weiter NUR an den G-Fragen
    assert w["base_pct"] == 75.0


def test_e_modus_alle_hebt_die_unterscheidung_auf():
    w = bewerte(QUESTIONS, ANTWORTEN, niveau="G", niveau_aktiv=True, e_modus="alle")
    assert w["max_score"] == 7       # alle Fragen zaehlen, wie ohne den Schalter
    assert w["bonus_pct"] == 0.0
    ohne_flag = bewerte(QUESTIONS, ANTWORTEN, niveau="G", niveau_aktiv=False)
    assert w["pct"] == ohne_flag["pct"]


def test_e_modus_keine_laesst_verpasste_themen_unberuehrt():
    """Der Schalter gilt E/G — „bei dem Thema gefehlt" ist ein anderer
    Sachverhalt und gibt weiter Bonus."""
    fragen = ([{"id": i, "correct_answer": "A", "niveau": "", "topic_id": 10} for i in range(1, 4)]
              + [{"id": i, "correct_answer": "A", "niveau": "", "topic_id": 20} for i in range(4, 7)])
    antw = {1: "A", 2: "A", 3: "B", 4: "A", 5: "A", 6: "A"}
    w = bewerte(fragen, antw, niveau="G", niveau_aktiv=True, e_modus="keine", gefehlt_topics=[20])
    assert w["bonus_pct"] > 0


def test_unbekannter_e_modus_verhaelt_sich_wie_bonus():
    a = bewerte(QUESTIONS, ANTWORTEN, niveau="G", niveau_aktiv=True, e_modus="quatsch")
    b = bewerte(QUESTIONS, ANTWORTEN, niveau="G", niveau_aktiv=True)
    assert a["pct"] == b["pct"]


def test_e_modus_von_liest_die_konfiguration():
    from app.scoring import e_modus_von
    assert e_modus_von({"e_modus": "keine"}) == "keine"
    assert e_modus_von({"e_modus": "unsinn"}) == "bonus"
    assert e_modus_von({}) == "bonus"
    assert e_modus_von(None) == "bonus"


def test_note_mit_tendenz_spiegelt_das_frontend():
    from app.scoring import note_mit_tendenz as n
    # Tendenz aus den Dritteln des Bandes, keine an 1 und 6.
    assert [n(p) for p in (95, 87, 80, 73, 60, 50, 19.9, 10, 0)] == ["1", "1", "2", "2-", "3-", "4", "6+", "6", "6-"]
    # 10/48 bei „5 ab 18 %": eine 5-; 16,5/48 (34 %) ist eine 5, nicht 4,9.
    S = {1: 87, 2: 73, 3: 59, 4: 45, 5: 18, 6: 0}
    assert n(10 / 48 * 100, S) == "5-"
    from app.scoring import note_aus_pct
    assert note_aus_pct(16.5 / 48 * 100, S) == 5.0
    # Zahl und Tendenz sagen dasselbe: 27,5/71 (38,7 %) bei „5 ab 20 %" ist 5+ = 4,7 (nicht 5,1).
    assert n(27.5 / 71 * 100) == "5+" and note_aus_pct(27.5 / 71 * 100) == 4.7
    assert n(85) == "2+" and n(70) == "3+"


def test_noten_trend_spiegelt_das_frontend():
    from app.scoring import noten_trend as n
    assert n([3]) is None and n([3, 2]) == 1 and n([2, 3]) == -1 and n([2, 2.1, 2]) == 0
    assert n([4, 3, 2]) == 1 and n([None, 3, 2]) == 1
    # Schwelle: eine halbe Note — eine Tendenzstufe (0,3) ist noch kein Auf- oder Abstieg.
    assert n([2, 2.4]) == 0 and n([2.3, 2.0]) == 0 and n([2, 2.5]) == -1 and n([3, 2.5]) == 1


def _qs():
    # Zwei G-Fragen (eine bleibt offen, Basis < 100 %: sonst gibt es keine
    # naechste Stufe, auf die ein Bonus gehen koennte) und eine E-Frage.
    return [{"id": 1, "correct_answer": "A", "niveau": "", "topic_id": None},
            {"id": 3, "correct_answer": "A", "niveau": "", "topic_id": None},
            {"id": 2, "correct_answer": "A", "niveau": "E", "topic_id": None}]


def test_bonus_regel_vorgabe_und_einstellbar():
    from app.scoring import bewerte, bonus_regel_von
    antw = {1: "A", 3: "B", 2: "A"}
    kw = dict(niveau="G", niveau_aktiv=True)
    standard = bewerte(_qs(), antw, **kw, regel=bonus_regel_von({}))
    ganz = bewerte(_qs(), antw, **kw, regel=bonus_regel_von({"bonus_regel": {"max_stufen": 2, "mindest_nenner": 1}}))
    nichts = bewerte(_qs(), antw, **kw, regel=bonus_regel_von({"bonus_regel": {"max_stufen": 0}}))
    assert nichts["bonus_pct"] == 0
    assert ganz["bonus_pct"] > standard["bonus_pct"] > 0
    # falsche E-Antwort: zehrt den Bonus nur, wenn eingestellt
    falsch = {1: "A", 3: "B", 2: "B"}
    assert bewerte(_qs(), falsch, **kw, regel={"falsch_zehrt": True})["bonus_pct"] == 0
    assert bewerte(_qs(), falsch, **kw, regel={"falsch_zehrt": False})["bonus_pct"] == 0  # keine richtige E: nichts zu holen


# ─── E-Modus „ausgleich": richtige E-Fragen gleichen verpasste G-Fragen aus ───

def _sechs_g_zwei_e():
    qs = [{"id": i, "correct_answer": "A", "niveau": "", "topic_id": None} for i in range(1, 7)]
    qs += [{"id": 7, "correct_answer": "A", "niveau": "E", "topic_id": None},
           {"id": 8, "correct_answer": "A", "niveau": "E", "topic_id": None}]
    return qs


def test_ausgleich_5_von_6_plus_beide_e_ist_100_prozent():
    from app.scoring import bewerte
    antw = {1: "A", 2: "A", 3: "A", 4: "A", 5: "A", 6: "B", 7: "A", 8: "A"}
    w = bewerte(_sechs_g_zwei_e(), antw, niveau="G", niveau_aktiv=True, e_modus="ausgleich")
    assert w["score"] == 5 and w["max_score"] == 6
    assert w["pct"] == 100.0, "die Luecke von einer Frage ist ausgeglichen"
    b = bewerte(_sechs_g_zwei_e(), antw, niveau="G", niveau_aktiv=True, e_modus="bonus")
    assert b["pct"] < 100, "der Bonus hebt nur um eine Notenstufe, der Ausgleich fuellt die Luecke"


def test_ausgleich_gibt_nie_mehr_als_100_und_falsche_zehren_auf():
    from app.scoring import bewerte
    voll = {i: "A" for i in range(1, 9)}
    assert bewerte(_sechs_g_zwei_e(), voll, niveau="G", niveau_aktiv=True, e_modus="ausgleich")["pct"] == 100.0
    # Eine E richtig, eine falsch: der Ausgleich ist aufgezehrt.
    antw = {1: "A", 2: "A", 3: "A", 4: "A", 5: "A", 6: "B", 7: "A", 8: "B"}
    w = bewerte(_sechs_g_zwei_e(), antw, niveau="G", niveau_aktiv=True, e_modus="ausgleich")
    assert w["bonus_pct"] == 0 and round(w["pct"], 1) == 83.3
    # Ein E-Kind rechnet ohnehin alles regulaer.
    e = bewerte(_sechs_g_zwei_e(), voll, niveau="E", niveau_aktiv=True, e_modus="ausgleich")
    assert e["pct"] == 100.0 and e["bonus_pct"] == 0

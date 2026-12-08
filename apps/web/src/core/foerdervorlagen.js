// Vorlagen für Förderpläne — Kompetenzbereiche je Fach und typische Förderziele.
//
// Der Server kennt keine davon (er prüft nur die Form des Plans): ein Fach, das
// jemand frei tippt, bleibt gültig. Die Vorlagen sind Vorschläge zum Anklicken,
// keine Vorgabe. Die Bereiche des Faches Mathematik folgen den Grundvorstellungen,
// auf denen das Konzept „Mathe sicher können" aufbaut (Zahlverständnis vor
// Rechenverfahren); sie sind eine eigene Ordnung, keine Übernahme des Materials.
//
// Die allgemeine Vorlage folgt der Hessischen Mustervorlage für den
// Förderschwerpunkt „sozial-emotionale Entwicklung": soziale Kompetenzen und
// Arbeitsverhalten.

export const ARTEN = ["fach", "allgemein"];

// Mathematik: gegliedert nach „Mathe sicher können" (DZLM) — Inhaltsbereiche, darin
// Themen (N1 …, B1 …, S1 …), darin Teilkompetenzen. Die REIHENFOLGE ist die Abstufung:
// innerhalb eines Themas bauen die Teilkompetenzen aufeinander auf (erst Verstehen,
// dann Rechnen und Erklären), die Themen selbst von den natürlichen Zahlen über Brüche
// und Dezimalzahlen zum Sachrechnen. Die Formulierungen sind eigene Kurzfassungen der
// Titel, keine Übernahme des Materials; Diagnose- und Fördermaterial zu jedem Thema
// gibt es dort (mathe-sicher-koennen.dzlm.de). Was nicht aus diesem Material stammt,
// steht unter „Weiterführend".
const NZ = "Natürliche Zahlen (Klasse 3–5)";
const BP = "Brüche, Prozente, Dezimalzahlen (ab Klasse 6)";
const SR = "Sachrechnen (Klasse 4–7)";
const WF = "Weiterführend (nicht aus dem Material)";
const DK = "Zahlverständnis und Rechnen: Grundlagen (Vorstufe)";
const DYSKALKULIE = [
  { gruppe: DK, bereich: "Mengen und Zahlen", bausteine: [
    "Kleine Anzahlen auf einen Blick erfassen, ohne abzuzählen", "Die Zahlwortreihe vorwärts und rückwärts sicher aufsagen",
    "In Schritten zählen (2er, 5er, 10er)", "Zahlen bis 20 in Teile zerlegen (Teil-Ganzes)"] },
  { gruppe: DK, bereich: "Rechnen ohne Abzählen", bausteine: [
    "Plus- und Minusaufgaben bis 20 mit Material und Bildern erklären", "Den Zehnerübergang verstehen und ohne Abzählen rechnen",
    "Kernaufgaben (Verdoppeln, Halbieren, Nachbaraufgaben) zum Ableiten nutzen", "Basisfakten bis 20 automatisiert abrufen",
    "Vom zählenden Rechnen zu Rechenstrategien kommen"] },
  { gruppe: DK, bereich: "Stellenwert und Zahlenraum", bausteine: [
    "Zehner und Hunderter als Bündel verstehen (nicht nur Ziffern lesen)", "Sich im Zahlenraum bis 100 und 1000 orientieren",
    "Zahlen mit Material darstellen und in Worten beschreiben"] },
  { gruppe: DK, bereich: "Operationsvorstellung und Sprache", bausteine: [
    "Fachwörter verstehen (mehr, weniger, doppelt, halb, Rest, Unterschied)", "Zu Rechnungen eine Geschichte erzählen und umgekehrt",
    "Eine Rechnung mit eigenen Worten und Bildern erklären"] },
];

const MATHE_MSK = [
  { gruppe: NZ, bereich: "N1 · Stellenwertverständnis", bausteine: [
    "Zahlen mit Material (Plättchen, Stellenwerttafel) darstellen und lesen", "Bündeln und Entbündeln"] },
  { gruppe: NZ, bereich: "N2 · Zahlenstrahl", bausteine: [
    "Zahlen am Zahlenstrahl ablesen und eintragen", "Zahlen vergleichen und ordnen", "Nachbarzahlen nennen und in Schritten zählen"] },
  { gruppe: NZ, bereich: "N3 · Addition und Subtraktion verstehen", bausteine: [
    "Zu Rechnungen passende Situationen finden und umgekehrt (Plus und Minus)"] },
  { gruppe: NZ, bereich: "N4 · Multiplikation und Division verstehen", bausteine: [
    "Zu Malaufgaben Situationen finden", "Zu Geteiltaufgaben Situationen finden"] },
  { gruppe: NZ, bereich: "N5 · Verständig addieren und subtrahieren", bausteine: [
    "Sicher im Kopf addieren und subtrahieren und den Rechenweg erklären"] },
  { gruppe: NZ, bereich: "N6 · Verständig multiplizieren und dividieren", bausteine: [
    "Einmaleins und Umkehraufgaben sicher abrufen", "Multiplikationswege erklären", "Divisionswege erklären"] },
  { gruppe: NZ, bereich: "N7 · Schriftlich addieren und subtrahieren", bausteine: [
    "Schriftlich addieren und das Verfahren erklären", "Schriftlich subtrahieren und das Verfahren erklären"] },
  { gruppe: NZ, bereich: "N8 · Schriftlich multiplizieren und dividieren", bausteine: [
    "Schriftlich multiplizieren und das Verfahren erklären"] },
  { gruppe: BP, bereich: "B1 · Brüche als Anteile", bausteine: [
    "Anteile vom Ganzen darstellen und benennen", "Prozente bestimmen und darstellen", "Anteile von Mengen bestimmen"] },
  { gruppe: BP, bereich: "B2 · Gleichwertige Brüche", bausteine: [
    "Gleichwertige Anteile in Bildern finden", "Durch Erweitern und Kürzen gleichwertige Brüche bilden", "Brüche und Prozente ineinander umwandeln"] },
  { gruppe: BP, bereich: "B3 · Brüche und Prozente ordnen", bausteine: [
    "Brüche gleichnamig machen", "Brüche und Prozente vergleichen und ordnen"] },
  { gruppe: BP, bereich: "B4 · Mit Brüchen rechnen", bausteine: [
    "Addition und Subtraktion von Brüchen verstehen und ausführen"] },
  { gruppe: BP, bereich: "P · Verständig Prozentrechnen", bausteine: [
    "Prozentwert und Prozentsatz abschätzen und bestimmen", "Grundwert abschätzen und bestimmen", "Textaufgaben zur Prozentrechnung lösen"] },
  { gruppe: BP, bereich: "D1 · Stellenwerte von Dezimalzahlen", bausteine: ["Stellenwerte bei Dezimalzahlen verstehen"] },
  { gruppe: BP, bereich: "D2 · Dezimalzahlen ordnen", bausteine: [
    "Nachbarzahlen nennen und in Schritten zählen", "Dezimalzahlen vergleichen und ordnen"] },
  { gruppe: BP, bereich: "D3 · Dezimalzahlen addieren und subtrahieren", bausteine: [
    "Am Zahlenstrahl und schriftlich addieren und subtrahieren"] },
  { gruppe: BP, bereich: "D4 · Dezimalzahlen multiplizieren und dividieren", bausteine: [
    "Mit Zehnerzahlen multiplizieren und dividieren", "Mit natürlichen Zahlen multiplizieren und dividieren"] },
  { gruppe: BP, bereich: "DB · Dezimalzahlen und Brüche", bausteine: ["Einfache Dezimalzahlen und Brüche ineinander umwandeln"] },
  { gruppe: SR, bereich: "S1 · Größen: Längen, Gewichte, Flächen", bausteine: [
    "Längen vorstellen und messen", "Beziehungen zwischen Längen- und Flächeneinheiten verstehen", "Vorstellungen zu Gewichten haben",
    "Maße umrechnen, vergleichen und ordnen"] },
  { gruppe: SR, bereich: "S2 · Überschlagen und schätzen", bausteine: [
    "Bei Sachaufgaben sinnvoll überschlagen", "Sachaufgaben mit fehlenden Informationen lösen"] },
  { gruppe: SR, bereich: "S3 · Textaufgaben verstehen", bausteine: ["Textaufgaben lesen, verstehen und lösen"] },
  { gruppe: SR, bereich: "S4 · Diagramme verstehen und nutzen", bausteine: ["Diagramme lesen", "Daten in Diagrammen darstellen"] },
  { gruppe: SR, bereich: "S5 · Proportionalität", bausteine: [
    "Proportionale Zusammenhänge in Tabellen hoch- und runterrechnen", "Erkennen, ob ein Zusammenhang proportional ist"] },
  { gruppe: WF, bereich: "Terme und Gleichungen", bausteine: [
    "Terme aufstellen und vereinfachen", "Einfache Gleichungen durch Umformen lösen (Waagemodell)", "Vorzeichenregeln sicher anwenden"] },
  { gruppe: WF, bereich: "Geometrie", bausteine: [
    "Figuren und Körper benennen und beschreiben", "Mit Lineal und Geodreieck genau zeichnen und konstruieren", "Winkel messen und zeichnen",
    "Umfang und Flächeninhalt berechnen", "Volumen und Oberfläche von Körpern bestimmen"] },
];

// NRW: Kernlehrplan Mathematik Sekundarstufe I (Realschule 2022). Fünf prozessbezogene
// Kompetenzbereiche, vier Inhaltsfelder, Erwartungen bis zum Ende der Doppeljahrgangsstufen
// 5/6, 7/8 und 9/10. Die Zeilen sind eigene Kurzfassungen der Erwartungen, keine Wortlaute;
// der Wortlaut steht im Lehrplan (lehrplannavigator.nrw.de).
const NP = "NRW · Prozessbezogene Kompetenzen";
const N56 = "NRW · Ende Klasse 6";
const N78 = "NRW · Ende Klasse 8";
const N910 = "NRW · Ende Klasse 10";
const MATHE_NRW = [
  { gruppe: NP, bereich: "Operieren", bausteine: [
    "Rechenverfahren und Routineaufgaben hilfsmittelfrei sicher ausführen", "Zwischen Darstellungen wechseln (Text, Tabelle, Graph, Term)",
    "Digitale Werkzeuge sinnvoll einsetzen (Taschenrechner, Tabellenkalkulation, Geometriesoftware)"] },
  { gruppe: NP, bereich: "Modellieren", bausteine: [
    "Eine Sachsituation strukturieren und die Frage herausarbeiten", "Die Situation in ein mathematisches Modell übersetzen",
    "Im Modell rechnen und das Ergebnis auf die Situation zurückbeziehen", "Prüfen, ob Modell und Antwort zur Frage passen"] },
  { gruppe: NP, bereich: "Problemlösen", bausteine: [
    "Eine Problemsituation erkunden", "Einen Lösungsplan entwickeln und umsetzen", "Lösungsansätze reflektieren und vergleichen"] },
  { gruppe: NP, bereich: "Argumentieren", bausteine: [
    "Vermutungen aufstellen", "Zusammenhänge begründen (auf Bekanntes zurückgreifen)", "Argumentationen anderer nachvollziehen und beurteilen"] },
  { gruppe: NP, bereich: "Kommunizieren", bausteine: [
    "Sachverhalte und Lösungswege in Fachsprache erklären", "In Worten, Bildern und Symbolen darstellen", "Bearbeitungen anderer verstehen und besprechen"] },
  { gruppe: N56, bereich: "5/6 · Arithmetik/Algebra", bausteine: [
    "Grundrechenarten im Kopf und schriftlich ausführen und die Schritte nachvollziehbar darstellen",
    "Runden, Überschlag und Probe als Kontrolle nutzen", "Rechengesetze für vorteilhaftes Rechnen begründen und nutzen",
    "Sachsituationen in Rechenterme übersetzen und umgekehrt", "Variablen für einfache Zusammenhänge und Rechengesetze nutzen",
    "Teiler bestimmen und Teilbarkeitsregeln anwenden", "Brüche als Anteil, Operator, Quotient und Verhältnis deuten",
    "Bruchteil, Anteil und Ganzes im Kontext berechnen", "Brüche kürzen und erweitern", "Einfache Brüche addieren und subtrahieren",
    "Ganze Zahlen für Zustände und Veränderungen nutzen", "Zahlen in verschiedenen Darstellungen vergleichen und wechseln",
    "Größen schätzen, Einheiten wählen und umwandeln"] },
  { gruppe: N56, bereich: "5/6 · Funktionen", bausteine: [
    "Zusammenhang zweier Größen in Worten, Tabelle und Diagramm beschreiben", "Zusammenhänge in Sachproblemen erkennen und durch Rechnen lösen",
    "Muster in Zahlenfolgen erkunden und beschreiben", "Maßstäbe verstehen und Zeichnungen im Maßstab anfertigen"] },
  { gruppe: N56, bereich: "5/6 · Geometrie", bausteine: [
    "Grundbegriffe zur Beschreibung von Figuren und Körpern verwenden", "Dreiecke und Vierecke charakterisieren und einordnen",
    "Mit Zirkel, Lineal und Geodreieck genau zeichnen", "Symmetrische Figuren erzeugen, Symmetrieachsen finden",
    "Figuren im Koordinatensystem darstellen, verschieben und spiegeln", "Winkel schätzen, messen und benennen",
    "Umfang und Flächeninhalt von Rechteck, Dreieck und Vierecken berechnen", "Oberfläche und Volumen von Quadern berechnen",
    "Quader und Würfel als Netz, Schrägbild und Modell darstellen"] },
  { gruppe: N56, bereich: "5/6 · Stochastik", bausteine: [
    "Daten erheben und in Listen und Klassen ordnen", "Häufigkeiten in Tabellen und Diagrammen darstellen",
    "Mittelwert, Median und Spannweite bestimmen und deuten", "Diagramme lesen und kritisch beurteilen"] },
  { gruppe: N78, bereich: "7/8 · Arithmetik/Algebra", bausteine: [
    "Brüche multiplizieren und dividieren", "Rationale Zahlen auf der Zahlengeraden darstellen und ordnen",
    "Vorzeichenregeln herleiten und anwenden", "Variablen als Veränderliche, Platzhalter und Unbekannte deuten",
    "Terme für Zuordnungen, Flächen und Volumen aufstellen und umformen", "Lineare Gleichungen algebraisch lösen",
    "Binomische Formeln anwenden"] },
  { gruppe: N78, bereich: "7/8 · Funktionen", bausteine: [
    "Proportionale und antiproportionale Zuordnungen erkennen und nutzen", "Grundwert, Prozentwert und Prozentsatz unterscheiden und berechnen",
    "Prozent- und Zinsrechnung auf Sachprobleme anwenden", "Prozentuale Veränderungen mit Wachstumsfaktoren beschreiben"] },
  { gruppe: N78, bereich: "7/8 · Geometrie", bausteine: [
    "Geometrische Sätze zur Winkelbestimmung nutzen", "Umfang und Flächeninhalt ebener Figuren berechnen",
    "Prismen beschreiben und Oberfläche und Volumen bestimmen", "Mit Zirkel und Lineal konstruieren",
    "Dreiecke aus Seiten und Winkeln zeichnen und die Lösbarkeit begründen", "Geometrische Zusammenhänge mit dynamischer Software erkunden"] },
  { gruppe: N78, bereich: "7/8 · Stochastik", bausteine: [
    "Wahrscheinlichkeiten schätzen und bei einstufigen Zufallsversuchen bestimmen", "Laplace-Versuche von anderen Zufallsversuchen unterscheiden",
    "Zufallserscheinungen simulieren", "Spannweite und Quartile in Darstellungen deuten"] },
  { gruppe: N910, bereich: "9/10 · Arithmetik/Algebra", bausteine: [
    "Zahlen in Zehnerpotenz-Schreibweise darstellen", "Rationale und irrationale Zahlen unterscheiden", "Potenzgesetze anwenden",
    "Quadratwurzeln berechnen und überschlagen", "Lineare Gleichungen und Gleichungssysteme algebraisch und grafisch lösen",
    "Quadratische Gleichungen mit geeigneten Verfahren lösen", "Radizieren und Logarithmieren als Umkehrungen verstehen"] },
  { gruppe: N910, bereich: "9/10 · Funktionen", bausteine: [
    "Funktionen als eindeutige Zuordnungen beschreiben", "Lineare, quadratische und exponentielle Funktionen darstellen",
    "Lineares, quadratisches und exponentielles Wachstum unterscheiden", "Den Einfluss von Parametern auf den Graphen erklären",
    "Nullstellen quadratischer Funktionen berechnen", "Funktionen als Modell für Sachsituationen wählen und nutzen"] },
  { gruppe: N910, bereich: "9/10 · Geometrie", bausteine: [
    "Figuren maßstabsgetreu vergrößern und verkleinern", "Länge und Fläche bei Kreisen und Kreissektoren berechnen",
    "Oberfläche und Volumen von Körpern schätzen und berechnen", "Den Satz des Pythagoras beweisen und anwenden",
    "Trigonometrische Beziehungen im rechtwinkligen Dreieck nutzen", "Mit Ähnlichkeit Größen berechnen"] },
  { gruppe: N910, bereich: "9/10 · Stochastik", bausteine: [
    "Statistische Datenerhebungen planen und auswerten", "Zweistufige Zufallsversuche mit Baumdiagrammen darstellen",
    "Kombinatorische Überlegungen durchführen", "Wahrscheinlichkeiten mit Pfadregeln berechnen", "Daten und statistische Aussagen beurteilen"] },
];

const MATHE = [...DYSKALKULIE, ...MATHE_MSK, ...MATHE_NRW];

// Informatik: NRW-Kernlehrplan Sekundarstufe I (Wahlpflichtfach Informatik, Hauptschule 2023;
// die Inhaltsfelder gleichen denen der Klasse-5/6-Vorgabe; Gymnasium und Gesamtschule können im Zuschnitt
// abweichen). Vier Kompetenzbereiche, sechs Inhaltsfelder; eigene Kurzfassungen, keine Wortlaute.
const IP = "NRW · Prozessbezogene Kompetenzen";
const IF = "NRW · Inhaltsfelder";
const IA = "Allgemein (Nuvora-Vorschlag)";
const INFORMATIK = [
  { gruppe: IP, bereich: "Argumentieren", bausteine: [
    "Informatische Vorgehensweisen erläutern und begründen", "Lösungsansätze und Informatiksysteme nach Kriterien bewerten",
    "Eine eigene Position zu Auswirkungen von Informatiksystemen vertreten"] },
  { gruppe: IP, bereich: "Modellieren und Implementieren", bausteine: [
    "Den informatischen Kern eines Problems herausarbeiten (Abstraktion, Reduktion)", "Ein Modell entwickeln",
    "Das Modell blockbasiert oder textbasiert programmieren", "Das Ergebnis prüfen und selbstkritisch hinterfragen"] },
  { gruppe: IP, bereich: "Darstellen und Interpretieren", bausteine: [
    "Ergebnisse in passenden Darstellungen zeigen (Text, Diagramm, Grafik, Modell)", "Darstellungen anderer lesen und deuten"] },
  { gruppe: IP, bereich: "Kommunizieren und Kooperieren", bausteine: [
    "Vorgehen sach- und adressatengerecht dokumentieren", "Ein Problem im Team in Teilaufgaben zerlegen und zusammenführen",
    "Absprachen einhalten und sich gegenseitig helfen"] },
  { gruppe: IF, bereich: "Information und Daten", bausteine: [
    "Datenmengen anschaulich vergleichen", "Daten codieren und decodieren", "Substitutionsverfahren zum Verschlüsseln anwenden",
    "Verschlüsselungsverfahren unter Sicherheitsaspekten vergleichen"] },
  { gruppe: IF, bereich: "Algorithmen", bausteine: [
    "Handlungsvorschriften mit Sequenz, Verzweigung und Schleife darstellen", "Das Ergebnis eines Algorithmus durch Analyse ermitteln",
    "Einfache Algorithmen mit Variablen entwerfen und programmieren", "Einen Programmablaufplan oder ein Struktogramm in Programmcode überführen",
    "Algorithmen auf Funktionalität prüfen und Fehler finden"] },
  { gruppe: IF, bereich: "Automaten und formale Sprachen", bausteine: [
    "Zustände von Automaten erkennen", "Abläufe in Automaten erklären", "Einen Automaten für ein konkretes Problem entwickeln"] },
  { gruppe: IF, bereich: "Künstliche Intelligenz und maschinelles Lernen", bausteine: [
    "Das Grundprinzip eines Entscheidungsbaums erklären", "Ein Anwendungsbeispiel künstlicher Intelligenz beschreiben"] },
  { gruppe: IF, bereich: "Informatiksysteme", bausteine: [
    "Beispiele vernetzter Informatiksysteme aus dem Alltag nennen", "Dateien strukturiert ablegen und verwalten",
    "Erklären, wie vernetzte Systeme kommunizieren und Daten austauschen"] },
  { gruppe: IF, bereich: "Informatik, Mensch und Gesellschaft", bausteine: [
    "Das Recht auf informationelle Selbstbestimmung an Beispielen erklären", "Rechtliche Rahmen zum Schutz personenbezogener Daten benennen",
    "Formen von Datenmissbrauch an Beispielen darstellen", "Folgen im Umgang mit eigenen und fremden Daten beschreiben"] },
  { gruppe: IA, bereich: "Digitale Werkzeuge", bausteine: [
    "Textverarbeitung sicher bedienen", "Tabellenkalkulation für einfache Aufgaben nutzen", "Dateien ordnen, benennen und speichern"] },
  { gruppe: IA, bereich: "Problemlösen", bausteine: [
    "Ein Problem in Teilschritte zerlegen", "Eine Lösung planen und schrittweise umsetzen"] },
];

// Allgemeiner Plan: die sechs Entwicklungsbereiche der Entwicklungsplanung mit
// ihren Beobachtungsaspekten. Ein Aspekt ist keine Aufgabe, sondern etwas, das
// man beobachtet („Konzentration") — deshalb `aspekte` und keine `bausteine`.
const ALLGEMEIN = [
  { bereich: "Soziales Bedingungsfeld", bausteine: [], aspekte: [
    "Bildungsweg", "Familiäre Bedingungen / private Lebensbedingungen", "Lebensraum / Freizeit"] },
  { bereich: "Körperliche und motorische Fähigkeiten", bausteine: [], aspekte: [
    "Medizinische Diagnose, Therapien, Medikamente", "Äußeres Erscheinungsbild", "Mobilität / Grobmotorik",
    "Feinmotorik", "Sinneswahrnehmung"] },
  { bereich: "Kognitive Fähigkeiten", bausteine: [], aspekte: [
    "Merkfähigkeit", "Auffassungsfähigkeit", "Kategorienbildung", "Abstraktionsfähigkeit", "Transferfähigkeit",
    "Problemlösen", "Kreativität", "Lesefähigkeit", "Schreibfähigkeit", "Rechenfähigkeit"] },
  { bereich: "Sprachliche und kommunikative Fähigkeiten", bausteine: [], aspekte: [
    "Sprachliche Fähigkeiten", "Kommunikative Fähigkeiten", "Kontaktfähigkeit"] },
  { bereich: "Lern- und Arbeitsverhalten", bausteine: [], aspekte: [
    "Ordnung und Sorgfalt", "Arbeitstempo", "Ausdauer", "Belastbarkeit", "Konzentration", "Pünktlichkeit",
    "Flexibilität", "Arbeitsplanung", "Teamarbeit"] },
  { bereich: "Emotionale und soziale Fähigkeiten", bausteine: [], aspekte: [
    "Gefühlserleben", "Gefühlsausdruck", "Äußern von Bedürfnissen", "Selbstkonzept", "Selbstvertrauen",
    "Selbstständigkeit", "Selbststeuerung", "Durchsetzungsvermögen", "Interesse", "Antrieb / Motivation",
    "Eigeninitiative", "Entscheidungsfähigkeit"] },
];

/** Die Aussage, die der Hochhaus-Test einschätzt (Dyskalkulie-Grundlagen, Stellenwert und Zahlenraum). */
export const HOCHHAUS_ITEM = { bereich: "Stellenwert und Zahlenraum", aussage: "Sich im Zahlenraum bis 100 und 1000 orientieren" };

export const FACH_VORLAGEN = { Mathematik: MATHE, Informatik: INFORMATIK };
export const FAECHER = Object.keys(FACH_VORLAGEN);

/** Das Fach eines Kurses als Vorlagen-Fach: „Mathe“, „Mathematik“ → Mathematik, „Info“, „Informatik“ → Informatik;
 *  sonst `null` (ein Fach ohne Vorlage). Der Kurs hat sein Fach schon — es wird nicht ein zweites Mal gefragt. */
export function fachVonKurs(fach) {
  const f = (fach || "").trim().toLowerCase();
  if (f.startsWith("mathe")) return "Mathematik";
  if (f.startsWith("info")) return "Informatik";
  return null;
}

/** Bereiche und ihre Bausteine für einen Plan; ein Fach ohne Vorlage hat keine. */
export function bereicheFuer(art, fach) {
  if (art === "allgemein") return ALLGEMEIN;
  return FACH_VORLAGEN[(fach || "").trim()] || [];
}

export const leeresZiel = (bereich = "", ziel = "") => ({
  bereich, ausgangslage: "", ziel, massnahme: "", zeitraum: "", ergebnis: "", erreicht: "",
});

export const leererPlan = () => ({
  staerken: "", foerderbereiche: "", interessen: "", besonderheiten: "", absprache_lehrkraft: "",
  absprache_kind: "", ausserschulisch: "", bisherige_massnahmen: "", familie: "", zusammenarbeit_eltern: "",
  lernstand: "", einschaetzung: {}, ziele: [], beobachtungen: [], eltern: { datum: "", weg: "" },
});

const nummer = (x) => String(x).replace(".", ",");

/**
 * Vorschläge für die Ausgangslage aus dem, was Nuvora über das Kind weiß.
 * `teil` ist ein Eintrag aus /api/personen/{id}/auswertung (ein Kurs): Themenstand
 * (Prozent je Thema, `null` = zu wenig für eine Aussage) und Noten je Halbjahr.
 * Gerechnet wird hier nichts neu — nur sortiert und in Sätze gefasst.
 */
export function vorschlaege(teil) {
  const themen = (teil?.themen || []).filter((t) => t && t.pct != null);
  const name = (t) => t.thema || t.name || "";
  const staerken = themen.filter((t) => t.pct >= 75).map((t) => ({ text: name(t), pct: Math.round(t.pct) }));
  const luecken = themen.filter((t) => t.pct < 50).sort((a, b) => a.pct - b.pct)
    .map((t) => ({ bereich: name(t), ausgangslage: `Stand im Thema „${name(t)}“: ${Math.round(t.pct)} %`, pct: Math.round(t.pct) }));
  const noten = Object.entries(teil?.noten || {}).filter(([, n]) => n != null)
    .map(([hj, n]) => `Note ${hj}. Halbjahr: ${nummer(n)}`);
  return { staerken, luecken, noten };
}

/** Die Aussagen, die zu einem Bereich eingeschätzt werden: bei Fachplänen die
 *  Förderbausteine („Das Kind kann …"), beim allgemeinen Plan die Aspekte. */
export const aussagen = (art, b) => (art === "allgemein" ? b.aspekte || [] : b.bausteine || []);
export const einKey = (bereich, aussage) => `${bereich}|${aussage}`;

/**
 * Aus den Einschätzungen (0 = nicht sicher / Förderbedarf, 1 = teils, 2 = sicher /
 * Stärke) werden Stärken und Förderziele abgeleitet — als Vorschlag, den die
 * Lehrkraft danach bearbeitet. Fachplan: jede unsichere Aussage ein Ziel. Allgemeiner
 * Plan: die zwei Bereiche mit den meisten Auffälligkeiten (die Vorlage verlangt
 * „nicht mehr als 2" vorrangige), die Aspekte stehen als Beobachtung.
 */
export function ausEinschaetzung(art, bereiche, ratings) {
  const r = ratings || {};
  const staerken = [];
  const ziele = [];
  if (art !== "allgemein") {
    for (const b of bereiche) {
      const offen = [];
      for (const a of aussagen(art, b)) {
        const w = r[einKey(b.bereich, a)];
        if (w === 2) staerken.push(a);
        if (w === 0) offen.push(a);
      }
      // Abgestuft: die Teilkompetenzen eines Themas bauen aufeinander auf. Ein Ziel
      // gilt der ERSTEN unsicheren — was dahinter steht, hängt davon ab und steht nur
      // als Hinweis in der Ausgangslage, nicht als eigenes Ziel.
      if (offen.length) {
        const rest = offen.slice(1);
        ziele.push({
          // überprüfbar formuliert (Zeitraum und Maßstab stehen dabei, die Lehrkraft schärft nach)
          ...leeresZiel(b.bereich, `${offen[0]} — sicher beherrschen (mindestens 4 von 5 Aufgaben richtig)`),
          zeitraum: "bis zum nächsten Elterngespräch",
          ausgangslage: `Einschätzung der Lehrkraft: noch nicht sicher${rest.length ? `. Danach: ${rest.join("; ")}` : ""}`,
        });
      }
    }
    return { staerken, ziele };
  }
  const bedarf = bereiche.map((b, i) => ({
    b, i, offen: aussagen(art, b).filter((a) => r[einKey(b.bereich, a)] === 0),
    stark: aussagen(art, b).filter((a) => r[einKey(b.bereich, a)] === 2),
  }));
  for (const x of bedarf) if (x.stark.length) staerken.push(`${x.b.bereich}: ${x.stark.join(", ")}`);
  const vorn = bedarf.filter((x) => x.offen.length).sort((a, b) => b.offen.length - a.offen.length || a.i - b.i).slice(0, 2);
  if (vorn.length) {
    ziele.push({
      ...leeresZiel(vorn.map((x) => x.b.bereich).join(" · ")),
      ausgangslage: vorn.map((x) => `${x.b.bereich}: ${x.offen.join(", ")}`).join("\n"),
    });
  }
  return { staerken, ziele };
}

/** Formulierungshilfen: kurze Bausteine zum Anklicken, je Feld. Sie sind
 *  Anregungen in der Ich-/Sachsprache der Pläne, keine fertigen Urteile über Kinder. */
/** Absprachen, die bei Klassenarbeiten gelten — Anregungen zum Anklicken (die Lehrkraft schreibt sie um). */
export const ARBEIT_HINWEISE = [
  "bearbeitet mindestens die Hälfte der Aufgaben", "bekommt die Aufgaben in Teilschritten", "darf eine Formelsammlung benutzen",
  "bekommt Aufgaben vorgelesen und erklärt", "bearbeitet zuerst die Grundaufgaben", "bekommt zusätzliche Zeit",
];

export const FORMULIERUNGEN = {
  staerken: [
    "arbeitet motiviert und ausdauernd", "hilft anderen gern", "zeigt gute Ideen und denkt selbstständig",
    "arbeitet sorgfältig", "kann sich gut in Gruppen einbringen", "nimmt Rückmeldungen gut an",
    "löst Aufgaben mit eigenen Wegen", "fragt nach, wenn etwas unklar ist",
  ],
  massnahme: [
    "zusätzliche Übungsaufgaben mit Rückmeldung", "Partnerarbeit mit einem sicheren Kind", "Förderunterricht",
    "Wochenplan mit festen Übungszeiten", "Lernkarten / Karteikarten", "Erklärung mit anderen Darstellungen",
    "kürzere Arbeitsschritte, regelmäßige Rückfragen", "Nachteilsausgleich (z. B. mehr Zeit)",
  ],
  ausgangslage: [
    "arbeitet nur mit Hilfestellung", "macht häufig Flüchtigkeitsfehler", "verliert beim Bearbeiten den Faden",
    "Ergebnis der letzten Arbeit unter 50 %", "kommt mit dem Arbeitstempo nicht mit", "zeigt Unsicherheit beim Anfangen",
  ],
  // Ziele sind überprüfbar: ein Zahlenwert oder ein Zeitpunkt, an dem man nachsehen kann.
  ziel: [
    "meldet sich mindestens 3-mal pro Stunde freiwillig", "zeigt in jeder Stunde mindestens 3-mal, dass die Aufgabe verstanden wurde",
    "bis zum nächsten Gespräch zeigt sich eine Verbesserung bei …", "kann die Aufgaben selbstständig beginnen",
    "erreicht in der nächsten Arbeit mindestens 50 %", "hält die Aufmerksamkeit 15 Minuten",
    "erklärt den Lösungsweg mit eigenen Worten", "bringt das Material an mindestens 4 von 5 Tagen vollständig mit",
    "löst täglich 5 Übungsaufgaben und zeigt sie vor", "schreibt bis zur nächsten Arbeit jede Woche eine Lernkarte",
  ],
  zeitraum: [
    "bis zum nächsten Elterngespräch", "bis zur nächsten Klassenarbeit", "4 Wochen", "bis zu den nächsten Ferien",
    "bis zum Halbjahresende", "bis zur Zeugniskonferenz", "laufend, Überprüfung nach 6 Wochen",
  ],
  ergebnis: [
    "Beim nächsten Gespräch wird sich die Entwicklung zeigen — bis dahin wird weiter geübt.", "Ziel erreicht", "deutliche Fortschritte, weiter üben", "kleine Fortschritte", "Ziel nicht erreicht — Maßnahme anpassen",
  ],
  absprache_lehrkraft: [
    "Ich gebe zusätzliche Erklärungen und Beispiele.", "Ich kontrolliere regelmäßig den Lernstand.",
    "Ich biete eine Sprechzeit an.", "Ich gebe Rückmeldung zu den Übungsaufgaben.",
  ],
  absprache_kind: [
    "Ich bereite mich auf jede Stunde vor.", "Ich frage nach, wenn ich etwas nicht verstehe.",
    "Ich bearbeite die Übungsaufgaben regelmäßig.", "Ich bringe mein Material vollständig mit.",
  ],
  ausserschulisch: ["Lerntherapie", "Nachhilfe", "Beratungsstelle", "Ergotherapie", "Logopädie", "Hausaufgabenbetreuung"],
  beobachtung: [
    "arbeitet selbstständig an", "benötigt Hilfe bei", "zeigt deutliche Fortschritte bei",
    "lässt sich leicht ablenken bei", "arbeitet gut mit anderen zusammen bei",
  ],
};

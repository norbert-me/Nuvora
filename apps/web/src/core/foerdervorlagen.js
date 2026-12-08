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

const MATHE = [
  { bereich: "Zahlverständnis und Stellenwert", bausteine: [
    "Zahlen lesen, schreiben und am Zahlenstrahl verorten",
    "Stellenwerte benennen und Zahlen zerlegen",
    "Zahlen vergleichen und ordnen (auch negative Zahlen)",
  ] },
  { bereich: "Grundrechenarten und Kopfrechnen", bausteine: [
    "Einmaleins sicher und automatisiert abrufen",
    "Addieren und Subtrahieren im Kopf mit Rechenvorteilen",
    "Schriftlich addieren und subtrahieren",
    "Schriftlich multiplizieren und dividieren",
  ] },
  { bereich: "Brüche, Dezimalzahlen, Prozente", bausteine: [
    "Brüche als Anteile darstellen und am Zahlenstrahl zeigen",
    "Brüche kürzen und erweitern",
    "Brüche und Dezimalzahlen ineinander umwandeln",
    "Prozentwert, Grundwert und Prozentsatz bestimmen",
  ] },
  { bereich: "Terme und Gleichungen", bausteine: [
    "Terme aufstellen und vereinfachen",
    "Einfache Gleichungen durch Umformen lösen (Waagemodell)",
    "Vorzeichenregeln sicher anwenden",
  ] },
  { bereich: "Größen und Messen", bausteine: [
    "Einheiten umrechnen (Länge, Gewicht, Zeit, Geld)",
    "Umfang und Flächeninhalt berechnen",
    "Volumen und Oberfläche von Körpern bestimmen",
  ] },
  { bereich: "Geometrie", bausteine: [
    "Figuren und Körper benennen und beschreiben",
    "Mit Lineal und Geodreieck genau zeichnen und konstruieren",
    "Winkel messen und zeichnen",
  ] },
  { bereich: "Zuordnungen, Funktionen und Daten", bausteine: [
    "Tabellen und Diagramme lesen und zeichnen",
    "Proportionale Zuordnungen erkennen und rechnen",
    "Mittelwert und Häufigkeiten bestimmen",
  ] },
  { bereich: "Sachaufgaben und Problemlösen", bausteine: [
    "Einen Aufgabentext in eine Rechnung übersetzen",
    "Den Lösungsweg nachvollziehbar aufschreiben",
    "Das Ergebnis auf Sinnhaftigkeit prüfen",
  ] },
];

const INFORMATIK = [
  { bereich: "Algorithmen und Programmieren", bausteine: [
    "Einen Ablauf als Programmablaufplan darstellen",
    "Schleifen und Verzweigungen verwenden",
    "Fehler im Programm finden und beheben",
  ] },
  { bereich: "Daten und Codierung", bausteine: [
    "Binärzahlen und Codierung von Zeichen verstehen",
    "Daten in Tabellen ordnen und auswerten",
  ] },
  { bereich: "Informatiksysteme und Netze", bausteine: [
    "Den Aufbau eines Computers beschreiben (Eingabe, Verarbeitung, Ausgabe)",
    "Grundlagen von Netzwerken und Internet erklären",
  ] },
  { bereich: "Digitale Werkzeuge", bausteine: [
    "Textverarbeitung sicher bedienen",
    "Tabellenkalkulation für einfache Aufgaben nutzen",
    "Dateien ordnen, benennen und speichern",
  ] },
  { bereich: "Datenschutz und Gesellschaft", bausteine: [
    "Sichere Passwörter wählen und Daten schützen",
    "Folgen digitaler Medien einschätzen",
  ] },
  { bereich: "Problemlösen und Modellieren", bausteine: [
    "Ein Problem in Teilschritte zerlegen",
    "Eine Lösung planen und schrittweise umsetzen",
  ] },
];

const ALLGEMEIN = [
  { bereich: "Soziale Kompetenzen", bausteine: [
    "Konflikte ohne Gewalt lösen (Konfliktfähigkeit)",
    "Vereinbarte Regeln verstehen und einhalten",
    "In Gruppenarbeit kooperieren",
    "Eigene Anliegen und Gefühle angemessen äußern",
    "Verhalten im Unterricht und in offenen Situationen (Pause, Wege)",
  ] },
  { bereich: "Arbeitsverhalten", bausteine: [
    "Ausdauer und Konzentration bei Aufgaben halten",
    "Arbeitsmaterial vollständig und geordnet mitbringen",
    "Hausaufgaben zuverlässig erledigen",
    "Das Arbeitstempo einteilen (Zeitplanung)",
    "Selbstvertrauen in die eigene Leistung aufbauen",
    "Pünktlichkeit",
  ] },
];

export const FACH_VORLAGEN = { Mathematik: MATHE, Informatik: INFORMATIK };
export const FAECHER = Object.keys(FACH_VORLAGEN);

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
  ziele: [], beobachtungen: [], eltern: { datum: "", weg: "" },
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

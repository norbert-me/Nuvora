// Standort-Schnellcheck Sekundarstufe I, Niveaustufen E bis G — Aufgaben aus den
// „Diagnoseaufgaben zu Zahl- und Operationsvorstellungen“ des LISUM Berlin-Brandenburg, gekürzt und
// so abgeändert, dass sie sich am Bildschirm automatisch prüfen lassen (die Vorlagen verlangen oft
// Begründen, Zeichnen oder Rechenwege — das fehlt hier).
//
// ── Herkunft und Lizenz ──────────────────────────────────────────────────────────────────
// Bearbeitung von: LISUM (Landesinstitut für Schule und Medien Berlin-Brandenburg): Materialien zur
// Diagnose und Förderung im Mathematikunterricht, Leitidee „Zahlen und Operationen“, Diagnoseaufgaben
// Sekundarstufe I (E bis G), 2021/2023. Lizenz der Vorlagen: CC BY-SA 4.0
// (https://creativecommons.org/licenses/by-sa/4.0/). Änderungen: Aufgaben ausgewählt, Zahlen und
// Formulierungen angepasst, offene Teile in prüfbare Fragen gewandelt.
// Diese Datei steht deshalb unter CC BY-SA 4.0 — anders als der übrige Quelltext (CC BY-NC 4.0)
// und anders als `standortcheck.js` (CC BY-NC-SA 4.0). Wer sie weitergibt oder bearbeitet, tut das
// unter CC BY-SA 4.0 und nennt das LISUM.
//
// `niveau` ist die Stufe des Rahmenlehrplans der Vorlage (E, F, G); `bereich` und `aussage` stehen in
// der Mathe-Vorlage des Förderplans (der Test `standortcheck.test.js` hält das fest).

export const QUELLE_LISUM = "Aufgaben nach LISUM Berlin-Brandenburg, Diagnoseaufgaben Zahlen und Operationen (Sek I, E–G), CC BY-SA 4.0 — ausgewählt, abgeändert und für den Bildschirm angepasst";

const N56 = "5/6 · Arithmetik/Algebra", N78 = "7/8 · Arithmetik/Algebra", F78 = "7/8 · Funktionen", N910 = "9/10 · Arithmetik/Algebra";
// `ab` = Mindestklasse: eine Aufgabe zu irrationalen Zahlen sagt über ein Kind in Klasse 6 nichts aus
// (und gehört nicht in dessen Förderplan). Ohne Kurs-Klassenstufe werden alle gezeigt.
const AB = { E: 7, F: 9, G: 10 };
const AB_AUSNAHME = { "Im Fahrstuhl": 5, "Ordne der Größe": 6, "Welche Zahl ist gleich 0,61": 6, "8 · 10⁵": 8, "Ein See hat": 8, "Mirko": 7, "Jana": 7 };
const L = (niveau, bereich, aussage, typ, frage, loesung, extra = {}) => {
  const k = Object.keys(AB_AUSNAHME).find((x) => frage.startsWith(x));
  return { block: "sek1", niveau, bereich, aussage, typ, frage, loesung, ab: k ? AB_AUSNAHME[k] : AB[niveau], ...extra };
};

export const AUFGABEN_LISUM = [
  // ── Niveaustufe E ──
  L("E", N78, "Rationale Zahlen auf der Zahlengeraden darstellen und ordnen", "reihe",
    "Ordne der Größe nach, die kleinste zuerst (mit Semikolon trennen): 6; −6; 0,4; −0,5; −5; 5", [-6, -5, -0.5, 0.4, 5, 6]),
  L("E", N56, "Ganze Zahlen für Zustände und Veränderungen nutzen", "wahl",
    "Im Fahrstuhl eines Parkhauses zeigt die Anzeige „−2“. Was bedeutet das?", 1,
    { optionen: ["Zwei Etagen über dem Erdgeschoss", "Zwei Etagen unter dem Erdgeschoss", "Die zweite Etage von oben", "Nichts Besonderes"] }),
  L("E", N78, "Vorzeichenregeln herleiten und anwenden", "zahl", "(−3) + (+7) = ?", 4),
  L("E", N78, "Vorzeichenregeln herleiten und anwenden", "zahl", "(−2) − (−3) = ?", 1),
  L("E", F78, "Prozent- und Zinsrechnung auf Sachprobleme anwenden", "zahl",
    "Mirko hat 15,00 € geschenkt bekommen und legt 10 % davon in die Spardose. Wie viel Euro hat er noch zum Ausgeben?", 13.5),
  L("E", F78, "Grundwert, Prozentwert und Prozentsatz unterscheiden und berechnen", "zahl",
    "Jana möchte ein Fahrrad für 300 € kaufen. Sie hat schon 70 % angespart. Wie viel Euro fehlen ihr noch?", 90),
  L("E", N56, "Zahlen in verschiedenen Darstellungen vergleichen und wechseln", "wahl", "Welche Zahl ist gleich 0,61?", 0,
    { optionen: ["61 %", "6,1", "61/10", "1/3"] }),

  // ── Niveaustufe F ──
  L("F", N910, "Zahlen in Zehnerpotenz-Schreibweise darstellen", "zahl", "8 · 10⁵ = ?", 800000),
  L("F", N910, "Potenzgesetze anwenden", "zahl", "(−2)⁵ = ?", -32),
  L("F", N910, "Rationale und irrationale Zahlen unterscheiden", "wahl", "Ist −4 eine rationale Zahl?", 0,
    { optionen: ["Ja, −4 ist rational und auch eine ganze Zahl", "Nein, −4 ist nur eine ganze Zahl", "Nein, −4 ist keine Zahl dieser Art"] }),
  L("F", F78, "Prozentuale Veränderungen mit Wachstumsfaktoren beschreiben", "zahl",
    "Ein See hat 2 400 m² Wasserfläche. Jedes Jahr nimmt sie um 20 % ab. Wie groß ist die Fläche nach 3 Jahren (in m²)?", 1228.8),
  L("F", N910, "Radizieren und Logarithmieren als Umkehrungen verstehen", "zahl",
    "Ein Würfel hat das Volumen 3,375 cm³. Wie lang ist eine Kante (in cm)?", 1.5),

  // ── Niveaustufe G ──
  L("G", N910, "Potenzgesetze anwenden", "wahl", "7⁻² = ?", 1, { optionen: ["−49", "1/49", "49", "−14"] }),
  L("G", N910, "Quadratwurzeln berechnen und überschlagen", "zahl", "√16 = ?", 4),
  L("G", N910, "Rationale und irrationale Zahlen unterscheiden", "wahl", "Welche dieser Zahlen ist irrational?", 2,
    { optionen: ["√36", "−√16", "√3", "1,44"] }),
];

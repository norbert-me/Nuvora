// Standort-Schnellcheck: kurze Aufgaben je Teilkompetenz, am Bildschirm zu bearbeiten und
// automatisch auszuwerten — aus den Standortbestimmungen von „Mathe sicher können“ gekürzt
// und angepasst.
//
// ── Herkunft und Lizenz ──────────────────────────────────────────────────────────────────
// Die Aufgaben dieser Datei sind eine BEARBEITUNG (gekürzt, umformuliert, für den Bildschirm
// angepasst; nicht alle Teile der Vorlagen lassen sich automatisch prüfen — Erklären, Zeichnen,
// Rechengeschichten schreiben fehlen) von:
//   Selter, Prediger, Nührenbörger & Hußmann (Hrsg.): Mathe sicher können. Diagnose- und
//   Förderkonzept zur Sicherung mathematischer Basiskompetenzen (2. Auflage), Bausteine N1–N8,
//   B1–B4, P, D1–D4, DB. DZLM / TU Dortmund. Open Educational Resources unter
//   mathe-sicher-koennen.dzlm.de. Lizenz: CC BY-NC-SA 4.0 (Namensnennung – Nicht kommerziell –
//   Weitergabe unter gleichen Bedingungen), https://creativecommons.org/licenses/by-nc-sa/4.0/
// Diese Datei steht deshalb — anders als der übrige Quelltext (CC BY-NC 4.0) — unter
// CC BY-NC-SA 4.0. Wer sie weitergibt oder weiterbearbeitet, tut das unter denselben Bedingungen.
//
// Jede Aufgabe prüft EINE Teilkompetenz der Mathe-Vorlage des Förderplans (`bereich` und
// `aussage` müssen dort wörtlich stehen — der Test `standortcheck.test.js` hält das fest).
import { einKey } from "./foerdervorlagen.js";
import { AUFGABEN_LISUM, QUELLE_LISUM } from "./standortcheckLisum.js";

export const QUELLE = "Mathe sicher können (DZLM, TU Dortmund), CC BY-NC-SA 4.0 — Aufgaben gekürzt und für den Bildschirm angepasst";

export const BLOECKE = [
  { key: "zahlen", name: "Natürliche Zahlen" },
  { key: "brueche", name: "Brüche und Prozente" },
  { key: "dezimal", name: "Dezimalzahlen" },
  { key: "sek1", name: "Sek I: Zahlen und Operationen (Niveaustufen E–G)" },
];

/** Namensnennung je Block: die Aufgaben stammen aus zwei Quellen mit verschiedener Lizenz. */
export const quelleFuer = (block) => (block === "sek1" ? QUELLE_LISUM : QUELLE);

// typ: "zahl" (Zahl eintippen), "bruch" (Bruch a/b; exakt = genau diese Darstellung, sonst gleicher Wert),
//      "wahl" (eine Antwort ankreuzen, loesung = Index), "strahl" (Stelle auf dem Zahlenstrahl anklicken),
//      "reihe" (Zahlen der Reihe nach, mit Semikolon oder Leerzeichen getrennt; loesung = Liste).
const I = (block, bereich, aussage, typ, frage, loesung, extra = {}) => ({ block, bereich, aussage, typ, frage, loesung, ...extra });

export const AUFGABEN = [
  // ── Natürliche Zahlen ──
  I("zahlen", "N1 · Stellenwertverständnis", "Zahlen mit Material (Plättchen, Stellenwerttafel) darstellen und lesen", "zahl",
    "Welche Zahl steht in der Stellenwerttafel? T = 2, H = 0, Z = 8, E = 6", 2086),
  I("zahlen", "N1 · Stellenwertverständnis", "Bündeln und Entbündeln", "zahl", "Zur Zahl 213 kommen 3 Zehner dazu. Welche Zahl ist es jetzt?", 243),
  I("zahlen", "N2 · Zahlenstrahl", "Zahlen am Zahlenstrahl ablesen und eintragen", "strahl",
    "Markiere auf dem Zahlenstrahl, wo die 54 ungefähr liegt.", { ziel: 54, von: 0, bis: 100, toleranz: 8 }),
  I("zahlen", "N2 · Zahlenstrahl", "Zahlen vergleichen und ordnen", "wahl", "Welche Zahl ist die größte?", 1,
    { optionen: ["4 085", "4 580", "4 058", "485"] }),
  I("zahlen", "N2 · Zahlenstrahl", "Nachbarzahlen nennen und in Schritten zählen", "zahl", "Zähle in 25er-Schritten weiter: 75, 100, 125, …", 150),
  I("zahlen", "N3 · Addition und Subtraktion verstehen", "Zu Rechnungen passende Situationen finden und umgekehrt (Plus und Minus)", "wahl",
    "Welche Rechengeschichte passt zu 800 − 300 = ?", 1, { optionen: [
      "Leonie läuft erst 300 m, dann noch 800 m. Wie viele Meter sind es zusammen?",
      "Leonie läuft einen 800-m-Lauf und hat schon 300 m geschafft. Wie viele Meter fehlen noch?",
      "Leonie ist 800 m gelaufen und läuft 300 m weiter. Wie viele Meter sind es dann?"] }),
  I("zahlen", "N4 · Multiplikation und Division verstehen", "Zu Malaufgaben Situationen finden", "wahl",
    "Drei Beutel mit je 4 Äpfeln. Welche Aufgabe passt?", 1, { optionen: ["3 + 4", "3 · 4", "12 − 3", "4 : 3"] }),
  I("zahlen", "N5 · Verständig addieren und subtrahieren", "Sicher im Kopf addieren und subtrahieren und den Rechenweg erklären", "zahl",
    "Rechne im Kopf: 398 + 47", 445),
  I("zahlen", "N6 · Verständig multiplizieren und dividieren", "Einmaleins und Umkehraufgaben sicher abrufen", "zahl", "56 : 7 = ?", 8),
  I("zahlen", "N7 · Schriftlich addieren und subtrahieren", "Schriftlich addieren und das Verfahren erklären", "zahl", "Rechne schriftlich: 638 + 547", 1185),
  I("zahlen", "N8 · Schriftlich multiplizieren und dividieren", "Schriftlich multiplizieren und das Verfahren erklären", "zahl", "Rechne schriftlich: 47 · 36", 1692),

  // ── Brüche und Prozente ──
  I("brueche", "B1 · Brüche als Anteile", "Anteile vom Ganzen darstellen und benennen", "bruch",
    "Das Rechteck ist in 8 gleich große Felder geteilt, 3 Felder sind grau. Welcher Anteil ist grau? (z. B. 1/4)", "3/8", { bild: { felder: 8, grau: 3 }, exakt: true }),
  I("brueche", "B1 · Brüche als Anteile", "Anteile von Mengen bestimmen", "zahl", "Wie viel Euro sind 3/4 von 20 €?", 15),
  I("brueche", "B2 · Gleichwertige Brüche", "Durch Erweitern und Kürzen gleichwertige Brüche bilden", "bruch", "Erweitere 3/5 mit 7.", "21/35", { exakt: true }),
  I("brueche", "B2 · Gleichwertige Brüche", "Brüche und Prozente ineinander umwandeln", "zahl", "Wie viel Prozent sind 3/4?", 75),
  I("brueche", "B3 · Brüche und Prozente ordnen", "Brüche gleichnamig machen", "zahl", "Mache 3/4 und 2/3 gleichnamig. Welcher Nenner ist der kleinste, der passt?", 12),
  I("brueche", "B3 · Brüche und Prozente ordnen", "Brüche und Prozente vergleichen und ordnen", "wahl", "Welcher Bruch ist größer?", 0, { optionen: ["5/8", "3/5", "beide gleich groß"] }),
  I("brueche", "B4 · Mit Brüchen rechnen", "Addition und Subtraktion von Brüchen verstehen und ausführen", "bruch", "1/2 + 1/3 = ?", "5/6"),
  I("brueche", "P · Verständig Prozentrechnen", "Prozentwert und Prozentsatz abschätzen und bestimmen", "zahl", "Wie viel sind 25 % von 80?", 20),
  I("brueche", "P · Verständig Prozentrechnen", "Grundwert abschätzen und bestimmen", "zahl", "15 Mädchen sind 60 % der Klasse. Wie viele Kinder hat die Klasse?", 25),

  // ── Dezimalzahlen ──
  I("dezimal", "D1 · Stellenwerte von Dezimalzahlen", "Stellenwerte bei Dezimalzahlen verstehen", "zahl",
    "5 Einer, 1 Zehntel, 7 Hundertstel und 9 Tausendstel — wie heißt die Zahl?", 5.179),
  I("dezimal", "D2 · Dezimalzahlen ordnen", "Nachbarzahlen nennen und in Schritten zählen", "zahl", "Zähle in Zehntel-Schritten weiter: 2,7 – 2,8 – 2,9 – …", 3),
  I("dezimal", "D2 · Dezimalzahlen ordnen", "Dezimalzahlen vergleichen und ordnen", "wahl", "Welche Zahl ist größer?", 0, { optionen: ["0,6", "0,45"] }),
  I("dezimal", "D3 · Dezimalzahlen addieren und subtrahieren", "Am Zahlenstrahl und schriftlich addieren und subtrahieren", "zahl", "Rechne schriftlich: 17,45 − 3,8", 13.65),
  I("dezimal", "D4 · Dezimalzahlen multiplizieren und dividieren", "Mit Zehnerzahlen multiplizieren und dividieren", "zahl", "37,2 · 100 = ?", 3720),
  I("dezimal", "D4 · Dezimalzahlen multiplizieren und dividieren", "Mit natürlichen Zahlen multiplizieren und dividieren", "zahl", "0,6 · 4 = ?", 2.4),
  I("dezimal", "DB · Dezimalzahlen und Brüche", "Einfache Dezimalzahlen und Brüche ineinander umwandeln", "bruch", "Schreibe 0,25 als Bruch, soweit wie möglich gekürzt.", "1/4", { exakt: true }),
].concat(AUFGABEN_LISUM).map((a, i) => ({ id: i + 1, ...a }));

/** Klassenstufe aus dem Jahrgang eines Kurses: „7“ → 7, „7/8“ → 7 (die niedrigere, damit Förderkinder nicht überfordert werden), sonst null. */
export const stufeVon = (jahrgang) => { const m = /\d+/.exec(String(jahrgang || "")); return m ? Number(m[0]) : null; };

/** Aufgaben eines Blocks; mit Klassenstufe nur die, die dort schon dran waren (`ab`). */
export const aufgabenFuer = (block, stufe = null) => AUFGABEN.filter((a) => a.block === block && (!stufe || !a.ab || a.ab <= stufe));

/** `n` Aufgaben gleichmäßig über den Block verteilt, je Teilkompetenz höchstens eine — nicht einfach die ersten n. */
function verteilt(liste, n) {
  const eine = [...new Map(liste.map((a) => [`${a.bereich}|${a.aussage}`, a])).values()];
  if (eine.length <= n) return eine;
  return Array.from({ length: n }, (_, i) => eine[Math.floor((i * eine.length) / n)]);
}

/** Schnellstart: wenige Aufgaben quer durch die Grundlagen, passend zur Klassenstufe. Grundlagen (MSK) gelten für jedes Kind,
 *  Sek-I-Aufgaben nur, soweit die Klasse sie schon hatte. */
export function schnellAufgaben(stufe = null) {
  const n = !stufe || stufe <= 5 ? { zahlen: 6, brueche: 3, dezimal: 2, sek1: 0 }
    : stufe <= 7 ? { zahlen: 3, brueche: 4, dezimal: 3, sek1: 4 }
      : { zahlen: 2, brueche: 3, dezimal: 2, sek1: 6 };
  return ["zahlen", "brueche", "dezimal", "sek1"].flatMap((b) => verteilt(aufgabenFuer(b, stufe), n[b]));
}

/** Eintippte Zahl lesen: Komma oder Punkt, Leerzeichen als Tausendertrenner, − oder - als Vorzeichen. */
export function zahlLesen(text) {
  const s = String(text ?? "").trim().replace(/[\s  ']/g, "").replace(/−/g, "-").replace(",", ".");
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null;
  return Number(s);
}

/** Bruch a/b lesen (auch „a : b“ und mit Leerzeichen); b ≠ 0. */
export function bruchLesen(text) {
  const m = String(text ?? "").trim().replace(/\s+/g, "").replace(":", "/").match(/^(-?\d+)\/(\d+)$/);
  if (!m || Number(m[2]) === 0) return null;
  return { z: Number(m[1]), n: Number(m[2]) };
}

const gleich = (a, b) => Math.abs(a - b) < 1e-9;

/** Ist die Antwort richtig? `antwort`: Text (zahl, bruch), Index (wahl) oder Zahl auf der Achse (strahl). */
export function pruefe(a, antwort) {
  if (antwort === null || antwort === undefined || antwort === "") return false;
  if (a.typ === "wahl") return Number(antwort) === a.loesung;
  if (a.typ === "strahl") return Math.abs(Number(antwort) - a.loesung.ziel) <= a.loesung.toleranz;
  if (a.typ === "zahl") { const z = zahlLesen(antwort); return z !== null && gleich(z, a.loesung); }
  if (a.typ === "reihe") {
    const z = String(antwort).split(/[;\s]+/).filter(Boolean).map(zahlLesen);
    return z.length === a.loesung.length && z.every((x, i) => x !== null && gleich(x, a.loesung[i]));
  }
  if (a.typ === "bruch") {
    const b = bruchLesen(antwort), l = bruchLesen(a.loesung);
    if (!b || !l) return false;
    return a.exakt ? b.z === l.z && b.n === l.n : b.z * l.n === l.z * b.n;
  }
  return false;
}

/**
 * antworten: { aufgabenId: Antwort }. Rückgabe: Stufen für den Förderplan (2 sicher, 0 noch nicht sicher —
 * eine Aufgabe je Teilkompetenz sagt „ja“ oder „nein“, kein „teils“), Zähler und je Aufgabe das Urteil.
 */
export function auswerten(aufgaben, antworten) {
  const ratings = {}, urteile = [], niveaus = {};
  let richtig = 0;
  for (const a of aufgaben) {
    const ok = pruefe(a, antworten[a.id]);
    if (ok) richtig += 1;
    // Prüfen mehrere Aufgaben dieselbe Teilkompetenz, ist sie nur „sicher“, wenn ALLE stimmen.
    const k = einKey(a.bereich, a.aussage);
    ratings[k] = ratings[k] === 0 ? 0 : (ok ? 2 : 0);
    urteile.push({ id: a.id, bereich: a.bereich, aussage: a.aussage, ok, niveau: a.niveau || "" });
    if (a.niveau) { niveaus[a.niveau] = niveaus[a.niveau] || { r: 0, n: 0 }; niveaus[a.niveau].n += 1; if (ok) niveaus[a.niveau].r += 1; }
  }
  return { ratings, richtig, gesamt: aufgaben.length, urteile, niveaus };
}

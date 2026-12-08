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
const MATHE = [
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
          ...leeresZiel(b.bereich, offen[0]),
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
  ziel: [
    "kann die Aufgaben selbstständig beginnen", "erreicht in der nächsten Arbeit mindestens 50 %",
    "hält die Aufmerksamkeit 15 Minuten", "erklärt den Lösungsweg mit eigenen Worten",
    "bringt das Material vollständig mit",
  ],
  ergebnis: [
    "Ziel erreicht", "deutliche Fortschritte, weiter üben", "kleine Fortschritte", "Ziel nicht erreicht — Maßnahme anpassen",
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

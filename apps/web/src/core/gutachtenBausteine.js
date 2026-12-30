// Textbausteine fuer Gutachten ueber Lehrkraefte in Ausbildung.
// **Jede Formulierung IST eine Bewertung.** Deshalb hat jeder Punkt fuenf Saetze (Note 1–5), und die
// Stufen sind ueberall gleich gebaut: 1 „in besonderem Maße“, 2 „sicher“, 3 „in der Regel“,
// 4 „im Wesentlichen / mit Einschränkungen“, 5 „noch nicht“. Keine versteckten Zeugnis-Codes
// („bemühte sich“): ein Gutachten muss sagen, was es meint.
// Die Saetze kommen OHNE Pronomen aus — {name} steht, wo die Person steht.
export const STUFEN = ["sehr gut", "gut", "befriedigend", "ausreichend", "mangelhaft"];

const b = (key, label, ...saetze) => ({ key, label, saetze });

export const BEREICHE = [
  { key: "unterrichten", label: "Unterrichten", bausteine: [
    b("planung", "Planung",
      "{name} plant Unterricht in besonderem Maße durchdacht, fachlich fundiert und konsequent auf die Lerngruppe abgestimmt.",
      "{name} plant Unterricht sicher, fachlich fundiert und passend zur Lerngruppe.",
      "{name} plant Unterricht in der Regel fachlich richtig und weitgehend passend zur Lerngruppe.",
      "{name} plant Unterricht im Wesentlichen fachlich richtig, berücksichtigt die Lerngruppe aber nur mit Einschränkungen.",
      "{name} gelingt es noch nicht, Unterricht fachlich tragfähig und passend zur Lerngruppe zu planen."),
    b("durchfuehrung", "Durchführung",
      "{name} gestaltet Unterricht in besonderem Maße klar, flexibel und lernwirksam.",
      "{name} führt Unterricht klar strukturiert und lernwirksam durch.",
      "{name} führt Unterricht in der Regel strukturiert und mit erkennbarem Lernertrag durch.",
      "{name} führt Unterricht im Wesentlichen geordnet durch; Struktur und Lernertrag sind mit Einschränkungen erkennbar.",
      "{name} gelingt es noch nicht, Unterricht strukturiert und mit gesichertem Lernertrag durchzuführen."),
    b("differenzierung", "Differenzierung",
      "{name} differenziert in besonderem Maße passgenau und ermöglicht allen Lernenden herausfordernde Zugänge.",
      "{name} differenziert gezielt und wird unterschiedlichen Lernvoraussetzungen sicher gerecht.",
      "{name} differenziert in der Regel angemessen.",
      "{name} differenziert gelegentlich; unterschiedliche Lernvoraussetzungen werden nur mit Einschränkungen berücksichtigt.",
      "{name} berücksichtigt unterschiedliche Lernvoraussetzungen noch nicht ausreichend."),
  ] },
  { key: "erziehen", label: "Erziehen", bausteine: [
    b("fuehrung", "Klassenführung",
      "{name} führt Lerngruppen in besonderem Maße souverän und schafft durchgängig ein förderliches Lernklima.",
      "{name} führt Lerngruppen sicher und schafft ein förderliches Lernklima.",
      "{name} führt Lerngruppen in der Regel sicher; das Lernklima ist überwiegend förderlich.",
      "{name} führt Lerngruppen im Wesentlichen geordnet, reagiert auf Störungen aber nur mit Einschränkungen wirksam.",
      "{name} gelingt es noch nicht, eine verlässliche Lernatmosphäre herzustellen."),
    b("beziehung", "Umgang mit Lernenden",
      "{name} begegnet den Lernenden in besonderem Maße wertschätzend und wird als verlässliche Bezugsperson angenommen.",
      "{name} begegnet den Lernenden wertschätzend und verbindlich.",
      "{name} begegnet den Lernenden in der Regel freundlich und angemessen verbindlich.",
      "{name} begegnet den Lernenden im Wesentlichen angemessen; Verbindlichkeit gelingt nur mit Einschränkungen.",
      "{name} findet noch nicht zu einem angemessenen und verbindlichen Umgang mit den Lernenden."),
  ] },
  { key: "beurteilen", label: "Beurteilen", bausteine: [
    b("diagnose", "Diagnose und Förderung",
      "{name} diagnostiziert in besonderem Maße treffsicher und leitet daraus konsequent individuelle Förderung ab.",
      "{name} diagnostiziert Lernstände sicher und fördert gezielt.",
      "{name} erfasst Lernstände in der Regel zutreffend und leitet daraus Förderung ab.",
      "{name} erfasst Lernstände im Wesentlichen zutreffend, nutzt die Ergebnisse aber nur mit Einschränkungen zur Förderung.",
      "{name} erfasst Lernstände noch nicht verlässlich."),
    b("bewertung", "Leistungsbewertung",
      "{name} bewertet Leistungen in besonderem Maße transparent und kriteriengeleitet und gibt äußerst lernförderliche Rückmeldungen.",
      "{name} bewertet Leistungen transparent und kriteriengeleitet und gibt hilfreiche Rückmeldungen.",
      "{name} bewertet Leistungen in der Regel nachvollziehbar und gibt Rückmeldungen.",
      "{name} bewertet Leistungen im Wesentlichen nachvollziehbar; Kriterien und Rückmeldungen bleiben teilweise unklar.",
      "{name} bewertet Leistungen noch nicht hinreichend nachvollziehbar."),
  ] },
  { key: "innovieren", label: "Innovieren", bausteine: [
    b("reflexion", "Reflexion und Beratung",
      "{name} reflektiert die eigene Arbeit in besonderem Maße differenziert und setzt Beratung eigenständig und konsequent um.",
      "{name} reflektiert die eigene Arbeit treffend und setzt Beratung zielgerichtet um.",
      "{name} reflektiert die eigene Arbeit in der Regel zutreffend und setzt Beratung überwiegend um.",
      "{name} reflektiert die eigene Arbeit im Wesentlichen und setzt Beratung nur teilweise um.",
      "{name} schätzt die eigene Arbeit noch nicht zutreffend ein und setzt Beratung kaum um."),
    b("schulleben", "Schulleben und Kooperation",
      "{name} bringt sich in besonderem Maße initiativ in Kollegium und Schulleben ein und setzt eigene Impulse.",
      "{name} arbeitet verlässlich im Kollegium mit und bringt sich aktiv in das Schulleben ein.",
      "{name} arbeitet in der Regel verlässlich mit und beteiligt sich am Schulleben.",
      "{name} beteiligt sich auf Nachfrage an Kooperation und Schulleben.",
      "{name} beteiligt sich noch nicht ausreichend an Kooperation und Schulleben."),
  ] },
  { key: "gesamt", label: "Gesamtbeurteilung", bausteine: [
    b("gesamt", "Gesamturteil",
      "{name} hat die Anforderungen des Vorbereitungsdienstes in besonderem Maße erfüllt.",
      "{name} hat die Anforderungen des Vorbereitungsdienstes voll erfüllt.",
      "{name} hat die Anforderungen des Vorbereitungsdienstes im Allgemeinen erfüllt.",
      "{name} erfüllt die Anforderungen des Vorbereitungsdienstes trotz Mängeln noch.",
      "{name} erfüllt die Anforderungen des Vorbereitungsdienstes noch nicht."),
  ] },
];

const alle = BEREICHE.flatMap((bereich) => bereich.bausteine.map((x) => ({ ...x, bereich: bereich.key })));
export const satz = (vorlage, name) => vorlage.replaceAll("{name}", name);

// Welche Stufe eines Punktes steht im Text? 1–5, sonst 0. Von Hand geaenderte Saetze zaehlen nicht.
export const stufeIm = (text, baustein, name) => baustein.saetze.findIndex((v) => text.includes(satz(v, name))) + 1;

// Ein Punkt steht hoechstens EINMAL da: eine andere Stufe ersetzt den Satz (auch in einem anderen
// Abschnitt), dieselbe Stufe nimmt ihn wieder weg.
export function setze(abschnitte, ziel, baustein, stufe, name) {
  const neu = satz(baustein.saetze[stufe - 1], name);
  let gefunden = false;
  const ergebnis = abschnitte.map((a) => {
    const alt = stufeIm(a.text, baustein, name);
    if (!alt) return a;
    gefunden = true;
    const vorher = satz(baustein.saetze[alt - 1], name);
    const text = alt === stufe ? a.text.replace(vorher, "").replace(/ {2,}/g, " ").trim() : a.text.replace(vorher, neu);
    return { ...a, text };
  });
  if (gefunden) return ergebnis;
  return ergebnis.map((a, i) => (i === ziel ? { ...a, text: a.text.trim() ? `${a.text.trimEnd()} ${neu}` : neu } : a));
}

// Schnitt der Einzelpunkte gegen das Gesamturteil. `passt` ist false, sobald beide eine Note trennt.
export function bild(abschnitte, name) {
  const text = abschnitte.map((a) => a.text).join("\n");
  const stufen = alle.filter((x) => x.bereich !== "gesamt").map((x) => stufeIm(text, x, name)).filter(Boolean);
  const gesamt = stufeIm(text, alle.find((x) => x.key === "gesamt"), name);
  const schnitt = stufen.length ? stufen.reduce((s, n) => s + n, 0) / stufen.length : 0;
  return { schnitt, gesamt, passt: !schnitt || !gesamt || Math.abs(schnitt - gesamt) < 1 };
}

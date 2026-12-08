// Hochhaus-Test: ein Zahlenstrahl, senkrecht aufgestellt. Oben wohnt die 100, unten die 1;
// das Kind soll Zahlen (50, 55, …) in die richtige Etage setzen. Aus der Abweichung lässt
// sich ablesen, wie tragfähig die Größenvorstellung im Zahlenraum bis 100 ist — ein
// Einstieg in die Diagnose bei Rechenschwäche, keine Diagnose selbst.
//
// Die Schwellen (Abweichung in Etagen) sind eigene Richtwerte und nicht normiert; sie
// sortieren grob in „sicher / teils / unsicher" und gehören im Zweifel mit dem Eindruck aus dem
// Gespräch zusammen gelesen.

export const OBEN = 100;
export const UNTEN = 1;

const NIEDRIG = [5, 12, 20];
const MITTE = [40, 50, 55, 60];
const HOCH = [75, 80, 90, 95];
const REST = [10, 25, 33, 45, 67, 70, 85];

const mische = (liste, rnd) => {
  const a = [...liste];
  for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
  return a;
};

/** Sechs Zahlen: je eine kleine, mittlere und große, dazu drei weitere — in zufälliger Reihenfolge. */
export function ziehe(rnd = Math.random) {
  const eine = (l) => mische(l, rnd)[0];
  const feste = [eine(NIEDRIG), eine(MITTE), eine(HOCH)];
  const rest = mische(REST, rnd).slice(0, 3);
  return mische([...feste, ...rest], rnd);
}

/** Etage (1–100) zu einer Höhe y in [0, h]: oben ist y = 0. */
export const etageAus = (y, h) => {
  const t = Math.min(1, Math.max(0, y / h));
  return Math.round(OBEN - t * (OBEN - UNTEN));
};

/** Höhe y zu einer Etage — die Gegenrichtung (für Marke und Lösungsanzeige). */
export const hoeheVon = (etage, h) => ((OBEN - etage) / (OBEN - UNTEN)) * h;

const mittel = (l) => (l.length ? l.reduce((a, b) => a + b, 0) / l.length : 0);

/**
 * antworten: [{ zahl, gesetzt }]. Rückgabe:
 *  mae    mittlere Abweichung in Etagen (Betrag)
 *  bias   mittlere Abweichung MIT Vorzeichen (positiv = zu hoch gesetzt)
 *  klein  dasselbe nur für Zahlen bis 25
 *  stufe  2 sicher (bis 8 Etagen), 1 teils (bis 18), 0 unsicher
 *  hinweise  Schlüssel für Auffälligkeiten (Texte in der Oberfläche)
 */
export function auswerten(antworten) {
  const fehler = antworten.map((a) => a.gesetzt - a.zahl);
  const mae = mittel(fehler.map(Math.abs));
  const bias = mittel(fehler);
  const klein = mittel(antworten.filter((a) => a.zahl <= 25).map((a) => a.gesetzt - a.zahl));
  const stufe = mae <= 8 ? 2 : mae <= 18 ? 1 : 0;
  const hinweise = [];
  if (antworten.length) {
    if (klein >= 12) hinweise.push("kleineZuHoch");
    if (bias >= 12) hinweise.push("zuHoch");
    if (bias <= -12) hinweise.push("zuTief");
    const grosse = antworten.filter((a) => a.zahl >= 75).map((a) => a.gesetzt - a.zahl);
    if (grosse.length && mittel(grosse) <= -12) hinweise.push("grosseZuTief");
  }
  return { mae: Math.round(mae * 10) / 10, bias: Math.round(bias * 10) / 10, klein: Math.round(klein * 10) / 10, stufe, hinweise };
}

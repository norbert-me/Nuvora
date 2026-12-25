// Aufteilung der Startseiten-Widgets auf drei Spalten.

export const SPALTEN = 3;

/** Genau die gewaehlten Widgets, jedes einmal; Neue kommen in die kuerzeste Spalte. */
export function normalisiere(spalten, gewaehlt) {
  const da = new Set(gewaehlt);
  const gesehen = new Set();
  const aus = Array.from({ length: SPALTEN }, (_, i) => (spalten?.[i] || []).filter((k) => da.has(k) && !gesehen.has(k) && gesehen.add(k)));
  for (const k of gewaehlt) {
    if (gesehen.has(k)) continue;
    gesehen.add(k);
    aus.reduce((a, b) => (b.length < a.length ? b : a)).push(k);
  }
  return aus;
}

/** `key` in Spalte `spalte` vor `vor` setzen (`null` = ans Ende). */
export function verschiebe(spalten, key, spalte, vor) {
  if (spalte < 0 || spalte >= SPALTEN || vor === key) return spalten;
  const aus = spalten.map((s) => s.filter((k) => k !== key));
  const i = vor == null ? -1 : aus[spalte].indexOf(vor);
  aus[spalte].splice(i < 0 ? aus[spalte].length : i, 0, key);
  return aus;
}

/** Drei gespeicherte Spalten auf `n` sichtbare verteilen. */
export function verteile(spalten, n) {
  if (n >= SPALTEN) return spalten;
  if (n === 1) return [spalten.flat()];
  return [[...spalten[0], ...spalten[2].filter((_, i) => i % 2 === 0)], [...spalten[1], ...spalten[2].filter((_, i) => i % 2 === 1)]];
}

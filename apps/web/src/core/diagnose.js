// Diagnose aus vorhandenen Ergebnissen: Themenstand (Klassenarbeiten, Quizze, Karten) → Stufe.
//
// Der Themenstand kommt vom Server (`/api/classes/{id}/themenprofil`, EINE Rechnung für alle
// Ansichten); hier wird nur gebündelt und in drei Stufen übersetzt. Die Stufen entsprechen der
// Rückmeldung an die Kinder: ab 75 % „saß", unter 50 % „fehlt".

export const STUFE_SICHER = 75;
export const STUFE_TEILS = 50;

/** 2 sicher, 1 teils, 0 nicht sicher. */
export const stufeAusPct = (pct) => (pct >= STUFE_SICHER ? 2 : pct >= STUFE_TEILS ? 1 : 0);

/**
 * Der gewichtete Stand eines Kindes in einer Menge von Themen (nach Punkten, wie der Themenstand
 * selbst: eine große Aufgabe wiegt mehr). Themen ohne genug Grundlage (`genug` falsch oder ohne Prozent) zählen
 * nicht. `null`, wenn nichts übrig bleibt. n = Zahl der Themen, die eingegangen sind.
 */
export function themenErgebnis(themen, ids) {
  const wahl = new Set(ids || []);
  let erreicht = 0, moeglich = 0, n = 0;
  for (const t of themen || []) {
    if (!wahl.has(t.topic_id) || !t.genug || t.pct == null || !(t.max > 0)) continue;
    erreicht += t.punkte; moeglich += t.max; n += 1;
  }
  return moeglich > 0 ? { pct: (erreicht / moeglich) * 100, n } : null;
}

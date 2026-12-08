// „Hausaufgaben / Material vergessen": ein Tipp im Sitzplan, gezählt im Notenbuch.
// Gespeichert als gewöhnliche Beobachtung mit festem Text (zählt in keine Note,
// braucht keine Spalte, keine eigene Tabelle). Daten sind deutsch, deshalb hängt
// der Text nicht an der Oberflächensprache.
export const VERGESSEN = ["Hausaufgaben vergessen", "Material vergessen"];

/** [[Text, Anzahl]] — nur was vorkommt. */
export const vergessenZahl = (entries) => VERGESSEN
  .map((v) => [v, (entries || []).filter((e) => (e.note || "").trim() === v).length])
  .filter(([, n]) => n > 0);

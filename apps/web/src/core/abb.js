// Lueckenpruefung der Gutachten: Tage der Ausbildung, fuer die in einem Fach niemand zustaendig ist.
// Daten als „JJJJ-MM-TT", Zeitraeume zaehlen mit beiden Enden.

const TAG = 86400000;
const nr = (s) => Math.round(Date.parse(`${s}T00:00:00Z`) / TAG);
const iso = (n) => new Date(n * TAG).toISOString().slice(0, 10);

/** `null`, solange der Ausbildungszeitraum fehlt; sonst `{ tage, erste: [von, bis] | null }`. */
export function luecken(von, bis, eintraege) {
  if (!von || !bis || bis < von) return null;
  const ende = nr(bis);
  let offen = nr(von), tage = 0, erste = null;
  const luecke = (a, b) => { tage += b - a + 1; if (!erste) erste = [iso(a), iso(b)]; };
  const teile = eintraege.filter((e) => e.von && e.bis && e.bis >= e.von).map((e) => [nr(e.von), nr(e.bis)]).sort((a, b) => a[0] - b[0]);
  for (const [a, b] of teile) {
    if (b < offen || a > ende) continue;
    if (a > offen) luecke(offen, a - 1);
    offen = b + 1;
  }
  if (offen <= ende) luecke(offen, ende);
  return { tage, erste };
}

/** Ein Zeitraum: „fertig" (beides da), „faellig" (vorbei und unvollstaendig), sonst „". */
export function stand(e, heute) {
  if (e.digital && e.papier) return "fertig";
  return e.bis && e.bis < heute ? "faellig" : "";
}

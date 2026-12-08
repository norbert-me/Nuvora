// Was bei Förderplänen und Nachteilsausgleichen fällig ist — EINE Rechnung für
// die Planliste, das Startseiten-Widget und den Kalender.
import { beobachtungsFrist } from "./ntaKatalog.js";

/** Nur die jüngste Fassung je Kind, Art und Fach zählt: nach „Fortschreiben"
 *  blieb die alte sonst für immer „fällig". */
export function aktuellePlaene(liste) {
  const m = new Map();
  for (const p of [...(liste || [])].sort((a, b) => a.id - b.id)) m.set(`${p.person_id}|${p.art}|${p.fach || ""}`, p);
  return [...m.values()];
}

/** Termine, an denen etwas ansteht — vergangene wie künftige. */
export function foerderTermine(plaene, verfahren) {
  const aus = aktuellePlaene(plaene).filter((p) => p.pruefung).map((p) => (
    { id: `fp-${p.id}`, art: "plan", date: p.pruefung, name: p.person_name, pfad: `/foerderplan?plan=${p.id}` }));
  for (const v of verfahren || []) {
    const datum = v.status === "gewaehrt" ? v.pruefung : v.status === "beobachtung" ? beobachtungsFrist(v.auftrag_datum) : "";
    if (datum) aus.push({ id: `nta-${v.id}`, art: "nta", date: datum, name: v.person_name, pfad: `/nta?verfahren=${v.id}` });
  }
  return aus.sort((a, b) => a.date.localeCompare(b.date));
}

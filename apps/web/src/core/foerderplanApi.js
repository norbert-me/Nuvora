// Ergebnisse aus der Diagnose in den Förderplan eines Kindes schreiben.
//
// Gibt es zum Fach schon einen Plan, wird ergänzt (Einschätzung zusammengeführt, neue Ziele
// angehängt, nichts überschrieben). Gibt es keinen, entsteht einer NUR, wenn etwas zu fördern
// ist (ein Ziel aus der Einschätzung) — ein Kind ohne Lücken bekommt keinen Plan.
import { heuteYmd } from "./datum.js";
import { alsJson, hol } from "./melden.js";
import { ausEinschaetzung, bereicheFuer, leererPlan } from "./foerdervorlagen.js";

const heute = heuteYmd;
export const MAX_NEUE_ZIELE = 3;

/**
 * @returns "neu" | "ergaenzt" | "uebersprungen" | "fehler"
 * ratings: { "Bereich|Aussage": 0|1|2 };  beobachtung: Text für das Protokoll (optional)
 */
export async function planErgaenzen({ personId, fach, ratings, beobachtung = "" }) {
  const bereiche = bereicheFuer("fach", fach);
  const liste = await hol(`/api/foerderplan?person_id=${personId}`, []);
  const vorh = (Array.isArray(liste) ? liste : []).find((p) => p.art === "fach" && (p.fach || "") === fach);
  const plan = vorh ? await hol(`/api/foerderplan/${vorh.id}`, null) : null;
  const inh = { ...leererPlan(), ...(plan?.inhalt || {}) };
  const rat = { ...(inh.einschaetzung || {}), ...ratings };
  const e = ausEinschaetzung("fach", bereiche, rat);

  const ziele = [...(inh.ziele || [])];
  // Höchstens drei NEUE Ziele je Diagnose, die grundlegenden (Reihenfolge der Vorlage) zuerst:
  // fünf, sechs Ziele zugleich fördert niemand ernsthaft. Der Rest steht im Protokoll.
  for (const z of e.ziele.slice(0, MAX_NEUE_ZIELE)) {
    if (!ziele.some((x) => x.bereich === z.bereich && x.ziel === z.ziel)) ziele.push(z);
  }
  const neueStaerken = e.staerken.filter((x) => !(inh.staerken || "").includes(x));
  const beobachtungen = [...(inh.beobachtungen || [])];
  if (beobachtung) beobachtungen.push({ datum: heute(), text: beobachtung });

  if (!plan && !e.ziele.length) return "uebersprungen";
  const inhalt = {
    ...inh, einschaetzung: rat, ziele, beobachtungen,
    staerken: neueStaerken.length ? [inh.staerken, ...neueStaerken].filter(Boolean).join("\n") : inh.staerken,
  };
  const r = plan
    ? await fetch(`/api/foerderplan/${plan.id}`, alsJson("PUT", { art: "fach", fach, kurs_id: plan.kurs_id ?? null, von: plan.von || "", bis: plan.bis || "", inhalt })).catch(() => null)
    : await fetch("/api/foerderplan", alsJson("POST", { person_id: personId, art: "fach", fach, inhalt })).catch(() => null);
  if (!r || !r.ok) return "fehler";
  return plan ? "ergaenzt" : "neu";
}

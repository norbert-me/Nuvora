// Nachteilsausgleich: Katalog und Fristen. Der Server kennt keine dieser
// Texte (er prüft nur die Form); eine freie Beschreibung bleibt gültig.
//
// Der Ablauf folgt dem Verfahren einer Schule: Antrag → Beobachtung durch die
// Fachlehrkräfte (höchstens drei Monate) → Klassenkonferenz → Entscheidung der
// Schulleitung → schriftliche Information der Eltern. Wer ein NTA bekommen
// kann, ist dort eng gefasst; Dyskalkulie und ADS/ADHS stehen ausdrücklich
// NICHT darunter (dort gelten pädagogische Maßnahmen) — das Modul warnt, sperrt
// aber nicht: die Entscheidung gehört der Schule.

export const ANLAESSE = ["lrs", "ass", "sprache", "hoer_seh", "erkrankung", "dyskalkulie", "adhs", "sonstiges"];
export const KEIN_NTA = ["dyskalkulie", "adhs"];
export const STATUS = ["antrag", "beobachtung", "konferenz", "entscheidung", "gewaehrt", "abgelehnt", "beendet"];
export const OFFEN = ["antrag", "beobachtung", "konferenz", "entscheidung"];
export const FORMEN = {
  zeitlich: ["Verlängerung der Arbeitszeit", "Verlängerung der Vorbereitungszeit", "Verlängerung der Pausenzeiten"],
  technisch: ["Lesegerät", "Laptop als Schreibhilfe (ohne Rechtschreibkorrektur)", "Audio-Abspielgerät", "Lupe / Sehhilfe"],
  raeumlich: ["Separater Raum", "Ablenkungsarme Umgebung", "Geräuscharme Umgebung", "Blendungsarmer Sitzplatz"],
  personell: ["Assistenz bei der Arbeitsorganisation", "Vorlesen von Aufgaben"],
};
export const FORM_KEYS = Object.keys(FORMEN);

/** Datum + n Monate (am Monatsende gekappt), als JJJJ-MM-TT; ungültig → "". */
export function plusMonate(iso, n) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso || "")) return "";
  const [j, m, t] = iso.split("-").map(Number);
  const z = new Date(Date.UTC(j, m - 1 + n, 1));
  const ende = new Date(Date.UTC(z.getUTCFullYear(), z.getUTCMonth() + 1, 0)).getUTCDate();
  z.setUTCDate(Math.min(t, ende));
  return z.toISOString().slice(0, 10);
}

/** Frist des Beobachtungsauftrags: drei Monate nach dem Auftrag. */
export const beobachtungsFrist = (auftrag) => plusMonate(auftrag, 3);

/** Was ist fällig? `heute` als JJJJ-MM-TT; Vergleich ist ein Zeichenkettenvergleich (ISO). */
export function faelligkeiten(v, heute) {
  const aus = [];
  const frist = beobachtungsFrist(v.auftrag_datum);
  if (v.status === "beobachtung" && frist && frist < heute) aus.push({ art: "frist", datum: frist });
  if (v.status === "gewaehrt" && v.pruefung && v.pruefung < heute) aus.push({ art: "pruefung", datum: v.pruefung });
  if (v.status === "gewaehrt" && v.bis && v.bis < heute) aus.push({ art: "abgelaufen", datum: v.bis });
  return aus;
}

export const leeresVerfahren = () => ({
  antrag: { von: "", datum: "", text: "" }, auftrag_datum: "", beobachtungen: [], formen: [],
  rechtschreibung_ausgesetzt: false, konferenz: { datum: "", ergebnis: "" }, entscheidung: { datum: "", text: "" },
  eltern_informiert: "", beratung: "", foerderunterricht: false, notiz: "", alle_kurse: true, kurse: [],
});

// Dateinamen beim Herunterladen: im Namen steht KEIN Punkt, nur der vor der Endung.
// „noten-7.5_LZ-hj1.zip“ lesen Betriebssysteme und Mailprogramme als Endung „.5_LZ-hj1.zip“;
// „Sitzplan_7.5.json“ verliert sie beim Umbenennen. Klassen heissen oft „7.5“ — deshalb
// zentral, nicht an jeder Stelle einzeln. Der Server tut dasselbe (uploads.anhang_kopf).
const ENDUNG = /\.([A-Za-z0-9]{1,5})$/;

export function dateiname(name) {
  const roh = String(name ?? "").trim() || "datei";
  const m = roh.match(ENDUNG);
  const stamm = (m ? roh.slice(0, m.index) : roh).replace(/\./g, "_");
  return m ? `${stamm}.${m[1]}` : stamm;
}

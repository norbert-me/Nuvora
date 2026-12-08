// Offene Förderziele und Absprachen eines Kurses als Erinnerung — im Sitzplan
// (zugeklappt, die Seite hängt oft am Beamer) und beim Entwerfen einer Arbeit.
import { useEffect, useState } from "react";
import { panelStyle } from "./Icons.jsx";
import { useLanguage } from "../i18n/index.jsx";
import { hol } from "../core/melden.js";

export default function FoerderErinnerung({ kursId, offen = false }) {
  const { t } = useLanguage();
  const [liste, setListe] = useState([]);
  useEffect(() => {
    let weg = false;
    setListe([]);
    hol(`/api/foerderplan/hinweise?kurs_id=${kursId}`, []).then((d) => { if (!weg) setListe(Array.isArray(d) ? d : []); });
    return () => { weg = true; };
  }, [kursId]);
  if (!liste.length) return null;
  return (
    <details open={offen || undefined} style={{ ...panelStyle, padding: 12, marginBottom: 12 }} data-testid="foerder-hinweise">
      <summary style={{ fontWeight: 700, fontSize: 14, cursor: "pointer" }}>{t("ka.foerderHinweise")} ({new Set(liste.map((k) => k.person_id)).size})</summary>
      {liste.map((k, i) => (
        <div key={`${k.person_id}-${i}`} style={{ fontSize: 13, marginTop: 6 }}>
          <b>{k.name}</b>{k.fach ? ` (${k.fach})` : ""}: {[...(k.ziele || []), ...k.hinweise].join(" · ")}
        </div>
      ))}
    </details>
  );
}

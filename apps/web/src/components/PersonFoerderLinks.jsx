// Förderpläne und Nachteilsausgleich EINES Kindes auf der Personenseite — nur
// Verweise; ohne das jeweilige Modul fällt die Zeile weg (Regel 3).
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { chipStyle } from "./Icons.jsx";
import { hol } from "../core/melden.js";
import { useAktiv } from "../core/modules.js";
import { useLanguage } from "../i18n/index.jsx";

export default function PersonFoerderLinks({ personId }) {
  const { t } = useLanguage();
  const aktiv = useAktiv();
  const fp = aktiv("foerderplan");
  const nta = aktiv("nta");
  const [plaene, setPlaene] = useState([]);
  const [verfahren, setVerfahren] = useState([]);
  useEffect(() => {
    let gilt = true;
    if (fp) hol(`/api/foerderplan?person_id=${personId}`, []).then((d) => { if (gilt) setPlaene(Array.isArray(d) ? d : []); });
    if (nta) hol("/api/nta", []).then((d) => { if (gilt) setVerfahren((Array.isArray(d) ? d : []).filter((v) => v.person_id === personId)); });
    return () => { gilt = false; };
  }, [personId, fp, nta]);
  if (!fp && !nta) return null;
  const chip = { ...chipStyle, fontSize: 12, textDecoration: "none", color: "var(--accent)" };
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
      {fp && plaene.map((p) => (
        <Link key={p.id} to={`/foerderplan?plan=${p.id}`} style={chip}>
          {t("foerder.title")}: {p.art === "fach" ? (p.fach || t("foerder.art.fach")) : t("foerder.art.allgemein")}
        </Link>
      ))}
      {fp && plaene.length === 0 && <Link to="/foerderplan" style={chip}>{t("foerder.title")} →</Link>}
      {nta && verfahren.map((v) => (
        <Link key={v.id} to={`/nta?verfahren=${v.id}`} style={chip}>{t("nta.title")}: {t(`nta.status.${v.status}`)}</Link>
      ))}
      {nta && verfahren.length === 0 && <Link to="/nta" style={chip}>{t("nta.title")} →</Link>}
    </div>
  );
}

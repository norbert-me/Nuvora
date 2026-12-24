// „Erste Schritte": der Weg eines neuen Kontos, in der Reihenfolge, in der er gegangen werden muss.
//
// Abgehakt wird aus den Daten selbst, nicht per Klick: wer einen Kurs hat, hat Schritt eins getan.
// Nur der naechste offene Schritt traegt den Hauptknopf — eine Seite, eine naechste Handlung.
// Ist alles getan (oder ausgeblendet), verschwindet die Karte; Bestandskonten sehen sie nie.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { Icon, ICONS, cardStyle, btnPrimary, btnSecondary, linkBtn, COLORS as C } from "./Icons.jsx";
import { useModules } from "../core/modules.js";
import { lokal, sichern } from "../core/ansichten.js";
import { hol } from "../core/melden.js";

export default function ErsteSchritte({ t, user, immer = false }) {
  const { active, loading } = useModules();
  const [kurse, setKurse] = useState(null);
  const [zu, setZu] = useState(() => !!(user?.ansichten?.start?.zu ?? lokal("start")?.zu));

  useEffect(() => {
    let ab = false;
    hol("/api/kurse").then((d) => { if (!ab && Array.isArray(d)) setKurse(d); });
    return () => { ab = true; };
  }, []);

  if (loading || kurse === null || (zu && !immer)) return null;
  const schritte = [
    { key: "kurs", ziel: "/kurse", fertig: kurse.length > 0 },
    { key: "kinder", ziel: "/kurse", fertig: kurse.some((k) => k.kinder > 0) },
    { key: "module", ziel: "/modules", fertig: active.length > 0 },
  ];
  const naechster = schritte.findIndex((s) => !s.fertig);
  if (naechster < 0 && !immer) return null;

  return (
    <div style={{ ...cardStyle, marginBottom: 24, padding: 24 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 12, flexWrap: "wrap" }}>
        <h2 style={{ fontSize: 22, fontWeight: 800, margin: 0 }}>{t("start.titel")}</h2>
        <span style={{ fontSize: 13, color: "var(--text3)" }}>{t("tut.progress", { n: schritte.filter((s) => s.fertig).length, total: schritte.length })}</span>
        {!immer && (
          <button onClick={() => { setZu(true); sichern("start", { zu: true }); }} style={{ ...linkBtn, marginLeft: "auto", fontSize: 13, color: "var(--text3)" }}>
            {t("start.ausblenden")}
          </button>
        )}
      </div>
      <ol style={{ listStyle: "none", margin: "16px 0 0", padding: 0, display: "flex", flexDirection: "column", gap: 12 }}>
        {schritte.map((s, i) => (
          <li key={s.key} data-schritt={s.key} style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
            {/* Zahlenkreis. */}
            <span style={{ width: 32, height: 32, borderRadius: "50%", flexShrink: 0, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 14, fontWeight: 700,
              background: s.fertig ? C.success : i === naechster ? "var(--accent)" : "var(--bg2)", color: s.fertig || i === naechster ? C.aufAkzent : "var(--text3)" }}>
              {s.fertig ? <Icon d={ICONS.check} size={16} color={C.aufAkzent} /> : i + 1}
            </span>
            <div style={{ flex: "1 1 200px", minWidth: 0 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: s.fertig ? "var(--text3)" : "var(--text)" }}>{t(`start.${s.key}.titel`)}</div>
              {!s.fertig && <div style={{ fontSize: 13, color: "var(--text2)" }}>{t(`start.${s.key}.text`)}</div>}
            </div>
            {!s.fertig && (
              <Link to={s.ziel} style={{ ...(i === naechster ? btnPrimary : btnSecondary), textDecoration: "none", display: "inline-block" }}>{t(`start.${s.key}.knopf`)}</Link>
            )}
          </li>
        ))}
      </ol>
    </div>
  );
}

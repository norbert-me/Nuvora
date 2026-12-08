// Hochhaus-Test (siehe core/hochhaus.js): das Kind setzt Zahlen in die richtige Etage eines Hochhauses,
// oben die 100, unten die 1. Am Ende steht die Abweichung, ein Richtwert (sicher / teils / unsicher)
// und — wenn ein Kind gewählt ist — der Weg in dessen Förderplan.
import { useEffect, useMemo, useRef, useState } from "react";
import { COLORS as C, btnPrimary, btnSecondary, selectStyle } from "./Icons.jsx";
import { hol } from "../core/melden.js";
import { HOCHHAUS_ITEM, einKey } from "../core/foerdervorlagen.js";
import { planErgaenzen } from "../core/foerderplanApi.js";
import { OBEN, UNTEN, auswerten, etageAus, hoeheVon, ziehe } from "../core/hochhaus.js";
import { useLanguage } from "../i18n/index.jsx";

const H = 420, B = 150;

// Als Teil des Standortchecks kommt das Kind von außen (`kursId`/`personId`), dann entfallen die eigenen Auswahlfelder.
export default function HochhausTest({ kursId: kursP, personId: personP, kopf = null }) {
  const { t } = useLanguage();
  const extern = kursP !== undefined;
  const [kurse, setKurse] = useState([]);
  const [kursEigen, setKursEigen] = useState("");
  const [kinder, setKinder] = useState([]);
  const [personEigen, setPersonEigen] = useState("");
  const kursId = extern ? kursP : kursEigen, setKursId = setKursEigen;
  const personId = extern ? personP : personEigen, setPersonId = setPersonEigen;
  const [zahlen, setZahlen] = useState(null);       // null = nicht gestartet
  const [antworten, setAntworten] = useState([]);
  const [marke, setMarke] = useState(null);         // y der gesetzten Marke
  const [gespeichert, setGespeichert] = useState("");
  const svg = useRef(null);

  useEffect(() => { if (!extern) hol("/api/kurse", []).then((d) => setKurse(Array.isArray(d) ? d : [])); }, [extern]);
  useEffect(() => {
    if (extern) return;
    setKinder([]); setPersonId("");
    if (kursId) hol(`/api/kurse/${kursId}/kinder`, []).then((d) => setKinder(Array.isArray(d) ? d.filter((k) => k.person_id) : []));
  }, [kursId, extern]);

  const nr = zahlen ? antworten.length : 0;
  const fertig = zahlen && nr >= zahlen.length;
  const erg = useMemo(() => (fertig ? auswerten(antworten) : null), [fertig, antworten]);

  const setze = (ev) => {
    const r = svg.current.getBoundingClientRect();
    setMarke(Math.min(H, Math.max(0, ((ev.clientY - r.top) / r.height) * H)));
  };
  const weiter = () => {
    if (marke == null) return;
    setAntworten((a) => [...a, { zahl: zahlen[nr], gesetzt: etageAus(marke, H) }]);
    setMarke(null);
  };
  const neu = () => { setZahlen(ziehe()); setAntworten([]); setMarke(null); setGespeichert(""); };

  const uebernehmen = async () => {
    const text = t("foerder.hoch.beobachtung", {
      mae: erg.mae, zahlen: antworten.map((a) => `${a.zahl}→${a.gesetzt}`).join(", "),
      hinweise: erg.hinweise.map((h) => t(`foerder.hoch.h.${h}`)).join(" "),
    });
    const s = await planErgaenzen({
      personId: Number(personId), fach: "Mathematik",
      ratings: { [einKey(HOCHHAUS_ITEM.bereich, HOCHHAUS_ITEM.aussage)]: erg.stufe }, beobachtung: text,
    });
    setGespeichert(s);
  };

  if (!zahlen) {
    return (
      <div style={{ maxWidth: 560 }}>
        <p style={{ fontSize: 13, color: "var(--text2)", marginTop: 0 }}>{t("foerder.hoch.einleitung", { oben: OBEN, unten: UNTEN })}</p>
        {kopf}
        {!extern && <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <select value={kursId} onChange={(e) => setKursId(e.target.value)} style={selectStyle} aria-label={t("foerder.raster.kurs")}>
            <option value="">{t("foerder.hoch.ohneKind")}</option>
            {kurse.map((k) => <option key={k.id} value={k.id}>{k.fach ? `${k.fach} · ` : ""}{k.name}</option>)}
          </select>
          {kursId && (
            <select value={personId} onChange={(e) => setPersonId(e.target.value)} style={selectStyle} aria-label={t("foerder.hoch.kind")}>
              <option value="">{t("foerder.hoch.kindWaehlen")}</option>
              {kinder.map((k) => <option key={k.person_id} value={k.person_id}>{k.name}</option>)}
            </select>
          )}
        </div>}
        <button onClick={neu} style={btnPrimary}>{t("foerder.hoch.start")}</button>
      </div>
    );
  }

  if (fertig) {
    return (
      <div style={{ maxWidth: 560 }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>{t("foerder.hoch.ergebnis")}</div>
        <table style={{ borderCollapse: "collapse", fontSize: 13, marginBottom: 10 }}>
          <thead><tr>{["gefragt", "gesetzt", "diff"].map((k) => <th key={k} style={{ textAlign: "left", padding: "3px 14px 3px 0", fontSize: 12, color: "var(--text3)" }}>{t(`foerder.hoch.sp.${k}`)}</th>)}</tr></thead>
          <tbody>
            {antworten.map((a, i) => (
              <tr key={i}>
                <td style={{ padding: "2px 14px 2px 0" }}>{a.zahl}</td>
                <td style={{ padding: "2px 14px 2px 0" }}>{a.gesetzt}</td>
                <td style={{ padding: "2px 0", color: Math.abs(a.gesetzt - a.zahl) > 18 ? C.danger : "var(--text2)" }}>{a.gesetzt - a.zahl > 0 ? "+" : ""}{a.gesetzt - a.zahl}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p style={{ margin: "0 0 4px", fontSize: 14 }}>{t("foerder.hoch.mae", { n: erg.mae })} — <b style={{ color: [C.danger, C.warning, C.success][erg.stufe] }}>{t(`foerder.hoch.stufe.${erg.stufe}`)}</b></p>
        {erg.hinweise.map((h) => <p key={h} style={{ margin: "2px 0", fontSize: 13, color: "var(--text2)" }}>• {t(`foerder.hoch.h.${h}`)}</p>)}
        <p style={{ fontSize: 12, color: "var(--text3)", margin: "8px 0 12px" }}>{t("foerder.hoch.richtwert")}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {personId && !gespeichert && <button onClick={uebernehmen} style={btnPrimary}>{t("foerder.hoch.insPlan")}</button>}
          <button onClick={neu} style={btnSecondary}>{t("foerder.hoch.nochmal")}</button>
          <button onClick={() => setZahlen(null)} style={btnSecondary}>{t("foerder.hoch.ende")}</button>
          {gespeichert && <span style={{ fontSize: 13, color: gespeichert === "fehler" ? C.danger : "var(--text2)" }}>{t(`foerder.hoch.gespeichert.${gespeichert}`)}</span>}
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "flex-start" }}>
      <svg ref={svg} viewBox={`0 0 ${B} ${H}`} width={B} height={H} style={{ touchAction: "none", cursor: "pointer", flexShrink: 0 }}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setze(e); }}
        onPointerMove={(e) => { if (e.buttons) setze(e); }} aria-label={t("foerder.hoch.haus")}>
        <polygon points={`4,${H} 4,16 ${B / 2},0 ${B - 4},16 ${B - 4},${H}`} fill="var(--bg2)" stroke="var(--border2)" strokeWidth="2" />
        {Array.from({ length: 19 }, (_, i) => <line key={i} x1="4" x2={B - 4} y1={hoeheVon(OBEN - (i + 1) * 5, H)} y2={hoeheVon(OBEN - (i + 1) * 5, H)} stroke="var(--border)" strokeWidth="1" />)}
        <text x={B / 2} y={30} textAnchor="middle" fontSize="14" fontWeight="700" fill="var(--text2)">{OBEN}</text>
        <text x={B / 2} y={H - 8} textAnchor="middle" fontSize="14" fontWeight="700" fill="var(--text2)">{UNTEN}</text>
        {marke != null && <g><line x1="0" x2={B} y1={marke} y2={marke} stroke="var(--accent)" strokeWidth="4" /><circle cx={B / 2} cy={marke} r="8" fill="var(--accent)" /></g>}
      </svg>
      <div style={{ minWidth: 200 }}>
        <div style={{ fontSize: 12, color: "var(--text3)" }}>{nr + 1} / {zahlen.length}</div>
        <div style={{ fontSize: 22, fontWeight: 800, margin: "6px 0 12px" }}>{t("foerder.hoch.frage", { n: zahlen[nr] })}</div>
        <button onClick={weiter} disabled={marke == null} style={{ ...btnPrimary, opacity: marke == null ? 0.5 : 1 }}>{t("foerder.hoch.weiter")}</button>
      </div>
    </div>
  );
}

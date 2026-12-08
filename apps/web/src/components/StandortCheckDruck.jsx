// Standortcheck als Blatt auf Papier: dieselben Aufgaben wie am Bildschirm (core/standortcheck.js), mit
// Platz zum Schreiben; auf Wunsch mit Lösungsseite für die Lehrkraft. Gedruckt wird wie der
// Rückmeldebogen (Portal am <body>, `.druck-huelle`; das Druck-CSS in index.html blendet die App aus).
import { createPortal } from "react-dom";
import { QUELLE, aufgabenFuer, BLOECKE } from "../core/standortcheck.js";
import { useLanguage } from "../i18n/index.jsx";

const PAPIER = { background: "#fff", color: "#111" };
const LINIE = { display: "inline-block", borderBottom: "1px solid #111", minWidth: 120, height: 18, verticalAlign: "bottom" };

function Strahl({ l }) {
  const B = 360, x = (v) => 12 + ((v - l.von) / (l.bis - l.von)) * (B - 24);
  return (
    <svg viewBox={`0 0 ${B} 40`} width={B} height={40} aria-hidden="true">
      <line x1={x(l.von)} x2={x(l.bis)} y1={14} y2={14} stroke="#111" strokeWidth="1.5" />
      {Array.from({ length: (l.bis - l.von) / 10 + 1 }, (_, i) => l.von + i * 10).map((v) => (
        <g key={v}><line x1={x(v)} x2={x(v)} y1={8} y2={20} stroke="#111" strokeWidth="1" />
          {(v === l.von || v === l.bis) && <text x={x(v)} y={34} textAnchor="middle" fontSize="11" fill="#111">{v}</text>}</g>
      ))}
    </svg>
  );
}

const antwortText = (a) => (a.typ === "wahl" ? a.optionen[a.loesung] : a.typ === "strahl" ? `${a.loesung.ziel} (± ${a.loesung.toleranz})` : String(a.loesung).replace(".", ","));

export default function StandortCheckDruck({ block, mitLoesung }) {
  const { t } = useLanguage();
  if (typeof document === "undefined") return null;
  const aufgaben = aufgabenFuer(block);
  const name = BLOECKE.find((b) => b.key === block)?.name || "";
  return createPortal(
    <div className="druck-huelle" style={PAPIER}>
      <div className="druck-seite" style={{ ...PAPIER, padding: "16px 22px", maxWidth: 740, margin: "0 auto", boxSizing: "border-box", fontSize: 13, lineHeight: 1.45 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", borderBottom: "2px solid #111", paddingBottom: 6, marginBottom: 12 }}>
          <span style={{ fontSize: 22, fontWeight: 800 }}>{t("foerder.check.druck.titel", { block: name })}</span>
          <span style={{ fontSize: 12 }}>{t("foerder.check.druck.nameDatum")} <span style={{ ...LINIE, minWidth: 180 }} /></span>
        </div>
        <div style={{ fontSize: 12, marginBottom: 10 }}>{t("foerder.check.druck.hinweis")}</div>
        {aufgaben.map((a, i) => (
          <div key={a.id} style={{ breakInside: "avoid", pageBreakInside: "avoid", marginBottom: 10 }}>
            <div><b>{i + 1}.</b> {a.frage}</div>
            {a.bild && (
              <div style={{ display: "flex", gap: 2, margin: "4px 0", maxWidth: 320 }}>
                {Array.from({ length: a.bild.felder }, (_, k) => <div key={k} style={{ flex: 1, height: 26, background: k < a.bild.grau ? "#999" : "#fff", border: "1px solid #111" }} />)}
              </div>
            )}
            {a.typ === "wahl" && (
              <div style={{ margin: "2px 0 0 18px" }}>
                {a.optionen.map((o, k) => <div key={k}>☐ {o}</div>)}
              </div>
            )}
            {a.typ === "strahl" && <div style={{ margin: "2px 0 0 18px" }}><Strahl l={a.loesung} /></div>}
            {(a.typ === "zahl" || a.typ === "bruch") && <div style={{ margin: "4px 0 0 18px" }}>{t("foerder.check.druck.antwort")} <span style={LINIE} /></div>}
          </div>
        ))}
        <div style={{ fontSize: 11, color: "#555", marginTop: 8 }}>{QUELLE}</div>
      </div>

      {mitLoesung && (
        <div className="druck-seite" style={{ ...PAPIER, padding: "16px 22px", maxWidth: 740, margin: "0 auto", boxSizing: "border-box", fontSize: 13 }}>
          <div style={{ fontSize: 22, fontWeight: 800, borderBottom: "2px solid #111", paddingBottom: 6, marginBottom: 12 }}>{t("foerder.check.druck.loesungen", { block: name })}</div>
          <table style={{ borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>{["nr", "loesung", "kompetenz"].map((k) => <th key={k} style={{ border: "1px solid #333", padding: "3px 6px", background: "#eee", textAlign: "left" }}>{t(`foerder.check.druck.sp.${k}`)}</th>)}</tr>
            </thead>
            <tbody>
              {aufgaben.map((a, i) => (
                <tr key={a.id} style={{ breakInside: "avoid" }}>
                  <td style={{ border: "1px solid #333", padding: "3px 6px", width: 34 }}>{i + 1}</td>
                  <td style={{ border: "1px solid #333", padding: "3px 6px", width: 150 }}>{antwortText(a)}</td>
                  <td style={{ border: "1px solid #333", padding: "3px 6px", fontSize: 12 }}>{a.bereich} — {a.aussage}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ fontSize: 11, color: "#555", marginTop: 8 }}>{QUELLE}</div>
        </div>
      )}
    </div>,
    document.body,
  );
}

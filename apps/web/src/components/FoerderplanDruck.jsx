// Ausdruck eines Förderplans im Aufbau der Hessischen Mustervorlage: Kopf mit
// Kind, Fach und Zeitraum, Stärken und Förderbereiche, die Tabelle aus
// Ausgangslage, Ziel, Maßnahme, Zeitraum und Ergebnis, Absprachen, Unterschriften.
//
// Gedruckt wird wie beim Rückmeldebogen: das Blatt hängt per Portal am <body>
// (`.druck-huelle`), Druck-CSS in index.html blendet die Anwendung aus. Feste
// Papierfarben, weil das Blatt auf Papier geht.
import { createPortal } from "react-dom";
import { useLanguage } from "../i18n/index.jsx";

const PAPIER = { background: "#fff", color: "#111" };
const tag = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString("de-DE") : "");
const SPALTEN = ["bereich", "ausgangslage", "ziel", "massnahme", "zeitraum", "ergebnis"];
const SPALTEN_ALLG = ["zeitraum", "bereich", "ausgangslage", "ziel", "massnahme", "ergebnis"];
const zelle = { border: "1px solid #333", padding: "4px 6px", verticalAlign: "top", fontSize: 12, whiteSpace: "pre-wrap" };

function Block({ titel, text }) {
  if (!(text || "").trim()) return null;
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontWeight: 700, fontSize: 13, marginBottom: 2 }}>{titel}</div>
      <div style={{ fontSize: 13, whiteSpace: "pre-wrap" }}>{text}</div>
    </div>
  );
}

export default function FoerderplanDruck({ plan, name }) {
  const { t } = useLanguage();
  if (typeof document === "undefined") return null;
  const fach = plan.art === "fach";
  const kreuz = (an) => (an ? "☒" : "☐");
  const e = plan.eltern || {};
  return createPortal(
    <div className="druck-huelle" style={PAPIER}>
      <div className="druck-seite" style={{ ...PAPIER, padding: "20px 24px", maxWidth: 760, margin: "0 auto", boxSizing: "border-box" }}>
        <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12, color: "#444" }}>
          <span>{plan.von || plan.bis ? `${tag(plan.von)} – ${tag(plan.bis)}` : ""}</span>
          <span>{tag(new Date().toISOString().slice(0, 10))}</span>
        </div>
        <h1 style={{ fontSize: 22, margin: "6px 0 2px", textAlign: "center" }}>{t("foerder.druck.titel")}</h1>
        <div style={{ textAlign: "center", fontSize: 14, marginBottom: 14, borderBottom: "2px solid #111", paddingBottom: 8 }}>
          <strong>{name}</strong>{fach && plan.fach ? ` · ${plan.fach}` : ` · ${t("foerder.art.allgemein")}`}
        </div>

        {!fach && <Block titel={t("foerder.interessen")} text={plan.interessen} />}
        <Block titel={fach ? t("foerder.staerkenFach") : t("foerder.staerken")} text={plan.staerken} />
        {!fach && <Block titel={t("foerder.besonderheiten")} text={plan.besonderheiten} />}
        {fach && <Block titel={t("foerder.lernstand")} text={plan.lernstand} />}
        {fach && <Block titel={t("foerder.foerderbereiche")} text={plan.foerderbereiche} />}
        {!fach && <Block titel={t("foerder.familie")} text={plan.familie} />}
        {!fach && <Block titel={t("foerder.zusammenarbeit")} text={plan.zusammenarbeit_eltern} />}
        {!fach && <Block titel={t("foerder.bisherige")} text={plan.bisherige_massnahmen} />}

        {plan.ziele.length > 0 && (() => { const sp = fach ? SPALTEN : SPALTEN_ALLG; const pre = fach ? "foerder.spalte." : "foerder.spalteAllg."; return (
          <table style={{ borderCollapse: "collapse", width: "100%", marginBottom: 14 }}>
            <thead>
              <tr>{sp.map((k) => (
                <th key={k} style={{ ...zelle, background: "#eee", textAlign: "left", fontWeight: 700 }}>{t(`${pre}${k}`)}</th>
              ))}</tr>
            </thead>
            <tbody>
              {plan.ziele.map((z, i) => (
                <tr key={i} style={{ breakInside: "avoid" }}>
                  {sp.map((k) => (
                    <td key={k} style={{ ...zelle, fontWeight: k === "bereich" ? 600 : 400 }}>
                      {k === "ergebnis" && z.erreicht ? `[${t(`foerder.erreicht.${z.erreicht}`)}] ` : ""}{z[k]}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        ); })()}

        {(plan.beobachtungen || []).length > 0 && (
          <Block titel={t("foerder.beobachtungen")} text={plan.beobachtungen.map((b) => `${tag(b.datum) || "–"}: ${b.text}`).join("\n")} />
        )}
        {fach && <Block titel={t("foerder.absprache.lehrkraft")} text={plan.absprache_lehrkraft} />}
        {fach && <Block titel={t("foerder.absprache.kind")} text={plan.absprache_kind} />}
        <Block titel={t("foerder.ausserschulisch")} text={plan.ausserschulisch} />

        <div style={{ fontSize: 13, margin: "14px 0" }}>
          {t("foerder.druck.eltern")} {tag(e.datum) || "……………………"}
          {"  "}{kreuz(e.weg === "persoenlich")} {t("foerder.weg.persoenlich")}
          {"  "}{kreuz(e.weg === "telefon")} {t("foerder.weg.telefon")}
          {"  "}{kreuz(e.weg === "schriftlich")} {t("foerder.weg.schriftlich")}
        </div>

        <div style={{ display: "flex", gap: 40, marginTop: 46, fontSize: 12 }}>
          {[t("foerder.druck.unterschriftLehrkraft"), ...(fach ? [t("foerder.druck.unterschriftKind")] : []), t("foerder.druck.kenntnis")].map((x) => (
            <div key={x} style={{ flex: 1, borderTop: "1px solid #111", paddingTop: 4 }}>{x}</div>
          ))}
        </div>
      </div>
    </div>,
    document.body,
  );
}

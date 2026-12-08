// Diagnose-Tab im Förderplan: die Fähigkeiten der Kinder prüfen, bevor man fördert.
//
// Nuvora prüft selbst nichts am Kind — dafür gibt es „Mathe sicher können" (DZLM): zu jedem
// Baustein eine Standortbestimmung für die ganze Klasse und den Online-Check auf alea.schule
// (automatische Auswertung, Hinweise zur Förderung). Beides wird hier VERLINKT, nicht
// eingebettet: alea.schule verbietet das Einbetten (X-Frame-Options: SAMEORIGIN), und die
// Antworten der Kinder gehören dort hin, nicht durch Nuvora. Die Ergebnisse trägt die Lehrkraft
// danach als Einschätzung im Plan ein.
import { useState } from "react";
import { Link } from "react-router-dom";
import { Segment, cardStyle, btnPrimary, btnSecondary, panelStyle, sectionLabel, segmentBtn } from "./Icons.jsx";
import DiagnoseRaster from "./DiagnoseRaster.jsx";
import HochhausTest from "./HochhausTest.jsx";
import StandortCheck from "./StandortCheck.jsx";
import { useAktiv } from "../core/modules.js";
import { useLanguage } from "../i18n/index.jsx";

const MSK = "https://mathe-sicher-koennen.dzlm.de";
const SEITEN = [
  ["natuerliche", `${MSK}/material-sek/natuerliche-zahlen`],
  ["brueche", `${MSK}/material-sek/brueche-prozente-und-dezimalzahlen`],
  ["sachrechnen", `${MSK}/material-sek/sachrechnen`],
];

const Extern = ({ href, primaer, children }) => (
  <a href={href} target="_blank" rel="noopener noreferrer"
    style={{ ...(primaer ? btnPrimary : btnSecondary), textDecoration: "none", display: "inline-block" }}>{children} ↗</a>
);

export default function FoerderDiagnose() {
  const { t } = useLanguage();
  const aktiv = useAktiv();
  const [teil, setTeil] = useState("ueberblick");
  const Reiter = (
    <Segment style={{ marginBottom: 14 }}>
      {["ueberblick", "check", "raster", "hochhaus"].map((k) => (
        <button key={k} onClick={() => setTeil(k)} aria-pressed={teil === k}
          style={{ ...segmentBtn, fontWeight: teil === k ? 700 : 500, color: teil === k ? "var(--accent)" : "var(--text2)" }}>{t(`foerder.diag.teil.${k}`)}</button>
      ))}
    </Segment>
  );
  if (teil === "check") return <div>{Reiter}<StandortCheck /></div>;
  if (teil === "raster") return <div>{Reiter}<DiagnoseRaster /></div>;
  if (teil === "hochhaus") return <div>{Reiter}<HochhausTest /></div>;
  return (
    <div>
      {Reiter}
      <div style={{ ...panelStyle, padding: 16, marginBottom: 12 }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{t("foerder.diag.alea")}</div>
        <p style={{ fontSize: 13, color: "var(--text2)", margin: "0 0 10px" }}>{t("foerder.diag.aleaText")}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <Extern href="https://alea.schule" primaer>alea.schule</Extern>
          <Extern href={`${MSK}/online-check`}>{t("foerder.diag.aleaInfo")}</Extern>
        </div>
        <p style={{ fontSize: 12, color: "var(--text3)", margin: "10px 0 0" }}>{t("foerder.diag.aleaDaten")}</p>
      </div>

      <div style={{ ...panelStyle, padding: 16, marginBottom: 12 }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{t("foerder.diag.stand")}</div>
        <p style={{ fontSize: 13, color: "var(--text2)", margin: "0 0 10px" }}>{t("foerder.diag.standText")}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {SEITEN.map(([k, href]) => <Extern key={k} href={href}>{t(`foerder.diag.seite.${k}`)}</Extern>)}
        </div>
        <p style={{ fontSize: 12, color: "var(--text3)", margin: "10px 0 0" }}>{t("foerder.diag.quelle")}</p>
      </div>

      <div style={{ ...panelStyle, padding: 16, marginBottom: 12 }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{t("foerder.diag.nrw")}</div>
        <ul style={{ fontSize: 13, color: "var(--text2)", margin: "0 0 10px", paddingLeft: 18 }}>
          {["vera", "browser", "sinus", "anteil"].map((k) => <li key={k}>{t(`foerder.diag.nrw.${k}`)}</li>)}
        </ul>
        <Extern href="https://www.qua-lis.nrw.de/schulentwicklung/uebergreifende-themen/individuelle-foerderung/mathematik-sekundarstufe-I">{t("foerder.diag.nrwLink")}</Extern>
      </div>

      <div style={{ ...panelStyle, padding: 16, marginBottom: 12 }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{t("foerder.diag.ablauf")}</div>
        <p style={{ fontSize: 12, color: "var(--text3)", margin: "0 0 8px" }}>{t("foerder.diag.drei")}</p>
        {[1, 2, 3, 4, 5].map((n) => (
          <div key={n} style={{ display: "flex", gap: 10, padding: "4px 0", fontSize: 13 }}>
            <span style={{ fontWeight: 700, color: "var(--accent)", minWidth: 16 }}>{n}</span>
            <span>{t(`foerder.diag.schritt${n}`)}</span>
          </div>
        ))}
        <div style={{ ...sectionLabel, margin: "14px 0 6px" }}>{t("foerder.diag.mitNuvora")}</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          {aktiv("cardvote") && <Link to="/cardvote" style={{ ...cardStyle, padding: "8px 12px", fontSize: 13, textDecoration: "none", color: "var(--text)" }}>{t("foerder.diag.quiz")}</Link>}
          {aktiv("karten") && <Link to="/karten" style={{ ...cardStyle, padding: "8px 12px", fontSize: 13, textDecoration: "none", color: "var(--text)" }}>{t("foerder.diag.karten")}</Link>}
          <Link to="/foerderplan" style={{ ...cardStyle, padding: "8px 12px", fontSize: 13, textDecoration: "none", color: "var(--text)" }}>{t("foerder.diag.zumPlan")}</Link>
        </div>
      </div>
    </div>
  );
}

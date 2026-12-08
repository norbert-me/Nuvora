// Maßnahmen-Übersicht je Kurs: wer bekommt was? Gerechnet wird am Server
// (`/api/foerderplan/uebersicht`), hier wird nur gezeigt und gedruckt.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { Link, useSearchParams } from "react-router-dom";
import { cardStyle, chipStyle, Icon, ICONS, iconBtn, sectionLabel } from "./Icons.jsx";
import Werkzeugleiste from "./Werkzeugleiste.jsx";
import SuchSelect from "./SuchSelect.jsx";
import { hol } from "../core/melden.js";
import { kursLabel } from "../core/kurslabel.js";
import { useLanguage } from "../i18n/index.jsx";

function Kind({ k, t, druck }) {
  const block = (titel, zeilen) => zeilen.length > 0 && (
    <div style={{ marginTop: 6 }}>
      <div style={{ ...sectionLabel, margin: "4px 0 2px", ...(druck ? { color: "#444" } : {}) }}>{titel}</div>
      <ul style={{ margin: 0, paddingLeft: 16, fontSize: 13 }}>{zeilen}</ul>
    </div>
  );
  return (
    <>
      <div style={{ fontWeight: 700 }}>{k.name}</div>
      {block(t("foerder.ueb.kurs"), k.kurs.map((m, i) => (
        <li key={i}>{m.art}{m.detail ? ` — ${m.detail}` : ""}
          {m.arbeit ? ` (${t("foerder.ueb.inArbeiten")})` : ""}{m.nta ? <span style={druck ? {} : { ...chipStyle, fontSize: 11, marginLeft: 6 }}> NTA</span> : null}</li>
      )))}
      {block(t("foerder.arbeitHinweise"), k.hinweise.map((h) => <li key={h}>{h}</li>))}
      {block(t("foerder.ueb.ziele"), k.ziele.map((z, i) => (
        <li key={i}>
          {druck ? <strong>{z.fach || t("foerder.art.allgemein")}</strong>
            : <Link to={`/foerderplan?plan=${z.plan_id}`} style={{ color: "var(--accent)" }}>{z.fach || t("foerder.art.allgemein")}</Link>}
          {z.bereich ? ` · ${z.bereich}` : ""}: {z.massnahme}{z.zeitraum ? ` (${z.zeitraum})` : ""}
        </li>
      )))}
    </>
  );
}

export default function FoerderUebersicht() {
  const { t } = useLanguage();
  const [params, setParams] = useSearchParams();
  const kurs = params.get("kurs") || "";
  const [kurse, setKurse] = useState([]);
  const [rows, setRows] = useState(null);
  const [druck, setDruck] = useState(false);
  useEffect(() => { hol("/api/kurse", []).then((d) => setKurse((Array.isArray(d) ? d : []).filter((k) => !k.archiviert))); }, []);
  useEffect(() => {
    setRows(null);
    if (!kurs) return undefined;
    let gilt = true;
    hol(`/api/foerderplan/uebersicht?kurs_id=${kurs}`, []).then((d) => { if (gilt) setRows(Array.isArray(d) ? d : []); });
    return () => { gilt = false; };
  }, [kurs]);
  useEffect(() => {
    if (!druck) return undefined;
    const h = setTimeout(() => { window.print(); setDruck(false); }, 80);
    return () => clearTimeout(h);
  }, [druck]);
  const gewaehlt = kurse.find((k) => String(k.id) === kurs);

  return (
    <div>
      <Werkzeugleiste links={(
        <SuchSelect value={kurs} onChange={(v) => setParams({ tab: "massnahmen", ...(v ? { kurs: v } : {}) })}
          leerLabel={t("foerder.ueb.kursWaehlen")} style={{ minWidth: 0, maxWidth: 320 }}
          optionen={kurse.map((k) => ({ wert: String(k.id), label: kursLabel(k) }))} />
      )}>
        {rows && rows.length > 0 && (
          <button onClick={() => setDruck(true)} className="icon-btn" style={iconBtn} title={t("foerder.drucken")} aria-label={t("foerder.drucken")}>
            <Icon d={ICONS.print} size={18} />
          </button>
        )}
      </Werkzeugleiste>
      {kurs && rows === null && <p style={{ color: "var(--text3)" }}>{t("common.loading")}</p>}
      {rows && rows.length === 0 && <p style={{ fontSize: 13, color: "var(--text3)" }}>{t("foerder.ueb.leer")}</p>}
      {(rows || []).map((k) => (
        <div key={`${k.person_id}-${k.name}`} style={{ ...cardStyle, padding: 12, marginBottom: 8 }}><Kind k={k} t={t} /></div>
      ))}
      {druck && createPortal(
        <div className="druck-huelle" style={{ background: "#fff", color: "#111" }}>
          <div className="druck-seite" style={{ background: "#fff", color: "#111", padding: "20px 24px" }}>
            <h1 style={{ fontSize: 16, margin: "0 0 12px" }}>{t("foerder.ueb.titel")} — {gewaehlt ? kursLabel(gewaehlt) : ""}</h1>
            {(rows || []).map((k) => (
              <div key={`${k.person_id}-${k.name}`} style={{ borderTop: "1px solid #999", padding: "8px 0", breakInside: "avoid" }}><Kind k={k} t={t} druck /></div>
            ))}
          </div>
        </div>, document.body)}
    </div>
  );
}

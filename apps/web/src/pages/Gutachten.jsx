// Modul Gutachten — Gutachten ueber Lehrkraefte in Ausbildung (LiA) schreiben und drucken.
// Die Abschnitte sind vorgeschlagen (KMK-Kompetenzbereiche), Ueberschriften und Zahl sind frei.
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  AddButton, COLORS as C, DialogKopf, Icon, ICONS, Modal, btnSecondary, btnSmall, cardStyle, iconBtn,
  inputStyle, pageApp, pageTitle, toolbarBtnPrimary,
} from "../components/Icons.jsx";
import AutoTextarea from "../components/AutoTextarea.jsx";
import Speicherleiste, { useEntwurf } from "../components/Speichern.jsx";
import { askConfirm } from "../core/dialog.jsx";
import { alsJson, hol, pruefeAntwort, sende } from "../core/melden.js";
import { useLanguage } from "../i18n/index.jsx";

const API = "/api/gutachten";
const ABSCHNITTE = ["unterrichten", "erziehen", "beurteilen", "innovieren", "gesamt"];
const tag = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString() : "");
const zeitraum = (g) => (g.von || g.bis ? `${tag(g.von)} – ${tag(g.bis)}` : "");
const feld = { ...inputStyle, width: "100%", boxSizing: "border-box" };

export default function Gutachten() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const id = Number(params.get("id"));
  const [liste, setListe] = useState(null);
  const [neu, setNeu] = useState(null);
  const laden = () => hol(API, []).then((d) => setListe(Array.isArray(d) ? d : []));
  useEffect(() => { laden(); }, [id]);
  const offen = liste?.find((g) => g.id === id);

  const anlegen = async () => {
    const r = await fetch(API, alsJson("POST", { ...neu, abschnitte: ABSCHNITTE.map((k) => ({ titel: t(`gutachten.teil.${k}`), text: "" })) })).catch(() => null);
    if (!await pruefeAntwort(r, t("gutachten.neu"))) return;
    const g = await r.json();
    setNeu(null);
    await laden();
    navigate(`/gutachten?id=${g.id}`);
  };

  if (offen) return <div style={pageApp}><Editor key={offen.id} gutachten={offen} zurueck={() => navigate("/gutachten")} t={t} /></div>;

  return (
    <div style={pageApp}>
      <h1 style={pageTitle}>{t("gutachten.title")}</h1>
      <div style={{ marginBottom: 16 }}>
        <AddButton onClick={() => setNeu({ name: "", fach: "" })} title={t("gutachten.neu")} />
      </div>
      {liste === null && <p style={{ color: "var(--text3)" }}>{t("common.loading")}</p>}
      {liste?.length === 0 && <p style={{ fontSize: 14, color: "var(--text3)" }}>{t("gutachten.leer")}</p>}
      {liste?.map((g) => (
        <button key={g.id} onClick={() => navigate(`/gutachten?id=${g.id}`)}
          style={{ ...cardStyle, display: "flex", gap: 8, width: "100%", textAlign: "left", marginBottom: 8, cursor: "pointer", color: "var(--text)", fontSize: 16 }}>
          <strong>{g.name}</strong>
          <span style={{ fontSize: 13, color: "var(--text3)", flex: 1 }}>{[g.fach, zeitraum(g)].filter(Boolean).join(" · ")}</span>
          <Icon d={ICONS.open} size={15} color="var(--text3)" />
        </button>
      ))}
      {neu && (
        <Modal onClose={() => setNeu(null)} width={420} label={t("gutachten.neu")}>
          <DialogKopf titel={t("gutachten.neu")} onClose={() => setNeu(null)} schliessenLabel={t("common.close")} />
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {["name", "fach"].map((k) => (
              <input key={k} value={neu[k]} onChange={(e) => setNeu({ ...neu, [k]: e.target.value })} placeholder={t(`gutachten.${k}`)} aria-label={t(`gutachten.${k}`)} style={feld} />
            ))}
            <button onClick={anlegen} disabled={!neu.name.trim()} style={{ ...toolbarBtnPrimary, alignSelf: "flex-end", opacity: neu.name.trim() ? 1 : 0.5 }}>{t("common.add")}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Editor({ gutachten, zurueck, t }) {
  const [basis, setBasis] = useState(gutachten);
  const [druck, setDruck] = useState(false);
  const e = useEntwurf(basis, async (w) => {
    if (!await sende(`${API}/${gutachten.id}`, alsJson("PUT", w), t("gutachten.title"))) return false;
    setBasis(w);
    return true;
  });
  const w = e.wert;
  const setz = (teil) => e.setz({ ...w, ...teil });
  const teil = (i, x) => setz({ abschnitte: w.abschnitte.map((a, k) => (k === i ? { ...a, ...x } : a)) });
  useEffect(() => {
    if (!druck) return undefined;
    const h = setTimeout(() => { window.print(); setDruck(false); }, 80);
    return () => clearTimeout(h);
  }, [druck]);
  const weg = async () => {
    if (!await askConfirm(t("gutachten.loeschenFrage", { name: w.name }), { danger: true, ok: t("common.delete") })) return;
    if (await sende(`${API}/${gutachten.id}`, { method: "DELETE" }, t("common.delete"))) zurueck();
  };
  const kopf = (k, typ = "text") => (
    <label key={k} style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13, color: "var(--text2)", minWidth: 0 }}>
      {t(`gutachten.${k}`)}
      <input type={typ} value={w[k]} onChange={(ev) => setz({ [k]: ev.target.value })} style={feld} />
    </label>
  );

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <button onClick={zurueck} className="icon-btn" style={iconBtn} title={t("common.back")} aria-label={t("common.back")}><Icon d={["M12 5l-5 5 5 5"]} /></button>
        <h1 style={{ ...pageTitle, marginBottom: 0, flex: 1, minWidth: 0 }}>{w.name}</h1>
        <button onClick={() => setDruck(true)} style={{ ...btnSecondary, ...btnSmall }}>{t("gutachten.drucken")}</button>
        <button onClick={weg} className="icon-btn" style={iconBtn} title={t("common.delete")} aria-label={t("common.delete")}><Icon d={ICONS.trash} color={C.danger} /></button>
      </div>
      <Speicherleiste entwurf={e} immer />
      <div style={{ ...cardStyle, margin: "12px 0", display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 12 }}>
        {kopf("name")}{kopf("fach")}{kopf("schule")}{kopf("verfasser")}{kopf("von", "date")}{kopf("bis", "date")}
      </div>
      {w.abschnitte.map((a, i) => (
        <div key={i} style={{ ...cardStyle, marginBottom: 12 }}>
          <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
            <input value={a.titel} onChange={(ev) => teil(i, { titel: ev.target.value })} aria-label={t("gutachten.abschnitt")} style={{ ...feld, fontWeight: 600 }} />
            <button onClick={() => setz({ abschnitte: w.abschnitte.filter((_, k) => k !== i) })} className="icon-btn" style={iconBtn}
              title={t("common.delete")} aria-label={t("common.delete")}><Icon d={ICONS.trash} color={C.danger} /></button>
          </div>
          <AutoTextarea value={a.text} onChange={(ev) => teil(i, { text: ev.target.value })} aria-label={a.titel} rows={4} style={{ ...feld, height: "auto", resize: "vertical", lineHeight: 1.5 }} />
        </div>
      ))}
      <button onClick={() => setz({ abschnitte: [...w.abschnitte, { titel: "", text: "" }] })} style={{ ...btnSecondary, ...btnSmall }}>+ {t("gutachten.abschnitt")}</button>
      {druck && createPortal(
        <div className="druck-huelle" style={{ background: "#fff", color: "#111" }}>
          <div style={{ padding: "20px 24px", fontSize: 14, lineHeight: 1.5 }}>
            <h1 style={{ fontSize: 22, margin: "0 0 4px" }}>{t("gutachten.druckTitel", { name: w.name })}</h1>
            <p style={{ margin: "0 0 16px" }}>{[w.fach, w.schule, zeitraum(w)].filter(Boolean).join(" · ")}</p>
            {w.abschnitte.filter((a) => a.text.trim()).map((a, i) => (
              <section key={i}>
                <h2 style={{ fontSize: 16, margin: "16px 0 4px", breakAfter: "avoid" }}>{a.titel}</h2>
                <p style={{ margin: 0, whiteSpace: "pre-wrap" }}>{a.text}</p>
              </section>
            ))}
            <p style={{ marginTop: 48, borderTop: "1px solid #111", paddingTop: 4, width: 260 }}>{w.verfasser || t("gutachten.verfasser")}</p>
          </div>
        </div>, document.body)}
    </>
  );
}

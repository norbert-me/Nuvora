// Modul Ausbildungsbeauftragte (ABB): je LAA zwei Faecher, je Mentor:in ein Zeitraum und die Frage,
// ob das Gutachten digital und auf Papier da ist. Rot: Tage ohne Gutachten. Orange: Zeitraum vorbei,
// Abgabe unvollstaendig. Gruen: vollstaendig.
import { Fragment, useEffect, useState } from "react";
import {
  AddButton, COLORS as C, DialogKopf, Icon, ICONS, Modal, Toggle, btnSecondary, btnSmall, cardStyle, iconBtn,
  inputStyle, pageApp, pageTitle, sectionLabel, td, th, toolbarBtnPrimary,
} from "../components/Icons.jsx";
import Speicherleiste, { useEntwurf } from "../components/Speichern.jsx";
import { luecken, stand } from "../core/abb.js";
import { askConfirm } from "../core/dialog.jsx";
import { heuteYmd } from "../core/datum.js";
import { alsJson, hol, sende } from "../core/melden.js";
import { useLanguage } from "../i18n/index.jsx";

const API = "/api/abb";
const tag = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString() : "");
const toene = { fertig: C.success, faellig: C.warning };
const feld = { ...inputStyle, minWidth: 0, width: "100%", boxSizing: "border-box" };
const zeit = { ...inputStyle, width: 150 };
const beschriftung = { display: "flex", flexDirection: "column", gap: 4, fontSize: 13, color: "var(--text2)", minWidth: 0 };

export default function Abb() {
  const { t } = useLanguage();
  const [liste, setListe] = useState(null);
  const [neu, setNeu] = useState(null);
  const laden = () => hol(API, []).then((d) => setListe(Array.isArray(d) ? d : []));
  useEffect(() => { laden(); }, []);

  const anlegen = async () => {
    if (!neu.name.trim()) return;
    if (await sende(API, alsJson("POST", { name: neu.name, faecher: [neu.f1, neu.f2], von: neu.von, bis: neu.bis }), t("abb.neu"))) {
      setNeu(null);
      laden();
    }
  };
  const eingabe = (k, label, typ = "text") => (
    <label style={{ display: "flex", flexDirection: "column", gap: 4, fontSize: 13, color: "var(--text2)" }}>
      {label}
      <input type={typ} value={neu[k]} onChange={(e) => setNeu({ ...neu, [k]: e.target.value })} style={feld} />
    </label>
  );

  return (
    <div style={pageApp}>
      <h1 style={pageTitle}>{t("abb.title")}</h1>
      <div style={{ marginBottom: 16 }}>
        <AddButton onClick={() => setNeu({ name: "", f1: "", f2: "", von: "", bis: "" })} title={t("abb.neu")} />
      </div>
      {liste === null && <p style={{ color: "var(--text3)" }}>{t("common.loading")}</p>}
      {liste?.length === 0 && <p style={{ fontSize: 14, color: "var(--text3)" }}>{t("abb.leer")}</p>}
      {liste?.map((l) => <Laa key={l.id} laa={l} onWeg={laden} t={t} />)}
      {neu && (
        <Modal onClose={() => setNeu(null)} width={480} label={t("abb.neu")}>
          <DialogKopf titel={t("abb.neu")} onClose={() => setNeu(null)} schliessenLabel={t("common.close")} />
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {eingabe("name", t("abb.name"))}
            {eingabe("f1", t("abb.fach1"))}
            {eingabe("f2", t("abb.fach2"))}
            {eingabe("von", t("abb.ausbildungVon"), "date")}
            {eingabe("bis", t("abb.ausbildungBis"), "date")}
            <button onClick={anlegen} disabled={!neu.name.trim()} style={{ ...toolbarBtnPrimary, alignSelf: "flex-end", opacity: neu.name.trim() ? 1 : 0.5 }}>{t("common.add")}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

function Laa({ laa, onWeg, t }) {
  const [basis, setBasis] = useState(laa);
  const [offen, setOffen] = useState(false);
  const e = useEntwurf(basis, async (w) => {
    if (!await sende(`${API}/${laa.id}`, alsJson("PUT", w), t("abb.title"))) return false;
    setBasis(w);
    return true;
  });
  const w = e.wert;
  const heute = heuteYmd();
  const setz = (teil) => e.setz({ ...w, ...teil });
  const aendern = (i, teil) => setz({ eintraege: w.eintraege.map((x, k) => (k === i ? { ...x, ...teil } : x)) });
  const dazu = (fach) => {
    setOffen(true);
    // Der neue Zeitraum setzt an der ersten Luecke an — das ist die Frage, die gerade offen ist.
    const l = luecken(w.von, w.bis, w.eintraege.filter((x) => x.fach === fach));
    setz({ eintraege: [{ fach, mentor: "", von: l?.erste?.[0] || "", bis: l?.erste?.[1] || "", digital: false, papier: false }, ...w.eintraege] });
  };
  const weg = async () => {
    if (!await askConfirm(t("abb.loeschenFrage", { name: w.name }), { danger: true, ok: t("common.delete") })) return;
    if (await sende(`${API}/${laa.id}`, { method: "DELETE" }, t("common.delete"))) onWeg();
  };

  // Der naechste anstehende Termin steht schon in der Kopfzeile — dafuer muss man nichts aufklappen.
  const naechster = (w.termine || []).filter((x) => x.datum >= heute).sort((a, b) => a.datum.localeCompare(b.datum))[0];

  const faecher = [0, 1].map((f) => {
    const eigene = w.eintraege.map((x, i) => ({ ...x, i })).filter((x) => x.fach === f).sort((a, b) => a.von.localeCompare(b.von));
    const l = luecken(w.von, w.bis, eigene);
    const staende = eigene.map((x) => stand(x, heute));
    const farbe = l?.tage ? C.danger : staende.includes("faellig") ? C.warning
      : eigene.length && staende.every((s) => s === "fertig") ? C.success : null;
    return { f, eigene, l, farbe };
  });

  return (
    <div style={{ ...cardStyle, marginBottom: 12 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <button onClick={() => setOffen(!offen)} aria-expanded={offen}
          style={{ display: "inline-flex", alignItems: "center", gap: 8, border: "none", background: "none", cursor: "pointer", padding: 0, color: "var(--text)", fontSize: 16, fontWeight: 700 }}>
          <Icon d={offen ? ICONS.chevronDown : ICONS.chevronRight} size={15} color="var(--text3)" />
          {w.name}
        </button>
        <span style={{ fontSize: 13, color: "var(--text3)", flex: 1 }}>
          {[w.von && `${tag(w.von)} – ${tag(w.bis)}`, naechster && `${naechster.art}: ${tag(naechster.datum)}`].filter(Boolean).join(" · ")}
        </span>
        {faecher.map(({ f, l, farbe }) => (
          <span key={f} style={{ fontSize: 13, fontWeight: 600, color: farbe || "var(--text2)" }}>
            {w.faecher[f] || t(f ? "abb.fach2" : "abb.fach1")}{l?.tage ? `: ${t("abb.tageOffen", { n: l.tage })}` : ""}
          </span>
        ))}
      </div>
      <Speicherleiste entwurf={e} />
      {offen && (
        <div style={{ marginTop: 12 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 12 }}>
            <input value={w.name} onChange={(ev) => setz({ name: ev.target.value })} aria-label={t("abb.name")} style={{ ...inputStyle, flex: "1 1 180px" }} />
            <input type="date" value={w.von} onChange={(ev) => setz({ von: ev.target.value })} aria-label={t("abb.ausbildungVon")} title={t("abb.ausbildungVon")} style={zeit} />
            <input type="date" value={w.bis} onChange={(ev) => setz({ bis: ev.target.value })} aria-label={t("abb.ausbildungBis")} title={t("abb.ausbildungBis")} style={zeit} />
            <button onClick={weg} className="icon-btn" style={iconBtn} title={t("common.delete")} aria-label={t("common.delete")}>
              <Icon d={ICONS.trash} color={C.danger} />
            </button>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8 }}>
            {[["seminar", w.seminar, (v) => setz({ seminar: v })], ["kernseminar", w.kernseminar, (v) => setz({ kernseminar: v })]].map(([k, wert, neu]) => (
              <label key={k} style={beschriftung}>{t(`abb.${k}`)}
                <input value={wert || ""} onChange={(ev) => neu(ev.target.value)} style={feld} />
              </label>
            ))}
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "16px 0 8px" }}>
            <span style={sectionLabel}>{t("abb.termine")}</span>
            {/* Neue Zeile oben, wie ueberall. */}
            {["upp", "abgabe", "note"].map((k) => (
              <button key={k} onClick={() => setz({ termine: [{ art: t(`abb.art.${k}`), datum: "" }, ...(w.termine || [])] })} style={{ ...btnSecondary, ...btnSmall }}>+ {t(`abb.art.${k}`)}</button>
            ))}
          </div>
          {(w.termine || []).map((x, i) => {
            const neu = (teil) => setz({ termine: w.termine.map((y, k) => (k === i ? { ...y, ...teil } : y)) });
            return (
              <div key={i} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 6 }}>
                <input value={x.art} onChange={(ev) => neu({ art: ev.target.value })} aria-label={t("abb.termin")} style={{ ...inputStyle, flex: "1 1 180px" }} />
                <input type="date" value={x.datum} onChange={(ev) => neu({ datum: ev.target.value })} aria-label={x.art} style={zeit} />
                <button onClick={() => setz({ termine: w.termine.filter((_, k) => k !== i) })} className="icon-btn" style={iconBtn}
                  title={t("common.delete")} aria-label={t("common.delete")}><Icon d={ICONS.trash} color={C.danger} /></button>
              </div>
            );
          })}

          {faecher.map(({ f, eigene, l, farbe }) => (
            <Fragment key={f}>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", margin: "12px 0 8px" }}>
                <input value={w.faecher[f]} onChange={(ev) => setz({ faecher: w.faecher.map((x, k) => (k === f ? ev.target.value : x)) })}
                  placeholder={t(f ? "abb.fach2" : "abb.fach1")} aria-label={t(f ? "abb.fach2" : "abb.fach1")} style={{ ...inputStyle, flex: "0 1 220px", fontWeight: 600 }} />
                <input value={w.fachleitungen?.[f] || ""} onChange={(ev) => setz({ fachleitungen: [0, 1].map((k) => (k === f ? ev.target.value : w.fachleitungen?.[k] || "")) })}
                  placeholder={t("abb.fachleitung")} aria-label={t("abb.fachleitung")} style={{ ...inputStyle, flex: "0 1 220px" }} />
                <button onClick={() => dazu(f)} style={{ ...btnSecondary, ...btnSmall }}>+ {t("abb.mentor")}</button>
                {l && (
                  <span style={{ fontSize: 13, color: farbe || "var(--text3)" }}>
                    {l.tage ? `${t("abb.tageOffen", { n: l.tage })} · ${t("abb.ersteLuecke", { von: tag(l.erste[0]), bis: tag(l.erste[1]) })}` : t("abb.lueckenlos")}
                  </span>
                )}
              </div>
              {eigene.length > 0 && (
                <div style={{ overflowX: "auto" }}>
                  <table style={{ borderCollapse: "collapse", width: "100%" }}>
                    <thead>
                      <tr>{["mentor", "von", "bis", "digital", "papier"].map((k) => <th key={k} style={{ ...th, ...sectionLabel, textAlign: "left" }}>{t(`abb.${k}`)}</th>)}<th style={th} /></tr>
                    </thead>
                    <tbody>
                      {eigene.map((x) => {
                        const ton = toene[stand(x, heute)];
                        return (
                          <tr key={x.i} style={{ background: ton ? `${ton}1e` : undefined }}>
                            <td style={{ ...td, minWidth: 160 }}><input value={x.mentor} onChange={(ev) => aendern(x.i, { mentor: ev.target.value })} aria-label={t("abb.mentor")} style={feld} /></td>
                            <td style={td}><input type="date" value={x.von} onChange={(ev) => aendern(x.i, { von: ev.target.value })} aria-label={t("abb.von")} style={zeit} /></td>
                            <td style={td}><input type="date" value={x.bis} onChange={(ev) => aendern(x.i, { bis: ev.target.value })} aria-label={t("abb.bis")} style={zeit} /></td>
                            {["digital", "papier"].map((k) => (
                              <td key={k} style={td}><Toggle checked={x[k]} onChange={(v) => aendern(x.i, { [k]: v })} label={x[k] ? t("abb.ja") : t("abb.nein")} /></td>
                            ))}
                            <td style={td}>
                              <button onClick={() => setz({ eintraege: w.eintraege.filter((_, k) => k !== x.i) })} className="icon-btn" style={iconBtn}
                                title={t("common.delete")} aria-label={t("common.delete")}><Icon d={ICONS.trash} color={C.danger} /></button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </Fragment>
          ))}
        </div>
      )}
    </div>
  );
}

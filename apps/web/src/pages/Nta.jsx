// Modul Nachteilsausgleich — das Verfahren je Kind.
//
// Antrag → Beobachtung durch die Fachlehrkräfte (Frist drei Monate) →
// Klassenkonferenz → Entscheidung der Schulleitung → Information der Eltern →
// Gültigkeit und Überprüfung. Die Übersicht zeigt, wo jedes Verfahren steht und
// was fällig ist. Alles Inhaltliche liegt verschlüsselt am Server (Art. 9).
import { dateiname } from "../core/dateiname.js";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AddButton, COLORS as C, Icon, ICONS, Modal, badge, btnPrimary, cardStyle, iconBtn, inputStyle, pageApp, panelStyle,
  sectionLabel, selectStyle,
} from "../components/Icons.jsx";
import Werkzeugleiste from "../components/Werkzeugleiste.jsx";
import AutoTextarea from "../components/AutoTextarea.jsx";
import SuchSelect from "../components/SuchSelect.jsx";
import SpeicherBalken from "../components/SpeicherBalken.jsx";
import { DialogFuss, useEntwurf } from "../components/Speichern.jsx";
import { heuteYmd } from "../core/datum.js";
import { alsJson, hol } from "../core/melden.js";
import { askConfirm } from "../core/dialog.jsx";
import {
  ANLAESSE, FORMEN, FORM_KEYS, KEIN_NTA, OFFEN, STATUS, beobachtungsFrist, faelligkeiten, leeresVerfahren,
} from "../core/ntaKatalog.js";
import { useLanguage } from "../i18n/index.jsx";

const API = "/api/nta";
const heute = heuteYmd;   // lokaler Tag, nicht UTC (siehe core/datum.js)
const tag = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString() : "");
const statusFarbe = (s) => (s === "gewaehrt" ? C.success : s === "abgelehnt" || s === "beendet" ? "var(--text3)" : C.info);

export default function Nta() {
  const [params] = useSearchParams();
  const id = Number(params.get("verfahren"));
  return <div style={pageApp}>{id > 0 ? <Editor key={id} id={id} /> : <Liste />}</div>;
}

// ─── Liste ───────────────────────────────────────────────────────────────

function Liste() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [liste, setListe] = useState(null);
  const [neu, setNeu] = useState(false);
  const [suche, setSuche] = useState("");
  const [stand, setStand] = useState("offen");
  useEffect(() => { hol(API, []).then((d) => setListe(Array.isArray(d) ? d : [])); }, []);

  const sichtbar = useMemo(() => {
    const worte = suche.trim().toLowerCase().split(/\s+/).filter(Boolean);
    return (liste || []).filter((v) => {
      if (stand === "offen" && !OFFEN.includes(v.status)) return false;
      if (stand !== "offen" && stand !== "alle" && v.status !== stand) return false;
      return worte.every((x) => v.person_name.toLowerCase().includes(x));
    });
  }, [liste, suche, stand]);

  return (
    <div>
      <Werkzeugleiste>
        <AddButton onClick={() => setNeu(true)} title={t("nta.neu")} />
        <select value={stand} onChange={(e) => setStand(e.target.value)} style={selectStyle} aria-label={t("nta.stand")}>
          <option value="offen">{t("nta.offene")}</option>
          <option value="alle">{t("nta.alle")}</option>
          {STATUS.map((s) => <option key={s} value={s}>{t(`nta.status.${s}`)}</option>)}
        </select>
        {(liste || []).length > 5 && (
          <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={t("nta.suche")} aria-label={t("nta.suche")}
            style={{ ...inputStyle, flex: "1 1 200px", maxWidth: 320 }} />
        )}
      </Werkzeugleiste>
      {liste === null && <p style={{ color: "var(--text3)" }}>{t("common.loading")}</p>}
      {liste && liste.length === 0 && (
        <div style={{ ...panelStyle, padding: 24, textAlign: "center" }}>
          <p style={{ margin: "0 0 12px", fontSize: 14 }}>{t("nta.leer")}</p>
          <button onClick={() => setNeu(true)} style={btnPrimary}>{t("nta.neu")}</button>
        </div>
      )}
      {liste && liste.length > 0 && sichtbar.length === 0 && <p style={{ fontSize: 13, color: "var(--text3)" }}>{t("nta.nichts")}</p>}
      {sichtbar.map((v) => {
        const faellig = faelligkeiten(v, heute());
        return (
          <Link key={v.id} to={`/nta?verfahren=${v.id}`} style={{ ...cardStyle, display: "flex", alignItems: "center", gap: 10, marginBottom: 8, textDecoration: "none", color: "var(--text)", flexWrap: "wrap" }}>
            <span style={{ flex: "1 1 200px", minWidth: 0 }}>
              <span style={{ fontWeight: 700 }}>{v.person_name}</span>
              <span style={{ fontSize: 13, color: "var(--text3)" }}> · {t(`nta.anlass.${v.anlass}`)}</span>
              {v.status === "gewaehrt" && v.bis && <span style={{ fontSize: 12, color: "var(--text3)" }}> · {t("nta.bis", { d: tag(v.bis) })}</span>}
            </span>
            {faellig.map((f) => <span key={f.art} style={badge(C.danger)} title={tag(f.datum)}>{t(`nta.faellig.${f.art}`)}</span>)}
            {v.status === "beobachtung" && <span style={{ fontSize: 12, color: "var(--text3)" }}>{t("nta.beobachtungenZahl", { n: v.beobachtungen })}</span>}
            <span style={badge(statusFarbe(v.status))}>{t(`nta.status.${v.status}`)}</span>
          </Link>
        );
      })}
      {neu && <NeuDialog onClose={() => setNeu(false)} onFertig={(id) => navigate(`/nta?verfahren=${id}`)} />}
    </div>
  );
}

function NeuDialog({ onClose, onFertig }) {
  const { t } = useLanguage();
  const [personen, setPersonen] = useState([]);
  const [personId, setPersonId] = useState("");
  const [anlass, setAnlass] = useState("lrs");
  const [fehler, setFehler] = useState("");
  useEffect(() => { hol("/api/personen", []).then((d) => setPersonen(Array.isArray(d) ? d : [])); }, []);
  const sortiert = useMemo(() => [...personen].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), [personen]);
  const anlegen = async () => {
    setFehler("");
    const r = await fetch(API, alsJson("POST", { person_id: Number(personId), anlass, status: "antrag", inhalt: leeresVerfahren() })).catch(() => null);
    if (r && r.ok) { onFertig((await r.json()).id); return; }
    setFehler(t("common.notWork"));
  };
  return (
    <Modal onClose={onClose} width={440} title={t("nta.neu")}>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <SuchSelect value={personId} onChange={setPersonId} leerLabel={t("nta.kindWaehlen")} style={{ width: "100%" }}
          optionen={sortiert.map((p) => ({ wert: String(p.id), label: p.name }))} />
        <select value={anlass} onChange={(e) => setAnlass(e.target.value)} style={{ ...selectStyle, width: "100%" }} aria-label={t("nta.anlass")}>
          {ANLAESSE.map((a) => <option key={a} value={a}>{t(`nta.anlass.${a}`)}</option>)}
        </select>
        {KEIN_NTA.includes(anlass) && <p style={{ fontSize: 13, color: C.warning, margin: 0 }}>{t("nta.keinNta")}</p>}
        {fehler && <div style={{ color: C.danger, fontSize: 13 }}>{fehler}</div>}
      </div>
      <DialogFuss onAbbrechen={onClose} onSpeichern={anlegen} aus={!personId} speichern={t("nta.anlegen")} />
    </Modal>
  );
}

// ─── Editor ──────────────────────────────────────────────────────────────

const alsBasis = (d) => ({
  anlass: d.anlass || "lrs", status: d.status || "antrag", von: d.von || "", bis: d.bis || "", pruefung: d.pruefung || "",
  ...leeresVerfahren(), ...(d.inhalt || {}),
  antrag: { ...leeresVerfahren().antrag, ...(d.inhalt?.antrag || {}) },
  konferenz: { ...leeresVerfahren().konferenz, ...(d.inhalt?.konferenz || {}) },
  entscheidung: { ...leeresVerfahren().entscheidung, ...(d.inhalt?.entscheidung || {}) },
  beobachtungen: (d.inhalt?.beobachtungen || []).map((b) => ({ datum: "", fach: "", text: "", ...b })),
  formen: d.inhalt?.formen || [],
});

function Editor({ id }) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [detail, setDetail] = useState(null);
  const [fehler, setFehler] = useState("");
  const [kurse, setKurse] = useState([]);
  const laden = () => hol(`${API}/${id}`, null).then((d) => { if (d) setDetail(d); else setFehler(t("nta.nichtDa")); });
  useEffect(() => { laden(); }, [id]);
  useEffect(() => { if (detail?.person_id) hol(`${API}/kurse?person_id=${detail.person_id}`, []).then((d) => setKurse(Array.isArray(d) ? d : [])); }, [detail?.person_id]);
  const basis = useMemo(() => (detail ? alsBasis(detail) : alsBasis({})), [detail]);

  const e = useEntwurf(basis, async (w) => {
    const { anlass, status, von, bis, pruefung, ...inhalt } = w;
    const r = await fetch(`${API}/${id}`, alsJson("PUT", { anlass, status, von, bis, pruefung, inhalt })).catch(() => null);
    if (!r || !r.ok) return false;
    await laden();
    return true;
  });
  const w = e.wert;
  // PDF vom Server (Mitteilung an die Erziehungsberechtigten): fetch + Blob statt <a href>.
  const pdfLaden = async () => {
    if (e.geaendert) { await askConfirm(t("nta.erstSpeichern"), { ok: t("common.ok") }); return; }
    const r = await fetch(`${API}/${id}/pdf`).catch(() => null);
    if (!r || !r.ok) { await askConfirm(t("common.notWork"), { ok: t("common.ok") }); return; }
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await r.blob());
    a.download = dateiname(`Nachteilsausgleich-${detail.person_name.replace(/\s+/g, "_")}.pdf`);
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const loeschen = async () => {
    if (!await askConfirm(t("nta.loeschenFrage", { name: detail.person_name }), { danger: true, ok: t("common.delete") })) return;
    const r = await fetch(`${API}/${id}`, { method: "DELETE" }).catch(() => null);
    if (r && r.ok) navigate("/nta");
  };

  if (fehler) return <p style={{ color: C.danger }}>{fehler} <Link to="/nta">{t("nta.zurueck")}</Link></p>;
  if (!detail) return <p style={{ color: "var(--text3)" }}>{t("common.loading")}</p>;

  const feld = { ...inputStyle, width: "100%" };
  const lbl = { ...sectionLabel, margin: "10px 0 4px" };
  const karte = { ...panelStyle, padding: 14, marginBottom: 12 };
  const ueber = { fontSize: 14, fontWeight: 700, marginBottom: 6 };
  const datum = (wert, set, label) => (
    <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12, color: "var(--text2)" }}>
      {label}
      <input type="date" value={wert} onChange={(ev) => set(ev.target.value)} style={inputStyle} />
    </label>
  );
  const frist = beobachtungsFrist(w.auftrag_datum);
  const faellig = faelligkeiten({ status: w.status, auftrag_datum: w.auftrag_datum, pruefung: w.pruefung, bis: w.bis }, heute());
  // Eine Form gilt allgemein (kein kurs_id) und kann in einzelnen Fächern abweichen (kurs_id gesetzt).
  const formWahl = (form, option) => w.formen.find((f) => f.form === form && f.option === option && !f.kurs_id);
  const formUm = (form, option) => e.setz({
    formen: formWahl(form, option) ? w.formen.filter((f) => !(f.form === form && f.option === option)) : [...w.formen, { form, option, detail: "", kurs_id: null }],
  });
  const formDetail = (form, option, detail, kursId = null) => e.setz({
    formen: w.formen.map((f) => (f.form === form && f.option === option && (f.kurs_id || null) === kursId ? { ...f, detail } : f)),
  });
  const imFach = (form, option) => w.formen.filter((f) => f.form === form && f.option === option && f.kurs_id);
  const fachName = (id) => kurse.find((k) => k.id === id)?.name || "";
  const fachDazu = (form, option, kursId) => e.setz({ formen: [...w.formen, { form, option, detail: "", kurs_id: kursId }] });
  const fachWeg = (form, option, kursId) => e.setz({ formen: w.formen.filter((f) => !(f.form === form && f.option === option && f.kurs_id === kursId)) });
  const eigene = w.formen.filter((f) => f.form && !FORMEN[f.form].includes(f.option));

  return (
    <div>
      <Werkzeugleiste links={<Link to="/nta" style={{ color: "var(--accent)", textDecoration: "none", fontSize: 14 }}>← {t("nta.title")}</Link>}
        mehr={[{ key: "weg", label: t("common.delete"), icon: ICONS.trash, onClick: loeschen, gefahr: true }]}>
        <button onClick={pdfLaden} className="icon-btn" style={iconBtn} title={t("nta.pdf")} aria-label={t("nta.pdf")}><Icon d={ICONS.export} size={18} /></button>
      </Werkzeugleiste>

      <div style={karte}>
        <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>{detail.person_name}</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12, color: "var(--text2)", flex: "1 1 240px" }}>
            {t("nta.anlass")}
            <select value={w.anlass} onChange={(ev) => e.setz({ anlass: ev.target.value })} style={{ ...selectStyle, width: "100%" }}>
              {ANLAESSE.map((a) => <option key={a} value={a}>{t(`nta.anlass.${a}`)}</option>)}
            </select>
          </label>
          <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12, color: "var(--text2)", flex: "1 1 200px" }}>
            {t("nta.stand")}
            <select value={w.status} onChange={(ev) => e.setz({ status: ev.target.value })} style={{ ...selectStyle, width: "100%", fontWeight: 600 }}>
              {STATUS.map((s) => <option key={s} value={s}>{t(`nta.status.${s}`)}</option>)}
            </select>
          </label>
        </div>
        {KEIN_NTA.includes(w.anlass) && <p style={{ fontSize: 13, color: C.warning, margin: "10px 0 0" }}>{t("nta.keinNta")}</p>}
        {faellig.length > 0 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 10 }}>
            {faellig.map((f) => <span key={f.art} style={badge(C.danger)}>{t(`nta.faellig.${f.art}`)} · {tag(f.datum)}</span>)}
          </div>
        )}
      </div>

      <div style={karte}>
        <div style={ueber}>1 · {t("nta.antrag")}</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          <label style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12, color: "var(--text2)" }}>
            {t("nta.antragVon")}
            <select value={w.antrag.von} onChange={(ev) => e.setz({ antrag: { ...w.antrag, von: ev.target.value } })} style={selectStyle}>
              <option value="">–</option>
              <option value="eltern">{t("nta.von.eltern")}</option>
              <option value="lehrkraft">{t("nta.von.lehrkraft")}</option>
            </select>
          </label>
          {datum(w.antrag.datum, (v) => e.setz({ antrag: { ...w.antrag, datum: v } }), t("nta.datum"))}
        </div>
        <div style={lbl}>{t("nta.antragText")}</div>
        <AutoTextarea value={w.antrag.text} onChange={(ev) => e.setz({ antrag: { ...w.antrag, text: ev.target.value } })} rows={2} style={feld} />
      </div>

      <div style={karte}>
        <div style={ueber}>2 · {t("nta.beobachtung")}</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          {datum(w.auftrag_datum, (v) => e.setz({ auftrag_datum: v }), t("nta.auftrag"))}
          {frist && <span style={{ fontSize: 13, color: faellig.some((f) => f.art === "frist") ? C.danger : "var(--text2)", paddingBottom: 8 }}>{t("nta.frist", { d: tag(frist) })}</span>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 0 6px" }}>
          <span style={{ ...sectionLabel, flex: 1 }}>{t("nta.beobachtungen")}</span>
          <AddButton onClick={() => e.setz({ beobachtungen: [...w.beobachtungen, { datum: heute(), fach: "", text: "" }] })} title={t("nta.beobachtungNeu")} />
        </div>
        {w.beobachtungen.length === 0 && <p style={{ fontSize: 13, color: "var(--text3)", margin: 0 }}>{t("nta.keineBeobachtungen")}</p>}
        {w.beobachtungen.map((b, i) => {
          const setB = (teil) => e.setz({ beobachtungen: w.beobachtungen.map((x, k) => (k === i ? { ...x, ...teil } : x)) });
          return (
            <div key={i} style={{ ...cardStyle, display: "flex", gap: 8, alignItems: "flex-start", padding: 10, marginBottom: 6, flexWrap: "wrap" }}>
              <input type="date" value={b.datum} onChange={(ev) => setB({ datum: ev.target.value })} style={inputStyle} />
              <input value={b.fach} onChange={(ev) => setB({ fach: ev.target.value })} placeholder={t("nta.fach")} maxLength={60} style={{ ...inputStyle, width: 130 }} />
              <AutoTextarea value={b.text} onChange={(ev) => setB({ text: ev.target.value })} rows={1} placeholder={t("nta.beobachtungHint")} style={{ ...feld, flex: "1 1 240px", minWidth: 0 }} />
              <button onClick={() => e.setz({ beobachtungen: w.beobachtungen.filter((_, k) => k !== i) })} className="icon-btn" style={iconBtn} title={t("common.delete")} aria-label={t("common.delete")}><Icon d={ICONS.trash} size={16} color={C.danger} /></button>
            </div>
          );
        })}
      </div>

      <div style={karte}>
        <div style={ueber}>3 · {t("nta.formen")}</div>
        <p style={{ fontSize: 12, color: "var(--text3)", margin: "0 0 8px" }}>{t("nta.formenHinweis")}</p>
        {FORM_KEYS.map((form) => (
          <div key={form} style={{ marginBottom: 10 }}>
            <div style={lbl}>{t(`nta.form.${form}`)}</div>
            {FORMEN[form].map((option) => {
              const an = formWahl(form, option);
              return (
                <div key={option}>
                <div style={{ display: "flex", gap: 8, alignItems: "center", padding: "2px 0", flexWrap: "wrap" }}>
                  <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer", fontSize: 13, flex: "1 1 260px" }}>
                    <input type="checkbox" checked={!!an} onChange={() => formUm(form, option)} />{option}
                  </label>
                  {an && <input value={an.detail} onChange={(ev) => formDetail(form, option, ev.target.value)} placeholder={t("nta.detail")} maxLength={300} style={{ ...inputStyle, flex: "1 1 200px" }} />}
                  {an && kurse.length > 0 && (
                    <select value="" onChange={(ev) => { if (ev.target.value) fachDazu(form, option, Number(ev.target.value)); }} style={{ ...selectStyle, flex: "0 0 auto" }} aria-label={t("nta.jeFach")}>
                      <option value="">{t("nta.jeFach")}</option>
                      {kurse.filter((k) => !imFach(form, option).some((f) => f.kurs_id === k.id)).map((k) => <option key={k.id} value={k.id}>{k.name}</option>)}
                    </select>
                  )}
                </div>
                {an && imFach(form, option).map((f) => (
                  <div key={f.kurs_id} style={{ display: "flex", gap: 8, alignItems: "center", margin: "2px 0 2px 24px", flexWrap: "wrap" }}>
                    <span style={{ fontSize: 12, color: "var(--text2)", minWidth: 120 }}>{t("nta.nurIn", { fach: fachName(f.kurs_id) })}</span>
                    <input value={f.detail} onChange={(ev) => formDetail(form, option, ev.target.value, f.kurs_id)} placeholder={t("nta.detail")} maxLength={300} style={{ ...inputStyle, flex: "1 1 160px" }} />
                    <button onClick={() => fachWeg(form, option, f.kurs_id)} className="icon-btn" style={iconBtn} title={t("common.delete")} aria-label={t("common.delete")}><Icon d={ICONS.trash} size={14} color={C.danger} /></button>
                  </div>
                ))}
                </div>
              );
            })}
          </div>
        ))}
        {eigene.map((f, i) => (
          <div key={i} style={{ fontSize: 13, color: "var(--text2)" }}>{t(`nta.form.${f.form}`)}: {f.option}{f.detail ? ` — ${f.detail}` : ""}</div>
        ))}
        <div style={lbl}>{t("nta.geltungKurse")}</div>
        <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer", fontSize: 13 }}>
          <input type="checkbox" checked={w.alle_kurse} onChange={(ev) => e.setz({ alle_kurse: ev.target.checked })} />{t("nta.alleKurse")}
        </label>
        {!w.alle_kurse && kurse.length === 0 && <p style={{ fontSize: 12, color: "var(--text3)", margin: "4px 0 0 24px" }}>{t("nta.keineKurse")}</p>}
        {!w.alle_kurse && kurse.map((k) => (
          <label key={k.id} style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer", fontSize: 13, margin: "2px 0 0 24px" }}>
            <input type="checkbox" checked={w.kurse.includes(k.id)}
              onChange={() => e.setz({ kurse: w.kurse.includes(k.id) ? w.kurse.filter((x) => x !== k.id) : [...w.kurse, k.id] })} />{k.name}
          </label>
        ))}
        <p style={{ fontSize: 12, color: "var(--text3)", margin: "6px 0 0" }}>{t("nta.wirkung")}</p>
        <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer", fontSize: 13, marginTop: 8 }}>
          <input type="checkbox" checked={w.rechtschreibung_ausgesetzt} onChange={(ev) => e.setz({ rechtschreibung_ausgesetzt: ev.target.checked })} />
          {t("nta.rechtschreibung")}
        </label>
        <p style={{ fontSize: 12, color: "var(--text3)", margin: "2px 0 0 24px" }}>{t("nta.rechtschreibungHinweis")}</p>
        <label style={{ display: "flex", gap: 8, alignItems: "center", cursor: "pointer", fontSize: 13, marginTop: 8 }}>
          <input type="checkbox" checked={w.foerderunterricht} onChange={(ev) => e.setz({ foerderunterricht: ev.target.checked })} />
          {t("nta.foerderunterricht")}
        </label>
      </div>

      <div style={karte}>
        <div style={ueber}>4 · {t("nta.entscheidung")}</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          {datum(w.konferenz.datum, (v) => e.setz({ konferenz: { ...w.konferenz, datum: v } }), t("nta.konferenz"))}
        </div>
        <div style={lbl}>{t("nta.konferenzErgebnis")}</div>
        <AutoTextarea value={w.konferenz.ergebnis} onChange={(ev) => e.setz({ konferenz: { ...w.konferenz, ergebnis: ev.target.value } })} rows={2} style={feld} />
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginTop: 10 }}>
          {datum(w.entscheidung.datum, (v) => e.setz({ entscheidung: { ...w.entscheidung, datum: v } }), t("nta.schulleitung"))}
          {datum(w.eltern_informiert, (v) => e.setz({ eltern_informiert: v }), t("nta.elternInformiert"))}
        </div>
        <div style={lbl}>{t("nta.entscheidungText")}</div>
        <AutoTextarea value={w.entscheidung.text} onChange={(ev) => e.setz({ entscheidung: { ...w.entscheidung, text: ev.target.value } })} rows={2} style={feld} />
      </div>

      <div style={{ ...karte, marginBottom: 90 }}>
        <div style={ueber}>5 · {t("nta.geltung")}</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "flex-end" }}>
          {datum(w.von, (v) => e.setz({ von: v }), t("nta.gueltigVon"))}
          {datum(w.bis, (v) => e.setz({ bis: v }), t("nta.gueltigBis"))}
          {datum(w.pruefung, (v) => e.setz({ pruefung: v }), t("nta.pruefung"))}
        </div>
        <div style={lbl}>{t("nta.beratung")}</div>
        <AutoTextarea value={w.beratung} onChange={(ev) => e.setz({ beratung: ev.target.value })} rows={2} placeholder={t("nta.beratungHint")} style={feld} />
        <div style={lbl}>{t("nta.notiz")}</div>
        <AutoTextarea value={w.notiz} onChange={(ev) => e.setz({ notiz: ev.target.value })} rows={2} style={feld} />
      </div>
      <SpeicherBalken entwurf={e} />
    </div>
  );
}

// Modul Förderplan — individuelle Förderpläne je Kind, nach dem Muster der
// Hessischen Mustervorlagen.
//
// Zwei Arten: „allgemein" (soziale Kompetenzen, Arbeitsverhalten) und „Fach"
// (Stärken, Förderbereiche, Absprachen; Vorlagen für Mathematik und
// Informatik, weitere Fächer frei). Beide führen eine Tabelle aus Ausgangslage,
// Ziel, Maßnahme, Zeitraum und Ergebnis. Die Ausgangslage lässt sich aus dem
// Themenstand und den Noten des Kindes vorschlagen — die Zahlen kommen vom
// Server (`/api/personen/{id}/auswertung`), hier wird nur ausgewählt.
//
// Alles Inhaltliche liegt verschlüsselt am Server (DSGVO Art. 9) und steht in
// keinem Export. Gedruckt wird nur auf Knopfdruck.
import { dateiname } from "../core/dateiname.js";
import { createContext, useContext, useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AddButton, COLORS as C, Icon, ICONS, Modal, Segment, badge, btnPrimary, btnSecondary, btnSmall, cardStyle, iconBtn,
  inputStyle, pageApp, panelStyle, sectionLabel, segmentBtn, selectStyle,
} from "../components/Icons.jsx";
import Werkzeugleiste from "../components/Werkzeugleiste.jsx";
import AutoTextarea from "../components/AutoTextarea.jsx";
import SuchSelect from "../components/SuchSelect.jsx";
import FoerderDiagnose from "../components/FoerderDiagnose.jsx";
import SpeicherBalken from "../components/SpeicherBalken.jsx";
import FoerderplanDruck from "../components/FoerderplanDruck.jsx";
import FoerderUebersicht from "../components/FoerderUebersicht.jsx";
import { aktuellePlaene } from "../core/faellig.js";
import { DialogFuss, useEntwurf } from "../components/Speichern.jsx";
import { addDays, heuteYmd, ymd } from "../core/datum.js";
import { alsJson, hol } from "../core/melden.js";
import { askConfirm, askPrompt } from "../core/dialog.jsx";
import { useAktiv } from "../core/modules.js";
import { ARBEIT_HINWEISE, FAECHER, FORMULIERUNGEN, aussagen, ausEinschaetzung, bereicheFuer, einKey, leeresZiel, leererPlan, vorschlaege } from "../core/foerdervorlagen.js";
import { useLanguage } from "../i18n/index.jsx";

const API = "/api/foerderplan";
const ERREICHT = ["", "ja", "teilweise", "nein"];
const heute = heuteYmd;
const inTagen = (n) => ymd(addDays(new Date(), n));
const faellig = (p) => !!p.pruefung && p.pruefung <= heute();   // lokaler Tag, nicht UTC (siehe core/datum.js)

export default function Foerderplan() {
  const [params] = useSearchParams();
  const id = Number(params.get("plan"));
  if (params.get("tab") === "diagnose") return <div style={pageApp}><FoerderDiagnose /></div>;
  if (params.get("tab") === "massnahmen") return <div style={pageApp}><FoerderUebersicht /></div>;
  return <div style={pageApp}>{id > 0 ? <Editor key={id} id={id} /> : <Liste />}</div>;
}

// ─── Liste ───────────────────────────────────────────────────────────────

function Liste() {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const [liste, setListe] = useState(null);
  const [neu, setNeu] = useState(false);
  const [suche, setSuche] = useState("");
  const laden = () => hol(API, []).then((d) => setListe(Array.isArray(d) ? d : []));
  useEffect(() => { laden(); }, []);

  const gruppen = useMemo(() => {
    const m = new Map();
    const worte = suche.trim().toLowerCase().split(/\s+/).filter(Boolean);
    for (const p of liste || []) {
      const hay = `${p.person_name} ${p.fach}`.toLowerCase();
      if (!worte.every((x) => hay.includes(x))) continue;
      if (!m.has(p.person_id)) m.set(p.person_id, { name: p.person_name, plaene: [] });
      m.get(p.person_id).plaene.push(p);
    }
    return [...m.values()].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  }, [liste, suche]);
  const datum = (iso) => (iso ? new Date(`${iso}T12:00:00`).toLocaleDateString() : "");
  const aktuell = useMemo(() => new Set(aktuellePlaene(liste).map((p) => p.id)), [liste]);
  const offenFaellig = (p) => aktuell.has(p.id) && faellig(p);

  return (
    <div>
      <Werkzeugleiste>
        <AddButton onClick={() => setNeu(true)} title={t("foerder.neu")} />
        <button onClick={() => navigate("/foerderplan?tab=diagnose&start=check")} style={btnPrimary}>{t("foerder.schnell")}</button>
        {(liste || []).length > 5 && (
          <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={t("foerder.suche")} aria-label={t("foerder.suche")}
            style={{ ...inputStyle, flex: "1 1 200px", maxWidth: 320 }} />
        )}
      </Werkzeugleiste>
      {(liste || []).some(offenFaellig) && (
        <div style={{ ...panelStyle, padding: 12, marginBottom: 12, borderColor: C.danger }}>
          {t("foerder.pruefungBanner", { n: liste.filter(offenFaellig).length })}
        </div>
      )}
      {liste === null && <p style={{ color: "var(--text3)" }}>{t("common.loading")}</p>}
      {liste && liste.length === 0 && (
        <div style={{ ...panelStyle, padding: 24, textAlign: "center" }}>
          <p style={{ margin: "0 0 12px", fontSize: 14 }}>{t("foerder.leer")}</p>
          <button onClick={() => navigate("/foerderplan?tab=diagnose&start=check")} style={btnPrimary}>{t("foerder.schnell")}</button>{" "}
          <button onClick={() => setNeu(true)} style={btnSecondary}>{t("foerder.neu")}</button>
        </div>
      )}
      {gruppen.map((g) => (
        <div key={g.name} style={{ marginBottom: 16 }}>
          <div style={{ fontSize: 16, fontWeight: 700, margin: "8px 0" }}>{g.name}</div>
          {g.plaene.map((p) => (
            <Link key={p.id} to={`/foerderplan?plan=${p.id}`} style={{ ...cardStyle, display: "flex", alignItems: "center", gap: 10, marginBottom: 8, textDecoration: "none", color: "var(--text)" }}>
              <span style={{ flex: 1, minWidth: 0 }}>
                <span style={{ fontWeight: 700 }}>{p.art === "fach" ? (p.fach || t("foerder.art.fach")) : t("foerder.art.allgemein")}</span>
                {(p.von || p.bis) && <span style={{ fontSize: 13, color: "var(--text3)" }}> · {datum(p.von)} – {datum(p.bis)}</span>}
              </span>
              {offenFaellig(p) ? <span style={badge(C.danger)}>{t("foerder.pruefungFaellig")}</span>
                : p.pruefung ? <span style={{ fontSize: 12, color: "var(--text3)" }}>{t("foerder.pruefungAm", { d: datum(p.pruefung) })}</span> : null}
              <span style={badge(p.erreicht === p.ziele && p.ziele > 0 ? C.success : C.info)}>{t("foerder.zielZahl", { n: p.ziele, m: p.erreicht })}</span>
            </Link>
          ))}
        </div>
      ))}
      {neu && <NeuDialog onClose={() => setNeu(false)} onFertig={(id) => navigate(`/foerderplan?plan=${id}`)} />}
    </div>
  );
}

function NeuDialog({ onClose, onFertig }) {
  const { t } = useLanguage();
  const [personen, setPersonen] = useState([]);
  const [personId, setPersonId] = useState("");
  const [art, setArt] = useState("fach");
  const [fach, setFach] = useState("Mathematik");
  const [fehler, setFehler] = useState("");
  const [alle, setAlle] = useState(false);
  useEffect(() => { hol("/api/personen", []).then((d) => setPersonen(Array.isArray(d) ? d : [])); }, []);
  const sortiert = useMemo(() => [...personen].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), [personen]);
  // Nur Kinder, bei denen ein Förderschwerpunkt oder eine Maßnahme vermerkt ist;
  // wer noch nichts vermerkt hat, findet sein Kind über „Alle Kinder".
  const kandidaten = useMemo(() => (alle ? sortiert : sortiert.filter((p) => p.foerderbedarf)), [alle, sortiert]);
  const anlegen = async () => {
    setFehler("");
    const r = await fetch(API, alsJson("POST", { person_id: Number(personId), art, fach: art === "fach" ? fach : "", inhalt: leererPlan() })).catch(() => null);
    if (r && r.ok) { onFertig((await r.json()).id); return; }
    setFehler(t("common.notWork"));
  };
  return (
    <Modal onClose={onClose} width={440} title={t("foerder.neu")}>
      <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
        <SuchSelect value={personId} onChange={setPersonId} leerLabel={t("foerder.kindWaehlen")} style={{ width: "100%" }}
          optionen={kandidaten.map((p) => ({ wert: String(p.id), label: p.name }))} />
        <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13, cursor: "pointer" }}>
          <input type="checkbox" checked={alle} onChange={(e) => setAlle(e.target.checked)} />{t("foerder.alleKinder")}
        </label>
        {!alle && sortiert.length > 0 && kandidaten.length === 0 && <p style={{ fontSize: 13, color: "var(--text3)", margin: 0 }}>{t("foerder.keinBedarf")}</p>}
        <Segment>
          {["fach", "allgemein"].map((a) => (
            <button key={a} onClick={() => setArt(a)} aria-pressed={art === a}
              style={{ ...segmentBtn, fontWeight: art === a ? 700 : 500, color: art === a ? "var(--accent)" : "var(--text2)" }}>{t(`foerder.art.${a}`)}</button>
          ))}
        </Segment>
        {art === "fach" && <FachFeld fach={fach} set={setFach} />}
        {fehler && <div style={{ color: C.danger, fontSize: 13 }}>{fehler}</div>}
      </div>
      <DialogFuss onAbbrechen={onClose} onSpeichern={anlegen} aus={!personId} speichern={t("foerder.anlegen")} />
    </Modal>
  );
}

// Fach: Auswahl aus den Vorlagen (Mathematik, Informatik); „Anderes …" öffnet
// ein freies Feld. Ein Eingabefeld mit Vorschlagsliste zeigte nach dem ersten
// Buchstaben nur noch den eigenen Eintrag — Informatik war dort nicht zu finden.
const ANDERES = "__anderes";
function FachFeld({ fach, set }) {
  const { t } = useLanguage();
  const [anders, setAnders] = useState(!!fach && !FAECHER.includes(fach));
  const wert = anders ? ANDERES : fach;
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <select value={wert} onChange={(e) => {
        if (e.target.value === ANDERES) { setAnders(true); if (FAECHER.includes(fach)) set(""); } else { setAnders(false); set(e.target.value); }
      }} style={{ ...selectStyle, minWidth: 160 }} aria-label={t("foerder.fach")}>
        {FAECHER.map((f) => <option key={f} value={f}>{f}</option>)}
        <option value={ANDERES}>{t("foerder.fachAnderes")}</option>
      </select>
      {anders && <input value={fach} onChange={(e) => set(e.target.value)} maxLength={60} placeholder={t("foerder.fach")} style={{ ...inputStyle, flex: "1 1 160px" }} autoFocus />}
    </div>
  );
}

// Formulierungshilfen: Bausteine zum Anklicken unter einem Textfeld — erst die
// eigenen (am Konto gespeichert), dann die mitgelieferten. Ein Klick hängt an,
// nichts wird überschrieben.
const VorlagenKontext = createContext({ liste: [], neu: () => {}, weg: () => {} });

function useVorlagen() {
  const { t } = useLanguage();
  const [liste, setListe] = useState([]);
  const laden = () => hol(`${API}/vorlagen`, []).then((d) => setListe(Array.isArray(d) ? d : []));
  useEffect(() => { laden(); }, []);
  const neu = async (art, inhalt) => {
    const r = await fetch(`${API}/vorlagen`, alsJson("POST", { art, inhalt })).catch(() => null);
    if (!r || !r.ok) { await askConfirm(t("common.notWork"), { ok: t("common.ok") }); return false; }
    await laden();
    return true;
  };
  const weg = async (id) => { await fetch(`${API}/vorlagen/${id}`, { method: "DELETE" }).catch(() => {}); await laden(); };
  return { liste, neu, weg };
}

const pille = { border: "1px solid var(--border2)", background: "var(--card)", color: "var(--text2)", borderRadius: "999px", padding: "3px 10px", fontSize: 12, cursor: "pointer" };

/** Eigene Bausteine eines Feldes samt Eingabezeile zum Anlegen. */
function EigeneBausteine({ feld, an }) {
  const { t } = useLanguage();
  const { liste, neu, weg } = useContext(VorlagenKontext);
  const [text, setText] = useState("");
  const eigene = liste.filter((v) => v.art === "baustein" && v.inhalt.feld === feld);
  const speichern = async () => { if (text.trim() && await neu("baustein", { feld, text: text.trim() })) setText(""); };
  return (
    <>
      {eigene.map((v) => (
        <span key={v.id} style={{ display: "inline-flex" }}>
          <button type="button" onClick={() => an(v.inhalt.text)} style={{ ...pille, borderColor: "var(--accent)", borderRadius: "999px 0 0 999px" }}>+ {v.inhalt.text}</button>
          <button type="button" onClick={() => weg(v.id)} style={{ ...pille, borderColor: "var(--accent)", borderLeft: "none", borderRadius: "0 999px 999px 0" }}
            title={t("common.delete")} aria-label={`${t("common.delete")}: ${v.inhalt.text}`}>×</button>
        </span>
      ))}
      <span style={{ display: "inline-flex", gap: 4, flex: "1 1 200px", minWidth: 0 }}>
        <input value={text} onChange={(e) => setText(e.target.value)} maxLength={400} placeholder={t("foerder.bausteinNeu")} aria-label={t("foerder.bausteinNeu")}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); speichern(); } }} style={{ ...inputStyle, flex: 1, minWidth: 0 }} />
        <button type="button" onClick={speichern} disabled={!text.trim()} style={btnSmall}>{t("common.save")}</button>
      </span>
    </>
  );
}

function Hilfe({ feld, wert, setze, einzeilig = false, ersetzen = false }) {
  const { t } = useLanguage();
  const [offen, setOffen] = useState(false);
  const liste = FORMULIERUNGEN[feld] || [];
  const an = (x) => {
    if (ersetzen) { setze(x); return; }
    const trenn = einzeilig ? ", " : "\n";
    setze(wert && wert.trim() ? `${wert.replace(/\s+$/, "")}${trenn}${x}` : x);
  };
  return (
    <div style={{ marginTop: 4 }}>
      <button type="button" onClick={() => setOffen((o) => !o)} aria-expanded={offen}
        style={{ background: "none", border: "none", color: "var(--accent)", cursor: "pointer", fontSize: 12, padding: 0 }}>
        {offen ? "▾" : "▸"} {t("foerder.vorschlaege")}
      </button>
      {offen && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
          <EigeneBausteine feld={feld} an={an} />
          {liste.map((x) => <button key={x} type="button" onClick={() => an(x)} style={pille}>+ {x}</button>)}
        </div>
      )}
    </div>
  );
}

/** Eigene Plan-Vorlagen: Ziele samt Maßnahmen und Absprachen übernehmen. */
function VorlagenDialog({ art, onClose, onUebernehmen }) {
  const { t } = useLanguage();
  const { liste, weg } = useContext(VorlagenKontext);
  const passend = liste.filter((v) => v.art === "plan" && v.inhalt.plan_art === art);
  return (
    <Modal onClose={onClose} width={440} title={t("foerder.vorlage.titel")}>
      {passend.length === 0 && <p style={{ fontSize: 13, color: "var(--text3)", margin: 0 }}>{t("foerder.vorlage.leer")}</p>}
      {passend.map((v) => (
        <div key={v.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0" }}>
          <button type="button" onClick={() => onUebernehmen(v.inhalt)} style={{ ...btnSecondary, flex: 1, minWidth: 0, textAlign: "left" }}>
            {v.inhalt.name}{v.inhalt.fach ? ` · ${v.inhalt.fach}` : ""} · {t("foerder.vorlage.ziele", { n: v.inhalt.ziele.length })}
          </button>
          <button type="button" onClick={async () => { if (await askConfirm(t("foerder.vorlage.loeschen", { name: v.inhalt.name }), { danger: true, ok: t("common.delete") })) weg(v.id); }}
            className="icon-btn" style={iconBtn} title={t("common.delete")} aria-label={t("common.delete")}><Icon d={ICONS.trash} size={16} color={C.danger} /></button>
        </div>
      ))}
    </Modal>
  );
}

// ─── Editor ──────────────────────────────────────────────────────────────

const alsBasis = (d) => ({
  art: d.art || "fach", fach: d.fach || "", kurs_id: d.kurs_id ?? null, von: d.von || "", bis: d.bis || "", pruefung: d.pruefung || "",
  ...leererPlan(), arbeit_hinweise: [], ...(d.inhalt || {}),
  ziele: (d.inhalt?.ziele || []).map((z) => ({ ...leeresZiel(), ...z })),
  beobachtungen: (d.inhalt?.beobachtungen || []).map((b) => ({ datum: "", text: "", ...b })),
  eltern: { datum: "", weg: "", ...(d.inhalt?.eltern || {}) },
});

function Editor({ id }) {
  const { t } = useLanguage();
  const navigate = useNavigate();
  const aktiv = useAktiv();
  const [detail, setDetail] = useState(null);
  const [fehler, setFehler] = useState("");
  const [vorschlag, setVorschlag] = useState(false);
  const [einsch, setEinsch] = useState(false);
  const [druck, setDruck] = useState(false);
  const [vorlagenAuf, setVorlagenAuf] = useState(false);
  const vorlagen = useVorlagen();

  const laden = () => hol(`${API}/${id}`, null).then((d) => { if (d) setDetail(d); else setFehler(t("foerder.nichtDa")); });
  useEffect(() => { laden(); }, [id]);
  const basis = useMemo(() => (detail ? alsBasis(detail) : alsBasis({})), [detail]);

  const e = useEntwurf(basis, async (w) => {
    const { art, fach, kurs_id, von, bis, pruefung, ...inhalt } = w;
    const r = await fetch(`${API}/${id}`, alsJson("PUT", { art, fach, kurs_id, von, bis, pruefung, inhalt })).catch(() => null);
    if (!r || !r.ok) return false;
    await laden();
    return true;
  });
  const w = e.wert;

  // Drucken: das Blatt hängt erst im Moment des Druckens am body.
  useEffect(() => {
    if (!druck) return undefined;
    const h = setTimeout(() => { window.print(); setDruck(false); }, 80);
    return () => clearTimeout(h);
  }, [druck]);

  const setZiel = (i, teil) => e.setz({ ziele: w.ziele.map((z, k) => (k === i ? { ...z, ...teil } : z)) });
  const weg = (i) => e.setz({ ziele: w.ziele.filter((_, k) => k !== i) });
  const schieben = (i, d) => {
    const j = i + d;
    if (j < 0 || j >= w.ziele.length) return;
    const neu = [...w.ziele];
    [neu[i], neu[j]] = [neu[j], neu[i]];
    e.setz({ ziele: neu });
  };
  const anhaengen = (ziele) => e.setz({ ziele: [...w.ziele, ...ziele] });

  // PDF vom Server: der Endpunkt verlangt die Anmeldung, also fetch + Blob statt <a href>.
  const pdfLaden = async () => {
    if (e.geaendert) { await askConfirm(t("foerder.erstSpeichern"), { ok: t("common.ok") }); return; }
    const r = await fetch(`${API}/${id}/pdf`).catch(() => null);
    if (!r || !r.ok) { await askConfirm(t("common.notWork"), { ok: t("common.ok") }); return; }
    const blob = await r.blob();
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = dateiname(`Foerderplan-${detail.person_name.replace(/\s+/g, "_")}.pdf`);
    a.click();
    URL.revokeObjectURL(a.href);
  };
  const fortschreiben = async () => {
    if (e.geaendert) { await askConfirm(t("foerder.erstSpeichern"), { ok: t("common.ok") }); return; }
    const r = await fetch(`${API}/${id}/kopie`, { method: "POST" }).catch(() => null);
    if (r && r.ok) navigate(`/foerderplan?plan=${(await r.json()).id}`);
  };
  const alsVorlage = async () => {
    const name = await askPrompt(t("foerder.vorlage.name"));
    if (!name?.trim()) return;
    // Der Server übernimmt nur Wiederverwendbares — nichts zum Kind.
    await vorlagen.neu("plan", { name, plan_art: w.art, fach: w.fach, ziele: w.ziele, absprache_lehrkraft: w.absprache_lehrkraft, arbeit_hinweise: w.arbeit_hinweise });
  };
  const ausVorlage = (v) => {
    const neueZiele = v.ziele.filter((z) => !w.ziele.some((x) => x.bereich === z.bereich && x.ziel === z.ziel)).map((z) => ({ ...leeresZiel(), ...z }));
    e.setz({
      ziele: [...w.ziele, ...neueZiele],
      arbeit_hinweise: [...new Set([...w.arbeit_hinweise, ...v.arbeit_hinweise])],
      absprache_lehrkraft: w.absprache_lehrkraft || v.absprache_lehrkraft,
    });
    setVorlagenAuf(false);
  };
  const loeschen = async () => {
    if (!await askConfirm(t("foerder.loeschenFrage", { name: detail.person_name }), { danger: true, ok: t("common.delete") })) return;
    const r = await fetch(`${API}/${id}`, { method: "DELETE" }).catch(() => null);
    if (r && r.ok) navigate("/foerderplan");
  };

  if (fehler) return <p style={{ color: C.danger }}>{fehler} <Link to="/foerderplan">{t("foerder.zurueck")}</Link></p>;
  if (!detail) return <p style={{ color: "var(--text3)" }}>{t("common.loading")}</p>;

  const fach = w.art === "fach";
  const bereiche = bereicheFuer(w.art, w.fach);
  const feld = { ...inputStyle, width: "100%" };
  const text = (key, label, hint, rows = 2) => (
    <div style={{ marginBottom: 10 }}>
      <div style={{ ...sectionLabel, margin: "8px 0 4px" }}>{label}</div>
      <AutoTextarea value={w[key]} onChange={(ev) => e.setz({ [key]: ev.target.value })} rows={rows} placeholder={hint} style={feld} />
      <Hilfe feld={key} wert={w[key]} setze={(v) => e.setz({ [key]: v })} />
    </div>
  );
  const datenQuelle = aktiv("auswertung") || aktiv("cardvote") || aktiv("karten");

  return (
    <VorlagenKontext.Provider value={vorlagen}>
    <div>
      <Werkzeugleiste
        links={<Link to="/foerderplan" style={{ color: "var(--accent)", textDecoration: "none", fontSize: 14 }}>← {t("foerder.title")}</Link>}
        mehr={[
          { key: "druck", label: t("foerder.drucken"), icon: ICONS.print, onClick: () => setDruck(true) },
          { key: "kopie", label: t("foerder.fortschreiben"), icon: ICONS.duplicate, onClick: fortschreiben },
          { key: "vorlage", label: t("foerder.vorlage.speichern"), icon: ICONS.duplicate, onClick: alsVorlage },
          { key: "weg", label: t("common.delete"), icon: ICONS.trash, onClick: loeschen, gefahr: true },
        ]}>
        <button onClick={pdfLaden} className="icon-btn" style={iconBtn} title={t("foerder.pdf")} aria-label={t("foerder.pdf")}><Icon d={ICONS.export} size={18} /></button>
      </Werkzeugleiste>

      <div style={{ ...panelStyle, padding: 16, marginBottom: 16 }}>
        <div style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>{detail.person_name}</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <Segment>
            {["fach", "allgemein"].map((a) => (
              <button key={a} onClick={() => e.setz({ art: a })} aria-pressed={w.art === a}
                style={{ ...segmentBtn, fontWeight: w.art === a ? 700 : 500, color: w.art === a ? "var(--accent)" : "var(--text2)" }}>{t(`foerder.art.${a}`)}</button>
            ))}
          </Segment>
          {fach && <FachFeld fach={w.fach} set={(v) => e.setz({ fach: v })} />}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 8, fontSize: 13, color: "var(--text2)" }}>
          <span>{t("foerder.zeitraum")}</span>
          <input type="date" value={w.von} onChange={(ev) => e.setz({ von: ev.target.value })} style={inputStyle} />
          <span>–</span>
          <input type="date" value={w.bis} onChange={(ev) => e.setz({ bis: ev.target.value })} style={inputStyle} />
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginTop: 8, fontSize: 13, color: "var(--text2)" }}>
          <span>{t("foerder.pruefung")}</span>
          <input type="date" value={w.pruefung} onChange={(ev) => e.setz({ pruefung: ev.target.value })} style={inputStyle} aria-label={t("foerder.pruefung")} />
          {[[6, "wochen"], [3, "monate"]].map(([n, einheit]) => (
            <button key={einheit} type="button" onClick={() => e.setz({ pruefung: inTagen(einheit === "wochen" ? n * 7 : n * 30) })} style={btnSmall}>{t(`foerder.pruefungIn.${einheit}`, { n })}</button>
          ))}
        </div>
      </div>

      {!fach && text("interessen", t("foerder.interessen"))}
      {text("staerken", fach ? t("foerder.staerkenFach") : t("foerder.staerken"), "", 3)}
      {!fach && text("besonderheiten", t("foerder.besonderheiten"), t("foerder.besonderheitenHint"))}
      {fach && text("lernstand", t("foerder.lernstand"), t("foerder.lernstandHint"))}
      {fach && text("foerderbereiche", t("foerder.foerderbereiche"), "", 3)}

      <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "18px 0 8px", flexWrap: "wrap" }}>
        <span style={{ fontSize: 16, fontWeight: 700, flex: 1 }}>{t("foerder.ziele")}</span>
        {bereiche.length > 0 && <button onClick={() => setEinsch(true)} style={btnSecondary}>{t("foerder.einschaetzung")}</button>}
        {datenQuelle && <button onClick={() => setVorschlag(true)} style={btnSecondary}>{t("foerder.ausDaten")}</button>}
        <button onClick={() => setVorlagenAuf(true)} style={btnSecondary}>{t("foerder.vorlage.knopf")}</button>
        <button onClick={() => anhaengen([leeresZiel(bereiche[0]?.bereich || "")])} style={btnSecondary}>+ {t("foerder.zielNeu")}</button>
      </div>
      {w.ziele.length === 0 && <p style={{ fontSize: 13, color: "var(--text3)" }}>{t("foerder.keineZiele")}</p>}
      {w.ziele.map((z, i) => (
        <ZielKarte key={i} z={z} i={i} n={w.ziele.length} bereiche={bereiche} t={t} art={w.art}
          set={(teil) => setZiel(i, teil)} weg={() => weg(i)} schieben={(d) => schieben(i, d)} />
      ))}

      <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "18px 0 8px" }}>
        <span style={{ fontSize: 16, fontWeight: 700, flex: 1 }}>{t("foerder.beobachtungen")}</span>
        <AddButton onClick={() => e.setz({ beobachtungen: [...w.beobachtungen, { datum: heute(), text: "" }] })} title={t("foerder.beobachtungNeu")} />
      </div>
      {w.beobachtungen.length === 0 && <p style={{ fontSize: 13, color: "var(--text3)" }}>{t("foerder.keineBeobachtungen")}</p>}
      {w.beobachtungen.map((b, i) => (
        <div key={i} style={{ ...cardStyle, display: "flex", gap: 8, alignItems: "flex-start", padding: 10, marginBottom: 6 }}>
          <input type="date" value={b.datum} onChange={(ev) => e.setz({ beobachtungen: w.beobachtungen.map((x, k) => (k === i ? { ...x, datum: ev.target.value } : x)) })} style={{ ...inputStyle, flex: "0 0 auto" }} />
          <AutoTextarea value={b.text} onChange={(ev) => e.setz({ beobachtungen: w.beobachtungen.map((x, k) => (k === i ? { ...x, text: ev.target.value } : x)) })}
            rows={1} placeholder={t("foerder.beobachtungHint")} style={{ ...feld, flex: 1, minWidth: 0 }} />
          <button onClick={() => e.setz({ beobachtungen: w.beobachtungen.filter((_, k) => k !== i) })} className="icon-btn" style={iconBtn} title={t("common.delete")} aria-label={t("common.delete")}><Icon d={ICONS.trash} size={16} color={C.danger} /></button>
        </div>
      ))}

      <div style={{ ...sectionLabel, margin: "14px 0 4px" }}>{t("foerder.arbeitHinweise")}</div>
      {w.arbeit_hinweise.map((h, i) => (
        <div key={i} style={{ display: "flex", gap: 8, marginBottom: 6 }}>
          <input value={h} onChange={(ev) => e.setz({ arbeit_hinweise: w.arbeit_hinweise.map((x, k) => (k === i ? ev.target.value : x)) })} style={{ ...inputStyle, flex: 1, minWidth: 0 }} aria-label={t("foerder.arbeitHinweise")} />
          <button onClick={() => e.setz({ arbeit_hinweise: w.arbeit_hinweise.filter((_, k) => k !== i) })} className="icon-btn" style={iconBtn} title={t("common.delete")} aria-label={t("common.delete")}><Icon d={ICONS.trash} size={16} color={C.danger} /></button>
        </div>
      ))}
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 10 }}>
        <button type="button" onClick={() => e.setz({ arbeit_hinweise: [...w.arbeit_hinweise, ""] })} style={btnSmall}>+ {t("foerder.arbeitHinweisNeu")}</button>
        {ARBEIT_HINWEISE.filter((x) => !w.arbeit_hinweise.includes(x)).map((x) => (
          <button key={x} type="button" onClick={() => e.setz({ arbeit_hinweise: [...w.arbeit_hinweise.filter(Boolean), x] })}
            style={pille}>+ {x}</button>
        ))}
        <EigeneBausteine feld="arbeit_hinweise" an={(x) => { if (!w.arbeit_hinweise.includes(x)) e.setz({ arbeit_hinweise: [...w.arbeit_hinweise.filter(Boolean), x] }); }} />
      </div>

      {fach && (<>
        {text("absprache_lehrkraft", t("foerder.absprache.lehrkraft"))}
        {text("absprache_kind", t("foerder.absprache.kind"))}
      </>)}
      {!fach && (<>
        {text("familie", t("foerder.familie"))}
        {text("zusammenarbeit_eltern", t("foerder.zusammenarbeit"))}
        {text("bisherige_massnahmen", t("foerder.bisherige"))}
      </>)}
      {text("ausserschulisch", t("foerder.ausserschulisch"))}

      <div style={{ ...panelStyle, padding: 12, margin: "12px 0 90px", display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
        <span>{t("foerder.elternInfo")}</span>
        <input type="date" value={w.eltern.datum} onChange={(ev) => e.setz({ eltern: { ...w.eltern, datum: ev.target.value } })} style={inputStyle} />
        <Segment>
          {["", "persoenlich", "telefon", "schriftlich"].map((x) => (
            <button key={x} onClick={() => e.setz({ eltern: { ...w.eltern, weg: x } })} aria-pressed={w.eltern.weg === x}
              style={{ ...segmentBtn, fontWeight: w.eltern.weg === x ? 700 : 500, color: w.eltern.weg === x ? "var(--accent)" : "var(--text2)" }}>
              {x ? t(`foerder.weg.${x}`) : "–"}
            </button>
          ))}
        </Segment>
      </div>

      <SpeicherBalken entwurf={e} />
      {vorschlag && <VorschlagDialog personId={detail.person_id} kursId={w.kurs_id} art={w.art} onClose={() => setVorschlag(false)}
        onUebernehmen={(teil) => { e.setz(teil(w)); setVorschlag(false); }} />}
      {einsch && <EinschaetzungDialog art={w.art} bereiche={bereiche} start={w.einschaetzung || {}} onClose={() => setEinsch(false)}
        onUebernehmen={(ratings, teil) => {
          const neueZiele = teil.ziele.filter((z) => !w.ziele.some((x) => x.bereich === z.bereich && x.ziel === z.ziel && x.ausgangslage === z.ausgangslage));
          const stk = teil.staerken.filter((x) => !(w.staerken || "").includes(x));
          e.setz({ einschaetzung: ratings, ziele: [...w.ziele, ...neueZiele], staerken: stk.length ? [w.staerken, ...stk].filter(Boolean).join("\n") : w.staerken });
          setEinsch(false);
        }} />}
      {druck && <FoerderplanDruck plan={w} name={detail.person_name} />}
      {vorlagenAuf && <VorlagenDialog art={w.art} onClose={() => setVorlagenAuf(false)} onUebernehmen={ausVorlage} />}
    </div>
    </VorlagenKontext.Provider>
  );
}

function ZielKarte({ z, i, n, bereiche, art, set, weg, schieben, t }) {
  const allg = art === "allgemein";
  const feld = { ...inputStyle, width: "100%" };
  const kopf = { ...sectionLabel, margin: "6px 0 3px" };
  const listeId = `foerder-bereiche-${i}`;
  const L = (k) => t(`foerder.${allg ? "spalteAllg" : "spalte"}.${k}`);
  // Allgemeiner Plan: höchstens ZWEI vorrangige Entwicklungsbereiche je Zeile,
  // gespeichert als „A · B" — die Vorlage verlangt „nicht mehr als 2".
  const gewaehlt = allg ? (z.bereich || "").split(" · ").filter(Boolean) : [];
  const setBereich = (k, v) => {
    const neu = [gewaehlt[0] || "", gewaehlt[1] || ""];
    neu[k] = v;
    set({ bereich: neu.filter(Boolean).join(" · ") });
  };
  const aspekte = allg ? bereiche.filter((b) => gewaehlt.includes(b.bereich)).flatMap((b) => b.aspekte) : [];
  return (
    <div style={{ ...cardStyle, marginBottom: 10, padding: 12 }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        {allg ? [0, 1].map((k) => (
          <select key={k} value={gewaehlt[k] || ""} onChange={(ev) => setBereich(k, ev.target.value)} style={{ ...selectStyle, flex: "1 1 200px", fontWeight: 600 }}
            aria-label={`${L("bereich")} ${k + 1}`}>
            <option value="">{k === 0 ? t("foerder.bereichWaehlen") : t("foerder.zweiterBereich")}</option>
            {bereiche.map((b) => <option key={b.bereich} value={b.bereich} disabled={k === 1 && b.bereich === gewaehlt[0]}>{b.bereich}</option>)}
          </select>
        )) : (<>
          <input list={listeId} value={z.bereich} onChange={(ev) => set({ bereich: ev.target.value })} maxLength={400}
            placeholder={t("foerder.bereich")} style={{ ...inputStyle, flex: "1 1 200px", fontWeight: 600 }} />
          <datalist id={listeId}>{bereiche.map((b) => <option key={b.bereich} value={b.bereich} />)}</datalist>
        </>)}
        <Segment>
          {ERREICHT.map((x) => (
            <button key={x} onClick={() => set({ erreicht: x })} aria-pressed={z.erreicht === x}
              style={{ ...segmentBtn, fontWeight: z.erreicht === x ? 700 : 500, color: z.erreicht === x ? "var(--accent)" : "var(--text2)" }}>
              {x ? t(`foerder.erreicht.${x}`) : t("foerder.erreicht.offen")}
            </button>
          ))}
        </Segment>
        <button onClick={() => schieben(-1)} disabled={i === 0} className="icon-btn" style={iconBtn} title={t("foerder.hoch")} aria-label={t("foerder.hoch")}><Icon d={ICONS.chevronUp} size={16} /></button>
        <button onClick={() => schieben(1)} disabled={i === n - 1} className="icon-btn" style={iconBtn} title={t("foerder.runter")} aria-label={t("foerder.runter")}><Icon d={ICONS.chevronDown} size={16} /></button>
        <button onClick={weg} className="icon-btn" style={iconBtn} title={t("common.delete")} aria-label={t("common.delete")}><Icon d={ICONS.trash} size={16} color={C.danger} /></button>
      </div>
      {allg && <div style={{ ...kopf, marginTop: 8 }}>{L("zeitraum")}</div>}
      {allg && <input value={z.zeitraum} onChange={(ev) => set({ zeitraum: ev.target.value })} maxLength={100} placeholder={t("foerder.datumKlasse")} style={{ ...feld, maxWidth: 260 }} />}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "0 12px" }}>
        <div>
          <div style={kopf}>{L("ausgangslage")}</div>
          <AutoTextarea value={z.ausgangslage} onChange={(ev) => set({ ausgangslage: ev.target.value })} rows={2} style={feld} />
          {aspekte.length > 0 && (
            <div style={{ display: "flex", flexWrap: "wrap", gap: 4, marginTop: 4 }} title={t("foerder.aspektHint")}>
              {aspekte.map((x) => (
                <button key={x} type="button" onClick={() => set({ ausgangslage: z.ausgangslage ? `${z.ausgangslage.replace(/\s+$/, "")}\n${x}: ` : `${x}: ` })}
                  style={{ border: "1px solid var(--border2)", background: "var(--card)", color: "var(--text2)", borderRadius: "999px", padding: "2px 8px", fontSize: 11, cursor: "pointer" }}>+ {x}</button>
              ))}
            </div>
          )}
          <Hilfe feld="ausgangslage" wert={z.ausgangslage} setze={(v) => set({ ausgangslage: v })} />
        </div>
        <div>
          <div style={kopf}>{L("ziel")}</div>
          <AutoTextarea value={z.ziel} onChange={(ev) => set({ ziel: ev.target.value })} rows={2} style={feld} />
          <Hilfe feld="ziel" wert={z.ziel} setze={(v) => set({ ziel: v })} />
        </div>
        <div>
          <div style={kopf}>{L("massnahme")}</div>
          <AutoTextarea value={z.massnahme} onChange={(ev) => set({ massnahme: ev.target.value })} rows={2} style={feld} />
          <Hilfe feld="massnahme" wert={z.massnahme} setze={(v) => set({ massnahme: v })} />
        </div>
        {!allg && (
          <div>
            <div style={kopf}>{L("zeitraum")}</div>
            <input value={z.zeitraum} onChange={(ev) => set({ zeitraum: ev.target.value })} maxLength={100} style={feld} />
            <Hilfe feld="zeitraum" wert={z.zeitraum} setze={(v) => set({ zeitraum: v })} ersetzen />
          </div>
        )}
      </div>
      <div style={kopf}>{L("ergebnis")}</div>
      <AutoTextarea value={z.ergebnis} onChange={(ev) => set({ ergebnis: ev.target.value })} rows={2} style={feld} />
      <Hilfe feld="ergebnis" wert={z.ergebnis} setze={(v) => set({ ergebnis: v })} />
    </div>
  );
}

// Aus Nuvora-Daten vorschlagen: Kurs wählen, Haken setzen, übernehmen. Nichts
// wird ungefragt eingetragen — die Zahlen sind ein Ausgangspunkt, kein Urteil.
function VorschlagDialog({ personId, kursId, art, onClose, onUebernehmen }) {
  const { t } = useLanguage();
  const [teile, setTeile] = useState(null);
  const [kurs, setKurs] = useState(kursId ? String(kursId) : "");
  const [gew, setGew] = useState({});
  useEffect(() => {
    hol(`/api/personen/${personId}/auswertung`, null).then((d) => {
      const l = (d?.teile || []).filter((x) => x.kurs_id);
      setTeile(l);
      if (!kurs && l.length) setKurs(String((l.find((x) => (x.themen || []).length) || l[0]).kurs_id));
    });
  }, [personId]);
  const teil = (teile || []).find((x) => String(x.kurs_id) === kurs);
  const v = useMemo(() => vorschlaege(teil), [teil]);
  useEffect(() => {
    // Voreinstellung: alles angehakt — abwählen ist der kürzere Weg.
    const g = {};
    v.luecken.forEach((_, i) => { g[`l${i}`] = true; });
    v.staerken.forEach((_, i) => { g[`s${i}`] = true; });
    v.noten.forEach((_, i) => { g[`n${i}`] = true; });
    setGew(g);
  }, [v]);
  const an = (k) => setGew((g) => ({ ...g, [k]: !g[k] }));
  const leer = v.luecken.length + v.staerken.length + v.noten.length === 0;
  const uebernehmen = () => {
    onUebernehmen((w) => {
      const luecken = v.luecken.filter((_, i) => gew[`l${i}`]).map((x) => leeresZiel(x.bereich));
      luecken.forEach((z, i) => { z.ausgangslage = v.luecken.filter((_, k) => gew[`l${k}`])[i].ausgangslage; });
      const stk = v.staerken.filter((_, i) => gew[`s${i}`]).map((x) => `${x.text} (${x.pct} %)`);
      const nn = v.noten.filter((_, i) => gew[`n${i}`]);
      const zu = (alt, zeilen) => (zeilen.length ? [alt, ...zeilen].filter(Boolean).join("\n") : alt);
      // Förderbereiche sind die Themen mit Lücken — eine Note sagt nichts darüber, WO
      // es hapert; sie gehört zum Lernstand.
      const bereiche = v.luecken.filter((_, i) => gew[`l${i}`]).map((x) => `${x.bereich} (${x.pct} %)`);
      return {
        ziele: [...w.ziele, ...luecken],
        staerken: zu(w.staerken, stk),
        ...(art === "fach" ? { foerderbereiche: zu(w.foerderbereiche, bereiche), lernstand: zu(w.lernstand, nn) } : { besonderheiten: zu(w.besonderheiten, nn) }),
      };
    });
  };
  const zeile = (k, text, extra) => (
    <label key={k} style={{ display: "flex", gap: 8, alignItems: "center", padding: "3px 0", cursor: "pointer", fontSize: 13 }}>
      <input type="checkbox" checked={!!gew[k]} onChange={() => an(k)} />
      <span style={{ flex: 1, minWidth: 0 }}>{text}</span>{extra}
    </label>
  );
  return (
    <Modal onClose={onClose} width={500} title={t("foerder.ausDaten")}>
      {teile === null && <p style={{ color: "var(--text3)" }}>{t("common.loading")}</p>}
      {teile && teile.length === 0 && <p style={{ fontSize: 13, color: "var(--text3)" }}>{t("foerder.keinKurs")}</p>}
      {teile && teile.length > 0 && (
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <select value={kurs} onChange={(ev) => setKurs(ev.target.value)} style={{ ...selectStyle, width: "100%" }}>
            {teile.map((x) => <option key={x.kurs_id} value={x.kurs_id}>{x.kurs}</option>)}
          </select>
          {leer && <p style={{ fontSize: 13, color: "var(--text3)", margin: 0 }}>{t("foerder.keineDaten")}</p>}
          {v.luecken.length > 0 && <div style={sectionLabel}>{t("foerder.vorschlag.luecken")}</div>}
          {v.luecken.map((x, i) => zeile(`l${i}`, x.ausgangslage))}
          {v.staerken.length > 0 && <div style={sectionLabel}>{t("foerder.vorschlag.staerken")}</div>}
          {v.staerken.map((x, i) => zeile(`s${i}`, `${x.text} (${x.pct} %)`))}
          {v.noten.length > 0 && <div style={sectionLabel}>{t("foerder.vorschlag.noten")}</div>}
          {v.noten.map((x, i) => zeile(`n${i}`, x))}
          <p style={{ fontSize: 12, color: "var(--text3)", margin: "6px 0 0" }}>{t("foerder.vorschlag.hinweis")}</p>
        </div>
      )}
      <DialogFuss onAbbrechen={onClose} onSpeichern={uebernehmen} aus={leer || !teil} speichern={t("foerder.uebernehmen")} />
    </Modal>
  );
}

// Einschätzung: Aussagen der Lehrkraft über das Kind, je Bereich in drei Stufen. Aus den
// Antworten entstehen Stärken und Förderziele als Vorschlag — der schnelle Weg zu
// „wo steht das Kind?", ohne dass erst Daten vorliegen müssen.
function EinschaetzungDialog({ art, bereiche, start, onClose, onUebernehmen }) {
  const { t } = useLanguage();
  const allg = art === "allgemein";
  const [r, setR] = useState(start);
  // Lange Vorlagen (Mathematik) sind nach Inhaltsbereichen gegliedert: je Durchgang
  // einer, sonst sind es über fünfzig Zeilen auf einmal.
  const gruppen = useMemo(() => [...new Set(bereiche.map((b) => b.gruppe).filter(Boolean))], [bereiche]);
  const [gruppe, setGruppe] = useState(gruppen[0] || "");
  // Schnell zu einem ersten Plan: nur die Kerngruppen; Lehrplan-Kompetenzen (NRW) und Weiterführendes
  // erst auf Wunsch. Eine spätere Diagnose (Standortcheck) überschreibt die Einschätzung ohnehin.
  const kern = useMemo(() => gruppen.filter((g) => !/^(NRW|Weiterführend)/.test(g)), [gruppen]);
  const [mehr, setMehr] = useState(false);
  const sichtbar = mehr || kern.length === gruppen.length ? gruppen : kern;
  const zeigen = gruppen.length ? bereiche.filter((b) => b.gruppe === gruppe) : bereiche;
  const setze = (k, v) => setR((x) => { const n = { ...x }; if (n[k] === v) delete n[k]; else n[k] = v; return n; });
  const ergebnis = useMemo(() => ausEinschaetzung(art, bereiche, r), [art, bereiche, r]);
  const stufen = allg ? [[2, "foerder.ein.staerke"], [1, "foerder.ein.teils"], [0, "foerder.ein.bedarf"]]
    : [[2, "foerder.ein.trifft"], [1, "foerder.ein.teils"], [0, "foerder.ein.trifftNicht"]];
  const farbe = { 2: C.success, 1: C.warning, 0: C.danger };
  return (
    <Modal onClose={onClose} width={640} title={t("foerder.einschaetzung")}>
      <p style={{ fontSize: 13, color: "var(--text2)", margin: "0 0 10px" }}>{allg ? t("foerder.einHinweisAllg") : t("foerder.einHinweis")}</p>
      {gruppen.length > 1 && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 8 }}>
          <select value={gruppe} onChange={(ev) => setGruppe(ev.target.value)} style={{ ...selectStyle, flex: 1, minWidth: 0 }} aria-label={t("foerder.gruppe")}>
            {sichtbar.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
          {kern.length < gruppen.length && (
            <button onClick={() => { if (mehr && !kern.includes(gruppe)) setGruppe(kern[0]); setMehr(!mehr); }} style={btnSmall}>
              {mehr ? t("foerder.gruppeWeniger") : t("foerder.gruppeMehr")}
            </button>
          )}
        </div>
      )}
      <div style={{ maxHeight: "52vh", overflowY: "auto", paddingRight: 4 }}>
        {zeigen.map((b) => (
          <div key={b.bereich} style={{ marginBottom: 12 }}>
            <div style={{ ...sectionLabel, margin: "6px 0 4px" }}>{b.bereich}</div>
            {aussagen(art, b).map((a) => {
              const k = einKey(b.bereich, a);
              return (
                <div key={k} style={{ display: "flex", gap: 8, alignItems: "center", padding: "3px 0", fontSize: 13, flexWrap: "wrap" }}>
                  <span style={{ flex: "1 1 240px", minWidth: 0 }}>{a}</span>
                  <Segment>
                    {stufen.map(([w, key]) => (
                      <button key={w} onClick={() => setze(k, w)} aria-pressed={r[k] === w}
                        style={{ ...segmentBtn, fontWeight: r[k] === w ? 700 : 500, color: r[k] === w ? farbe[w] : "var(--text2)" }}>{t(key)}</button>
                    ))}
                  </Segment>
                </div>
              );
            })}
          </div>
        ))}
      </div>
      <p style={{ fontSize: 12, color: "var(--text3)", margin: "8px 0 0" }}>
        {t("foerder.einErgebnis", { s: ergebnis.staerken.length, z: ergebnis.ziele.length })}
      </p>
      <DialogFuss onAbbrechen={onClose} onSpeichern={() => onUebernehmen(r, ergebnis)} aus={Object.keys(r).length === 0} speichern={t("foerder.uebernehmen")} />
    </Modal>
  );
}

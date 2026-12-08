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
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import {
  AddButton, COLORS as C, CONTROL_R, Icon, ICONS, Modal, Segment, badge, btnPrimary, btnSecondary, cardStyle, iconBtn,
  inputStyle, pageApp, panelStyle, sectionLabel, segmentBtn, selectStyle,
} from "../components/Icons.jsx";
import Werkzeugleiste from "../components/Werkzeugleiste.jsx";
import AutoTextarea from "../components/AutoTextarea.jsx";
import SuchSelect from "../components/SuchSelect.jsx";
import SpeicherBalken from "../components/SpeicherBalken.jsx";
import FoerderplanDruck from "../components/FoerderplanDruck.jsx";
import { DialogFuss, useEntwurf } from "../components/Speichern.jsx";
import { alsJson, hol } from "../core/melden.js";
import { askConfirm } from "../core/dialog.jsx";
import { useAktiv } from "../core/modules.js";
import { FAECHER, bereicheFuer, leeresZiel, leererPlan, vorschlaege } from "../core/foerdervorlagen.js";
import { useLanguage } from "../i18n/index.jsx";

const API = "/api/foerderplan";
const ERREICHT = ["", "ja", "teilweise", "nein"];
const heute = () => new Date().toISOString().slice(0, 10);

export default function Foerderplan() {
  const [params] = useSearchParams();
  const id = Number(params.get("plan"));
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

  return (
    <div>
      <Werkzeugleiste>
        <AddButton onClick={() => setNeu(true)} title={t("foerder.neu")} />
        {(liste || []).length > 5 && (
          <input value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={t("foerder.suche")} aria-label={t("foerder.suche")}
            style={{ ...inputStyle, flex: "1 1 200px", maxWidth: 320 }} />
        )}
      </Werkzeugleiste>
      {liste === null && <p style={{ color: "var(--text3)" }}>{t("common.loading")}</p>}
      {liste && liste.length === 0 && (
        <div style={{ ...panelStyle, padding: 24, textAlign: "center" }}>
          <p style={{ margin: "0 0 12px", fontSize: 14 }}>{t("foerder.leer")}</p>
          <button onClick={() => setNeu(true)} style={btnPrimary}>{t("foerder.neu")}</button>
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

// Fach: die Vorlagen als Knöpfe (Mathematik, Informatik), „Anderes" öffnet ein
// freies Feld. Ein Eingabefeld mit Vorschlagsliste zeigte nach dem ersten
// Buchstaben nur noch den eigenen Eintrag — Informatik war dort nicht zu finden.
function FachFeld({ fach, set }) {
  const { t } = useLanguage();
  const [anders, setAnders] = useState(!!fach && !FAECHER.includes(fach));
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <Segment>
        {FAECHER.map((f) => (
          <button key={f} onClick={() => { setAnders(false); set(f); }} aria-pressed={!anders && fach === f}
            style={{ ...segmentBtn, fontWeight: !anders && fach === f ? 700 : 500, color: !anders && fach === f ? "var(--accent)" : "var(--text2)" }}>{f}</button>
        ))}
        <button onClick={() => { setAnders(true); if (FAECHER.includes(fach)) set(""); }} aria-pressed={anders}
          style={{ ...segmentBtn, fontWeight: anders ? 700 : 500, color: anders ? "var(--accent)" : "var(--text2)" }}>{t("foerder.fachAnderes")}</button>
      </Segment>
      {anders && <input value={fach} onChange={(e) => set(e.target.value)} maxLength={60} placeholder={t("foerder.fach")} style={{ ...inputStyle, flex: "1 1 160px" }} autoFocus />}
    </div>
  );
}

// ─── Editor ──────────────────────────────────────────────────────────────

const alsBasis = (d) => ({
  art: d.art || "fach", fach: d.fach || "", kurs_id: d.kurs_id ?? null, von: d.von || "", bis: d.bis || "",
  ...leererPlan(), ...(d.inhalt || {}),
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
  const [vorlage, setVorlage] = useState(false);
  const [druck, setDruck] = useState(false);

  const laden = () => hol(`${API}/${id}`, null).then((d) => { if (d) setDetail(d); else setFehler(t("foerder.nichtDa")); });
  useEffect(() => { laden(); }, [id]);
  const basis = useMemo(() => (detail ? alsBasis(detail) : alsBasis({})), [detail]);

  const e = useEntwurf(basis, async (w) => {
    const { art, fach, kurs_id, von, bis, ...inhalt } = w;
    const r = await fetch(`${API}/${id}`, alsJson("PUT", { art, fach, kurs_id, von, bis, inhalt })).catch(() => null);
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

  const fortschreiben = async () => {
    if (e.geaendert) { await askConfirm(t("foerder.erstSpeichern"), { ok: t("common.ok") }); return; }
    const r = await fetch(`${API}/${id}/kopie`, { method: "POST" }).catch(() => null);
    if (r && r.ok) navigate(`/foerderplan?plan=${(await r.json()).id}`);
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
    </div>
  );
  const datenQuelle = aktiv("auswertung") || aktiv("cardvote") || aktiv("karten");

  return (
    <div>
      <Werkzeugleiste
        links={<Link to="/foerderplan" style={{ color: "var(--accent)", textDecoration: "none", fontSize: 14 }}>← {t("foerder.title")}</Link>}
        mehr={[
          { key: "kopie", label: t("foerder.fortschreiben"), icon: ICONS.duplicate, onClick: fortschreiben },
          { key: "weg", label: t("common.delete"), icon: ICONS.trash, onClick: loeschen, gefahr: true },
        ]}>
        <button onClick={() => setDruck(true)} className="icon-btn" style={iconBtn} title={t("foerder.drucken")} aria-label={t("foerder.drucken")}><Icon d={ICONS.print} size={18} /></button>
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
        {fach && bereiche.length > 0 && w.fach === "Mathematik" && (
          <p style={{ fontSize: 12, color: "var(--text3)", margin: "10px 0 0" }}>{t("foerder.matheHinweis")}</p>
        )}
      </div>

      {!fach && text("interessen", t("foerder.interessen"))}
      {text("staerken", fach ? t("foerder.staerkenFach") : t("foerder.staerken"), "", 3)}
      {!fach && text("besonderheiten", t("foerder.besonderheiten"), t("foerder.besonderheitenHint"))}
      {fach && text("foerderbereiche", t("foerder.foerderbereiche"), "", 3)}

      <div style={{ display: "flex", alignItems: "center", gap: 8, margin: "18px 0 8px", flexWrap: "wrap" }}>
        <span style={{ fontSize: 16, fontWeight: 700, flex: 1 }}>{t("foerder.ziele")}</span>
        {datenQuelle && <button onClick={() => setVorschlag(true)} style={btnSecondary}>{t("foerder.ausDaten")}</button>}
        {bereiche.length > 0 && <button onClick={() => setVorlage(true)} style={btnSecondary}>{t("foerder.ausVorlage")}</button>}
        <button onClick={() => anhaengen([leeresZiel(bereiche[0]?.bereich || "")])} style={btnSecondary}>+ {t("foerder.zielNeu")}</button>
      </div>
      {w.ziele.length === 0 && <p style={{ fontSize: 13, color: "var(--text3)" }}>{t("foerder.keineZiele")}</p>}
      {w.ziele.map((z, i) => (
        <ZielKarte key={i} z={z} i={i} n={w.ziele.length} bereiche={bereiche} t={t}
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
      {vorlage && <VorlageDialog bereiche={bereiche} onClose={() => setVorlage(false)} onUebernehmen={(ziele) => { anhaengen(ziele); setVorlage(false); }} />}
      {druck && <FoerderplanDruck plan={w} name={detail.person_name} />}
    </div>
  );
}

function ZielKarte({ z, i, n, bereiche, set, weg, schieben, t }) {
  const feld = { ...inputStyle, width: "100%" };
  const kopf = { ...sectionLabel, margin: "6px 0 3px" };
  const listeId = `foerder-bereiche-${i}`;
  return (
    <div style={{ ...cardStyle, marginBottom: 10, padding: 12 }}>
      <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
        <input list={listeId} value={z.bereich} onChange={(ev) => set({ bereich: ev.target.value })} maxLength={400}
          placeholder={t("foerder.bereich")} style={{ ...inputStyle, flex: "1 1 200px", fontWeight: 600 }} />
        <datalist id={listeId}>{bereiche.map((b) => <option key={b.bereich} value={b.bereich} />)}</datalist>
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
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: "0 12px" }}>
        <div><div style={kopf}>{t("foerder.spalte.ausgangslage")}</div><AutoTextarea value={z.ausgangslage} onChange={(ev) => set({ ausgangslage: ev.target.value })} rows={2} style={feld} /></div>
        <div><div style={kopf}>{t("foerder.spalte.ziel")}</div><AutoTextarea value={z.ziel} onChange={(ev) => set({ ziel: ev.target.value })} rows={2} style={feld} /></div>
        <div><div style={kopf}>{t("foerder.spalte.massnahme")}</div><AutoTextarea value={z.massnahme} onChange={(ev) => set({ massnahme: ev.target.value })} rows={2} style={feld} /></div>
        <div><div style={kopf}>{t("foerder.spalte.zeitraum")}</div><input value={z.zeitraum} onChange={(ev) => set({ zeitraum: ev.target.value })} maxLength={100} style={feld} /></div>
      </div>
      <div style={kopf}>{t("foerder.spalte.ergebnis")}</div>
      <AutoTextarea value={z.ergebnis} onChange={(ev) => set({ ergebnis: ev.target.value })} rows={2} style={feld} />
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
      return {
        ziele: [...w.ziele, ...luecken],
        staerken: zu(w.staerken, stk),
        [art === "fach" ? "foerderbereiche" : "besonderheiten"]: zu(w[art === "fach" ? "foerderbereiche" : "besonderheiten"], nn),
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

// Aus der Vorlage: Bausteine zum Anhaken, je Bereich gruppiert.
function VorlageDialog({ bereiche, onClose, onUebernehmen }) {
  const { t } = useLanguage();
  const [gew, setGew] = useState([]);
  const key = (b, s) => `${b}|${s}`;
  const an = (k) => setGew((g) => (g.includes(k) ? g.filter((x) => x !== k) : [...g, k]));
  const uebernehmen = () => onUebernehmen(bereiche.flatMap((b) => b.bausteine.filter((s) => gew.includes(key(b.bereich, s))).map((s) => leeresZiel(b.bereich, s))));
  return (
    <Modal onClose={onClose} width={560} title={t("foerder.ausVorlage")}>
      <div style={{ maxHeight: "60vh", overflowY: "auto", paddingRight: 4 }}>
        {bereiche.map((b) => (
          <div key={b.bereich} style={{ marginBottom: 10 }}>
            <div style={{ ...sectionLabel, margin: "6px 0 3px" }}>{b.bereich}</div>
            {b.bausteine.map((s) => (
              <label key={s} style={{ display: "flex", gap: 8, alignItems: "center", padding: "3px 0", cursor: "pointer", fontSize: 13 }}>
                <input type="checkbox" checked={gew.includes(key(b.bereich, s))} onChange={() => an(key(b.bereich, s))} />{s}
              </label>
            ))}
          </div>
        ))}
      </div>
      <DialogFuss onAbbrechen={onClose} onSpeichern={uebernehmen} aus={gew.length === 0} speichern={t("foerder.uebernehmen")} />
    </Modal>
  );
}

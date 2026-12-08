// Klassenraster: das Ergebnis einer Standortbestimmung für die ganze Klasse auf einmal eintragen.
// Zeilen sind die Kinder, Spalten die Teilkompetenzen eines Themas; je Zelle ein Tipp (sicher →
// teils → nicht sicher → leer). „Übernehmen" schreibt die Stufen in die Pläne: vorhandene Pläne
// werden ergänzt, Kinder mit Lücken bekommen einen neuen, Kinder ohne Lücken keinen.
import { useEffect, useMemo, useState } from "react";
import { COLORS as C, CONTROL_R, btnPrimary, btnSecondary, cardStyle, selectStyle } from "./Icons.jsx";
import ThemenWahl from "./ThemenWahl.jsx";
import { lokal, sichern } from "../core/ansichten.js";
import { hol } from "../core/melden.js";
import { useThemen } from "../core/topics.js";
import { FAECHER, bereicheFuer, einKey, fachVonKurs } from "../core/foerdervorlagen.js";
import { planErgaenzen } from "../core/foerderplanApi.js";
import { stufeAusPct, themenErgebnis } from "../core/diagnose.js";
import { BLOECKE, aufgabenFuer } from "../core/standortcheck.js";
import { useLanguage } from "../i18n/index.jsx";

const REIHE = [undefined, 2, 1, 0];          // Tipp-Reihenfolge: leer → sicher → teils → nicht
const ZEICHEN = { 2: "✓", 1: "~", 0: "✗" };
const FARBE = { 2: C.success, 1: C.warning, 0: C.danger };

export default function DiagnoseRaster() {
  const { t } = useLanguage();
  const [kurse, setKurse] = useState([]);
  const [kursId, setKursId] = useState("");
  const [kinder, setKinder] = useState([]);
  const [fach, setFach] = useState(FAECHER[0]);
  // Der Kurs hat sein Fach schon: es wird nicht noch einmal gefragt, solange es eine Vorlage dafür gibt.
  const kursFach = fachVonKurs(kurse.find((k) => String(k.id) === String(kursId))?.fach);
  useEffect(() => { if (kursFach) setFach(kursFach); }, [kursFach]);
  const bereiche = useMemo(() => bereicheFuer("fach", fach), [fach]);
  const gruppen = useMemo(() => [...new Set(bereiche.map((b) => b.gruppe).filter(Boolean))], [bereiche]);
  const [gruppe, setGruppe] = useState("");
  const [bereichName, setBereichName] = useState("");
  const [werte, setWerte] = useState({});       // { personId: { key: stufe } }
  const [ergebnis, setErgebnis] = useState(null);
  const [laeuft, setLaeuft] = useState(false);
  const topics = useThemen();
  // Welche Nuvora-Themen zu welchem Bereich gehören — am Konto gemerkt, je Fach.
  const [zuordnung, setZuordnung] = useState(() => lokal("foerder_themen") || {});
  const [belege, setBelege] = useState({});     // { personId: { pct, n } } — woraus der Vorschlag entstand
  const [holt, setHolt] = useState(false);
  // Standortcheck von Papier: die Spalten sind die Aufgaben des Blocks (je eine Teilkompetenz) statt der Teilkompetenzen eines Themas.
  const [check, setCheck] = useState("");

  useEffect(() => { hol("/api/kurse", []).then((d) => setKurse(Array.isArray(d) ? d : [])); }, []);
  useEffect(() => {
    setKinder([]); setWerte({}); setErgebnis(null);
    if (kursId) hol(`/api/kurse/${kursId}/kinder`, []).then((d) => setKinder(Array.isArray(d) ? d : []));
  }, [kursId]);
  useEffect(() => { setGruppe(gruppen[0] || ""); }, [gruppen]);
  const sichtbar = gruppe ? bereiche.filter((b) => b.gruppe === gruppe) : bereiche;
  useEffect(() => { setBereichName(sichtbar[0]?.bereich || ""); setWerte({}); setBelege({}); setErgebnis(null); }, [gruppe, fach]);
  const bereich = sichtbar.find((b) => b.bereich === bereichName) || sichtbar[0];

  const gewaehlteThemen = zuordnung[fach]?.[bereich?.bereich] || [];
  const themenSetzen = (ids) => {
    const neu = { ...zuordnung, [fach]: { ...(zuordnung[fach] || {}), [bereich.bereich]: ids } };
    setZuordnung(neu);
    sichern("foerder_themen", neu);
  };
  // Vorschlag aus Klassenarbeiten, Quizzen und Karten: je Kind der gewichtete Stand in den
  // zugeordneten Themen → ✓ ab 75 %, ~ ab 50 %, ✗ darunter. Wo zu wenig vorliegt, bleibt die Zelle leer.
  const ausErgebnissen = async () => {
    const kurs = kurse.find((k) => String(k.id) === String(kursId));
    setHolt(true);
    const je = {}, jeName = {};
    for (const c of kurs?.classes || []) {
      const d = await hol(`/api/classes/${c.id}/themenprofil?kurs_id=${kursId}`, null);
      for (const sch of d?.schueler || []) { je[sch.student_id] = sch.themen || []; jeName[(sch.name || "").trim().toLowerCase()] = sch.themen || []; }
    }
    const neueWerte = {}, neueBelege = {};
    for (const k of kinder) {
      if (!k.person_id) continue;
      // Einzeln hinzugefügte Kinder haben eine eigene Zeile ohne Klasse im Kurs — dann über den Namen.
      const r = themenErgebnis(je[k.student_id] || jeName[(k.name || "").trim().toLowerCase()] || [], gewaehlteThemen);
      if (!r) continue;
      neueBelege[k.person_id] = r;
      neueWerte[k.person_id] = Object.fromEntries(bereich.bausteine.map((b) => [einKey(bereich.bereich, b), stufeAusPct(r.pct)]));
    }
    setWerte((w) => ({ ...w, ...neueWerte }));
    setBelege(neueBelege);
    setHolt(false);
  };

  // Bei den Aufgaben des Checks gibt es kein „teils“: richtig, falsch oder nicht gewertet.
  const reihe = check ? [undefined, 2, 0] : REIHE;
  const spalten = check
    ? aufgabenFuer(check).map((a, i) => ({ key: einKey(a.bereich, a.aussage), kopf: `${i + 1}.`, titel: `${a.frage} — ${a.aussage}` }))
    : (bereich ? bereich.bausteine.map((b) => ({ key: einKey(bereich.bereich, b), kopf: b, titel: b })) : []);
  useEffect(() => { if (check) setFach("Mathematik"); }, [check]);
  const tipp = (pid, key) => setWerte((w) => {
    const jetzt = w[pid]?.[key];
    const naechste = reihe[(reihe.indexOf(jetzt) + 1) % reihe.length];
    const neu = { ...(w[pid] || {}) };
    if (naechste === undefined) delete neu[key]; else neu[key] = naechste;
    return { ...w, [pid]: neu };
  });
  const mitWerten = kinder.filter((k) => k.person_id && Object.keys(werte[k.person_id] || {}).length);

  const uebernehmen = async () => {
    setLaeuft(true);
    const z = { neu: 0, ergaenzt: 0, uebersprungen: 0, fehler: 0 };
    for (const k of mitWerten) z[await planErgaenzen({ personId: k.person_id, fach, ratings: werte[k.person_id] })] += 1;
    setLaeuft(false);
    setErgebnis(z);
    if (!z.fehler) setWerte({});
  };

  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
        <select value={kursId} onChange={(e) => setKursId(e.target.value)} style={selectStyle} aria-label={t("foerder.raster.kurs")}>
          <option value="">{t("foerder.raster.kursWaehlen")}</option>
          {kurse.map((k) => <option key={k.id} value={k.id}>{k.fach ? `${k.fach} · ` : ""}{k.name}</option>)}
        </select>
        <select value={check} onChange={(e) => { setCheck(e.target.value); setWerte({}); setBelege({}); setErgebnis(null); }} style={{ ...selectStyle, maxWidth: 280 }} aria-label={t("foerder.raster.quelle")}>
          <option value="">{t("foerder.raster.nachThema")}</option>
          {BLOECKE.map((b) => <option key={b.key} value={b.key}>{t("foerder.raster.checkBlock", { block: b.name })}</option>)}
        </select>
        {!kursFach && !check && (
          <select value={fach} onChange={(e) => setFach(e.target.value)} style={selectStyle} aria-label={t("foerder.fach")}>
            {FAECHER.map((f) => <option key={f} value={f}>{f}</option>)}
          </select>
        )}
        {!check && gruppen.length > 1 && (
          <select value={gruppe} onChange={(e) => setGruppe(e.target.value)} style={{ ...selectStyle, maxWidth: 260 }} aria-label={t("foerder.gruppe")}>
            {gruppen.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        )}
        {!check && <select value={bereich?.bereich || ""} onChange={(e) => { setBereichName(e.target.value); setWerte({}); setBelege({}); setErgebnis(null); }} style={{ ...selectStyle, maxWidth: 300 }} aria-label={t("foerder.raster.thema")}>
          {sichtbar.map((b) => <option key={b.bereich} value={b.bereich}>{b.bereich}</option>)}
        </select>}
      </div>

      {kursId && bereich && !check && (
        <div style={{ ...cardStyle, padding: 12, marginBottom: 12 }}>
          <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>{t("foerder.raster.belege")}</div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <ThemenWahl topics={topics} value={gewaehlteThemen} onChange={themenSetzen} />
            <button onClick={ausErgebnissen} disabled={!gewaehlteThemen.length || holt} style={{ ...btnSecondary, opacity: gewaehlteThemen.length && !holt ? 1 : 0.5 }}>{t("foerder.raster.vorschlag")}</button>
          </div>
          <p style={{ fontSize: 12, color: "var(--text3)", margin: "6px 0 0" }}>{t("foerder.raster.belegeHinweis")}</p>
        </div>
      )}
      {!kursId && <p style={{ fontSize: 13, color: "var(--text3)" }}>{t("foerder.raster.hinweis")}</p>}
      {kursId && kinder.length === 0 && <p style={{ fontSize: 13, color: "var(--text3)" }}>{t("foerder.raster.keineKinder")}</p>}
      {kursId && kinder.length > 0 && spalten.length > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", fontSize: 13 }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left", padding: "4px 8px", position: "sticky", left: 0, background: "var(--bg)" }} />
                {spalten.map((c) => (
                  <th key={c.key} style={{ padding: "4px 8px", fontWeight: 600, fontSize: 12, maxWidth: 150, verticalAlign: "bottom", textAlign: check ? "center" : "left" }} title={c.titel}>{c.kopf}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {kinder.map((k) => (
                <tr key={k.student_id} style={{ borderTop: "1px solid var(--border)" }}>
                  <td style={{ padding: "4px 8px", whiteSpace: "nowrap", position: "sticky", left: 0, background: "var(--bg)" }}>
                    {k.name}
                    {belege[k.person_id] && <span style={{ fontSize: 11, color: "var(--text3)", marginLeft: 6 }} title={t("foerder.raster.beleg", { n: belege[k.person_id].n })}>{Math.round(belege[k.person_id].pct)} %</span>}
                  </td>
                  {spalten.map((c) => {
                    const key = c.key;
                    const w = k.person_id ? werte[k.person_id]?.[key] : undefined;
                    return (
                      <td key={c.key} style={{ padding: 2, textAlign: "center" }}>
                        <button onClick={() => k.person_id && tipp(k.person_id, key)} disabled={!k.person_id} aria-label={`${k.name}: ${c.titel}`}
                          style={{ width: 36, height: 30, borderRadius: CONTROL_R, border: "1px solid var(--border2)", background: w === undefined ? "var(--card)" : "var(--bg2)", color: w === undefined ? "var(--text3)" : FARBE[w], fontWeight: 700, cursor: "pointer" }}>
                          {w === undefined ? "·" : ZEICHEN[w]}
                        </button>
                      </td>
                    );
                  })}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {kursId && kinder.length > 0 && (
        <div style={{ display: "flex", gap: 12, alignItems: "center", marginTop: 14, flexWrap: "wrap" }}>
          <button onClick={uebernehmen} disabled={!mitWerten.length || laeuft} style={{ ...btnPrimary, opacity: mitWerten.length && !laeuft ? 1 : 0.5 }}>{t("foerder.raster.uebernehmen")}</button>
          <span style={{ fontSize: 12, color: "var(--text3)" }}>{t(check ? "foerder.raster.legendeCheck" : "foerder.raster.legende")}</span>
          {ergebnis && (
            <span style={{ fontSize: 13, color: ergebnis.fehler ? C.danger : "var(--text2)" }}>
              {t("foerder.raster.ergebnis", { neu: ergebnis.neu, erg: ergebnis.ergaenzt, ohne: ergebnis.uebersprungen })}{ergebnis.fehler ? ` · ${t("foerder.raster.fehler", { n: ergebnis.fehler })}` : ""}
            </span>
          )}
        </div>
      )}
    </div>
  );
}

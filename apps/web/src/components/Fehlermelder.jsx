// Angehefteter Knopf unten rechts: einen Fehler melden.
//
// Der Weg dahin war vorher das Kontaktformular unter /contact — also: die
// kaputte Seite verlassen, das Menü suchen, den Fehler aus dem Gedächtnis
// beschreiben. Genau dabei geht verloren, was man gebraucht hätte. Deshalb
// hier: ein Knopf, der immer da ist, und eine Meldung, der das Protokoll der
// letzten Minuten schon beiliegt (core/protokoll.js).
//
// Was mitgeht, steht VOR dem Absenden im Dialog — aufklappbar, im Klartext.
// Eine Fehlermeldung, die heimlich etwas mitschickt, wäre in einem Werkzeug
// mit Art-9-Daten das Letzte, was jemand gebrauchen kann; das Protokoll ist
// deshalb inhaltsfrei (siehe dort) und trotzdem sichtbar.
import { useEffect, useRef, useState } from "react";

import {
  btnPrimary, btnSecondary, btnSmall, cardStyle, COLORS as C, CONTROL_R, dateiWaehlen, DialogKopf, Icon, iconBtn, ICONS,
  inputStyle, Modal, SHADOW,
} from "./Icons.jsx";
import { beobachteMelderKnopf, melderKnopfAus } from "../core/melderKnopf.js";
import { alsText, anonym, beobachte, leeren, protokoll, umgebung } from "../core/protokoll.js";
import { alsJson } from "../core/melden.js";
import { useLanguage } from "../i18n/index.jsx";

// `ohneKonto`: Schuelerseiten. Eigener Weg am Server, Knopf nur, wenn die
// Administration ihn erlaubt hat, und ohne Anhang.
export default function Fehlermelder({ ohneKonto = false }) {
  const ziel = ohneKonto ? "/api/bugreport/offen" : "/api/bugreport";
  // Der Knopf zeigt sich nur, wenn die Administration das Melden erlaubt hat.
  // Sonst stuende er da und die Meldung liefe beim Absenden in ein 403.
  const [erlaubt, setErlaubt] = useState(!ohneKonto);
  useEffect(() => {
    fetch(`${ziel}/status`).then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) setErlaubt(!!d.an); }).catch(() => {});
  }, [ziel]);
  const { t } = useLanguage();
  const [offen, setOffen] = useState(false);
  // Ausgeblendet (Beamer): im Dialog abschaltbar, im Profil wieder an.
  const [versteckt, setVersteckt] = useState(melderKnopfAus);
  useEffect(() => beobachteMelderKnopf(() => setVersteckt(melderKnopfAus())), []);
  const [text, setText] = useState("");
  const [mitLog, setMitLog] = useState(true);
  const [mitUmg, setMitUmg] = useState(true);
  const [logOffen, setLogOffen] = useState(false);
  const [busy, setBusy] = useState(false);
  // Nach dem Absenden kein zweites Fenster: der Dialog schliesst, ein kurzes „Danke" steht 2,5 s am Knopf —
  // wer etwas meldet, will weiterarbeiten, nicht noch einen Dialog wegklicken.
  const [danke, setDanke] = useState(false);
  useEffect(() => { if (!danke) return undefined; const h = setTimeout(() => setDanke(false), 2500); return () => clearTimeout(h); }, [danke]);
  const [fehler, setFehler] = useState("");
  // „Grosser Bildschirm" statt „Desktop": entscheidend ist der Platz, nicht das
  // Geraet. Ein Tablet im Querformat bekommt denselben Knopf wie der Rechner.
  const [gross, setGross] = useState(() => {
    try { return window.matchMedia("(min-width: 900px)").matches; } catch { return false; }
  });
  useEffect(() => {
    let mq;
    try { mq = window.matchMedia("(min-width: 900px)"); } catch { return; }
    const h = (e) => setGross(e.matches);
    mq.addEventListener("change", h);
    return () => mq.removeEventListener("change", h);
  }, []);
  // Ein Anhang, den die Lehrkraft SELBST aussucht (Screenshot, Export, PDF).
  // Er darf Inhalte tragen — anders als Protokoll und Umgebung, die
  // inhaltsfrei bleiben: hier hat jemand hingesehen und sich entschieden.
  // Die Grenze richtet sich nach dem, was eine Mail traegt (der Server nimmt
  // 3 MB Rohdaten); zu gross wird hier abgefangen, damit niemand erst
  // hochlaedt und dann eine Absage bekommt.
  // Mehrere Anhaenge (vorher genau einer — „vorher" und „nachher" brauchten
  // zwei Meldungen). Grenzen wortgleich mit ANHANG_* in main.py.
  const ANHANG_MAX = 3 * 1024 * 1024;
  const ANHANG_ANZAHL = 5;
  const ANHANG_ZUSAMMEN = 10 * 1024 * 1024;
  const [dateien, setDateien] = useState([]); // [{ id, name, typ, groesse, daten(base64) }]
  // Der Knopf soll auf sich aufmerksam machen, wenn wirklich etwas schiefging —
  // aber nur dann. Ein Dauerpunkt wäre nach zwei Tagen unsichtbar.
  const [problem, setProblem] = useState(false);
  const zuletzt = useRef(0);

  useEffect(() => beobachte(() => {
    const jetzt = protokoll().filter((e) => e.art === "fehler").length;
    if (jetzt > zuletzt.current) setProblem(true);
    zuletzt.current = jetzt;
  }), []);

  const senden = async () => {
    if (!text.trim()) return;
    setBusy(true); setFehler("");
    const res = await fetch(ziel, alsJson("POST", {
      message: text.trim(),
      log: mitLog ? alsText() : "",
      umgebung: mitUmg ? umgebung() : "",
      // Maskiert wie im Protokoll: der Pfad sagt WO es klemmte, die IDs darin
      // gehen niemanden etwas an (der Query-Teil faellt in anonym() ganz weg).
      seite: anonym(window.location.pathname),
      anhaenge: dateien.map((d) => ({ name: d.name, typ: d.typ, daten: d.daten })),
    })).catch(() => null);
    setBusy(false);
    if (!res || !res.ok) {
      const d = res ? await res.json().catch(() => ({})) : {};
      setFehler(d.detail || t("melder.fehler"));
      return;
    }
    schliessen();
    setDanke(true);
    leeren();
    setProblem(false);
  };

  const schliessen = () => {
    setOffen(false);
    setText(""); setFehler(""); setLogOffen(false); setDateien([]);
  };


  // Eine Datei anhaengen — vom Auswahldialog, per Ziehen oder aus der Zwischenablage (Screenshot einfuegen).
  const nimmAuf = async (f) => {
                  if (!f || ohneKonto) return;
                  if (f.size > ANHANG_MAX) { setFehler(t("melder.anhangZuGross", { n: Math.round(ANHANG_MAX / 1024 / 1024) })); return; }
                  const daten = await new Promise((res) => {
                    const r = new FileReader();
                    r.onload = () => res(String(r.result || "").split(",")[1] || "");
                    r.onerror = () => res("");
                    r.readAsDataURL(f);
                  });
                  if (!daten) { setFehler(t("melder.anhangFehler")); return; }
                  // Funktional gesetzt: bei mehreren gewaehlten Dateien kommen
                  // die Rueckrufe nacheinander, und jede braucht den Stand der
                  // vorigen, um die Grenzen zu pruefen.
                  setDateien((alt) => {
                    if (alt.length >= ANHANG_ANZAHL) { setFehler(t("melder.anhangAnzahl", { n: ANHANG_ANZAHL })); return alt; }
                    if (alt.reduce((n, d) => n + d.groesse, 0) + f.size > ANHANG_ZUSAMMEN) {
                      setFehler(t("melder.anhangZusammen", { n: Math.round(ANHANG_ZUSAMMEN / 1024 / 1024) })); return alt;
                    }
                    setFehler("");
                    return [...alt, { id: `${Date.now()}-${Math.random()}`, name: f.name, typ: f.type || "application/octet-stream", groesse: f.size, daten }];
                  });
                  };

  const [ziehtDatei, setZiehtDatei] = useState(false);
  const dateiDrop = (ev) => {
    ev.preventDefault();
    setZiehtDatei(false);
    [...(ev.dataTransfer?.files || [])].forEach((f) => nimmAuf(f));
  };
  const nurDateien = (ev) => !ohneKonto && [...(ev.dataTransfer?.types || [])].includes("Files");

  if (!erlaubt || versteckt) return null;

  return (
    <>
      <button onClick={() => { setOffen(true); setProblem(false); }}
        title={t("melder.titel")} aria-label={t("melder.titel")}
        style={{
          position: "fixed", right: 16, bottom: "max(16px, env(safe-area-inset-bottom))", zIndex: 300,
          // Am Rechner ein Viertel groesser: dort ist der Knopf eine kleine
          // Marke am Bildrand und wurde uebersehen. Auf dem Handy bleibt er,
          // wie er war — 40 px sind dort schon eine Daumenflaeche, und der
          // Platz ist knapper.
          width: gross ? 50 : 40, height: gross ? 50 : 40, borderRadius: CONTROL_R,
          display: "flex", alignItems: "center", justifyContent: "center",
          background: "var(--card)", border: "1px solid var(--border2)",
          color: problem ? C.danger : "var(--text3)", cursor: "pointer",
          boxShadow: SHADOW.schwebend,
        }}>
        <Icon d={ICONS.bug} size={gross ? 22 : 18} color="currentColor" />
        {/* Punkt statt Zahl: wie viele Fehler es waren, hilft niemandem —
            dass überhaupt einer war, schon. Radius = halbe Kante (Grafik). */}
        {problem && (
          <span aria-hidden style={{ position: "absolute", top: 6, right: 6, width: 7, height: 7, borderRadius: 3.5, background: C.danger }} />
        )}
      </button>

      {danke && (
        <div role="status" style={{ position: "fixed", right: 16, bottom: `calc(max(16px, env(safe-area-inset-bottom)) + ${gross ? 62 : 52}px)`, zIndex: 300,
          background: "var(--card)", border: "1px solid var(--border2)", borderRadius: CONTROL_R, boxShadow: SHADOW.schwebend,
          padding: "8px 14px", fontSize: 14, fontWeight: 600, color: C.success }}>
          {t("melder.danke")}
        </div>
      )}

      {offen && (
        <Modal onClose={schliessen} width={520} label={t("melder.titel")}>
          <DialogKopf titel={t("melder.titel")} onClose={schliessen} schliessenLabel={t("common.close")} />
          {(
            <div onDragOver={(ev) => { if (nurDateien(ev)) { ev.preventDefault(); setZiehtDatei(true); } }}
              onDragLeave={(ev) => { if (!ev.currentTarget.contains(ev.relatedTarget)) setZiehtDatei(false); }}
              onDrop={dateiDrop}
              style={{ borderRadius: CONTROL_R, outline: ziehtDatei ? "2px dashed var(--accent)" : "2px dashed transparent", outlineOffset: 4 }}>
              {ziehtDatei && (
                <div style={{ textAlign: "center", fontSize: 13, color: "var(--accent)", padding: "4px 0 8px", fontWeight: 600 }}>{t("melder.dateiHierher")}</div>
              )}
              {/* Kein Einleitungssatz: der Platzhalter im Feld sagt dasselbe,
                  und auf dem Handy schob der Satz das Textfeld aus dem Bild. */}
              {/* Auf dem Handy ist das Feld der ganze Dialog: Fehlerbeschreibungen
                  sind mehrere Saetze, und in vier sichtbaren Zeilen tippt man
                  blind. Mindesthoehe statt fester Zeilenzahl, damit es auf dem
                  kleinen Bildschirm den vorhandenen Platz nimmt. */}
              <textarea value={text} onChange={(e) => setText(e.target.value.slice(0, ohneKonto ? 1000 : 3000))} rows={8}
                onPaste={(e) => { const dateien2 = [...(e.clipboardData?.files || [])]; if (dateien2.length) { e.preventDefault(); dateien2.forEach((f) => nimmAuf(f)); } }}
                placeholder={t("melder.platzhalter")} autoFocus
                style={{ ...inputStyle, width: "100%", lineHeight: 1.5, resize: "vertical",
                  minHeight: "38vh", fontSize: 16 }} />

              <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 0 0", fontSize: 14, color: "var(--text2)" }}>
                <input type="checkbox" checked={mitLog} onChange={(e) => setMitLog(e.target.checked)} />
                {t("melder.mitLog")}
              </label>
              <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "6px 0 4px", fontSize: 14, color: "var(--text2)" }}>
                <input type="checkbox" checked={mitUmg} onChange={(e) => setMitUmg(e.target.checked)} />
                {t("melder.mitUmgebung")}
              </label>
              {/* Kein Hinweistext mehr: der Knopf darunter zeigt im Klartext,
                  was mitgeht, und beide Häkchen lassen sich abwählen —
                  nachlesbar schlägt beschrieben. */}
              {/* Eine Zeile fuer beides: „was geht mit?" und „Datei anhaengen"
                  sind zwei Nebensachen und standen als zwei volle Zeilen
                  untereinander — auf dem Handy die halbe Maske. */}
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", margin: "8px 0" }}>
              <button onClick={() => setLogOffen((v) => !v)}
                style={{ ...btnSecondary, ...btnSmall }}>
                {logOffen ? t("melder.logZu") : t("melder.wasGeht")}
              </button>
              {/* Anhang: bewusst KEIN automatisches Einsammeln — die Datei
                  waehlt die Lehrkraft. */}
                {!ohneKonto && <button onClick={() => dateiWaehlen(nimmAuf, "*/*", { mehrere: true })} disabled={dateien.length >= ANHANG_ANZAHL}
                  style={{ ...btnSecondary, ...btnSmall, ...(dateien.length >= ANHANG_ANZAHL ? { opacity: 0.5 } : {}) }}>
                  {t("melder.anhang")}
                </button>}
                {dateien.map((d) => (
                  <span key={d.id} style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13, color: "var(--text2)" }}>
                    {d.name} ({Math.max(1, Math.round(d.groesse / 1024))} KB)
                    <button onClick={() => setDateien((alt) => alt.filter((x) => x.id !== d.id))} className="icon-btn" style={{ ...iconBtn, padding: 2, minWidth: 32, minHeight: 32, margin: "-8px 0" }}
                      title={t("common.delete")} aria-label={t("common.delete")}>
                      <Icon d={ICONS.close} size={14} />
                    </button>
                  </span>
                ))}
              </div>

              {/* Das gewaehlte Bild direkt zeigen: aus dem Dateinamen allein
                  sieht niemand, ob der richtige Screenshot drinhaengt — und
                  „screenshot 12.png" gibt es dreimal im Ordner. Die Daten
                  liegen ohnehin schon als base64 im Zustand, es geht also kein
                  zweiter Ladeweg auf. */}
              {dateien.some((d) => /^image\//.test(d.typ || "")) && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "0 0 12px" }}>
                  {dateien.filter((d) => /^image\//.test(d.typ || "")).map((d) => (
                    <img key={d.id} src={`data:${d.typ};base64,${d.daten}`} alt={d.name}
                      style={{ display: "block", maxWidth: dateien.length > 1 ? 160 : "100%", maxHeight: 180, borderRadius: CONTROL_R,
                        border: "1px solid var(--border)" }} />
                  ))}
                </div>
              )}

              {logOffen && (
                <pre style={{ ...cardStyle, padding: 10, maxHeight: 240, overflow: "auto", fontSize: 11,
                  lineHeight: 1.5, color: "var(--text2)", whiteSpace: "pre-wrap", margin: "0 0 12px" }}>
                  {[`--- ${t("melder.seiteTitel")} ---\n${anonym(window.location.pathname)}`,
                    mitUmg ? `--- ${t("melder.umgebungTitel")} ---\n${umgebung()}` : "",
                    mitLog ? `--- ${t("melder.protokollTitel")} ---\n${alsText() || t("melder.logLeer")}` : ""]
                    .filter(Boolean).join("\n\n") || t("melder.logLeer")}
                </pre>
              )}

              {fehler && <div style={{ color: C.danger, fontSize: 13, marginBottom: 8 }}>{fehler}</div>}
              <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", alignItems: "center" }}>
                <button onClick={schliessen} style={btnSecondary}>{t("common.abort")}</button>
                <button onClick={senden} disabled={busy || !text.trim()}
                  style={{ ...btnPrimary, opacity: busy || !text.trim() ? 0.5 : 1 }}>
                  {busy ? t("melder.sendet") : t("melder.senden")}
                </button>
              </div>
            </div>
          )}
        </Modal>
      )}
    </>
  );
}

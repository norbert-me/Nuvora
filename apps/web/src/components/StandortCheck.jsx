// Standort-Schnellcheck (core/standortcheck.js): wenige Aufgaben je Block, das Kind bearbeitet sie am
// Bildschirm, am Ende steht je Teilkompetenz „sicher“ oder „noch nicht sicher“ — und mit einem Klick im
// Förderplan des Kindes. Die Aufgaben sind aus „Mathe sicher können“ gekürzt (CC BY-NC-SA 4.0).
import { useEffect, useMemo, useState } from "react";
import { COLORS as C, CONTROL_R, Icon, ICONS, btnPrimary, btnSecondary, cardStyle, inputStyle, selectStyle } from "./Icons.jsx";
import { hol } from "../core/melden.js";
import { planErgaenzen } from "../core/foerderplanApi.js";
import StandortCheckDruck from "./StandortCheckDruck.jsx";
import { einKey } from "../core/foerdervorlagen.js";
import { BLOECKE, aufgabenFuer, auswerten, quelleFuer, schnellAufgaben, stufeVon } from "../core/standortcheck.js";
import HochhausTest from "./HochhausTest.jsx";
import { useLanguage } from "../i18n/index.jsx";

const B = 420, H = 56;

export default function StandortCheck() {
  const { t } = useLanguage();
  const [kurse, setKurse] = useState([]);
  const [kursId, setKursId] = useState("");
  const [kinder, setKinder] = useState([]);
  const [personId, setPersonId] = useState("");
  const [block, setBlock] = useState("schnell");
  const [aufgaben, setAufgaben] = useState(null);      // null = nicht gestartet
  const [antworten, setAntworten] = useState({});
  const [pos, setPos] = useState(0);
  const [eingabe, setEingabe] = useState("");
  const [gespeichert, setGespeichert] = useState("");
  // Papier: A4-Blatt drucken (mit oder ohne Lösungsseite) und das Ergebnis danach von Hand eintragen.
  const [druck, setDruck] = useState(null);             // { loesung: bool }
  const [papier, setPapier] = useState(false);
  const [haken, setHaken] = useState({});               // { aufgabenId: true (richtig) | false (falsch) }
  useEffect(() => {
    if (!druck) return undefined;
    const h = setTimeout(() => { window.print(); setDruck(null); }, 80);
    return () => clearTimeout(h);
  }, [druck]);

  useEffect(() => { hol("/api/kurse", []).then((d) => setKurse(Array.isArray(d) ? d : [])); }, []);
  useEffect(() => {
    setKinder([]); setPersonId("");
    if (kursId) hol(`/api/kurse/${kursId}/kinder`, []).then((d) => setKinder(Array.isArray(d) ? d.filter((k) => k.person_id) : []));
  }, [kursId]);

  const stufe = stufeVon(kurse.find((k) => String(k.id) === String(kursId))?.jahrgang);
  const liste = (b) => (b === "schnell" ? schnellAufgaben(stufe) : aufgabenFuer(b, stufe));
  const blockName = (b) => (b === "schnell" ? t("foerder.check.schnell") : BLOECKE.find((x) => x.key === b)?.name || b);
  const fertig = aufgaben && pos >= aufgaben.length;
  const erg = useMemo(() => (fertig ? auswerten(aufgaben, antworten) : null), [fertig, aufgaben, antworten]);
  const start = () => { setAufgaben(liste(block)); setAntworten({}); setPos(0); setEingabe(""); setGespeichert(""); };
  const weiter = (wert) => {
    setAntworten((a) => ({ ...a, [aufgaben[pos].id]: wert }));
    setPos((p) => p + 1);
    setEingabe("");
  };
  const insPlan = async () => {
    const offen = erg.urteile.filter((u) => !u.ok).map((u) => u.aussage);
    const text = t("foerder.check.beobachtung", {
      block: blockName(block), r: erg.richtig, n: erg.gesamt, offen: offen.length ? offen.join("; ") : "–",
    });
    setGespeichert(await planErgaenzen({ personId: Number(personId), fach: "Mathematik", ratings: erg.ratings, beobachtung: text }));
  };

  const papierAufgaben = aufgabenFuer(block);
  const hakenTipp = (id) => setHaken((h) => { const n = { ...h }; const jetzt = n[id]; if (jetzt === undefined) n[id] = true; else if (jetzt === true) n[id] = false; else delete n[id]; return n; });
  const papierPlan = async () => {
    const ratings = {};
    for (const a of papierAufgaben) if (haken[a.id] !== undefined) ratings[einKey(a.bereich, a.aussage)] = haken[a.id] ? 2 : 0;
    const richtig = papierAufgaben.filter((a) => haken[a.id] === true).length;
    const gewertet = papierAufgaben.filter((a) => haken[a.id] !== undefined);
    const offen = gewertet.filter((a) => haken[a.id] === false).map((a) => a.aussage);
    const text = t("foerder.check.beobachtungPapier", { block: blockName(block), r: richtig, n: gewertet.length, offen: offen.length ? offen.join("; ") : "–" });
    setGespeichert(await planErgaenzen({ personId: Number(personId), fach: "Mathematik", ratings, beobachtung: text }));
  };

  if (papier) {
    return (
      <div style={{ maxWidth: 620 }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{t("foerder.check.papierTitel")}</div>
        <p style={{ fontSize: 13, color: "var(--text2)", margin: "0 0 10px" }}>{t("foerder.check.papierText")}</p>
        <div style={{ display: "grid", gap: 4, marginBottom: 12 }}>
          {papierAufgaben.map((a, i) => {
            const h = haken[a.id];
            return (
              <button key={a.id} onClick={() => hakenTipp(a.id)} style={{ display: "flex", gap: 10, alignItems: "center", textAlign: "left", background: "none", border: "none", cursor: "pointer", padding: "3px 0", fontSize: 13, color: "var(--text)" }}>
                <span style={{ width: 28, height: 28, borderRadius: CONTROL_R, border: "1px solid var(--border2)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontWeight: 700, flexShrink: 0, color: h === undefined ? "var(--text3)" : h ? C.success : C.danger }}>{h === undefined ? "·" : h ? "✓" : "✗"}</span>
                <span style={{ flex: 1, minWidth: 0 }}><b>{i + 1}.</b> {a.frage}</span>
              </button>
            );
          })}
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {personId && !gespeichert && <button onClick={papierPlan} disabled={!Object.keys(haken).length} style={{ ...btnPrimary, opacity: Object.keys(haken).length ? 1 : 0.5 }}>{t("foerder.hoch.insPlan")}</button>}
          {!personId && <span style={{ fontSize: 12, color: "var(--text3)" }}>{t("foerder.check.papierKind")}</span>}
          <button onClick={() => { setPapier(false); setHaken({}); setGespeichert(""); }} style={btnSecondary}>{t("foerder.hoch.ende")}</button>
          {gespeichert && <span style={{ fontSize: 13, color: gespeichert === "fehler" ? C.danger : "var(--text2)" }}>{t(`foerder.hoch.gespeichert.${gespeichert}`)}</span>}
        </div>
        <p style={{ fontSize: 11, color: "var(--text3)", margin: "14px 0 0" }}>{quelleFuer(block)}</p>
      </div>
    );
  }

  if (!aufgaben) {
    return (
      <div style={{ maxWidth: 560 }}>
        <p style={{ fontSize: 13, color: "var(--text2)", marginTop: 0 }}>{t("foerder.check.einleitung")}{stufe ? ` ${t("foerder.check.stufe", { n: stufe })}` : ""}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 12 }}>
          <select value={block} onChange={(e) => setBlock(e.target.value)} style={selectStyle} aria-label={t("foerder.check.block")}>
            <option value="schnell">{t("foerder.check.schnell")} · {t("foerder.check.aufgaben", { n: schnellAufgaben(stufe).length })}</option>
            {BLOECKE.map((b) => <option key={b.key} value={b.key}>{b.name} · {t("foerder.check.aufgaben", { n: aufgabenFuer(b.key, stufe).length })}</option>)}
            <option value="hochhaus">{t("foerder.check.hochhaus")}</option>
          </select>
          <select value={kursId} onChange={(e) => setKursId(e.target.value)} style={selectStyle} aria-label={t("foerder.raster.kurs")}>
            <option value="">{t("foerder.hoch.ohneKind")}</option>
            {kurse.map((k) => <option key={k.id} value={k.id}>{k.fach ? `${k.fach} · ` : ""}{k.name}</option>)}
          </select>
          {kursId && (
            <select value={personId} onChange={(e) => setPersonId(e.target.value)} style={selectStyle} aria-label={t("foerder.hoch.kind")}>
              <option value="">{t("foerder.hoch.kindWaehlen")}</option>
              {kinder.map((k) => <option key={k.person_id} value={k.person_id}>{k.name}</option>)}
            </select>
          )}
        </div>
        {block === "hochhaus" ? <HochhausTest kursId={kursId} personId={personId} /> : <>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button onClick={start} style={btnPrimary}>{t("foerder.check.amBildschirm")}</button>
          {block !== "schnell" && <>
          <button onClick={() => setDruck({ loesung: false })} style={btnSecondary}><Icon d={ICONS.print} size={15} /> {t("foerder.check.a4")}</button>
          <button onClick={() => setDruck({ loesung: true })} style={btnSecondary}>{t("foerder.check.a4Loesung")}</button>
          <button onClick={() => { setPapier(true); setHaken({}); setGespeichert(""); }} style={btnSecondary}>{t("foerder.check.vomPapier")}</button></>}
        </div>
        <p style={{ fontSize: 11, color: "var(--text3)", margin: "14px 0 0" }}>{quelleFuer(block)}</p></>}
        {druck && <StandortCheckDruck block={block} mitLoesung={druck.loesung} />}
      </div>
    );
  }

  if (fertig) {
    return (
      <div style={{ maxWidth: 620 }}>
        <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 6 }}>{t("foerder.check.ergebnis", { r: erg.richtig, n: erg.gesamt })}</div>
        <div style={{ display: "grid", gap: 4, marginBottom: 12 }}>
          {erg.urteile.map((u) => (
            <div key={u.id} style={{ display: "flex", gap: 8, fontSize: 13 }}>
              <span style={{ color: u.ok ? C.success : C.danger, fontWeight: 700, width: 16 }}>{u.ok ? "✓" : "✗"}</span>
              <span style={{ flex: 1, minWidth: 0 }}><span style={{ color: "var(--text3)" }}>{u.bereich} — </span>{u.aussage}</span>
            </div>
          ))}
        </div>
        <p style={{ fontSize: 12, color: "var(--text3)", margin: "0 0 12px" }}>{t("foerder.check.hinweis")}</p>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {personId && !gespeichert && <button onClick={insPlan} style={btnPrimary}>{t("foerder.hoch.insPlan")}</button>}
          <button onClick={start} style={btnSecondary}>{t("foerder.hoch.nochmal")}</button>
          <button onClick={() => setAufgaben(null)} style={btnSecondary}>{t("foerder.hoch.ende")}</button>
          {gespeichert && <span style={{ fontSize: 13, color: gespeichert === "fehler" ? C.danger : "var(--text2)" }}>{t(`foerder.hoch.gespeichert.${gespeichert}`)}</span>}
        </div>
        <p style={{ fontSize: 11, color: "var(--text3)", margin: "14px 0 0" }}>{quelleFuer(block)}</p>
      </div>
    );
  }

  const a = aufgaben[pos];
  return (
    <div style={{ ...cardStyle, maxWidth: 560, padding: 18 }}>
      <div style={{ fontSize: 12, color: "var(--text3)", marginBottom: 6 }}>{pos + 1} / {aufgaben.length}</div>
      <div style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.4, marginBottom: 12 }}>{a.frage}</div>
      {a.bild && (
        <div style={{ display: "flex", gap: 2, marginBottom: 12 }} aria-hidden="true">
          {Array.from({ length: a.bild.felder }, (_, i) => (
            <div key={i} style={{ flex: 1, height: 36, background: i < a.bild.grau ? "#888" : "var(--bg2)", border: "1px solid var(--border2)" }} />
          ))}
        </div>
      )}
      {a.typ === "wahl" && (
        <div style={{ display: "grid", gap: 8 }}>
          {a.optionen.map((o, i) => (
            <button key={i} onClick={() => weiter(i)} style={{ ...btnSecondary, textAlign: "left", fontSize: 16, padding: "10px 14px", height: "auto" }}>{o}</button>
          ))}
        </div>
      )}
      {a.typ === "strahl" && <Strahl l={a.loesung} gesetzt={eingabe === "" ? null : Number(eingabe)} onSetze={(v) => setEingabe(String(v))} />}
      {(a.typ === "zahl" || a.typ === "bruch") && (
        <input value={eingabe} onChange={(e) => setEingabe(e.target.value)} inputMode={a.typ === "bruch" ? "text" : "decimal"} autoFocus
          onKeyDown={(e) => { if (e.key === "Enter" && eingabe.trim()) weiter(eingabe); }}
          aria-label={t("foerder.check.antwort")} placeholder={a.typ === "bruch" ? "z. B. 3/8" : ""} style={{ ...inputStyle, width: 200, fontSize: 16 }} />
      )}
      {a.typ !== "wahl" && (
        <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
          <button onClick={() => weiter(eingabe)} disabled={!String(eingabe).trim()} style={{ ...btnPrimary, opacity: String(eingabe).trim() ? 1 : 0.5 }}>{t("foerder.hoch.weiter")}</button>
          <button onClick={() => weiter("")} style={btnSecondary}>{t("foerder.check.weissNicht")}</button>
        </div>
      )}
      {a.typ === "wahl" && <button onClick={() => weiter("")} style={{ ...btnSecondary, marginTop: 10 }}>{t("foerder.check.weissNicht")}</button>}
    </div>
  );
}

// Zahlenstrahl zum Anklicken: 0 links, die Obergrenze rechts, Striche alle 10.
function Strahl({ l, gesetzt, onSetze }) {
  const x = (v) => 20 + ((v - l.von) / (l.bis - l.von)) * (B - 40);
  const setze = (ev) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * B;
    onSetze(Math.round(Math.min(l.bis, Math.max(l.von, l.von + ((px - 20) / (B - 40)) * (l.bis - l.von)))));
  };
  return (
    <svg viewBox={`0 0 ${B} ${H}`} width="100%" style={{ maxWidth: B, touchAction: "none", cursor: "pointer" }}
      onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); setze(e); }} onPointerMove={(e) => { if (e.buttons) setze(e); }} aria-label="Zahlenstrahl">
      <line x1={x(l.von)} x2={x(l.bis)} y1={32} y2={32} stroke="var(--text2)" strokeWidth="2" />
      {Array.from({ length: (l.bis - l.von) / 10 + 1 }, (_, i) => l.von + i * 10).map((v) => (
        <g key={v}><line x1={x(v)} x2={x(v)} y1={26} y2={38} stroke="var(--text2)" strokeWidth="1.5" />
          {(v === l.von || v === l.bis) && <text x={x(v)} y={54} textAnchor="middle" fontSize="12" fill="var(--text2)">{v}</text>}</g>
      ))}
      {gesetzt != null && <g><line x1={x(gesetzt)} x2={x(gesetzt)} y1={6} y2={38} stroke="var(--accent)" strokeWidth="3" /><circle cx={x(gesetzt)} cy={6} r="5" fill="var(--accent)" /></g>}
    </svg>
  );
}

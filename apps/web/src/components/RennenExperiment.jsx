// KI-Rennen, Modus „Experiment": mehrere Einstellungen gleich lange lernen
// lassen und die Kurven uebereinanderlegen — damit die Klasse vergleicht,
// statt mitzuschreiben. Gerechnet wird ohne Bild (core/rennen.js:
// experimentLauf), eine Generation je Haeppchen, damit die Seite bedienbar
// bleibt und der Fortschritt sichtbar ist.
//
// Jeder Lauf beginnt bei null (eigener Startwert, nichts Gelerntes), und jede
// Einstellung kann mehrmals laufen: derselbe Versuch zweimal ergibt zwei
// verschiedene Verlaeufe — auch das ist eine Lernfrage.
import { useEffect, useRef, useState } from "react";
import { CONTROL_R, Segment, segmentBtn, cardStyle, selectStyle, toolbarBtn, toolbarBtnPrimary, COLORS as C, th, td } from "./Icons.jsx";
import { experimentLauf, laufBilanz, rechnungenText, zeitText } from "../core/rennen.js";

const FARBEN = ["#1e88e5", "#e53935", "#43a047", "#fb8c00"];
const VORGABE = [
  { rate: 0.02, anzahl: 30, grenze: 30, schichten: 1, neuronen: 8 },
  { rate: 0.15, anzahl: 30, grenze: 30, schichten: 1, neuronen: 8 },
  { rate: 0.5, anzahl: 30, grenze: 30, schichten: 1, neuronen: 8 },
];

export default function RennenExperiment({ strecke, t }) {
  const [einst, setEinst] = useState(VORGABE);
  const [generationen, setGenerationen] = useState(20);
  const [wdh, setWdh] = useState(1);
  // Vergleich nach GENERATIONEN (jede Einstellung gleich viele) oder nach
  // gleichem AUFWAND (jede gleich viel Rechenzeit). Nur der zweite ist fair:
  // 60 Autos sehen je Generation besser aus als 30 — kosten aber doppelt.
  const [nach, setNach] = useState("aufwand");
  const [budget, setBudget] = useState(25);   // Millionen Rechnungen aller Autos zusammen
  const [ergebnis, setErgebnis] = useState(null);   // [[reihe je Wiederholung] je Einstellung]
  const [nachErg, setNachErg] = useState("aufwand");   // womit das angezeigte Ergebnis lief
  const [budgetErg, setBudgetErg] = useState(25);
  const [laeuft, setLaeuft] = useState(false);
  const [fort, setFort] = useState(0);
  const [zeiger, setZeiger] = useState(null);   // x-Wert unter dem Zeiger bzw. Finger
  const abbruch = useRef(false);

  // Eine andere Strecke macht die alten Kurven ungueltig.
  useEffect(() => { setErgebnis(null); }, [strecke]);
  useEffect(() => () => { abbruch.current = true; }, []);

  const starten = () => {
    abbruch.current = false;
    const laeufe = einst.flatMap((e, ei) => Array.from({ length: wdh }, (_, w) => ({ ei, w,
      lauf: experimentLauf({ ...e, seed: 1000 + ei * 97 + w * 7919, strecke }) })));
    const reihen = einst.map(() => Array.from({ length: wdh }, () => []));
    const MAXGEN = 300;
    const fertig = (l) => (nach === "gen" ? reihen[l.ei][l.w].length >= generationen
      : (l.cum || 0) >= budget * 1e6 || reihen[l.ei][l.w].length >= MAXGEN);
    const gesamt = laeufe.length * (nach === "gen" ? generationen : budget * 1e6);
    let k = 0;
    setErgebnis(reihen.map((r) => r.map((x) => [...x])));
    setLaeuft(true); setFort(0); setNachErg(nach); setBudgetErg(budget);
    // Reihum: jede Einstellung eine Generation weiter — so wachsen alle Kurven
    // gleichzeitig, und ein Abbruch hinterlaesst einen fairen Vergleich.
    const schritt = () => {
      if (abbruch.current) { setLaeuft(false); return; }
      const t0 = performance.now();
      let offen = laeufe.filter((l) => !fertig(l));
      while (performance.now() - t0 < 40 && offen.length) {
        const l = offen[k % offen.length]; k += 1;
        const g = l.lauf.weiter(nach === "gen" ? Infinity : budget * 1e6 - (l.cum || 0));
        l.cum = (l.cum || 0) + g.aufwand;
        reihen[l.ei][l.w].push({ ...g, cum: l.cum });
        offen = laeufe.filter((x) => !fertig(x));
      }
      const stand = laeufe.reduce((x, l) => x + Math.min(nach === "gen" ? reihen[l.ei][l.w].length : l.cum || 0, nach === "gen" ? generationen : budget * 1e6), 0);
      setErgebnis(reihen.map((r) => r.map((x) => [...x])));
      setFort(stand / gesamt);
      if (offen.length) setTimeout(schritt, 0); else setLaeuft(false);
    };
    setTimeout(schritt, 0);
  };

  const setze = (i, feld, wert) => setEinst((l) => l.map((e, j) => (j === i ? { ...e, [feld]: wert } : e)));

  // Kurve: beste Rundenzeit je Generation, oben = schneller.
  const alle = (ergebnis || []).flat(2).map((g) => g.beste).filter((z) => z != null);
  const zmin = alle.length ? Math.min(...alle) : 0, zmax = alle.length ? Math.max(...alle) : 1;
  const W = 600, H = 220, R = 30;
  // x: Generation — oder, beim fairen Vergleich, der bisherige Aufwand.
  const xMax = nachErg === "gen" ? Math.max(1, generationen - 1) : budgetErg * 1e6;
  const xVon = (g, i) => (nachErg === "gen" ? i : g.cum);
  const px = (v) => R + (v / xMax) * (W - R - 10);
  // Kuerzer = weiter unten, wie eine Fehlerkurve beim Training.
  const py = (z) => 12 + ((zmax - z) / Math.max(0.01, zmax - zmin)) * (H - 40);
  const linie = (reihe) => {
    const teile = []; let akt = [];
    reihe.forEach((g, i) => { if (g.beste == null) { if (akt.length) teile.push(akt); akt = []; } else akt.push(`${px(Math.min(xMax, xVon(g, i)))},${py(g.beste)}`); });
    if (akt.length) teile.push(akt);
    return teile;
  };

  // Werte an der Zeigerstelle: je Einstellung und Wiederholung der letzte Punkt bis dorthin.
  const zeige = (ev) => {
    const r = ev.currentTarget.getBoundingClientRect();
    const x = ((ev.clientX - r.left) / r.width) * W;
    setZeiger(Math.max(0, Math.min(xMax, ((x - R) / (W - R - 10)) * xMax)));
  };
  const bisZeiger = (reihe) => {
    let fund = null;
    reihe.forEach((g, i) => { if (xVon(g, i) <= (nachErg === "gen" ? Math.round(zeiger) : zeiger)) fund = g; });
    return fund;
  };

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ ...cardStyle, padding: 12 }}>
        <p style={{ fontSize: 13, color: "var(--text2)", margin: "0 0 10px", lineHeight: 1.5 }}>{t("rennen.exp.erklaer")}</p>
        <div style={{ fontWeight: 700, marginBottom: 8 }}>{t("rennen.exp.einstellungen")}</div>
        <div style={{ overflowX: "auto" }}>
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13 }}>
            <thead>
              <tr>
                <th style={th} />
                <th style={th}>{t("rennen.mutation")}</th>
                <th style={th}>{t("rennen.anzahl")}</th>
                <th style={th}>{t("rennen.grenze")}</th>
                <th style={th}>{t("rennen.schichten")}</th>
                <th style={th}>{t("rennen.neuronen")}</th>
                <th style={th} />
              </tr>
            </thead>
            <tbody>
              {einst.map((e, i) => (
                <tr key={i}>
                  <td style={td}><span style={{ display: "inline-block", width: 14, height: 14, borderRadius: CONTROL_R, background: FARBEN[i] }} /></td>
                  <td style={td}><Zahl wert={Math.round(e.rate * 100)} stufen={[1, 2, 5, 10, 15, 20, 30, 50, 80]} einheit="%" onChange={(v) => setze(i, "rate", v / 100)} aus={laeuft} /></td>
                  <td style={td}><Zahl wert={e.anzahl} stufen={[5, 10, 20, 30, 45, 60]} onChange={(v) => setze(i, "anzahl", v)} aus={laeuft} /></td>
                  <td style={td}><Zahl wert={e.grenze} stufen={[5, 10, 15, 20, 30, 45, 60, 90]} einheit="s" onChange={(v) => setze(i, "grenze", v)} aus={laeuft} /></td>
                  <td style={td}><Zahl wert={e.schichten ?? 1} stufen={[0, 1, 2, 3]} onChange={(v) => setze(i, "schichten", v)} aus={laeuft} /></td>
                  <td style={td}><Zahl wert={e.neuronen ?? 8} stufen={[2, 4, 8, 12, 16]} onChange={(v) => setze(i, "neuronen", v)} aus={laeuft || e.schichten === 0} /></td>
                  <td style={td}>
                    {einst.length > 1 && !laeuft && (
                      <button onClick={() => setEinst((l) => l.filter((_, j) => j !== i))} style={{ ...toolbarBtn, color: C.danger }} aria-label={t("common.delete")}>×</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", marginTop: 10 }}>
          {einst.length < 4 && !laeuft && (
            <button onClick={() => setEinst((l) => [...l, { ...l[l.length - 1] }])} style={toolbarBtn}>+ {t("rennen.exp.einstellung")}</button>
          )}
          <span style={{ fontSize: 13, color: "var(--text2)" }}>{t("rennen.exp.nach")}</span>
          <Segment>
            {["aufwand", "gen"].map((m) => (
              <button key={m} disabled={laeuft} onClick={() => setNach(m)} aria-pressed={nach === m}
                style={{ ...segmentBtn, fontWeight: nach === m ? 700 : 500, color: nach === m ? "var(--accent)" : "var(--text2)" }}>{t(`rennen.exp.nach_${m}`)}</button>
            ))}
          </Segment>
          {nach === "gen" ? (
            <Segment>
              {[10, 20, 30, 50].map((g) => (
                <button key={g} disabled={laeuft} onClick={() => setGenerationen(g)} aria-pressed={generationen === g}
                  style={{ ...segmentBtn, fontWeight: generationen === g ? 700 : 500, color: generationen === g ? "var(--accent)" : "var(--text2)" }}>{g}</button>
              ))}
            </Segment>
          ) : (
            <Segment>
              {[10, 25, 50, 100].map((g) => (
                <button key={g} disabled={laeuft} onClick={() => setBudget(g)} aria-pressed={budget === g} title={t("rennen.aufwandHint")}
                  style={{ ...segmentBtn, fontWeight: budget === g ? 700 : 500, color: budget === g ? "var(--accent)" : "var(--text2)" }}>{t("rennen.exp.mio", { n: g })}</button>
              ))}
            </Segment>
          )}
          <Segment>
            {[1, 2, 3].map((g) => (
              <button key={g} disabled={laeuft} onClick={() => setWdh(g)} aria-pressed={wdh === g} title={t("rennen.exp.wdh")}
                style={{ ...segmentBtn, fontWeight: wdh === g ? 700 : 500, color: wdh === g ? "var(--accent)" : "var(--text2)" }}>{g === 1 ? t("rennen.exp.einmal") : t("rennen.exp.mal", { n: g })}</button>
            ))}
          </Segment>
          {laeuft
            ? <button onClick={() => { abbruch.current = true; }} style={toolbarBtn}>{t("rennen.exp.abbrechen")}</button>
            : <button onClick={starten} style={toolbarBtnPrimary}>{t("rennen.exp.starten")}</button>}
        </div>
        {laeuft && (
          <div style={{ marginTop: 10, height: 8, background: "var(--bg2)", borderRadius: "999px", overflow: "hidden" }}>
            <div style={{ width: `${Math.round(fort * 100)}%`, height: "100%", background: "var(--accent)" }} />
          </div>
        )}
      </div>

      {ergebnis && (
        <div style={{ ...cardStyle, padding: 12 }}>
          <div style={{ fontWeight: 700, marginBottom: 6 }}>{t("rennen.zeitVerlauf")}</div>
          {!alle.length ? <div style={{ fontSize: 13, color: "var(--text3)" }}>{t("rennen.nochKeineRunde")}</div> : (
            <div style={{ position: "relative" }}>
            <svg viewBox={`0 0 ${W} ${H}`} onPointerMove={zeige} onPointerDown={zeige} onPointerLeave={(ev) => { if (ev.pointerType === "mouse") setZeiger(null); }}
              style={{ width: "100%", display: "block", background: "var(--bg3)", borderRadius: CONTROL_R, touchAction: "pan-y" }}>
              <text x={4} y={16} fontSize={11} fill="var(--text3)">{zeitText(zmax)}</text>
              <text x={4} y={H - 26} fontSize={11} fill="var(--text3)">{zeitText(zmin)}</text>
              <text x={px(0)} y={H - 6} fontSize={11} textAnchor="start" fill="var(--text3)">{nachErg === "gen" ? t("rennen.exp.gen", { n: 1 }) : "0"}</text>
              <text x={px(xMax)} y={H - 6} fontSize={11} textAnchor="end" fill="var(--text3)">
                {nachErg === "gen" ? t("rennen.exp.gen", { n: generationen }) : t("rennen.exp.mio", { n: budgetErg })}
              </text>
              {ergebnis.map((laeufe, ei) => laeufe.map((reihe, w) => linie(reihe).map((pkt, k) => (
                <polyline key={`${ei}-${w}-${k}`} points={pkt.join(" ")} fill="none" stroke={FARBEN[ei]}
                  strokeWidth={w === 0 ? 2.4 : 1.4} strokeOpacity={w === 0 ? 1 : 0.55} strokeDasharray={w === 0 ? undefined : "5 4"} />
              ))))}
              {zeiger != null && <line x1={px(zeiger)} y1={6} x2={px(zeiger)} y2={H - 20} stroke="var(--text3)" strokeDasharray="3 3" />}
            </svg>
            {zeiger != null && (
              <div style={{ position: "absolute", top: 8, ...(zeiger > xMax / 2 ? { left: "8%" } : { right: 8 }), background: "var(--card)", border: "1px solid var(--border2)", borderRadius: CONTROL_R, padding: "4px 8px", fontSize: 12, pointerEvents: "none", fontVariantNumeric: "tabular-nums" }}>
                <div style={{ fontWeight: 700 }}>{nachErg === "gen" ? t("rennen.exp.gen", { n: Math.round(zeiger) + 1 }) : rechnungenText(zeiger)}</div>
                {ergebnis.map((laeufe, ei) => (
                  <div key={ei} style={{ color: FARBEN[ei], fontWeight: 700 }}>{laeufe.map((rh) => zeitText(bisZeiger(rh)?.beste ?? null)).join(" / ")}</div>
                ))}
              </div>
            )}
            </div>
          )}
          {/* Die Zahlen dazu — fuer den Vergleich an der Tafel. */}
          <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 13, marginTop: 10 }}>
            <thead>
              <tr>
                <th style={th} />
                <th style={th}>{t("rennen.exp.bestzeit")}</th>
                <th style={th}>{t("rennen.exp.anteilEnde")}</th>
                <th style={th}>{t("rennen.exp.aufwandSpalte")}</th>
              </tr>
            </thead>
            <tbody>
              {ergebnis.map((laeufe, ei) => {
                const b = laeufe.map(laufBilanz);
                const zeitListe = b.map((x) => zeitText(x.bestzeit)).join(" / ");
                const anteil = b.map((x) => `${Math.round(x.anteilEnde * 100)} %`).join(" / ");
                return (
                  <tr key={ei}>
                    <td style={td}><span style={{ display: "inline-block", width: 14, height: 14, borderRadius: CONTROL_R, background: FARBEN[ei] }} /></td>
                    <td style={td}>{zeitListe}</td>
                    <td style={td}>{anteil}</td>
                    <td style={td}>{laeufe.map((rh) => rechnungenText(rh.length ? rh[rh.length - 1].cum : 0)).join(" / ")}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          {wdh > 1 && <div style={{ fontSize: 12, color: "var(--text3)", marginTop: 6 }}>{t("rennen.exp.wdhHinweis")}</div>}
        </div>
      )}
    </div>
  );
}

// Eine Zahl mit − und + daneben: schneller als ein Feld zum Tippen, und am
// Beamer gut zu treffen. Gesprungen wird ueber feste Stufen — 2 % und 50 %
// Mutation sollen zwei Klicks auseinander liegen, nicht achtundvierzig.
// Ein Wert der Tabelle: ein Auswahlfeld statt − Zahl + (zehn Knoepfe je Zeile
// waren mehr Bedienelement als Inhalt).
function Zahl({ wert, stufen, einheit = "", onChange, aus }) {
  const naechste = stufen.reduce((b, v) => (Math.abs(v - wert) < Math.abs(b - wert) ? v : b), stufen[0]);
  return (
    <select value={naechste} disabled={aus} onChange={(e) => onChange(Number(e.target.value))}
      style={{ ...selectStyle, minWidth: 0, width: "auto", fontVariantNumeric: "tabular-nums" }}>
      {stufen.map((v) => <option key={v} value={v}>{v}{einheit ? ` ${einheit}` : ""}</option>)}
    </select>
  );
}

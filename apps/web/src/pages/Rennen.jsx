// Modul „KI-Rennen" — ein Autorennen von oben, und eine KI, die durch
// Mutation fahren lernt. Gerechnet wird in core/rennen.js; hier steht, was man
// sieht und anfasst. Reiner Client, keine Daten am Server — nur die beste
// gelernte KI merkt sich der Browser, damit sie das Neuladen ueberlebt.
//
// Drei Modi in einer Seite:
//   • Selbst fahren — Pfeiltasten oder WASD (auf dem Tablet Tasten am Bildschirm),
//     Rundenzeit und Bestzeit.
//   • KI lernt — eine Generation faehrt gleichzeitig; die Besten werden
//     kopiert und mutiert. Generation, Kurve und Bestzeit laufen mit;
//     Mutationsstaerke, Anzahl und Tempo sind einstellbar.
//   • Gegen die KI — selbst fahren gegen die beste bisher gelernte KI.
import { useEffect, useRef, useState } from "react";
import { showAlert } from "../core/dialog.jsx";
import RennenTeilen from "../components/RennenTeilen.jsx";
import { CONTROL_R, Icon, ICONS, Segment, segmentBtn, selectStyle, cardStyle, pageFull, toolbarBtn, toolbarBtnPrimary } from "../components/Icons.jsx";
import Werkzeugleiste from "../components/Werkzeugleiste.jsx";
import RennenExperiment from "../components/RennenExperiment.jsx";
import RennenErklaerung from "../components/RennenErklaerung.jsx";
import { zeichneAuto } from "../core/rennauto.js";
import { useLanguage } from "../i18n/index.jsx";
import {
  BREITE, HOEHE, PHYSIK, SPUR, STRAHLEN, STRAHL_MAX, ZEITGRENZE, STRECKEN, strecke as streckeVon, denkeInnen, versatz, fahre, fahreGeneration, fitness, gewicht,
  gehirnAusJson, gehirnZuJson, netzForm,
  kiSchritt, mutiere, rundenSchnitt, naechsteGeneration, neuesAuto, sensoren, zeitText, zufallsGehirn,
  genAnzahl, rechnungen, rechnungenText,
} from "../core/rennen.js";

// Je Strecke ihre beste KI. Die Rundkurs-KI lag frueher unter dem Schluessel
// ohne Namen — sie bleibt die des Rundkurses.
const SPEICHER = "nuvora_rennen_ki";
const speicherKey = (name) => (name === "rundkurs" ? SPEICHER : `${SPEICHER}_${name}`);

function ladeKi(name) {
  try {
    const x = JSON.parse(localStorage.getItem(speicherKey(name)) || "null");
    const beste = x ? gehirnAusJson(x.beste) : null;
    if (beste) return { ...x, beste };
  } catch { /* leer oder gesperrt */ }
  return null;
}

// Die fuenf Strahlen heissen wie im Tutorial (STRAHLEN: von links nach rechts).
export const strahlName = (t, i) => t(`rennen.strahlName.${i}`);

export default function Rennen({ ohneErklaerung = false, frei = false }) {
  const { t } = useLanguage();
  const [modus, setModus] = useState("selbst");          // selbst | ki | gegen
  const [laeuft, setLaeuft] = useState(false);
  const [rate, setRate] = useState(0.15);
  const [anzahl, setAnzahl] = useState(30);
  const [tempo, setTempo] = useState(1);
  const [nurBeste, setNurBeste] = useState(false);
  const [grenze, setGrenze] = useState(ZEITGRENZE);
  const [einstOffen, setEinstOffen] = useState(true);   // Einstellungen auf der Karte auf-/zugeklappt
  // In welchen Modi schon einmal gestartet wurde (diese Sitzung).
  const [gestartet, setGestartet] = useState(() => new Set());
  useEffect(() => { if (laeuft) setGestartet((g) => (g.has(modus) ? g : new Set([...g, modus]))); }, [laeuft, modus]);
  // Ist die Hilfe offen (Startbild bzw. Erklaerung), bleiben alle anderen
  // Felder auf der Karte weg — sie verdeckten sie sonst.
  const hilfeOffen = !laeuft && !gestartet.has(modus);
  // Eine andere Strecke heisst: die KI vergisst alles und beginnt bei null —
  // keine gespeicherte KI, kein Uebertrag von der vorigen Strecke.
  const streckeWechseln = (k) => {
    if (k === streckeName) return;
    try { Object.keys(STRECKEN).forEach((n) => localStorage.removeItem(speicherKey(n))); } catch { /* egal */ }
    if (welt.current) welt.current.besteKi = null;
    setStreckeName(k);
  };
  const erklaerungZeigen = () => {
    setLaeuft(false);
    setGestartet((g) => { const n = new Set(g); n.delete(modus); return n; });
    if (modus === "ki") setErklaert(false);
  };
  // Hat dieses Geraet die Schritt-fuer-Schritt-Erklaerung schon durchlaufen?
  const [erklaert, setErklaert] = useState(() => { if (ohneErklaerung) return true; try { return localStorage.getItem("nuvora_rennen_erklaert") === "1"; } catch { return false; } });
  const merkeErklaert = () => { setErklaert(true); try { localStorage.setItem("nuvora_rennen_erklaert", "1"); } catch { /* egal */ } };   // maximale Fahrzeit je Generation (s)
  const [hud, setHud] = useState({ gen: 0, lebend: 0, zeit: 0, runde: null, beste: null, letzte: null, verlauf: [] });
  const canvas = useRef(null);
  const tasten = useRef({});
  const welt = useRef(null);   // alles, was je Bild weiterlaeuft
  const [streckeName, setStreckeName] = useState("oval");
  // Form des Netzes: versteckte Schichten und Neuronen je Schicht. Eine andere
  // Form ist ein anderes Gehirn — die KI faengt dann von vorn an.
  const [schichten, setSchichten] = useState(1);
  const [neuronen, setNeuronen] = useState(8);
  const strecke = streckeVon(streckeName);

  // ── Welt aufbauen, wenn der Modus wechselt ──
  const neueWelt = (m = modus, formNeu = null) => {
    // Eine neu gewaehlte Netzform verwirft das Gespeicherte (es passt nicht
    // mehr); sonst uebernimmt die Seite die Form der gespeicherten KI.
    let gespeichert = formNeu ? null : ladeKi(streckeName);
    const form = formNeu || (gespeichert ? gespeichert.beste.form : netzForm(schichten, neuronen));
    if (!formNeu && gespeichert) { setSchichten(form.length - 2); setNeuronen(form.length > 2 ? form[1] : neuronen); }
    const w = { mensch: null, autos: [], gehirne: [], gen: gespeichert?.gen || 0, verlauf: gespeichert?.verlauf || [],
      zeiten: gespeichert?.zeiten || [], geschafft: gespeichert?.geschafft || [],
      // Aufwand in Rechnungen; aeltere Speicherstaende zaehlten Sekunden.
      aufwand: gespeichert?.rechnungen ?? rechnungen(gespeichert?.aufwand || 0, form),
      besteKi: gespeichert?.beste || null, form, besteZeit: gespeichert?.besteZeit ?? null, menschBest: null, simZeit: 0 };
    if (m === "selbst" || m === "gegen") w.mensch = neuesAuto(strecke);
    if (m === "gegen" && w.besteKi) { w.gehirne = [w.besteKi]; w.autos = [neuesAuto(strecke)]; }
    if (m === "ki") {
      // Weiterlernen heisst: ALLE fangen bei der gespeicherten KI an (zwei
      // unveraendert, der Rest leicht mutiert). Vorher waren nur zwei davon
      // Kopien und 28 Zufall — das sah aus, als sei die KI geloescht.
      const start = w.besteKi;
      w.gehirne = Array.from({ length: anzahl }, (_, i) => (!start ? zufallsGehirn(Math.random, form) : i < 2 ? start : mutiere(start, rate)));
      w.autos = w.gehirne.map(() => neuesAuto(strecke));
    }
    welt.current = w;
    zeichne();
    meldeHud(w);   // Anzeige gleich auf die neue Strecke/den neuen Modus
  };
  // Die Funktionen sehen immer den aktuellen Stand (Regler, Modus) — die
  // Effekte haengen nur an dem, wonach sie sich wirklich neu aufbauen.
  const tun = useRef(null);
  useEffect(() => { setLaeuft(false); tun.current.neueWelt(modus); }, [modus, streckeName]);

  // ── Tastatur (nur, wenn ein Mensch faehrt) ──
  useEffect(() => {
    if (modus === "ki") return undefined;
    const PFEILE = ["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"];
    // WASD wirkt wie die Pfeile. `code` meint die Lage der Taste, nicht den
    // Buchstaben; mit Strg/Cmd bleibt es ein Befehl des Browsers.
    const WASD = { KeyW: "ArrowUp", KeyA: "ArrowLeft", KeyS: "ArrowDown", KeyD: "ArrowRight" };
    const richtung = (e) => (PFEILE.includes(e.key) ? e.key : WASD[e.code]);
    const runter = (e) => {
      const r = richtung(e);
      if (!r || e.ctrlKey || e.metaKey || e.altKey) return;
      // Tippt jemand in einem Feld oder Dialog (Fehler melden, Teilen), gehoeren
      // die Tasten dem Feld — nicht dem Auto.
      if (e.target?.closest?.("input, textarea, select, [contenteditable], [role=dialog], [aria-modal]")) return;
      e.preventDefault();             // sonst scrollt die Seite mit
      tasten.current[r] = true;
      if (!laeuftRef.current) setLaeuft(true);
    };
    const hoch = (e) => { const r = richtung(e); if (r) tasten.current[r] = false; };
    window.addEventListener("keydown", runter);
    window.addEventListener("keyup", hoch);
    return () => { window.removeEventListener("keydown", runter); window.removeEventListener("keyup", hoch); };
  }, [modus]);
  const laeuftRef = useRef(laeuft);
  laeuftRef.current = laeuft;

  // ── Der Takt ──
  useEffect(() => {
    if (!laeuft) return undefined;
    let raf = 0, vorher = performance.now(), rest = 0, hudZeit = 0;
    const takt = (jetzt) => {
      const w = welt.current;
      const dt = Math.min(0.1, (jetzt - vorher) / 1000); vorher = jetzt;
      rest += dt;
      const schritte = modus === "ki" ? tempo : 1;
      while (rest >= 1 / 60) {
        rest -= 1 / 60;
        for (let k = 0; k < schritte; k++) tun.current.schritt(w);
      }
      tun.current.zeichne();
      hudZeit += dt;
      if (hudZeit > 0.15) { hudZeit = 0; tun.current.meldeHud(w); }
      raf = requestAnimationFrame(takt);
    };
    raf = requestAnimationFrame(takt);
    return () => cancelAnimationFrame(raf);
  }, [laeuft, modus, tempo]);   // grenze: liest schritt() ueber tun.current

  const schritt = (w) => {
    if (w.mensch) {
      const k = tasten.current;
      // Weich lenken: die Taste dreht das Lenkrad in gut 0,1 s ein, Loslassen
      // laesst es zurueckgehen — eine Taste ist ein Schalter, ein Lenkrad nicht,
      // und schlagartig voller Einschlag liess das Auto bei jedem Antippen zucken.
      const ziel = (k.ArrowRight ? 1 : 0) - (k.ArrowLeft ? 1 : 0);
      w.lenkrad = (w.lenkrad || 0) + (ziel - (w.lenkrad || 0)) * Math.min(1, (1 / 60) * 9);
      const lenk = w.lenkrad;
      const gas = (k.ArrowUp ? 1 : 0) - (k.ArrowDown ? 1 : 0);
      const vor = w.mensch.runden_zeiten.length;
      fahre(w.mensch, strecke, lenk, gas, false);
      if (w.mensch.runden_zeiten.length > vor) {
        const z = w.mensch.runden_zeiten[w.mensch.runden_zeiten.length - 1];
        w.menschBest = w.menschBest == null ? z : Math.min(w.menschBest, z);
      }
      // Den roten Rand beruehrt: Unfall — zurueck an den Start, die Runde
      // zaehlt neu. Dieselbe Regel wie fuer die KI, sonst waere „Abkuerzen
      // ueber die Wiese" der schnellste Weg.
      if (!strecke.aufStrasse(w.mensch.x, w.mensch.y)) {
        w.mensch = neuesAuto(strecke);
        w.unfall = 1.2;
        // Gegen die KI startet nach einem Unfall beides neu — sonst fuhr sie
        // davon, waehrend man wieder am Start stand.
        if (modus === "gegen") w.autos.forEach((a, i) => { const neu = neuesAuto(strecke); neu.runden_zeiten = a.runden_zeiten; w.autos[i] = neu; });
      }
    }
    if (w.unfall > 0) w.unfall -= 1 / 60;
    if (modus === "gegen") {
      // Die KI faehrt endlos Runden, unabhaengig vom Menschen. Verunglueckt
      // sie doch einmal (oder steht still), setzt sie am Start wieder an —
      // ihre Bestzeit bleibt.
      w.autos.forEach((a, i) => {
        if (!a.lebt) { const neu = neuesAuto(strecke); neu.runden_zeiten = a.runden_zeiten; w.autos[i] = neu; return; }
        kiSchritt(a, w.gehirne[i], strecke);
      });
      return;
    }
    if (modus !== "ki") return;
    w.simZeit += 1 / 60;
    let lebend = 0;
    w.autos.forEach((a, i) => {
      if (!a.lebt) return;
      kiSchritt(a, w.gehirne[i], strecke);
      if (a.lebt) lebend += 1;
    });
    if (!lebend || w.simZeit >= grenze) generationFertig(w);
  };

  const generationFertig = (w) => {
    const punkte = w.autos.map(fitness);
    let bi = 0;
    punkte.forEach((p, i) => { if (p > punkte[bi]) bi = i; });
    // Der Rundenschnitt des besten Autos — das ist, was gelernt werden soll.
    const beste = rundenSchnitt(w.autos[bi]);
    if (beste != null && (w.besteZeit == null || beste < w.besteZeit)) w.besteZeit = beste;
    w.gen += 1;
    w.besteKi = w.gehirne[bi];
    w.letzte = beste;
    w.zeiten = [...w.zeiten, beste].slice(-200);
    w.geschafft = [...w.geschafft, w.autos.filter((a) => a.runden > 0).length / w.autos.length].slice(-200);
    // Was das gekostet hat: Rechnungen aller Autos zusammen (Sekunden × Netzgroesse).
    w.aufwand = (w.aufwand || 0) + rechnungen(w.autos.reduce((x, a) => x + a.t, 0), w.form);
    try {
      localStorage.setItem(speicherKey(streckeName), JSON.stringify({ beste: gehirnZuJson(w.besteKi), gen: w.gen, zeiten: w.zeiten, geschafft: w.geschafft, rechnungen: w.aufwand, besteZeit: w.besteZeit }));
    } catch { /* voll oder gesperrt */ }
    // Die Populationsgroesse kann sich geaendert haben: auffuellen bzw. kuerzen.
    let gehirne = naechsteGeneration(w.gehirne, punkte, rate);
    while (gehirne.length < anzahl) gehirne.push(zufallsGehirn(Math.random, w.form));
    gehirne = gehirne.slice(0, anzahl);
    w.gehirne = gehirne;
    w.autos = gehirne.map(() => neuesAuto(strecke));
    w.simZeit = 0;
  };

  // Welches Auto diese Generation gewinnt, steht vorher fest (die Fahrt ist berechenbar): einmal
  // ohne Bild vorausrechnen. Netz und Stern bleiben so bei EINEM Auto, statt bei jedem
  // Ueberholen zu springen.
  const favorit = (w) => {
    if (w.favFuer !== w.gehirne) {
      const punkte = fahreGeneration(w.gehirne, strecke, grenze).map(fitness);
      w.fav = punkte.reduce((b, p, i) => (p > punkte[b] ? i : b), 0);
      w.favFuer = w.gehirne;
    }
    return w.fav;
  };

  const meldeHud = (w) => {
    const m = w.mensch;
    // Das Netz der besten noch fahrenden KI, mit den Werten dieses Augenblicks.
    let netz = null;
    const bi = modus === "ki" ? favorit(w) : -1;
    if (bi >= 0 && w.autos[bi] && w.gehirne[bi]) {
      const a = w.autos[bi];
      netz = { g: w.gehirne[bi], werte: denkeInnen(w.gehirne[bi], [...sensoren(a, strecke), a.v / PHYSIK.max]) };
    }
    setHud({
      netz, aufwand: (w.aufwand || 0) + rechnungen(w.autos.reduce((x, a) => x + a.t, 0), w.form),
      gen: w.gen, lebend: w.autos.filter((a) => a.lebt).length, zeit: m ? m.t - m.rundeSeit : w.simZeit,
      runde: m ? m.runden_zeiten[m.runden_zeiten.length - 1] ?? null : null,
      beste: m ? w.menschBest : w.besteZeit, kiBeste: w.besteZeit, letzte: w.letzte ?? null, zeiten: w.zeiten, geschafft: w.geschafft,
      kiZeit: w.autos[0] ? w.autos[0].t - w.autos[0].rundeSeit : null,
      kiRunde: w.autos[0]?.runden_zeiten?.length ? Math.min(...w.autos[0].runden_zeiten) : null,
      runden: m ? m.runden : null, unfall: (w.unfall || 0) > 0,
    });
  };

  // ── Zeichnen ──
  const zeichne = () => {
    const cv = canvas.current, w = welt.current;
    if (!cv || !w) return;
    const g = cv.getContext("2d");
    g.fillStyle = "#6aa84f"; g.fillRect(0, 0, BREITE, HOEHE);
    const pfad = () => { g.beginPath(); strecke.mitte.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.closePath(); };
    g.lineJoin = "round"; g.lineCap = "round";
    // Randsteine, Asphalt, Mittellinie
    pfad(); g.strokeStyle = "#e9e9e9"; g.lineWidth = SPUR + 8; g.stroke();
    pfad(); g.setLineDash([14, 14]); g.strokeStyle = "#d33"; g.lineWidth = SPUR + 8; g.stroke(); g.setLineDash([]);
    pfad(); g.strokeStyle = "#555"; g.lineWidth = SPUR; g.stroke();
    pfad(); g.setLineDash([10, 14]); g.strokeStyle = "rgba(255,255,255,0.35)"; g.lineWidth = 2; g.stroke(); g.setLineDash([]);
    // Start/Ziel: Schachbrett quer zur Fahrtrichtung
    const s = strecke.start, nx = -Math.sin(s.winkel), ny = Math.cos(s.winkel);
    for (let k = -SPUR / 2; k < SPUR / 2; k += 8) for (let r = 0; r < 2; r++) {
      g.fillStyle = ((k / 8 + r) & 1) ? "#fff" : "#111";
      const px = s.x + nx * k + Math.cos(s.winkel) * (r * 8 - 8), py = s.y + ny * k + Math.sin(s.winkel) * (r * 8 - 8);
      g.save(); g.translate(px, py); g.rotate(s.winkel); g.fillRect(0, 0, 8, 8); g.restore();
    }
    // Autos
    const beste = modus === "ki" && w.autos.length ? w.autos[favorit(w)] : null;
    w.autos.forEach((a) => {
      if (nurBeste && a !== beste) return;
      auto(g, a, "#1e88e5", a === beste ? (a.lebt ? 1 : 0.3) : (a.lebt ? 0.4 : 0.15));
    });
    // Sensorstrahlen der besten KI: so „sieht" sie die Strecke.
    if (beste && beste.lebt && modus === "ki") {
      g.strokeStyle = "rgba(255,235,59,0.85)"; g.lineWidth = 1.5;
      STRAHLEN.forEach((rw) => {
        const wi = beste.w + rw, c = Math.cos(wi), sn = Math.sin(wi);
        let d = 0; while (d < STRAHL_MAX && strecke.aufStrasse(beste.x + c * d, beste.y + sn * d)) d += 4;
        g.beginPath(); g.moveTo(beste.x, beste.y); g.lineTo(beste.x + c * d, beste.y + sn * d); g.stroke();
      });
    }
    if (w.mensch) auto(g, w.mensch, "#e53935", 1);
  };
  const auto = (g, a, farbe, alpha) => {
    g.save(); g.translate(a.x, a.y); g.rotate(a.w);
    zeichneAuto(g, farbe, alpha);   // core/rennauto.js — dieselbe Form wie in der Erklaerung
    g.restore();
  };

  tun.current = { neueWelt, schritt, zeichne, meldeHud };
  const formAendern = (sch, neu) => {
    setSchichten(sch); setNeuronen(neu); setLaeuft(false);
    if (welt.current) welt.current.besteKi = null;
    neueWelt(modus, netzForm(sch, neu));
  };
  const neuStart = () => { setLaeuft(false); neueWelt(modus); };
  const kiVergessen = () => {
    try { localStorage.removeItem(speicherKey(streckeName)); } catch { /* egal */ }
    if (welt.current) welt.current.besteKi = null;   // auch nichts mitbringen
    setLaeuft(false); neueWelt(modus);
  };
  // Rundenschnitt des besten Autos je Generation: kuerzer = weiter unten — dieselbe
  // Leserichtung wie eine Fehlerkurve beim Training (faellt, wenn die KI lernt).
  // Generationen ohne volle Runde bleiben Luecken.
  const zs = hud.zeiten || [];
  const zda = zs.filter((z) => z != null);
  const zmin = zda.length ? Math.min(...zda) : 0, zmax = zda.length ? Math.max(...zda) : 1;
  const linie = (reihe) => reihe.map((z, i) => (z == null ? null
    : `${reihe.length > 1 ? (i / (reihe.length - 1)) * 280 : 0},${8 + ((zmax - z) / Math.max(0.01, zmax - zmin)) * 56}`)).filter(Boolean).join(" ");
  const geschafftJetzt = (hud.geschafft || []).slice(-1)[0];
  const hatKi = !!welt.current?.besteKi;
  // Handybreite: die vier Betriebsarten passen nicht nebeneinander.
  const [schmal, setSchmal] = useState(() => typeof window !== "undefined" && window.matchMedia("(max-width: 480px)").matches);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 480px)");
    const f = () => setSchmal(mq.matches);
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, []);

  // Ohne trainierte KI sagt ein Popup, was fehlt — ein ausgegrauter Knopf
  // erklaert nichts (auf dem Tablet gibt es keinen Tooltip).
  const waehleModus = (m) => {
    if (m === "gegen" && !hatKi && modus !== "gegen") { showAlert(t("rennen.erstLernen")); return; }
    setModus(m);
  };

  // „KI lernt" hat viele Felder: sie stehen NEBEN oder UNTER der Strecke, nie darauf (Wunsch des Nutzers).
  // Gemessen wird die Breite der Seite, nicht des Fensters — die Seite hat Ränder und ein Menü davor.
  const seite = useRef(null);
  const bahn = useRef(null);
  const [seitenBreite, setSeitenBreite] = useState(0);
  const [fensterHoehe, setFensterHoehe] = useState(() => (typeof window !== "undefined" ? window.innerHeight : 900));
  useEffect(() => {
    const el = seite.current;
    const mess = () => { setSeitenBreite(el ? el.clientWidth : 0); setFensterHoehe(window.innerHeight); };
    mess();
    const ro = typeof ResizeObserver !== "undefined" && el ? new ResizeObserver(mess) : null;
    ro?.observe(el);
    window.addEventListener("resize", mess);
    return () => { ro?.disconnect(); window.removeEventListener("resize", mess); };
  }, []);
  const hoeheGrenze = Math.max(560, (fensterHoehe - 290) * (BREITE / HOEHE));
  const breiteMit = (spalten) => Math.min(hoeheGrenze, seitenBreite - spalten * (SPALTE + SPALTE_ABSTAND));
  // Zwei Spalten, wenn die Strecke dafuer hoechstens ein Viertel schrumpft; sonst eine rechts; sonst darunter.
  const zwei = modus === "ki" && breiteMit(2) >= Math.max(700, 0.75 * hoeheGrenze);
  const eine = modus === "ki" && !zwei && breiteMit(1) >= 440;
  const aussen = modus === "ki";
  const kartenBreite = zwei ? breiteMit(2) : breiteMit(1);
  const spalte = { width: SPALTE, flex: "none", display: "grid", gap: 10, minWidth: 0 };
  // Auf der Karte positioniert `pos`, in der Spalte laufen die Felder untereinander.
  const pl = (pos) => (aussen ? { position: "static", width: "auto", maxWidth: "none", background: "rgba(28,32,28,0.94)" } : pos);

  const linksBloecke = (<>
        {/* Oben links: Zeiten bzw. Generation */}
        {!hilfeOffen && <div style={{ ...ueber, ...pl({ top: 10, left: 10 }) }}>
          {modus === "ki" ? (<>
            <div><b>{t("rennen.generation")} {hud.gen + 1}</b> · {t("rennen.lebend", { n: hud.lebend })}</div>
            <div>{t("rennen.zeitGen")} {zeitText(hud.zeit)} / {zeitText(grenze)}</div>
            <div>{t("rennen.kiBeste")} {zeitText(hud.beste)}</div>
            <div title={t("rennen.aufwandHint")}>{t("rennen.aufwand", { n: rechnungenText(hud.aufwand || 0) })}</div>
          </>) : (<>
            <div><b>{t("rennen.runde")}</b> {zeitText(hud.zeit)}</div>
            <div>{t("rennen.letzte")} {zeitText(hud.runde)}</div>
            <div>{t("rennen.beste")} {zeitText(hud.beste)}</div>
            {modus === "gegen" && <>
              <div>{t("rennen.kiRunde")} {zeitText(hud.kiZeit)}</div>
              <div>{t("rennen.kiBestRunde")} {zeitText(hud.kiRunde)}</div>
            </>}
          </>)}
        </div>}
        {/* Unten links: das Gehirn der besten KI, live. */}
        {modus === "ki" && hud.netz && !hilfeOffen && (
          <div style={{ ...ueber, ...pl({ bottom: 10, left: 10, width: 270, zIndex: 2 }), fontSize: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 2 }} title={t("rennen.netzHinweis")}>{t("rennen.netzTitel")}</div>
            <NetzBild netz={hud.netz} t={t} />
            <NetzLegende t={t} />
          </div>
        )}

  </>);
  const rechtsBloecke = (<>
        {/* Oben rechts: Einstellungen der KI — auf der Karte, damit Karte und
            Regler zusammen auf den Beamer passen. */}
        {modus === "ki" && !hilfeOffen && (
          <div style={{ ...ueber, ...pl({ top: 10, right: 10, width: 270 }), fontSize: 13 }}>
            {/* Einklappbar: zugeklappt bleibt eine Zeile mit den Werten, die Karte ist frei. */}
            <button onClick={() => setEinstOffen((x) => !x)} aria-expanded={einstOffen}
              style={{ all: "unset", cursor: "pointer", display: "flex", alignItems: "center", justifyContent: "space-between", width: "100%", fontWeight: 700 }}>
              <span>{einstOffen ? t("rennen.einstellungen")
                : `${Math.round(rate * 100)} % · ${anzahl} · ${grenze} s · ${schichten ? `${schichten}×${neuronen}` : "0"}`}</span>
              <span aria-hidden="true">{einstOffen ? "▴" : "▾"}</span>
            </button>
            {einstOffen && (<div style={{ marginTop: 6 }}>
            {/* Jeder Regler sagt in einem Wort, was er in echt ist; der ganze Satz steht im Tooltip. */}
            <Regler label={t("rennen.mutation")} echt={t("rennen.echtKurz.mutation")} hinweis={t("rennen.echt.mutation.text")} wert={`${Math.round(rate * 100)} %`} min={1} max={60} value={Math.round(rate * 100)} onChange={(x) => setRate(x / 100)} />
            <Regler label={t("rennen.anzahlKurz")} echt={t("rennen.echtKurz.anzahl")} hinweis={t("rennen.echt.anzahl.text")} wert={anzahl} min={5} max={60} value={anzahl} onChange={setAnzahl} />
            <Regler label={t("rennen.grenze")} echt={t("rennen.echtKurz.grenze")} hinweis={t("rennen.echt.grenze.text")} wert={`${grenze} s`} min={5} max={90} value={grenze} onChange={setGrenze} />
            {/* Netzform: eine andere Form ist ein neues Gehirn — die KI beginnt von vorn.
                Darunter, was sie kostet: „groesser" ist keine Gratis-Wahl. */}
            <div style={{ marginTop: 6 }} title={`${t("rennen.echt.form.text")} ${t("rennen.formHinweis")}`}>
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span style={{ minWidth: 70 }}>{t("rennen.netzKurz")}</span>
                {/* „1 × 8": Schichten × Neuronen je Schicht. */}
                <select value={schichten} onChange={(e) => formAendern(Number(e.target.value), neuronen)} style={kleinSelect}
                  aria-label={t("rennen.schichten")} title={t("rennen.schichten")}>
                  {[0, 1, 2, 3].map((x) => <option key={x} value={x}>{x}</option>)}
                </select>
                {schichten > 0 && (<>
                  <span aria-hidden="true">×</span>
                  <select value={neuronen} onChange={(e) => formAendern(schichten, Number(e.target.value))} style={kleinSelect}
                    aria-label={t("rennen.neuronen")} title={t("rennen.neuronen")}>
                    {[2, 4, 8, 12, 16].map((x) => <option key={x} value={x}>{x}</option>)}
                  </select>
                </>)}
              </div>
              <div style={{ fontSize: 11, opacity: 0.75, whiteSpace: "nowrap" }}>
                {t("rennen.echtKurz.form")} · {t("rennen.gewichteKurz", { g: genAnzahl(netzForm(schichten, neuronen)) })}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 6 }}>
              <span style={{ minWidth: 70 }}>{t("rennen.tempo")}</span>
              {[1, 2, 5, 10].map((x) => (
                <button key={x} onClick={() => setTempo(x)} aria-pressed={tempo === x}
                  style={{ ...chip, background: tempo === x ? "#fff" : "transparent", color: tempo === x ? "#111" : "#fff" }}>{x}×</button>
              ))}
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8, flexWrap: "wrap" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <input type="checkbox" checked={nurBeste} onChange={(e) => setNurBeste(e.target.checked)} /> {t("rennen.nurBeste")}
              </label>
              <button onClick={kiVergessen} style={{ ...chip, color: "#ffb4b4", borderColor: "#ffb4b4" }}>{t("rennen.vergessen")}</button>
            </div>
            </div>)}
          </div>
        )}

        {/* Unten rechts: wie die KI lernt — Rundenzeit je Generation. */}
        {modus === "ki" && !hilfeOffen && (
          <div style={{ ...ueber, ...pl({ bottom: 10, right: 10, width: 260 }), fontSize: 12 }}>
            <div style={{ fontWeight: 700, marginBottom: 4 }} title={t("rennen.zeitVerlauf")}>{t("rennen.zeitVerlaufKurz")}</div>
            {zda.length === 0 ? <div style={{ opacity: 0.8 }}>{t("rennen.nochKeineRunde")}</div> : (
              <svg viewBox="0 0 280 72" style={{ width: "100%", height: 70, display: "block" }}>
                <text x={2} y={12} fontSize={10} fill="rgba(255,255,255,0.75)">{zeitText(zmax)}</text>
                <text x={2} y={70} fontSize={10} fill="rgba(255,255,255,0.75)">{zeitText(zmin)}</text>
                <text x={278} y={70} fontSize={10} textAnchor="end" fill="rgba(255,255,255,0.75)">↓ {t("rennen.schneller")}</text>
                <polyline points={linie(zs)} fill="none" stroke="#81c784" strokeWidth={2.2} />
                {/* Punkte dazu: bei einer einzigen Generation mit Runde gibt es noch keine Linie. */}
                {linie(zs).split(" ").filter(Boolean).map((pt, i) => { const [x, y] = pt.split(",").map(Number); return <circle key={i} cx={x} cy={y} r={2.2} fill="#81c784" />; })}
              </svg>
            )}
            {geschafftJetzt != null && (
              <div style={{ marginTop: 4 }}>{t("rennen.geschafft", { p: Math.round(geschafftJetzt * 100) })}</div>
            )}
          </div>
        )}
  </>);

  return (
    <div ref={seite} style={pageFull}>
      <Werkzeugleiste style={{ marginBottom: 12 }}
        links={(
          // Vier Betriebsarten nebeneinander sind auf dem Handy breiter als das Fenster: dort eine Auswahl.
          schmal ? (
            <select value={modus} onChange={(e) => waehleModus(e.target.value)} style={{ ...selectStyle, minWidth: 0, maxWidth: "100%" }} aria-label={t("rennen.titel")}>
              {["selbst", "ki", "gegen", "experiment"].map((m) => (
                <option key={m} value={m}>{t(`rennen.modus.${m}`)}</option>
              ))}
            </select>
          ) : (
          <Segment>
            {["selbst", "ki", "gegen", "experiment"].map((m) => (
              <button key={m} onClick={() => waehleModus(m)} aria-pressed={modus === m}
                title={m === "gegen" && !hatKi ? t("rennen.erstLernen") : undefined}
                style={{ ...segmentBtn, fontWeight: modus === m ? 700 : 500, color: modus === m ? "var(--accent)" : "var(--text2)" }}>
                {t(`rennen.modus.${m}`)}
              </button>
            ))}
          </Segment>
          )
        )}>
        {modus !== "experiment" && (<>
          {/* In „KI lernt“ gibt es „Gelernte KI vergessen“ in den Einstellungen — zwei Knöpfe fuer dasselbe waeren einer zu viel. */}
          {modus !== "ki" && <button onClick={neuStart} style={toolbarBtn}>{t("rennen.neu")}</button>}
          <button onClick={erklaerungZeigen} style={toolbarBtn} title={t("rennen.erklaerungZeigen")} aria-label={t("rennen.erklaerungZeigen")}>?</button>
        </>)}
        {!frei && <RennenTeilen t={t} />}
        {/* Strecken: als kleine Bilder der Mittellinie — man erkennt sie schneller, als man sie liest. */}
        <Segment>
          {Object.keys(STRECKEN).map((k) => (
            <button key={k} onClick={() => streckeWechseln(k)} aria-pressed={streckeName === k} title={t(`rennen.strecke.${k}`)} aria-label={t(`rennen.strecke.${k}`)}
              style={{ ...segmentBtn, padding: "0 6px", color: streckeName === k ? "var(--accent)" : "var(--text3)" }}>
              <StreckenBild punkte={streckeVon(k).mitte} />
            </button>
          ))}
        </Segment>
      </Werkzeugleiste>

      {modus === "experiment" && <RennenExperiment strecke={strecke} t={t} />}
      <div ref={bahn} style={{ display: modus === "experiment" ? "none" : "flex", justifyContent: "center", alignItems: "flex-start", gap: SPALTE_ABSTAND, flexWrap: "wrap" }}>
      {zwei && <div style={spalte}>{linksBloecke}</div>}
      <div style={{ ...cardStyle, padding: 0, overflow: "hidden", position: "relative", flex: "none",
        // Die Strecke muss ganz ins Fenster passen: auf breiten Schirmen bestimmt die HOEHE die
        // Breite. Nicht unter 560 px, sonst liegen die Felder auf der Karte uebereinander.
        width: zwei || eine ? kartenBreite : `min(100%, max(560px, calc((100dvh - 290px) * ${BREITE / HOEHE})))`, margin: aussen ? 0 : "0 auto" }}>
        <canvas ref={canvas} width={BREITE} height={HOEHE} style={{ width: "100%", height: "auto", display: "block" }} />

        {/* Play/Pause mitten oben im Spielfeld — dort, wo man hinschaut. */}
        {!hilfeOffen && (
        <button onClick={() => setLaeuft((x) => !x)} title={laeuft ? t("rennen.pause") : t("rennen.los")} aria-label={laeuft ? t("rennen.pause") : t("rennen.los")}
          style={{ ...toolbarBtnPrimary, position: "absolute", top: 10, left: "50%", transform: "translateX(-50%)", width: 44, height: 44, padding: 0, zIndex: 3, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
          <Icon d={laeuft ? ICONS.pause : ICONS.play} size={26} color="#fff" />
        </button>
        )}

        {/* Startbild mit Erklaerung — beim Oeffnen und bei jeder Pause. Es liegt UNTER
            den Feldern auf der Karte: die Einstellungen sollen vor dem Start erreichbar sein. Wer
            das Werkzeug zum ersten Mal sieht, soll wissen, was er tut. */}
        {/* Nach dem ersten Start eines Modus bleibt bei Pause nur der Knopf oben — die Erklaerung holt „?“ zurueck. */}
        {!laeuft && !gestartet.has(modus) && (
          <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", background: "rgba(0,0,0,0.35)", padding: 16 }}>
            <div style={{ ...ueber, position: "static", maxWidth: modus === "ki" && !erklaert ? 560 : 520, maxHeight: "100%", overflowY: "auto", fontSize: 14, lineHeight: 1.5, padding: "16px 20px", background: "rgba(20,20,20,0.88)" }}>
              {/* „KI lernt": beim ersten Mal Schritt fuer Schritt erklaert, danach
                  nur die Kurzfassung — mit dem Weg zurueck zur Erklaerung. */}
              {modus === "ki" && !erklaert ? (
                <RennenErklaerung t={t} onLos={() => { merkeErklaert(); setLaeuft(true); }} />
              ) : (<>
                <div style={{ fontSize: 22, fontWeight: 800, marginBottom: 8 }}>{t(`rennen.modus.${modus}`)}</div>
                <p style={{ margin: "0 0 10px" }}>{t(`rennen.erklaer.${modus}`)}</p>
                {modus === "ki" && <p style={{ margin: "0 0 10px", opacity: 0.85 }}>{t("rennen.kiHinweis")}</p>}
                <div style={{ display: "flex", gap: 8, marginTop: 4 }}>
                  <button onClick={() => setLaeuft(true)} style={toolbarBtnPrimary}>{t("rennen.los")}</button>
                  {modus === "ki" && (
                    <button onClick={() => setErklaert(false)} style={{ ...toolbarBtn, background: "transparent", color: "#fff", borderColor: "rgba(255,255,255,0.45)" }}>
                      {t("rennen.erk.vonVorn")}
                    </button>
                  )}
                </div>
              </>)}
            </div>
          </div>
        )}
        {hud.unfall && !hilfeOffen && (
          <div style={{ ...ueber, top: "45%", left: "50%", transform: "translate(-50%, -50%)", fontSize: 22, fontWeight: 800, background: "rgba(229,57,53,0.9)" }}>
            {t("rennen.unfall")}
          </div>
        )}
        {!aussen && <>{linksBloecke}{rechtsBloecke}</>}
      </div>
      {zwei && <div style={spalte}>{rechtsBloecke}</div>}
      {eine && <div style={spalte}>{linksBloecke}{rechtsBloecke}</div>}
      {aussen && !zwei && !eine && <div style={{ width: "100%", display: "grid", gap: 10, gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", alignItems: "start" }}>{linksBloecke}{rechtsBloecke}</div>}
      </div>
    </div>
  );
}

const SPALTE = 290, SPALTE_ABSTAND = 12;
const ueber = { position: "absolute", background: "rgba(0,0,0,0.62)", color: "#fff", borderRadius: CONTROL_R, padding: "8px 12px",
  fontSize: 14, fontVariantNumeric: "tabular-nums", lineHeight: 1.5 };
const kleinSelect = { background: "rgba(255,255,255,0.12)", color: "#fff", border: "1px solid rgba(255,255,255,0.5)", borderRadius: CONTROL_R, padding: "2px 4px", fontSize: 12 };
const chip = { border: "1px solid rgba(255,255,255,0.5)", borderRadius: CONTROL_R, padding: "2px 8px", fontSize: 12, cursor: "pointer", background: "transparent", color: "#fff" };

// Das neuronale Netz: links die Eingaenge (fuenf Strahlen, Tempo), in der Mitte
// acht Knoten, rechts Lenken und Gas. Linien: blau positiv, rot negativ, je
// dicker desto staerker; Knoten: je heller, desto staerker gerade aktiv.
function NetzBild({ netz, t }) {
  const { g, werte } = netz;
  const [hover, setHover] = useState(null);   // [Spalte, Knoten]
  const form = g.form;
  const B = 260, H = 170;
  // Spalten gleichmaessig zwischen Eingaengen (links) und Ausgaengen (rechts).
  // Links Platz fuer die Namen der Eingaenge („schräg rechts", „Eigenes Tempo").
  const xs = form.map((_, l) => 90 + (l / (form.length - 1)) * 120);
  const spalte = (n, x) => Array.from({ length: n }, (_, i) => [x, 14 + (i + 0.5) * ((H - 20) / n)]);
  const pos = form.map((n, l) => spalte(n, xs[l]));
  const r = Math.max(2.5, Math.min(6, (H - 20) / Math.max(...form) / 2.6));
  const linie = (w, p, q, key) => (
    <line key={key} x1={p[0]} y1={p[1]} x2={q[0]} y2={q[1]} stroke={w >= 0 ? "#64b5f6" : "#ef5350"}
      strokeWidth={Math.min(3, Math.abs(w) * 1.2)} strokeOpacity={Math.min(0.9, 0.12 + Math.abs(w) * 0.3)} />
  );
  const knoten = (wert, p, key) => (
    <circle key={key} cx={p[0]} cy={p[1]} r={r} fill={`rgba(255,255,255,${0.1 + 0.9 * Math.min(1, Math.abs(wert))})`}
      stroke={wert >= 0 ? "#64b5f6" : "#ef5350"} strokeWidth={1.3} />
  );
  const einNamen = [...STRAHLEN.map((_, i) => strahlName(t, i)), t("rennen.eigenesTempo")];
  const ausNamen = [t("rennen.lenken"), t("rennen.gasAus")];
  const letzte = form.length - 1;
  const eingaben = (l, i) => {
    if (l === 0) return null;
    const vor = werte.schichten[l - 1];
    const zeilen = vor.map((x, k) => ({ name: l === 1 ? einNamen[k] : `${k + 1}`, x, f: gewicht(g, l - 1, k, i) }));
    const schwelle = g.w[versatz(g.form, l - 1) + g.form[l] * g.form[l - 1] + i];
    const summe = zeilen.reduce((a, z) => a + z.x * z.f, 0) + schwelle;
    return { zeilen, schwelle, summe };
  };
  const info = hover ? { l: hover[0], i: hover[1], e: eingaben(hover[0], hover[1]), wert: werte.schichten[hover[0]][hover[1]] } : null;
  const f2 = (x) => (x >= 0 ? "+" : "−") + Math.abs(x).toFixed(2);
  return (
    <div style={{ position: "relative" }}>
      {info && (
        <div style={{ position: "absolute", left: 0, right: 0, bottom: "100%", marginBottom: 6, background: "rgba(0,0,0,0.88)", borderRadius: CONTROL_R, padding: "6px 8px", fontSize: 11, lineHeight: 1.4, pointerEvents: "none", zIndex: 5 }}>
          {!info.e ? (<>
            <b>{einNamen[info.i]}</b>
            <div>{t("rennen.neuron.eingangSensor")}: {info.wert.toFixed(2)}</div>
          </>) : (<>
            <b>{info.l === letzte ? ausNamen[info.i] : t("rennen.neuron.knoten", { n: info.i + 1 })}</b>
            {info.e.zeilen.map((z, k) => <div key={k} style={{ display: "flex", justifyContent: "space-between", gap: 6 }}><span style={{ opacity: 0.8 }}>{z.name}</span><span>{z.x.toFixed(2)} × {f2(z.f)}</span></div>)}
            <div style={{ opacity: 0.8 }}>{t("rennen.neuron.schwelle")} {f2(info.e.schwelle)}</div>
            <div>{t("rennen.neuron.eingang")}: {f2(info.e.summe)}</div>
            <div><b>{t("rennen.neuron.endwert")}: {info.wert.toFixed(2)}</b> <span style={{ opacity: 0.7 }}>({t("rennen.neuron.bereich")})</span></div>
          </>)}
        </div>
      )}
    <svg viewBox={`0 0 ${B} ${H}`} style={{ width: "100%", display: "block" }}>
      {form.slice(0, -1).flatMap((_, l) => pos[l].flatMap((p, i) => pos[l + 1].map((q, j) => linie(gewicht(g, l, i, j), p, q, `${l}-${i}-${j}`))))}
      {pos.map((spalteP, l) => spalteP.map((p, i) => (
        <g key={`k${l}-${i}`} onMouseEnter={() => setHover([l, i])} onMouseLeave={() => setHover(null)} style={{ cursor: "help" }}>
          <circle cx={p[0]} cy={p[1]} r={Math.max(r + 3, 7)} fill="transparent" />
          {knoten(werte.schichten[l][i], p, `n${l}-${i}`)}
          {l === 0 && <text x={p[0] - 9} y={p[1] + 3} fontSize={8.5} textAnchor="end" fill="rgba(255,255,255,0.85)">{einNamen[i]}</text>}
          {l === letzte && (<>
            <text x={p[0] + 10} y={p[1] - 2} fontSize={9} fill="rgba(255,255,255,0.85)">{ausNamen[i]}</text>
            <text x={p[0] + 10} y={p[1] + 9} fontSize={9} fill="rgba(255,255,255,0.65)">{werte.aus[i].toFixed(2)}</text>
          </>)}
        </g>
      )))}
    </svg>
    </div>
  );
}

// Wie man die Linien liest — eine Zeile, ohne das ist das Bild bunt, aber stumm.
function NetzLegende({ t }) {
  const zeile = (farbe, dicke, text) => (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
      <svg width={14} height={8} aria-hidden="true"><line x1={1} y1={4} x2={13} y2={4} stroke={farbe} strokeWidth={dicke} strokeLinecap="round" /></svg>
      {text}
    </span>
  );
  return (
    <div style={{ display: "flex", gap: 8, marginTop: 2, fontSize: 11, opacity: 0.85, justifyContent: "center" }} title={t("rennen.legendeHint")}>
      {zeile("#64b5f6", 2, t("rennen.legende.blau"))}
      {zeile("#ef5350", 2, t("rennen.legende.rot"))}
      {zeile("rgba(255,255,255,0.85)", 3.5, t("rennen.legende.dick"))}
    </div>
  );
}

function StreckenBild({ punkte }) {
  const d = punkte.filter((_, i) => i % 3 === 0).map(([x, y], i) => `${i ? "L" : "M"}${(x / BREITE * 34).toFixed(1)} ${(y / HOEHE * 22).toFixed(1)}`).join(" ") + " Z";
  return <svg viewBox="0 0 34 22" width={34} height={22} aria-hidden="true"><path d={d} fill="none" stroke="currentColor" strokeWidth={2.2} strokeLinejoin="round" /></svg>;
}

function Regler({ label, echt, hinweis, wert, ...rest }) {
  return (
    <label title={hinweis} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, marginBottom: 4 }}>
      <span style={{ minWidth: 70, lineHeight: 1.2 }}>
        {label}
        {echt && <span style={{ display: "block", fontSize: 11, opacity: 0.75 }}>{echt}</span>}
      </span>
      <input type="range" {...rest} onChange={(e) => rest.onChange(Number(e.target.value))} style={{ flex: 1, minWidth: 80 }} />
      <span style={{ minWidth: 44, textAlign: "right", fontVariantNumeric: "tabular-nums" }}>{wert}</span>
    </label>
  );
}


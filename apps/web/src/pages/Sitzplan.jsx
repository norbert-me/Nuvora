// Modul Sitzplan — freie Fläche statt Raster. Tische frei platzieren und
// drehen (z.B. schräge Tische). Gespeichert wird { seats: [{sid,x,y,rot}] }.
// Schüler bleiben im Kern; hier nur ihre Positionen (Regel 3).
import { dateiname } from "../core/dateiname.js";
import { useState, useEffect, useLayoutEffect, useMemo, useCallback, useRef } from "react";
import { selectStyle, cardStyle, chipStyle, panelStyle, sectionLabel, Segment, segmentBtn, toolbarBtn, Icon, ICONS, toolbarIconBtn, CONTROL_R, SHADOW, dateiWaehlen, COLORS as C, Empty } from "../components/Icons.jsx";
import KursKlasseSelect from "../components/KursKlasseSelect.jsx";
import { useKurzName } from "../core/namen.js";
import { useEntwurf } from "../components/Speichern.jsx";
import SpeicherBalken from "../components/SpeicherBalken.jsx";
import ViewMenu from "../components/ViewMenu.jsx";
import Portrait from "../components/Portrait.jsx";
import FoerderErinnerung from "../components/FoerderErinnerung.jsx";
import Werkzeugleiste from "../components/Werkzeugleiste.jsx";
import { useLanguage } from "../i18n/index.jsx";
import { useAktiv, useModulOption } from "../core/modules.js";
import { askChoice, askConfirm, askPrompt } from "../core/dialog.jsx";
import { VERGESSEN } from "../core/vergessen.js";
import { heuteYmd } from "../core/datum.js";
import { useKlasseMerken, useKlassenListe, useUrlClass } from "../core/klassenwahl.js";
import { alsJson, hol, sende } from "../core/melden.js";

const API = "/api/sitzplan";
// Der Platz traegt zwei Zeilen: oben Bild und Knoepfe, darunter den Namen.
// BILD ist die Kante des quadratischen Fotos und zugleich die Hoehe der oberen
// Zeile — auch OHNE Foto, sonst waeren Plaetze mit und ohne Bild verschieden
// hoch und der Raum saehe aus wie eine Treppe. Ein Platz ist ueberall gleich
// gross; danach richten sich auch die Abstaende beim Verteilen und das
// Einpassen (fitView).
const SEAT_W = 108, BILD = 40, NAME_H = 20, SEAT_H = BILD + NAME_H;
// SEGEL-Stufen (Helios-Konzept): Boot vom Hafen bis in die Welt, zunehmende
// Selbststeuerung. Reihenfolge = Klick-Kreislauf am Platz (leer → … → leer).
const SEGEL = [
  { key: "hafen", label: "Hafen", ab: "H", color: C.danger },
  // Fester Wert: die Stufenfarben sind eine Skala (rot → grün) wie
  // REIFE_COLORS; für die Zwischenstufe gibt es keine Token-Farbe.
  { key: "kueste", label: "Küste", ab: "K", color: "#c026a3" },
  { key: "meer", label: "Meer", ab: "M", color: C.info },
  { key: "welt", label: "Welt", ab: "W", color: C.success },
];
const SEGEL_CYCLE = ["", "hafen", "kueste", "meer", "welt"];

// ── Hervorheben ──
// Am Beamer und im Gedraenge zwischen den Tischen sucht niemand eine Liste ab.
// Wer gerade gemeint ist — die E-Gruppe, alle mit LRS, die drei fuer die
// naechste Aufgabe — soll auf einen Blick zu sehen sein. Drei Arten, dieselbe
// Anzeige: farbiger Balken am Platz plus getoenter Hintergrund.
//
// Die Palette ist dieselbe wie die der Klassenfarben im Kern (_CLASS_COLORS in
// classes.py): in Hell und Dunkel lesbar und untereinander unterscheidbar.
const HERVOR_FARBEN = ["#2563eb", "#0a7d3e", "#8a6100", "#7c3aed", "#d1350f", "#0891b2", "#db2777", "#65a30d"];
// Freie Markierung: vier Farben reichen fuer „diese Gruppe, jene Gruppe" — bei
// acht faengt das Raten an, welche Farbe wofuer stand.
const MARK_CYCLE = [0, 1, 2, 3];
// E und G bekommen feste Plaetze der Palette, damit sie in jeder Klasse
// dieselbe Farbe haben — sonst haengt sie daran, wer zufaellig zuerst kommt.
const NIVEAU_FARBE = { E: HERVOR_FARBEN[3], G: HERVOR_FARBEN[0] };

// Die Zoom-Leiste sitzt direkt an der Flaeche und darf niedriger sein als die
// Haupt-Werkzeugleiste (28 statt CONTROL_H) — aber sie ist EINE Gruppe: ein
// Rahmen aussen, duenne Trenner innen. Vorher waren es fuenf freistehende
// Kaesten fuer eine einzige Frage („wie gross?").
const ZOOM_H = 28;
const zoomBtnStyle = { ...segmentBtn, padding: "0 10px", color: "var(--text2)" };

export default function Sitzplan() {
  const { t } = useLanguage();
  // SEGEL laesst sich im Profil abschalten („Teile der Module"). Nicht
  // jede Schule kennt das Konzept; wer es nicht nutzt, hat sonst einen
  // Schalter und ein Kuerzel am Platz, die ihm nichts sagen. Eingetragene
  // Stufen bleiben dabei erhalten — abgeschaltet ist die ANZEIGE.
  const segelTeil = useModulOption("orga", "segel");
  // Anwesenheit ist eine ZWEITE Anzeige neben dem Hervorheben und laeuft
  // deshalb nicht ueber `farbeFuer`: die drei Hervorhebungs-Arten beantworten
  // „wer gehoert zu welcher Gruppe?", die Anwesenheit „wer ist heute da?".
  // Beides gleichzeitig zu brauchen ist der Normalfall („markiere die
  // Vierergruppe — und wer fehlt davon?"), also darf das eine das andere nicht
  // verdraengen: die Gruppenfarbe bleibt an Rahmen und Kante, der abwesende
  // Platz wird blass und traegt sein Kuerzel.
  const anwesenheitTeil = useModulOption("orga", "anwesenheit");
  const notenTeil = useModulOption("auswertung", "noten");
  const aktiv = useAktiv();
  const [anwesenheit, setAnwesenheit] = useState({});   // { student_id: {status} }
  // Waehrend ein Platz gezogen wird, erscheint unten ein Muelleimer; wer dort
  // loslaesst, entfernt den Platz. Das ersetzt das × an jedem Platz: vier
  // Knoepfe auf 108 px Breite, davon zwei mit sehr verschiedenen Folgen.
  // Bewusst ein FELD und kein „nach aussen ziehen" — die Flaeche waechst nach
  // unten und rechts, „draussen" ist dort also ein gueltiger Platz.
  const kurz = useKurzName();
  const [ziehtPlatz, setZiehtPlatz] = useState(false);
  const [ueberMuell, setUeberMuell] = useState(false);
  const muellRef = useRef(null);
  // Anwesenheit lebt im Modul „Orga" (Aufruf-Ansicht nutzt sie).
  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState(null);
  const [kursId, setKursId] = useState(null); // Sitzplan hängt am Kurs (Fach)
  // Aus dem Kurs verlinkt (?class=&kurs=): dann diesen Inhalt zeigen.
  useUrlClass(setClassId, setKursId);
  // Serverstand (Basis) und Arbeitskopie sind getrennt: gezogen, gedreht und
  // gelöscht wird im Entwurf, geschrieben erst mit „Speichern".
  const [gSeats, setGSeats] = useState([]); // [{sid,x,y,rot}] — sid=String mit empty:true = leerer Platz
  // Rückgängig: vor jeder Geste (Ziehen, Drehen, Löschen, Anordnen, Import,
  // Leeren, leerer Platz) den Stand sichern; Undo stellt ihn wieder her.
  const undoStack = useRef([]);
  const [undoLen, setUndoLen] = useState(0);
  const redoStack = useRef([]);
  const [redoLen, setRedoLen] = useState(0);
  const [gTafel, setGTafel] = useState({ x: 200, y: 8 }); // bewegliche Tafel
  const tafelRef = useRef(null);
  const [zoom, setZoom] = useState(1); // Anzeige-Zoom (Positionen bleiben unskaliert gespeichert)
  const [msg, setMsg] = useState("");
  const [segelOn, setSegelOn] = useState(false);   // Voreinstellung pro Kurs (siehe unten)
  const [gSegel, setGSegel] = useState({}); // student_id → Stufe
  const [fotosOn, setFotosOn] = useState(true);     // Gesichter am Platz (an)
  // Hervorheben: "" | "niveau" | "foerder" | "mark" — und bei "foerder",
  // welcher Schwerpunkt ("" = jeder bekommt seine eigene Farbe).
  const [hervor, setHervor] = useState("");
  const [foerderArt, setFoerderArt] = useState("");
  // Freie Markierung: student_id → Farbnummer. Bewusst NUR im Browser und nur
  // fuer diesen Kurs: das ist eine Notiz fuer die naechste halbe Stunde
  // („diese vier an die Fensterreihe"), kein Merkmal des Kindes. Nichts davon
  // geht zum Server, nichts in den Export.
  const [marken, setMarken] = useState({});
  const canvasRef = useRef(null);
  const dragRef = useRef(null); // { sid, dx, dy } aktives Ziehen

  const [kurse, setKurse] = useState([]);
  useEffect(() => {
    hol("/api/kurse").then((d) => setKurse(Array.isArray(d) ? d : []));
  }, []);
  // Klassenliste, Vorwahl und „zuletzt gewaehlt" — dieselben sechs Zeilen
  // standen auf fuenf Seiten; sie liegen jetzt in core/klassenwahl.js.
  useKlassenListe(setClasses, setClassId);
  useKlasseMerken(classId);

  const cls = useMemo(() => classes.find((c) => c.id === classId), [classes, classId]);
  // Sitzplan gilt kursweit: Roster = kanonische SuS des Kurses (gleichnamige
  // Fach-Klassen-SuS = eine Person), damit die gespeicherten Sitz-IDs passen.
  const students = useMemo(() => {
    if (!cls) return [];
    const kurs = kurse.find((k) => (k.classes || []).some((c) => c.id === cls.id));
    const sib = kurs ? new Set(kurs.classes.map((c) => c.id)) : new Set([cls.id]);
    const all = classes.filter((c) => sib.has(c.id)).flatMap((c) => c.students || []);
    const canon = {};
    all.forEach((s) => { const n = s.name.trim(); if (!(n in canon)) canon[n] = s; });
    // Nach position, nicht nach card_id: die Kartennummer steht auf dem
    // gedruckten ArUco-Bogen und aendert sich nie — die Reihenfolge der Klasse
    // schon. Sonst stuende die Namensliste hier anders als unter /classes.
    return Object.values(canon).sort((a, b) => (a.position || 0) - (b.position || 0) || a.card_id - b.card_id || a.id - b.id);
  }, [cls, classes, kurse]);
  const byId = (id) => students.find((s) => s.id === id);

  // Welche Foerderschwerpunkte kommen in diesem Kurs ueberhaupt vor? Nur die
  // stehen zur Wahl — eine Liste aller zwoelf waere zu elf Dritteln leer.
  const vorhandeneFoerder = useMemo(() => {
    const set = new Set();
    students.forEach((st) => (st.foerder || []).forEach((f) => set.add(f)));
    return [...set].sort();
  }, [students]);

  // Farbe eines Platzes — eine Stelle fuer alle drei Arten, damit Legende und
  // Platz nie auseinanderlaufen.
  // Alle Farben eines Platzes: bei Foerderschwerpunkten einer je Schwerpunkt
  // (ein Kind kann mehrere haben), sonst die eine von farbeFuer.
  const farbenFuer = (st) => {
    if (st && hervor === "foerder") {
      const eigene = (st.foerder || []).filter((f) => !foerderArt || f === foerderArt);
      return [...new Set(eigene.map((f) => HERVOR_FARBEN[vorhandeneFoerder.indexOf(f) % HERVOR_FARBEN.length]))];
    }
    const f = farbeFuer(st);
    return f ? [f] : [];
  };
  const farbeFuer = (st) => {
    if (!st) return null;
    if (hervor === "mark") {
      const i = marken[String(st.id)];
      return i == null ? null : HERVOR_FARBEN[i];
    }
    if (hervor === "niveau") return NIVEAU_FARBE[st.niveau] || null;
    if (hervor === "foerder") {
      const eigene = st.foerder || [];
      if (!eigene.length) return null;
      // Ein bestimmter Schwerpunkt gewaehlt: nur der zaehlt (alle anderen
      // bleiben unmarkiert — sonst ist die halbe Klasse bunt und nichts faellt
      // mehr auf). Ohne Wahl: jeder Schwerpunkt seine eigene Farbe.
      if (foerderArt) return eigene.includes(foerderArt) ? HERVOR_FARBEN[vorhandeneFoerder.indexOf(foerderArt) % HERVOR_FARBEN.length] : null;
      return HERVOR_FARBEN[vorhandeneFoerder.indexOf(eigene[0]) % HERVOR_FARBEN.length];
    }
    return null;
  };

  // Anwesenheit eines Platzes: Kuerzel und Farbe. „da" gibt nichts zurueck —
  // der Normalfall braucht keine Markierung, sonst traegt die ganze Klasse ein
  // Zeichen und das eine, auf das es ankommt, faellt nicht mehr auf.
  const ANW = {
    fehlt: { ab: "F", farbe: C.danger },
    spaet: { ab: "V", farbe: C.warning },
    entsch: { ab: "E", farbe: C.info },
  };
  const anwFuer = (st) => (st && anwesenheitTeil ? ANW[anwesenheit[String(st.id)]?.status] || null : null);

  // Legende: ohne sie ist ein farbiger Balken nur Dekoration. Zeigt genau die
  // Gruppen, die gerade vorkommen.
  const legende = useMemo(() => {
    if (hervor === "niveau") {
      return ["E", "G"].filter((n) => students.some((st) => st.niveau === n))
        .map((n) => ({ farbe: NIVEAU_FARBE[n], text: n }));
    }
    if (hervor === "foerder") {
      const arten = foerderArt ? [foerderArt] : vorhandeneFoerder;
      return arten.map((f) => ({ farbe: HERVOR_FARBEN[vorhandeneFoerder.indexOf(f) % HERVOR_FARBEN.length], text: f }));
    }
    if (hervor === "mark") {
      const benutzt = [...new Set(Object.values(marken))].sort();
      return benutzt.map((i) => ({ farbe: HERVOR_FARBEN[i], text: `${t("sitzplan.markGroup")} ${i + 1}` }));
    }
    return [];
  }, [hervor, foerderArt, students, vorhandeneFoerder, marken, t]);

  const kursQ = kursId != null ? `?kurs_id=${kursId}` : "";
  // ── Mehrere Plaene je Kurs (Klassenraum, Computerraum …) ──
  // Ohne Wahl gilt der erste (der alte Plan des Kurses). Die Wahl gilt nur fuer diesen Kurs.
  const [plaene, setPlaene] = useState([]);   // [{id, name}]
  const [planId, setPlanId] = useState(null);
  const planQ = (basisQ) => (planId != null ? `${basisQ}${basisQ ? "&" : "?"}plan_id=${planId}` : basisQ);
  const plaeneLaden = useCallback(async (behalte) => {
    if (!classId) { setPlaene([]); setPlanId(null); return; }
    const d = await hol(`${API}/${classId}/plaene${kursId != null ? `?kurs_id=${kursId}` : ""}`, []);
    const liste = Array.isArray(d) ? d : [];
    setPlaene(liste);
    setPlanId((jetzt) => {
      const wunsch = behalte !== undefined ? behalte : jetzt;
      return liste.some((x) => x.id === wunsch) ? wunsch : (liste[0]?.id ?? null);
    });
  }, [classId, kursId]);
  useEffect(() => { plaeneLaden(); }, [plaeneLaden]);
  const planName = (pl, i) => pl.name || t("sitzplan.planNr", { n: i + 1 });
  // Laufende Nummer je Ladevorgang. KursKlasseSelect meldet den Kurs bewusst
  // erst NACH dem Laden der Kursgruppen — der Effekt feuert also immer zweimal:
  // erst ohne Kurs, dann mit. Kommt die erste (klassenweite) Antwort als zweite
  // an, steht hier der falsche Sitzplan, und der naechste Zug schreibt ihn per
  // persist() auf den Kurs zurueck. Das ist kein Anzeigefehler, das ueberschreibt
  // einen echten Sitzplan. Nur die juengste Antwort darf also schreiben.
  const ladenr = useRef(0);
  // Frische Serverdaten (anderer Kurs) beenden den Entwurf.
  const frisch = useRef(false);
  const fitOffen = useRef(false);
  const load = useCallback((id) => {
    if (!id) return;
    const meine = ++ladenr.current;
    hol(`${API}/${id}${planQ(kursId != null ? `?kurs_id=${kursId}` : "")}`, null).then((d) => {
      if (meine !== ladenr.current) return;
      frisch.current = true;
      fitOffen.current = true;   // frisch geladen: beim Oeffnen immer einpassen
      if (!d) { setGSeats([]); return; }
      setGTafel(d.tafel && typeof d.tafel.x === "number" ? d.tafel : { x: 200, y: 8 });
      // Altes Raster (cells) einmalig in freie Positionen umrechnen.
      if (Array.isArray(d.seats)) { setGSeats(d.seats); return; }
      if (Array.isArray(d.cells)) {
        const cols = d.cols || 6;
        const migr = [];
        d.cells.forEach((sid, i) => { if (sid != null) migr.push({ sid, x: 20 + (i % cols) * (SEAT_W + 14), y: 20 + Math.floor(i / cols) * (SEAT_H + 18), rot: 0 }); });
        setGSeats(migr);
      } else setGSeats([]);
    });
  }, [kursId, planId]);   // eslint-disable-line
  useEffect(() => { load(classId); }, [classId, kursId, planId, load]);

  // Die Anwesenheit von HEUTE dazu. Sie gehoert dem Modul Orga (Teil
  // „Anwesenheit"); ist der Teil aus, wird gar nicht erst gefragt — eine
  // Anzeige, die niemand eingeschaltet hat, soll auch keine Anfrage kosten.
  useEffect(() => {
    if (!classId || !anwesenheitTeil) { setAnwesenheit({}); return; }
    hol(`/api/anwesenheit/${classId}?date=${heuteYmd()}`, null).then((d) => {
      setAnwesenheit(d && typeof d === "object" ? d : {});
    });
  }, [classId, anwesenheitTeil]);

  // ── Ein Entwurf für den ganzen Plan ──
  // Plätze, Tafel und SEGEL-Stufen liegen in EINER Arbeitskopie mit EINER
  // Leiste: es ist ein Bild, nicht dreißig Einzelentscheidungen. Nichts davon
  // geht zum Server, bevor jemand speichert.
  const basis = useMemo(() => ({ seats: gSeats, tafel: gTafel, segel: gSegel }), [gSeats, gTafel, gSegel]);
  const e = useEntwurf(basis, async (wert) => {
    if (!classId) return false;
    const r = await fetch(`${API}/${classId}${planQ(kursQ)}`, alsJson("PUT", { seats: wert.seats, tafel: wert.tafel })).catch(() => null);
    if (!r || !r.ok) { setMsg(t("common.notWork")); return false; }
    if (planId == null) plaeneLaden();   // erster Plan dieses Kurses ist eben entstanden
    // SEGEL hängt an einem eigenen Endpunkt (je Kind eine Stufe) — nur die
    // geänderten schreiben.
    const keys = new Set([...Object.keys(gSegel), ...Object.keys(wert.segel)]);
    for (const k of keys) {
      if ((gSegel[k] || "") === (wert.segel[k] || "")) continue;
      await fetch(`${API}/${classId}/segel${kursQ}`, alsJson("PUT", { student_id: Number(k), stage: wert.segel[k] || "" })).catch(() => {});
    }
    setGSeats(wert.seats); setGTafel(wert.tafel); setGSegel(wert.segel);
    return true;
  });
  useEffect(() => { if (frisch.current) { frisch.current = false; e.verwerfen(); } });
  const seats = e.wert.seats;
  const tafel = e.wert.tafel;
  const segel = e.wert.segel;
  const setSeats = (fn) => e.setz((v) => ({ seats: typeof fn === "function" ? fn(v.seats) : fn }));
  const setTafel = (fn) => e.setz((v) => ({ tafel: typeof fn === "function" ? fn(v.tafel) : fn }));
  // Kurswechsel mit offenem Plan: nachfragen statt still verwerfen.
  const wechseln = (fn) => {
    // Wer den Wechsel bestaetigt, hat die Aenderungen aufgegeben — die
    // Arbeitskopie muss dann WEG. Ohne das blieb sie „beruehrt": der neue
    // Stand vom Server wurde nie uebernommen, und beim Zurueckwechseln
    // fragte die Seite erneut, obwohl niemand etwas getan hatte.
    if (e.geaendert) {
      if (!window.confirm(t("speichern.verlassen"))) return;
      e.verwerfen();
    }
    fn();
  };

  const planNeu = async (kopie) => {
    const name = await askPrompt(t("sitzplan.planNeuFrage"), { placeholder: t("sitzplan.planNeuBeispiel") });
    if (name == null) return;
    const r = await fetch(`${API}/${classId}/plaene${kursQ}`, alsJson("POST", { name: name.trim(), kopie_von: kopie ? planId : null })).catch(() => null);
    if (!r || !r.ok) { setMsg(t("common.notWork")); return; }
    const d = await r.json();
    wechseln(() => plaeneLaden(d.id));
  };
  const planUmbenennen = async () => {
    const i = plaene.findIndex((x) => x.id === planId);
    if (i < 0) return;
    const name = await askPrompt(t("sitzplan.planUmbenennen"), { initial: plaene[i].name || "" });
    if (name == null) return;
    await fetch(`${API}/plaene/${planId}`, alsJson("PATCH", { name: name.trim() })).catch(() => {});
    plaeneLaden(planId);
  };
  const planWeg = async () => {
    const i = plaene.findIndex((x) => x.id === planId);
    if (i < 0 || plaene.length < 2) return;
    if (!(await askConfirm(t("sitzplan.planLoeschenFrage", { name: planName(plaene[i], i) }), { danger: true }))) return;
    await fetch(`${API}/plaene/${planId}`, { method: "DELETE" }).catch(() => {});
    e.verwerfen();
    plaeneLaden(null);
  };

  // SEGEL-Stufen je SuS laden (pro Kurs). Toggle in localStorage merken.
  useEffect(() => {
    if (!classId) { setGSegel({}); return; }
    hol(`${API}/${classId}/segel${kursQ}`, {}).then((d) => { frisch.current = true; setGSegel(d || {}); });
  }, [classId, kursId]);
  // „Ansicht"-Voreinstellung PRO KURS (Fallback Klasse): welche Zusatz-Anzeigen
  // an sind. Beim Kurswechsel neu laden — so merkt sich jeder Kurs seine Ansicht.
  const viewKey = classId ? (kursId != null ? `k${kursId}` : `c${classId}`) : null;
  useEffect(() => {
    if (!viewKey) return;
    try {
      const v = JSON.parse(localStorage.getItem(`sitzplan_view_${viewKey}`) || "{}");
      setSegelOn(!!v.segel);
      setHervor(v.hervor || ""); setFoerderArt(v.foerderArt || "");
    } catch { setSegelOn(false); setHervor(""); setFoerderArt(""); }
    // Markierungen haengen am selben Kurs wie die Ansicht.
    try { setMarken(JSON.parse(localStorage.getItem(`sitzplan_mark_${viewKey}`) || "{}")); }
    catch { setMarken({}); }
  }, [viewKey]);

  // Markierung weiterschalten: leer → Farbe 1 … → leer. Wie der SEGEL-Kreislauf,
  // damit derselbe Handgriff dasselbe tut.
  const markSchalten = (sid) => {
    const key = String(sid);
    setMarken((prev) => {
      const cur = prev[key];
      const i = cur == null ? 0 : MARK_CYCLE.indexOf(cur) + 1;
      const naechste = { ...prev };
      if (i >= MARK_CYCLE.length) delete naechste[key];
      else naechste[key] = MARK_CYCLE[i];
      if (viewKey) { try { localStorage.setItem(`sitzplan_mark_${viewKey}`, JSON.stringify(naechste)); } catch { /* egal */ } }
      return naechste;
    });
  };
  const markenLeeren = () => {
    setMarken({});
    if (viewKey) { try { localStorage.removeItem(`sitzplan_mark_${viewKey}`); } catch { /* egal */ } }
  };
  const saveView = (patch) => {
    if (!viewKey) return;
    try { const cur = JSON.parse(localStorage.getItem(`sitzplan_view_${viewKey}`) || "{}"); localStorage.setItem(`sitzplan_view_${viewKey}`, JSON.stringify({ ...cur, ...patch })); } catch {}
  };
  const setStage = (sid, stage) => e.setz((v) => {
    const n = { ...v.segel };
    if (stage) n[String(sid)] = stage; else delete n[String(sid)];
    return { segel: n };
  });
  const cycleStage = (sid) => {
    const cur = segel[String(sid)] || "";
    setStage(sid, SEGEL_CYCLE[(SEGEL_CYCLE.indexOf(cur) + 1) % SEGEL_CYCLE.length]);
  };

  // „persist" schreibt NICHT mehr — es legt den Zug in den Entwurf. Der Name
  // bleibt, damit jede Geste (Ziehen, Drehen, Undo, Import) weiter denselben
  // einen Weg nimmt.
  const persist = (next, tf = tafel) => e.setz({ seats: next, tafel: tf });
  // Vor einer Änderung den aktuellen Stand auf den Undo-Stapel legen. Eine neue
  // Aktion macht Redo ungültig (klassisches Undo/Redo).
  // Rueckgaengig gilt nur fuer das, woran man GERADE arbeitet. Nach einer Pause
  // weiss niemand mehr, was der Pfeil zuruecknimmt — und ein Klick verschiebt
  // dann wortlos Tische, die man laengst absichtlich so gestellt hat. Deshalb
  // verfaellt der Stapel nach fuenf Minuten Ruhe, und der Klassenwechsel leert
  // ihn sofort (der Plan darunter ist ein anderer).
  const VERFALL_MS = 5 * 60 * 1000;
  const letzteAktion = useRef(0);
  useEffect(() => {
    const puls = setInterval(() => {
      if (!undoStack.current.length && !redoStack.current.length) return;
      if (Date.now() - letzteAktion.current < VERFALL_MS) return;
      undoStack.current = []; redoStack.current = [];
      setUndoLen(0); setRedoLen(0);
    }, 30000);
    return () => clearInterval(puls);
  }, []);
  useEffect(() => {
    undoStack.current = []; redoStack.current = [];
    setUndoLen(0); setRedoLen(0);
  }, [classId, kursId]);

  const snapshot = () => { undoStack.current.push({ seats, tafel }); if (undoStack.current.length > 40) undoStack.current.shift(); setUndoLen(undoStack.current.length); redoStack.current = []; setRedoLen(0); letzteAktion.current = Date.now(); };
  const undo = () => { letzteAktion.current = Date.now(); const p = undoStack.current.pop(); setUndoLen(undoStack.current.length); if (!p) return; redoStack.current.push({ seats, tafel }); setRedoLen(redoStack.current.length); setTafel(p.tafel); persist(p.seats, p.tafel); };
  const redo = () => { letzteAktion.current = Date.now(); const p = redoStack.current.pop(); setRedoLen(redoStack.current.length); if (!p) return; undoStack.current.push({ seats, tafel }); setUndoLen(undoStack.current.length); setTafel(p.tafel); persist(p.seats, p.tafel); };
  // Leerer Platz (kein Schüler): eigener String-sid + empty-Flag, versetzt abgelegt.
  const addEmpty = () => { snapshot(); const n = seats.filter((s) => s.empty).length; persist([...seats, { sid: "e" + Date.now(), x: 40 + (n % 8) * 18, y: 60 + (n % 8) * 18, rot: 0, empty: true }]); };

  // ── Nach LINKS (und oben) erweitern ──
  //
  // Die Flaeche fing bei 0 an, und jeder Zug wurde dort abgefangen: wer den
  // Raum spiegelverkehrt aufbaut, konnte links nichts mehr anlegen — er haette
  // erst alles andere nach rechts schieben muessen. Jetzt darf ein Zug ueber
  // den Rand hinaus (RAND_ZUG), und danach wird die ganze Anordnung so
  // verschoben, dass wieder alles bei >= RAND_INNEN liegt. Gespeichert werden
  // weiterhin nur positive Zahlen; das Blatt ist einfach groesser geworden.
  //
  // Der Ausschnitt zieht mit (scrollLeft/scrollTop), sonst springt der Plan
  // beim Loslassen unter der Hand weg.
  // So weit darf man über den Rand hinausziehen — in JEDE Richtung. Nach
  // rechts und unten hing der Tisch sonst „wie an einer Wand": die Grenze war
  // die aktuelle Flaechenbreite, und die waechst erst mit dem Inhalt, der dort
  // gar nicht erst hinkam. Nach links/oben folgt danach das Zurueckschieben
  // ins Positive (normalisieren), nach rechts/unten waechst schlicht das Blatt.
  const RAND_ZUG = 600;
  const RAND_INNEN = 20;    // dort liegt danach das linke/obere Element

  // WAEHREND des Zugs liegt der Tisch links vom Ursprung — und damit ausserhalb
  // der Flaeche: er verschwand unter dem Rand, und erst beim Loslassen sprang
  // alles an seinen Platz. Nach rechts fiel das nie auf (dort waechst die
  // Flaeche einfach), nach links und oben war es der eigentliche Fehler.
  //
  // Also zeichnet die Flaeche mit einem VERSATZ: liegt etwas im Negativen,
  // ruecken alle Elemente um genau diesen Betrag nach rechts/unten und das
  // Blatt wird vorne laenger. Man sieht den Tisch sofort dort, wo er hingehoert.
  // Beim Loslassen normalisiert `normalisieren` die Daten wieder ins Positive;
  // weil die Anzeige den Versatz schon hatte, aendert sich dabei optisch nichts.
  const versatzX = Math.max(0, -Math.min(0, ...seats.map((s) => s.x), tafel?.x ?? 0));
  const versatzY = Math.max(0, -Math.min(0, ...seats.map((s) => s.y), tafel?.y ?? 0));
  // Der Ausschnitt zieht mit, sonst wandert der Plan beim Wachsen unter der
  // Hand weg: waechst das Blatt links um 40 px, muss auch 40 px weiter rechts
  // gescrollt werden, damit dasselbe im Bild bleibt.
  const versatzVorher = useRef({ x: 0, y: 0 });
  // Die Zug-Horcher haengen an dem Render, in dem der Zug BEGANN. Waechst die Flaeche waehrend des Zugs nach
  // links/oben, aendert sich der Versatz — mit dem alten Wert gerechnet sprang der Tisch um genau diesen Betrag
  // weiter, die Flaeche wuchs erneut, und so fort: das Flackern beim Erweitern. Deshalb der aktuelle Wert per Ref.
  const versatzRef = useRef({ x: 0, y: 0 });
  versatzRef.current = { x: versatzX, y: versatzY };
  // Dasselbe fuer den Plan selbst: beim Loslassen wird mit dem Stand NACH dem Zug normalisiert, nicht mit dem davor.
  const planRef = useRef({ seats, tafel });
  planRef.current = { seats, tafel };
  // Am Rand des Ausschnitts mitscrollen: sonst endet ein Zug nach rechts/unten an der sichtbaren Kante,
  // obwohl die Flaeche dahinter waechst — „funktioniert teilweise nicht".
  const randScroll = (e) => {
    const el = scrollRef.current; if (!el) return;
    const r = el.getBoundingClientRect(), RAND = 36, SCHRITT = 18;
    if (e.clientX > r.right - RAND) el.scrollLeft += SCHRITT;
    else if (e.clientX < r.left + RAND) el.scrollLeft -= SCHRITT;
    if (e.clientY > r.bottom - RAND) el.scrollTop += SCHRITT;
    else if (e.clientY < r.top + RAND) el.scrollTop -= SCHRITT;
  };
  useLayoutEffect(() => {
    const el = scrollRef.current;
    const dx = versatzX - versatzVorher.current.x;
    const dy = versatzY - versatzVorher.current.y;
    versatzVorher.current = { x: versatzX, y: versatzY };
    if (!el) return;
    if (dx) el.scrollLeft += dx * zoom;
    if (dy) el.scrollTop += dy * zoom;
  }, [versatzX, versatzY]);   // eslint-disable-line
  const normalisieren = (liste, tf) => {
    const xs = [...liste.map((s) => s.x), tf ? tf.x : Infinity];
    const ys = [...liste.map((s) => s.y), tf ? tf.y : Infinity];
    const minX = Math.min(...xs, Infinity);
    const minY = Math.min(...ys, Infinity);
    const dx = minX < 0 ? RAND_INNEN - minX : 0;
    const dy = minY < 0 ? RAND_INNEN - minY : 0;
    if (!dx && !dy) return { liste, tafel: tf, dx: 0, dy: 0 };
    return {
      liste: liste.map((s) => ({ ...s, x: s.x + dx, y: s.y + dy })),
      tafel: tf ? { ...tf, x: tf.x + dx, y: tf.y + dy } : tf,
      dx, dy,
    };
  };
  // Das Normalisieren verschiebt nur die DATEN (Werte + dx, Versatz - dx) —
  // auf dem Schirm bleibt alles, wo es ist. Ohne diesen Vermerk haette der
  // Effekt oben den Versatz-Sprung als echte Verschiebung gelesen und den
  // Ausschnitt ein zweites Mal nachgezogen: der Plan waere beim Loslassen
  // weggerutscht.
  const versatzNeutral = (dx, dy) => {
    versatzVorher.current = { x: versatzX - dx, y: versatzY - dy };
  };

  // Tafel ziehen (Pointer). Breite/Höhe der Tafel-Fläche.
  const TAFEL_W = 200, TAFEL_H = 30;
  // Auf dem iPhone reisst ein Zug sonst ab: Safari entscheidet nach den ersten
  // Millimetern selbst, ob die Geste zur Seite gehoert (Scrollen, Zoomen, das
  // Zurueck-Wischen am Rand) und schickt dann `pointercancel` — der Platz bleibt
  // auf halbem Weg liegen, und es sieht aus, als reagiere er nicht. Der Zeiger
  // wird deshalb auf dem Element FESTGEHALTEN (setPointerCapture); alle
  // weiteren Ereignisse gehen dann garantiert dorthin, auch wenn der Finger
  // darueber hinausrutscht.
  const zeigerHalten = (e) => {
    try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* aelterer Browser */ }
  };
  const onTafelDown = (e) => {
    snapshot();
    e.preventDefault();
    zeigerHalten(e);
    const rect = canvasRef.current.getBoundingClientRect();
    tafelRef.current = { dx: (e.clientX - rect.left) / zoom - (tafel.x + versatzX), dy: (e.clientY - rect.top) / zoom - (tafel.y + versatzY) };
    window.addEventListener("pointermove", onTafelMove);
    window.addEventListener("pointerup", onTafelUp);
    window.addEventListener("pointercancel", onTafelUp);
  };
  const onTafelMove = (e) => {
    const d = tafelRef.current; if (!d) return;
    randScroll(e);
    const rect = canvasRef.current.getBoundingClientRect();
    const v = versatzRef.current;
    const x = Math.max(-RAND_ZUG, Math.min((e.clientX - rect.left) / zoom - d.dx - v.x, rect.width / zoom - TAFEL_W + RAND_ZUG));
    const y = Math.max(-RAND_ZUG, Math.min((e.clientY - rect.top) / zoom - d.dy - v.y, rect.height / zoom - TAFEL_H + RAND_ZUG));
    // rot beibehalten — sonst verliert die Tafel beim Verschieben ihre Drehung.
    setTafel((tf) => ({ ...tf, x, y }));
  };
  const onTafelUp = () => {
    window.removeEventListener("pointermove", onTafelMove);
    window.removeEventListener("pointerup", onTafelUp);
    window.removeEventListener("pointercancel", onTafelUp);
    const norm = normalisieren(planRef.current.seats, planRef.current.tafel);
    if (norm.dx || norm.dy) {
      versatzNeutral(norm.dx, norm.dy);
      persist(norm.liste, norm.tafel);
    }
    // Kein Schreiben mehr beim Loslassen: der Zug steht längst im Entwurf.
    tafelRef.current = null;
  };

  const platziert = new Set(seats.map((s) => s.sid));
  const pool = students.filter((s) => !platziert.has(s.id));

  // ── Ziehen platzierter Tische (Pointer, damit es flüssig folgt) ──
  const onSeatDown = (e, seat) => {
    e.preventDefault();
    zeigerHalten(e);
    const rect = canvasRef.current.getBoundingClientRect();
    // Der Schnappschuss fuer „Rueckgaengig" entsteht erst beim ersten
    // WIRKLICHEN Zug (siehe onMove): ein blosser Klick auf einen Platz ist
    // keine Aenderung und hat den Undo-Stapel vorher mit lauter gleichen
    // Staenden gefuellt — vierzig Klicks, und das echte Verschieben davor war
    // herausgefallen.
    dragRef.current = {
      sid: seat.sid, empty: !!seat.empty,
      dx: (e.clientX - rect.left) / zoom - (seat.x + versatzX), dy: (e.clientY - rect.top) / zoom - (seat.y + versatzY),
      rot: seat.rot || 0, sx: e.clientX, sy: e.clientY, gezogen: false,
    };
    window.addEventListener("pointermove", onMove);
    window.addEventListener("pointerup", onUp);
    // Abgebrochene Geste zaehlt wie loslassen — sonst haengt der Zug fest.
    window.addEventListener("pointercancel", onUp);
  };
  const onMove = (e) => {
    const d = dragRef.current; if (!d) return;
    // Unter 4 px ist es ein Klick, kein Zug — auch ein ruhiger Finger wackelt.
    if (!d.gezogen) {
      if (Math.abs(e.clientX - d.sx) < 4 && Math.abs(e.clientY - d.sy) < 4) return;
      d.gezogen = true;
      setZiehtPlatz(true);
      snapshot();
    }
    // Liegt der Zeiger ueber dem Muelleimer? Wird beim Loslassen gebraucht und
    // faerbt ihn schon vorher ein — sonst laesst man ueber einem Feld los,
    // von dem man nicht weiss, ob es getroffen ist.
    const mrect = muellRef.current && muellRef.current.getBoundingClientRect();
    const drin = !!mrect && e.clientX >= mrect.left && e.clientX <= mrect.right && e.clientY >= mrect.top && e.clientY <= mrect.bottom;
    d.imMuell = drin;
    setUeberMuell(drin);
    randScroll(e);
    const rect = canvasRef.current.getBoundingClientRect();
    const v = versatzRef.current;
    const x = Math.max(-RAND_ZUG, Math.min((e.clientX - rect.left) / zoom - d.dx - v.x, rect.width / zoom - SEAT_W + RAND_ZUG));
    const y = Math.max(-RAND_ZUG, Math.min((e.clientY - rect.top) / zoom - d.dy - v.y, rect.height / zoom - SEAT_H + RAND_ZUG));
    // rot ausdrücklich beibehalten (Drag darf die Drehung nie verwerfen).
    setSeats((prev) => prev.map((s) => (s.sid === d.sid ? { ...s, x, y, rot: s.rot ?? d.rot } : s)));
  };
  const onUp = (e) => {
    window.removeEventListener("pointermove", onMove);
    window.removeEventListener("pointerup", onUp);
    window.removeEventListener("pointercancel", onUp);
    const d = dragRef.current;
    // Eine ABGEBROCHENE Geste ist kein Loslassen: unter iOS uebernimmt das
    // System den Finger, sobald es die Bewegung fuer ein Scrollen haelt, und
    // schickt `pointercancel`. Wer dabei zufaellig ueber dem Muelleimer stand,
    // haette ein Kind geloescht, ohne den Finger je gehoben zu haben. Der Zug
    // endet dann dort, wo er ist — geloescht wird nur auf `pointerup`.
    const abgebrochen = e && e.type === "pointercancel";
    dragRef.current = null;
    // Wurde ueber den linken/oberen Rand hinaus gezogen, wandert die ganze
    // Anordnung zurueck ins Positive — die Flaeche ist damit nach links
    // gewachsen, ohne dass jemand Koordinaten von Hand aufraeumen muss.
    setZiehtPlatz(false);
    setUeberMuell(false);
    if (d?.gezogen && d.imMuell && !abgebrochen) {
      // Der Schnappschuss steht schon (erster Zug) — „Rueckgaengig" holt den
      // Platz mitsamt seiner Position zurueck.
      // Funktional filtern: `seats` in dieser Funktion ist der Stand von vor
      // dem Zug (die Ereignis-Horcher haengen an dem Render, in dem der Zug
      // begann) — sonst faende der naechste Zug einen alten Plan vor.
      setSeats((prev) => prev.filter((x) => x.sid !== d.sid));
      return;
    }
    if (d?.gezogen) {
      const norm = normalisieren(planRef.current.seats, planRef.current.tafel);
      // `persist` schreibt Plaetze UND Tafel in den Entwurf — ein zweiter
      // Aufruf ueber setSeats/setTafel waere derselbe Zug zweimal.
      if (norm.dx || norm.dy) {
        versatzNeutral(norm.dx, norm.dy);
        persist(norm.liste, norm.tafel);
      }
    }
    // Im Markier-Modus ist der Klick auf den Platz der Handgriff: eine Ecke
    // mehr waere die fuenfte an einem Tisch von 108 px Breite.
    if (d && !d.gezogen && !d.empty) {
      // Im Markier-Modus ist der Klick der Handgriff (eine Ecke mehr waere die
      // fuenfte an einem Tisch von 108 px); sonst oeffnet er die Bemerkung.
      if (hervor === "mark") markSchalten(d.sid);
      else if (notenAn) bemerken(d.sid);
    }
  };


  // Ein Klick auf ein Kind schreibt eine Bemerkung ins Notenbuch.
  //
  // Der Sitzplan ist die Ansicht, die waehrend des Unterrichts offen ist —
  // „hat heute geholfen" faellt genau dort an und nicht in einer Notentabelle,
  // die man danach aufmacht. Es ist eine BEOBACHTUNG, keine Note: sie zaehlt
  // in keinen Schnitt und braucht deshalb auch keine Spalte (siehe noten.py).
  // Ohne das Modul Auswertung passiert nichts (Regel 3) — dann bleibt der
  // Klick, was er war.
  const notenAn = aktiv("auswertung") && notenTeil;
  const bemerken = async (sid) => {
    const st = byId(sid);
    if (!st) return;
    // Die zwei haeufigen Faelle mit einem Tipp; alles andere wie bisher frei.
    const wahl = await askChoice(t("sitzplan.bemerkungFrage", { name: st.name }), [
      { key: "text", label: t("sitzplan.bemerkungFrei") },
      { key: VERGESSEN[0], label: t("sitzplan.haVergessen") },
      { key: VERGESSEN[1], label: t("sitzplan.materialVergessen") },
    ]);
    if (!wahl) return;
    const text = wahl !== "text" ? wahl
      : await askPrompt(t("sitzplan.bemerkungFrage", { name: st.name }), { placeholder: t("sitzplan.bemerkungPlatzhalter") });
    if (!text || !text.trim()) return;
    await sende("/api/noten/entries", alsJson("POST", {
      student_id: sid, kind: "observation", class_id: classId, kurs_id: kursId ?? null, note: text.trim(),
    }), t("sitzplan.bemerkung"));
  };

  // ── Freie Drehung per Eck-Griff (oben rechts). Winkel = Richtung vom
  // Tisch-Mittelpunkt zum Zeiger. ──
  const rotRef = useRef(null);
  const _angle = (e, cx, cy) => {
    const rect = canvasRef.current.getBoundingClientRect();
    return Math.atan2((e.clientY - rect.top) / zoom - cy, (e.clientX - rect.left) / zoom - cx) * 180 / Math.PI;
  };
  const onRotDown = (e, seat) => {
    snapshot();
    e.preventDefault(); e.stopPropagation();
    zeigerHalten(e);
    const cx = seat.x + versatzX + SEAT_W / 2, cy = seat.y + versatzY + SEAT_H / 2;
    // Relativ drehen: Start-Zeigerwinkel und Start-Drehung merken, damit das
    // Greifen des Griffs nicht sofort auf einen absoluten Winkel springt.
    rotRef.current = { sid: seat.sid, cx, cy, startAngle: _angle(e, cx, cy), startRot: seat.rot || 0 };
    window.addEventListener("pointermove", onRotMove);
    window.addEventListener("pointerup", onRotUp);
    window.addEventListener("pointercancel", onRotUp);
  };
  const onRotMove = (e) => {
    const d = rotRef.current; if (!d) return;
    let deg = Math.round(d.startRot + (_angle(e, d.cx, d.cy) - d.startAngle));
    deg = ((deg % 360) + 360) % 360;
    setSeats((prev) => prev.map((s) => (s.sid === d.sid ? { ...s, rot: deg } : s)));
  };
  const onRotUp = () => {
    window.removeEventListener("pointermove", onRotMove);
    window.removeEventListener("pointerup", onRotUp);
    window.removeEventListener("pointercancel", onRotUp);
    rotRef.current = null;
  };

  // Tafel drehen (gleicher Eck-Griff-Mechanismus).
  const tafelRotRef = useRef(null);
  const onTafelRotDown = (e) => {
    snapshot();
    e.preventDefault(); e.stopPropagation();
    zeigerHalten(e);
    const cx = tafel.x + versatzX + TAFEL_W / 2, cy = tafel.y + versatzY + TAFEL_H / 2;
    tafelRotRef.current = { cx, cy, startAngle: _angle(e, cx, cy), startRot: tafel.rot || 0 };
    window.addEventListener("pointermove", onTafelRotMove);
    window.addEventListener("pointerup", onTafelRotUp);
    window.addEventListener("pointercancel", onTafelRotUp);
  };
  const onTafelRotMove = (e) => {
    const d = tafelRotRef.current; if (!d) return;
    let deg = Math.round(d.startRot + (_angle(e, d.cx, d.cy) - d.startAngle));
    deg = ((deg % 360) + 360) % 360;
    setTafel((tf) => ({ ...tf, rot: deg }));
  };
  const onTafelRotUp = () => {
    window.removeEventListener("pointermove", onTafelRotMove);
    window.removeEventListener("pointerup", onTafelRotUp);
    window.removeEventListener("pointercancel", onTafelRotUp);
    tafelRotRef.current = null;
  };

  // Pool → Fläche (HTML5-Drop; Position aus der Cursorstelle).
  const onCanvasDrop = (e) => {
    e.preventDefault();
    const sid = Number(e.dataTransfer.getData("text/plain"));
    if (!sid || platziert.has(sid)) return;
    snapshot();
    const rect = canvasRef.current.getBoundingClientRect();
    const x = Math.max(-RAND_ZUG, Math.min((e.clientX - rect.left) / zoom - SEAT_W / 2 - versatzX, rect.width / zoom - SEAT_W + RAND_ZUG));
    const y = Math.max(-RAND_ZUG, Math.min((e.clientY - rect.top) / zoom - SEAT_H / 2 - versatzY, rect.height / zoom - SEAT_H + RAND_ZUG));
    const norm = normalisieren([...seats, { sid, x, y, rot: 0 }], tafel);
    if (norm.dx || norm.dy) versatzNeutral(norm.dx, norm.dy);
    persist(norm.liste, norm.tafel);
  };

  // Leeren setzt auch die Tafel zurueck — sonst blieb sie an ihrer verschobenen
  // Stelle stehen, obwohl der Plan leer ist.
  const leeren = () => { snapshot(); const tf = { x: 200, y: 8 }; setTafel(tf); persist([], tf); setMsg(t("sitzplan.cleared")); setTimeout(() => setMsg(""), 2500); };

  // Export/Import: nur das Layout (Positionen + Drehungen + Tafel), ohne feste
  // Schüler. Beim Import werden die SuS der aktuellen Klasse der Reihe nach auf
  // die Plätze gesetzt — so lässt sich eine Sitzordnung auf eine andere Klasse
  // (oder ein anderes Fach) übertragen.
  // Auto-Zoom: alle Elemente einpassen, mit ~30 % Rand ringsum.
  const fitView = () => {
    if (!scrollRef.current) return;
    if (!seats.length) { setZoom(1); return; }
    const items = [...seats.map((s) => ({ x: s.x, y: s.y, w: SEAT_W, h: SEAT_H })), { x: tafel.x, y: tafel.y, w: TAFEL_W, h: TAFEL_H }];
    const minX = Math.min(...items.map((i) => i.x)), minY = Math.min(...items.map((i) => i.y));
    const maxX = Math.max(...items.map((i) => i.x + i.w)), maxY = Math.max(...items.map((i) => i.y + i.h));
    // Ein fester Rand in PIXELN statt 30 % Zuschlag: der Zuschlag wuchs mit
    // dem Plan mit — bei einem grossen Raum stand der Inhalt dadurch winzig in
    // der Mitte, „zu weit draussen". 24 px Luft ringsum reichen, damit nichts
    // an der Kante klebt.
    const RAND = 24;
    const cw = Math.max(1, maxX - minX), ch = Math.max(1, maxY - minY);
    const vw = scrollRef.current.clientWidth, vh = scrollRef.current.clientHeight;
    const z = Math.min(2, Math.max(0.3, Math.min((vw - 2 * RAND) / cw, (vh - 2 * RAND) / ch)));
    setZoom(z);
    requestAnimationFrame(() => {
      if (!scrollRef.current) return;
      scrollRef.current.scrollLeft = (minX + maxX) / 2 * z - vw / 2;
      scrollRef.current.scrollTop = (minY + maxY) / 2 * z - vh / 2;
    });
  };

  const doExport = () => {
    const data = { type: "nuvora_sitzplan", slots: seats.map((s) => ({ x: s.x, y: s.y, rot: s.rot || 0 })), tafel };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data)], { type: "application/json" }));
    a.download = dateiname(`Sitzplan_${cls?.name || "klasse"}.json`); a.click(); URL.revokeObjectURL(a.href);
  };
  const doImport = async (file) => {
    try {
      const data = JSON.parse(await file.text());
      if (data.type !== "nuvora_sitzplan" || !Array.isArray(data.slots)) { setMsg(t("sitzplan.importError")); return; }
      snapshot();
      const next = students.slice(0, data.slots.length).map((st, i) => ({ sid: st.id, x: data.slots[i].x, y: data.slots[i].y, rot: data.slots[i].rot || 0 }));
      const tf = data.tafel && typeof data.tafel.x === "number" ? { x: data.tafel.x, y: data.tafel.y, rot: data.tafel.rot || 0 } : tafel;
      setTafel(tf);          // lokal übernehmen (nicht nur an den Server senden)
      persist(next, tf);
      setMsg(t("sitzplan.imported")); setTimeout(() => setMsg(""), 2500);
    } catch { setMsg(t("sitzplan.importError")); }
  };

  // Ebene verschieben: leere Fläche greifen und die ganze Ansicht schieben
  // (pant den Scroll-Container). Nur wenn direkt auf die Fläche geklickt wird.
  const scrollRef = useRef(null);
  const panRef = useRef(null);
  const onCanvasDown = (e) => {
    if (e.target !== canvasRef.current) return;
    panRef.current = { x: e.clientX, y: e.clientY, l: scrollRef.current.scrollLeft, t: scrollRef.current.scrollTop };
    window.addEventListener("pointermove", onPanMove);
    window.addEventListener("pointerup", onPanUp);
    window.addEventListener("pointercancel", onPanUp);
  };
  const onPanMove = (e) => {
    const p = panRef.current; if (!p) return;
    scrollRef.current.scrollLeft = p.l - (e.clientX - p.x);
    scrollRef.current.scrollTop = p.t - (e.clientY - p.y);
  };
  const onPanUp = () => {
    window.removeEventListener("pointermove", onPanMove);
    window.removeEventListener("pointerup", onPanUp);
    window.removeEventListener("pointercancel", onPanUp);
    panRef.current = null;
  };

  // Beim Oeffnen (und Kurswechsel) einpassen, sobald der geladene Stand in der
  // Arbeitskopie steht — nicht beim Bearbeiten, sonst huepft die Ansicht.
  useEffect(() => {
    if (fitOffen.current && !frisch.current) { fitOffen.current = false; fitView(); }
  }, [seats, tafel]);

  // Zwei Finger zoomen — und das Trackpad zieht mit.
  //
  // Auf dem Tablet ist die Zangengeste die naheliegende: wer den Raum groesser
  // sehen will, zieht ihn auseinander und sucht nicht die Lupe in der Leiste.
  // Ohne eigenen Handgriff zoomte stattdessen die ganze SEITE, und danach lag
  // der Sitzplan halb ausserhalb des Fensters. Zwei Regeln: der Punkt zwischen
  // den Fingern bleibt stehen (sonst springt der Raum beim Aufziehen weg), und
  // gerechnet wird auf der unskalierten Flaeche — der Zoom ist nur ein
  // `transform`, die Positionen bleiben, wie sie gespeichert sind.
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    let start = null;
    const abstand = (a, b) => Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
    const mitte = (a, b) => ({ x: (a.clientX + b.clientX) / 2, y: (a.clientY + b.clientY) / 2 });
    // Der Punkt der Flaeche (ohne Zoom), der gerade unter dem Finger liegt.
    const punkt = (mx, my, z) => {
      const r = el.getBoundingClientRect();
      return { px: (el.scrollLeft + mx - r.left) / z, py: (el.scrollTop + my - r.top) / z };
    };
    const setzen = (z, mx, my, p) => {
      const neu = Math.max(0.5, Math.min(2, z));
      const r = el.getBoundingClientRect();
      setZoom(Math.round(neu * 100) / 100);
      el.scrollLeft = p.px * neu - (mx - r.left);
      el.scrollTop = p.py * neu - (my - r.top);
    };
    const onStart = (e) => {
      if (e.touches.length !== 2) return;
      const m = mitte(e.touches[0], e.touches[1]);
      start = { d: abstand(e.touches[0], e.touches[1]), z: zoomRef.current, ...punkt(m.x, m.y, zoomRef.current) };
    };
    const onMove = (e) => {
      if (!start || e.touches.length !== 2) return;
      e.preventDefault();   // sonst zoomt der Browser die ganze Seite
      const m = mitte(e.touches[0], e.touches[1]);
      setzen(start.z * (abstand(e.touches[0], e.touches[1]) / start.d), m.x, m.y, start);
    };
    const onEnde = (e) => { if (!e.touches || e.touches.length < 2) start = null; };
    // Die Zangengeste auf dem Trackpad kommt als Rad-Ereignis MIT Strg an —
    // dieselbe Geste, derselbe Handgriff.
    const onWheel = (e) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      const z = zoomRef.current;
      setzen(z * Math.exp(-e.deltaY / 200), e.clientX, e.clientY, punkt(e.clientX, e.clientY, z));
    };
    el.addEventListener("touchstart", onStart, { passive: false });
    el.addEventListener("touchmove", onMove, { passive: false });
    el.addEventListener("touchend", onEnde);
    el.addEventListener("touchcancel", onEnde);
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => {
      el.removeEventListener("touchstart", onStart);
      el.removeEventListener("touchmove", onMove);
      el.removeEventListener("touchend", onEnde);
      el.removeEventListener("touchcancel", onEnde);
      el.removeEventListener("wheel", onWheel);
    };
  }, []);

  return (
    <div style={{ maxWidth: "none" }}>
      <Werkzeugleiste
        links={<>
          <KursKlasseSelect value={classId} kursValue={kursId} onChange={(id, kid) => wechseln(() => { setClassId(id); setKursId(kid); })} onKurs={setKursId} />
          {/* Die Planwahl erscheint erst ab dem zweiten Plan — bei einem waere sie ein Feld ohne Wahl. */}
          {plaene.length > 1 && (
            <select value={planId ?? ""} onChange={(ev) => { const v = Number(ev.target.value); wechseln(() => setPlanId(v)); }}
              aria-label={t("sitzplan.planWahl")} style={{ ...selectStyle, width: "auto", minWidth: 0 }}>
              {plaene.map((pl, i) => <option key={pl.id} value={pl.id}>{planName(pl, i)}</option>)}
            </select>
          )}
        </>}
        ansicht={(
          <ViewMenu title={t("sitzplan.view")} items={[
            { key: "fotos", label: t("sitzplan.photoToggle"), hint: t("sitzplan.photoHint"), value: fotosOn, onChange: (v) => { setFotosOn(v); saveView({ fotos: v }); } },
            ...(segelTeil ? [{ key: "segel", label: t("sitzplan.segelToggle"), hint: t("sitzplan.segelHint"), value: segelOn, onChange: (v) => { setSegelOn(v); saveView({ segel: v }); } }] : []),
            { key: "hervor", art: "wahl", label: t("sitzplan.hervorLabel"), hint: t(hervor === "foerder" ? "sitzplan.hervorHintFoerder" : "sitzplan.hervorHint"),
              value: hervor, onChange: (v) => { setHervor(v); saveView({ hervor: v }); },
              optionen: [
                { wert: "", label: t("sitzplan.hervorAus") },
                { wert: "mark", label: t("sitzplan.hervorMark") },
                { wert: "niveau", label: t("sitzplan.hervorNiveau") },
                { wert: "foerder", label: t("sitzplan.hervorFoerder") },
              ] },
            // Der Schwerpunkt steht nur zur Wahl, wenn danach gefaerbt wird —
            // sonst ist es ein Auswahlfeld ohne Wirkung.
            ...(hervor === "foerder" ? [{
              key: "foerderArt", art: "wahl", label: t("sitzplan.hervorFoerderArt"),
              value: foerderArt, onChange: (v) => { setFoerderArt(v); saveView({ foerderArt: v }); },
              optionen: [{ wert: "", label: t("sitzplan.hervorFoerderAlle") }, ...vorhandeneFoerder.map((f) => ({ wert: f, label: f }))],
            }] : []),
          ]} />
        )}
        mehr={[
          { key: "planNeu", label: t("sitzplan.planNeu"), icon: ICONS.plus, onClick: () => planNeu(false) },
          planId != null && { key: "planKopie", label: t("sitzplan.planKopie"), icon: ICONS.duplicate, onClick: () => planNeu(true) },
          planId != null && { key: "planName", label: t("sitzplan.planUmbenennen"), icon: ICONS.edit, onClick: planUmbenennen },
          plaene.length > 1 && { key: "planWeg", label: t("sitzplan.planLoeschen"), icon: ICONS.trash, gefahr: true, onClick: planWeg },
          { key: "export", label: t("sitzplan.export"), icon: ICONS.export, onClick: doExport },
          { key: "import", label: t("sitzplan.import"), icon: ICONS.import, onClick: () => dateiWaehlen(doImport) },
          Object.keys(marken).length > 0 && { key: "markLeeren", label: t("sitzplan.markClear"), icon: ICONS.close || ICONS.trash, onClick: markenLeeren },
          { key: "leeren", label: t("sitzplan.clear"), icon: ICONS.trash, gefahr: true, onClick: leeren },
        ]}>
        {/* Sichtbar bleibt, was man im Unterricht wirklich braucht: einen Platz
            dazulegen und das letzte Verschieben zuruecknehmen. Alles Uebrige
            steht im Menue — vorher lag der Papierkorb direkt neben dem Plus. */}
        <button onClick={addEmpty} style={toolbarBtn} title={t("sitzplan.addEmpty")}>
          <Icon d={ICONS.plus} size={15} /> {t("sitzplan.emptySeat")}
        </button>
        {undoLen > 0 && <button onClick={undo} className="icon-btn" style={toolbarIconBtn} title={t("sitzplan.undo")} aria-label={t("sitzplan.undo")}><Icon d={ICONS.undo || ICONS.restore} size={18} /></button>}
        {redoLen > 0 && <button onClick={redo} className="icon-btn" style={toolbarIconBtn} title={t("sitzplan.redo")} aria-label={t("sitzplan.redo")}><span style={{ display: "inline-flex", transform: "scaleX(-1)" }}><Icon d={ICONS.undo || ICONS.restore} size={18} /></span></button>}
      </Werkzeugleiste>
      {segelTeil && segelOn && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", margin: "8px 0 12px", fontSize: 13, color: "var(--text3)" }}>
          <span>{t("sitzplan.segelLegend")}:</span>
          {SEGEL.map((x) => (
            <span key={x.key} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              {/* Radius = halbe Kante: reine Grafik (Punkt in der Legende). */}
              <span style={{ width: 16, height: 16, borderRadius: 8, background: x.color, color: C.aufAkzent, fontSize: 11, fontWeight: 700, display: "inline-flex", alignItems: "center", justifyContent: "center" }}>{x.ab}</span>
              {x.label}
            </span>
          ))}
        </div>
      )}
      {hervor && (
        <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", margin: "8px 0 12px", fontSize: 13, color: "var(--text3)" }}>
          <span>{t("sitzplan.hervorLegend")}:</span>
          {legende.length === 0 && <span>{t(hervor === "mark" ? "sitzplan.markNone" : "sitzplan.hervorNichts")}</span>}
          {legende.map((l) => (
            <span key={l.text} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
              {/* Radius = halbe Kante: reine Grafik (Punkt in der Legende). */}
              <span style={{ width: 16, height: 16, borderRadius: 8, background: l.farbe }} />
              {l.text}
            </span>
          ))}
        </div>
      )}
      {msg && <p style={{ fontSize: 13, color: C.success, marginBottom: 12 }}>{msg}</p>}
      {aktiv("foerderplan") && kursId != null && <FoerderErinnerung kursId={kursId} />}

      {students.length === 0 ? (
        <Empty title={t("sitzplan.noStudents")} hint={t("sitzplan.noStudentsHint")} />
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
            <Segment style={{ height: ZOOM_H }}>
              <button onClick={() => setZoom((z) => Math.max(0.5, Math.round((z - 0.1) * 10) / 10))} style={zoomBtnStyle} title={t("sitzplan.zoomOut")} aria-label={t("sitzplan.zoomOut")}><Icon d={ICONS.minus} size={15} /></button>
              <span style={{ ...zoomBtnStyle, cursor: "default", minWidth: 46 }}>{Math.round(zoom * 100)}%</span>
              <button onClick={() => setZoom((z) => Math.min(2, Math.round((z + 0.1) * 10) / 10))} style={zoomBtnStyle} title={t("sitzplan.zoomIn")} aria-label={t("sitzplan.zoomIn")}><Icon d={ICONS.plus} size={15} /></button>
              {zoom !== 1 && <button onClick={() => setZoom(1)} style={zoomBtnStyle}>{t("sitzplan.zoomReset")}</button>}
              <button onClick={fitView} style={zoomBtnStyle} title={t("sitzplan.fitHint")} aria-label={t("sitzplan.fit")}><Icon d={ICONS.fit} size={15} /></button>
            </Segment>
          </div>
          <div ref={scrollRef} style={{ height: 520, overflow: "auto", border: "1px solid var(--border)", borderRadius: cardStyle.borderRadius, background: "var(--card)", marginBottom: 16 }}>
          <div ref={canvasRef} onPointerDown={onCanvasDown} onDragOver={(e) => e.preventDefault()} onDrop={onCanvasDrop}
            style={{ position: "relative",
              // Die Flaeche waechst mit dem, was darauf steht — sonst endet der
              // Raum am Rand des Fensters, und ein Tisch weiter rechts liesse
              // sich gar nicht erst ablegen.
              height: Math.max(760, ...seats.map((s) => s.y + versatzY + SEAT_H + 60), (tafel?.y ?? 0) + versatzY + TAFEL_H + 60),
              width: Math.max(720, ...seats.map((s) => s.x + versatzX + SEAT_W + 60), (tafel?.x ?? 0) + versatzX + TAFEL_W + 60),
              minWidth: "calc(100% - 40px)", margin: "0 20px", transform: `scale(${zoom})`, transformOrigin: "0 0",
              cursor: "grab",
              backgroundImage: "radial-gradient(var(--border) 1px, transparent 1px)", backgroundSize: "24px 24px" }}>
            {/* Bewegliche Tafel */}
            <div onPointerDown={onTafelDown}
              style={{ position: "absolute", left: tafel.x + versatzX, top: tafel.y + versatzY, width: TAFEL_W, height: TAFEL_H,
                transform: `rotate(${tafel.rot || 0}deg)`, transformOrigin: "center",
                display: "flex", alignItems: "center", justifyContent: "center", textAlign: "center",
                fontSize: 12, letterSpacing: "0.1em", color: "var(--text2)", textTransform: "uppercase", fontWeight: 700,
                border: "2px solid var(--text3)", borderRadius: CONTROL_R, background: "var(--bg2)",
                cursor: "grab", userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none", touchAction: "none", boxShadow: SHADOW.ruhig }}
              title={t("sitzplan.board")}>{t("sitzplan.board")}
              {/* Die Griffe und Punkte an den Ecken sind reine Grafik: der
                  Radius ist immer die halbe Kante (runder Griff, runder Punkt)
                  — deshalb hier Zahlen statt CONTROL_R. */}
              {(
                <span onPointerDown={onTafelRotDown} title={t("sitzplan.rotate")}
                  style={{ position: "absolute", right: -9, top: -9, width: 18, height: 18, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center",
                    background: "var(--card)", border: "1px solid var(--border2)", color: "var(--text2)", fontSize: 12, lineHeight: 1, cursor: "grab", touchAction: "none", boxShadow: SHADOW.ruhig }}><Icon d={ICONS.rotate} size={11} /></span>
              )}
            </div>
            {seats.map((seat) => {
              const s = byId(seat.sid);
              if (!seat.empty && !s) return null;   // verwaister Platz (Schüler gelöscht) bleibt versteckt
              const hfs = seat.empty ? [] : farbenFuer(s);
              const hf = hfs[0] || null;
              const anw = seat.empty ? null : anwFuer(s);
              const anwKey = anw ? anwesenheit[String(s.id)]?.status : "";
              const mitFoto = !seat.empty && fotosOn && !!s?.has_photo;
              return (
                <div key={seat.sid} draggable={false}
                  onPointerDown={(e) => onSeatDown(e, seat)}
                  onDragStart={(e) => e.preventDefault()}
                  style={{ position: "absolute", left: seat.x + versatzX, top: seat.y + versatzY, width: SEAT_W, height: SEAT_H,
                    transform: `rotate(${seat.rot || 0}deg)`, transformOrigin: "center",
                    // Zwei Zeilen: oben Bild und Knoepfe nebeneinander, darunter
                    // der Name ueber die GANZE Breite. Vorher stand der Name
                    // neben dem Bild und teilte sich 108 px mit ihm — aus
                    // „Elias S." wurde „Eli…", und die Knoepfe an den Ecken
                    // wurden vom Bild aus dem Kasten geschoben.
                    display: "flex", flexDirection: "column", overflow: "hidden",
                    borderRadius: CONTROL_R,
                    border: `1px solid ${hf || "var(--border2)"}`,
                    background: hf ? `${hf}33` : "var(--bg)", color: "var(--text)", fontSize: 13, fontWeight: 600,
                    // Wer nicht da ist, tritt zurueck — aber bleibt lesbar:
                    // der Platz gehoert ihm weiter, und morgen sitzt er da.
                    opacity: anwKey === "fehlt" ? 0.45 : 1,
                    cursor: hervor === "mark" && !seat.empty ? "pointer" : "grab",
                    boxShadow: SHADOW.ruhig, userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none", touchAction: "none" }}>
                  {hf && (
                    // Markierung UEBER dem Inhalt: ein 1-px-Rahmen und ein 5-px-Streifen neben dem Foto gingen
                    // beim normalen Hinsehen unter (das Foto ist die groesste Flaeche des Platzes und deckte die
                    // Toenung zu). Jetzt ein kraeftiger Rahmen rundum plus ein Balken ueber die ganze Hoehe —
                    // mehrere Schwerpunkte: ein Streifen je Farbe, uebereinander.
                    <span aria-hidden style={{ position: "absolute", inset: 0, zIndex: 2, pointerEvents: "none",
                      border: `3px solid ${hf}`, borderRadius: CONTROL_R, display: "flex" }}>
                      <span style={{ width: 8, display: "flex", flexDirection: "column" }}>
                        {hfs.map((c) => <span key={c} style={{ flex: 1, background: c }} />)}
                      </span>
                    </span>
                  )}
                  <div style={{ display: "flex", alignItems: "stretch", height: BILD, flexShrink: 0 }}>
                    {mitFoto && (
                      // `pointerEvents: none`: sonst faengt das Bild den Zug ab
                      // und der Browser startet sein eigenes Bild-Ziehen — der
                      // Platz blieb stehen, das Foto hing am Zeiger. Gezogen
                      // wird der Platz, nicht sein Inhalt.
                      <Portrait student={s} size={BILD} form="eckig"
                        style={{ flexShrink: 0, borderRadius: 0, border: "none",
                          pointerEvents: "none", userSelect: "none" }} />
                    )}
                    {/* Die Knoepfe sitzen NEBEN dem Bild in einer Reihe, nicht
                        mehr an den Ecken: mit einem randlosen Bild lagen sie
                        halb ausserhalb des Platzes. */}
                    {/* Rechts Platz fuer den Dreh-Griff (oben rechts, 18 px):
                        ohne ihn lag der SEGEL-/Anwesenheits-Punkt darunter und
                        war halb verdeckt. */}
                    <div style={{ flex: 1, minWidth: 0, display: "flex", alignItems: "center", justifyContent: "flex-end",
                      gap: 3, padding: "3px 24px 3px 4px" }}>
                      {!seat.empty && segelTeil && segelOn && (() => {
                        const st = SEGEL.find((x) => x.key === segel[String(seat.sid)]);
                        return (
                          // Sichtbar 18 px, getroffen 32: das Polster vergroessert
                          // die Flaeche, der negative Rand nimmt es optisch zurueck.
                          <button onPointerDown={(e) => e.stopPropagation()} onClick={() => cycleStage(seat.sid)}
                            title={st ? `SEGEL: ${st.label}` : t("sitzplan.segelSet")}
                            aria-label={st ? `SEGEL: ${st.label}` : t("sitzplan.segelSet")}
                            style={{ flexShrink: 0, padding: 7, margin: -7, border: "none", background: "transparent", cursor: "pointer", display: "flex" }}>
                            <span style={{ width: 18, height: 18, borderRadius: 9, fontSize: 11, fontWeight: 700, lineHeight: 1,
                              display: "flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box",
                              background: st ? st.color : "var(--card)", color: st ? C.aufAkzent : "var(--text3)",
                              border: st ? "none" : "1px dashed var(--border2)" }}>
                              {st ? st.ab : "+"}
                            </span>
                          </button>
                        );
                      })()}
                      {/* Geloescht wird durch Ziehen auf den Muelleimer, der
                          waehrend des Zugs unten erscheint — ein × an jedem
                          Platz war der vierte Knopf auf 108 px Breite und lag
                          neben dem Drehgriff. */}
                      {anw && (
                        <span title={t(`sitzplan.anw.${anwKey}`)}
                          style={{ width: 18, height: 18, flexShrink: 0, borderRadius: 9, display: "flex", alignItems: "center", justifyContent: "center",
                            background: anw.farbe, color: C.aufAkzent, fontSize: 11, fontWeight: 700, lineHeight: 1 }}>
                          {anw.ab}
                        </span>
                      )}
                    </div>
                  </div>
                  {/* Der Name ueber die ganze Breite — er ist die Angabe, auf
                      die es ankommt, und bekommt deshalb die breiteste Zeile.
                      Eine Zeile, zu lange Namen enden mit „…"; der volle Name
                      steht im Tooltip. */}
                  {/* Dreh-Griff wieder an der Ecke oben rechts: dort sucht ihn
                      die Hand, und in der Knopfreihe stand er neben dem
                      Loeschen — zwei Handgriffe mit sehr verschiedenen Folgen
                      duerfen nicht nebeneinander liegen. Innen statt ueber der
                      Kante, weil der Kasten seit dem randlosen Bild
                      abschneidet. */}
                  {/* Griffflaeche 24 x 32 (die Breite ist der freigehaltene
                      Rand der Knopfreihe), sichtbar bleibt der 18-px-Kreis. */}
                  <span onPointerDown={(e) => onRotDown(e, seat)} title={t("sitzplan.rotate")}
                    style={{ position: "absolute", right: 0, top: 0, width: 24, height: 32, padding: 2, boxSizing: "border-box",
                      display: "flex", alignItems: "flex-start", justifyContent: "flex-end",
                      cursor: "grab", touchAction: "none" }}>
                    <span style={{ width: 18, height: 18, borderRadius: 9, boxSizing: "border-box",
                      display: "flex", alignItems: "center", justifyContent: "center",
                      background: "var(--card)", border: "1px solid var(--border2)", color: "var(--text2)" }}>
                      <Icon d={ICONS.rotate} size={11} />
                    </span>
                  </span>
                  <span title={seat.empty ? t("sitzplan.emptySeat") : kurz.name(s.name)}
                    style={{ height: NAME_H, display: "block", textAlign: "left",
                      padding: "0 6px", lineHeight: `${NAME_H}px`, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis",
                      // Linksbuendig: abgeschnitten wird hoechstens das Ende — der Nachname, nie der Vorname.
                      // (Zentriert schnitt ein langer Name an beiden Seiten ab.)
                      color: seat.empty ? "var(--text3)" : undefined }}>
                    {seat.empty ? t("sitzplan.emptySeat") : kurz.name(s.name)}
                  </span>
                </div>
              );
            })}
          </div>
          </div>

          {/* Sitzen alle, braucht es den Pool nicht: eine leere Flaeche mit der
              Ueberschrift „Noch nicht platziert (0)" ist nur Platz. Sobald
              jemand herausfaellt (neues Kind, Platz entfernt), ist er wieder da. */}
          {/* Waehrend ein Platz gezogen wird, IST der Pool der Loeschbereich: zurueck zu den Nicht-Platzierten heisst
              „vom Plan nehmen". Ein eigener schwebender Muelleimer lag mitten im Bild, deckte sich mit der
              Speicherleiste und war ein zweiter Ort fuer dieselbe Sache. */}
          {(pool.length > 0 || ziehtPlatz) && (
          <div ref={muellRef} style={{ ...panelStyle, padding: 12, minHeight: 56,
            border: ziehtPlatz ? `2px ${ueberMuell ? "solid" : "dashed"} ${C.danger}` : "1px dashed var(--border2)",
            background: ziehtPlatz && ueberMuell ? C.danger + "22" : "var(--bg2)" }}>
            <div style={{ ...sectionLabel, marginBottom: 8, display: "flex", alignItems: "center", gap: 8 }}>
              {ziehtPlatz
                ? <><Icon d={ICONS.trash} size={14} color={C.danger} /><span style={{ color: C.danger }}>{t("sitzplan.poolEntfernen")}</span></>
                : <>{t("sitzplan.pool")} ({pool.length})</>}
            </div>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              {pool.map((s) => (
                <div key={s.id} draggable onDragStart={(e) => e.dataTransfer.setData("text/plain", String(s.id))}
                  style={{ ...chipStyle, padding: "8px 12px", border: "1px solid var(--border2)", background: "var(--card)", color: "var(--text)", fontSize: 13, cursor: "grab", display: "inline-flex", alignItems: "center", gap: 8 }}>
                  {fotosOn && <Portrait student={s} size={22} />}
                  {kurz.name(s.name)}
                </div>
              ))}
            </div>
          </div>
          )}
        </>
      )}
      <SpeicherBalken entwurf={e} />
    </div>
  );
}

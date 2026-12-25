// Modul Noten: Notenbuch, zweistufig.
//
// ABSCHNITTE (Klassenarbeiten, Sonstige Mitarbeit) tragen das Gewicht; darunter
// liegen SPALTEN (einzelne Arbeiten). Der Gesamtschnitt wird über die Abschnitte
// gewichtet. Ohne Gewichte fällt es auf den ungewichteten Mittelwert zurück —
// so steht nie „kein Schnitt“.
//
// Klick auf einen Namen öffnet alle Infos zur Person. Beobachtungen zählen nie
// in den Schnitt — „Anstrengungsbereitschaft“ ist kein Messwert.
import { dateiname } from "../core/dateiname.js";
import { vergessenZahl } from "../core/vergessen.js";
import { memo, useState, useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { askConfirm, showAlert } from "../core/dialog.jsx";
import { undoDelete } from "../core/undo.jsx";
import { Link } from "react-router-dom";
import { COLORS as C, CONTROL_R, DialogKopf, linkBtn, toolbarBtn, Empty, FOKUS_TON, FOKUS_TON_DECKEND, ICONS, Icon, Modal as UiModal, Popover, SHADOW, Segment, Skeleton, StatCard, Tabs, Toggle, btnPrimary, btnSecondary, cardStyle, pageForm, chipStyle, dateiWaehlen, iconBtn, inputStyle, klebtLinks, klebtLinksOben, nichtZiehen, segmentBtn, panelStyle, popoverPanel, selectStyle, td as tdBasis, thKlebend as thBasis, toolbarBtnPrimary, toolbarIconBtn, toolbarInput } from "../components/Icons.jsx";
import { themenFuerKurs, themenIndex, useThemen } from "../core/topics.js";
import { useKurs } from "../core/kurs.js";
import KursKlasseSelect from "../components/KursKlasseSelect.jsx";
import Werkzeugleiste from "../components/Werkzeugleiste.jsx";
import ViewMenu from "../components/ViewMenu.jsx";
import SuchSelect from "../components/SuchSelect.jsx";
import Verteilung from "../components/Verteilung.jsx";
import { DialogFuss, nurGeaendertIn, useAutoSpeichern, useEntwurf } from "../components/Speichern.jsx";
import SpeicherBalken from "../components/SpeicherBalken.jsx";
import { useAktiv, useZielFilter } from "../core/modules.js";
import { datumKurz, wertLabel } from "../core/grades.js";
import { useLanguage } from "../i18n/index.jsx";
import { useKlasseMerken, useKlassenListe, useUrlClass } from "../core/klassenwahl.js";
import { useEinfuegen } from "../core/ziehsortieren.js";
import { alsJson, hol } from "../core/melden.js";
import { parseYmd, ymd } from "../core/datum.js";
import { median as medianVon, mittel, streuung } from "../core/statistik.js";
import { kurzName, kurzNameAn, useKurzName, useSortierung, anzeigeName } from "../core/namen.js";
import { notenTrend, spaltenDatum, spaltenNachZeit, strichLuecken } from "../core/notentrend.js";
import { teilen } from "../core/teilen.js";
import { sortiereKinder } from "../core/namen.js";
import { kommaRund, rund } from "../core/zahl.js";

const API = "/api/noten";

// Abschnittstitel bleibt im SICHTBAREN Teil seines Abschnitts mittig.
//
// Ein breiter Abschnitt ist beim Scrollen nur zum Teil zu sehen; sein Titel war
// in der ganzen (auch verdeckten) Breite zentriert und rutschte damit aus dem
// Bild — man scrollt durch Spalten und weiss nicht mehr, wo man ist. Reines CSS
// reicht nicht (sticky kennt keine Mitte), also wird die Verschiebung gerechnet:
// Mitte des sichtbaren Ausschnitts minus Mitte der Zelle, begrenzt auf die Zelle.
function StickyMitte({ children, style }) {
  // Der Titel bleibt im sichtbaren Teil seines Abschnitts.
  //
  // Reines CSS, bewusst ohne JS: die erste Fassung rechnete die Verschiebung
  // bei jedem Scroll-Ereignis und schob den Kopf per transform — ein Ziel, das
  // sich unter dem Mauszeiger wegbewegt (und im Browser-Test in einen Timeout
  // lief). `position: sticky` mit left UND right klebt den Inhalt am jeweils
  // sichtbaren Rand der Zelle fest; solange die ganze Zelle zu sehen ist, steht
  // er dank `margin: 0 auto` mittig. `width: max-content` ist noetig, sonst ist
  // das Element so breit wie die Zelle und sticky hat nichts zu tun.
  //
  // `--spalte1` ist die Breite der klebenden Namensspalte: sie liegt UEBER dem
  // Kopf, und ohne diesen Abstand rutscht der Abschnittstitel darunter — dann
  // stand da nur noch „5 % …" ohne Namen.
  return (
    <div style={{ ...style, position: "sticky", left: "calc(var(--spalte1, 0px) + 8px)", right: 8,
      width: "max-content", margin: "0 auto" }}>
      {children}
    </div>
  );
}

// Zeile im Export-Dropdown (Icon + Text, linksbündig).

function parseNote(text) {
  const n = parseFloat(String(text).replace(",", "."));
  if (Number.isNaN(n) || n < 1 || n > 6) return null;
  return rund(n, 2);
}
// Deutsche Schreibweise aus core/zahl.js — dieselbe Regel wie in der
// Klassenarbeit und im Boxplot, wo sie je eigen nachgebaut war.
// Nachkommastellen der Noten (Schnitte, Endnoten): 1 oder 2. Gewaehlt wird in der
// Ansicht des Notenbuchs; hier steht der Stand, den die Seite beim Zeichnen setzt
// — `de` wird in vielen Teilkomponenten gerufen, die ihn nicht durchgereicht bekaemen.
let STELLEN = 2;
const de = (n) => kommaRund(n, STELLEN);
// Notenanzeige der BERECHNETEN Noten (Bereichs-, End-, Gesamtnote): „2,46" oder
// „2− (2,46)". Schalter in der Leiste — wer die Noten zeigt, muss sonst das
// Komma erklaeren. Eingabefelder bleiben bei der Zahl (`de`).
let NOTENFORM = "wert";
const deAnz = (n) => (n == null ? "" : NOTENFORM === "tendenz" ? wertLabel(n) : de(n));   // Tendenz: nur 2−, ohne Kommazahl

export default function Noten() {
  const { t } = useLanguage();
  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState(null);
  const [kursId, setKursId] = useState(null); // Noten hängen am Kurs (Fach)
  // Aus dem Kurs verlinkt (?class=&kurs=): dann diesen Inhalt zeigen.
  useUrlClass(setClassId, setKursId);
  const kp = kursId != null ? `&kurs_id=${kursId}` : "";
  const [students, setStudents] = useState([]);
  const [sections, setSections] = useState([]);
  const [loading, setLoading] = useState(true);
  const loadedOnce = useRef(false); // Skeleton nur beim allerersten Laden, nicht bei Reloads
  const [entries, setEntries] = useState([]);
  const kurz = useKurzName();
  const [suche, setSuche] = useState("");          // Kinder in der Tabelle suchen
  const [statOffen, setStatOffen] = useState(false); // Statistik (Endnoten) ueber der Tabelle
  const [susModus, setSusModus] = useState(false);  // alle Noten verbergen (SuS schauen mit)
  const [summary, setSummary] = useState([]);
  const [error, setError] = useState("");
  const [zelle, setZelle] = useState(null);
  // Wo wird gerade eingetragen? Zeile (Kind) und Spalte der offenen Zelle
  // werden hervorgehoben — dieselbe Hilfe wie bei den Punkten der
  // Klassenarbeit. `zelle` ist „Kind:Spalte" bzw. „sec:Kind:Abschnitt".
  const [fokusKind, fokusSpalte] = (() => {
    if (!zelle) return [null, null];
    const p = String(zelle).split(":");
    return p[0] === "sec" ? [p[1], null] : [p[0], p[1]];
  })();
  const [neuAbschnitt, setNeuAbschnitt] = useState(false);
  const [neuSpalteIn, setNeuSpalteIn] = useState(null);
  const [renameCol, setRenameCol] = useState(null);
  const [statsCol, setStatsCol] = useState(null); // Spalte für die zentrale Auswertung
  const [beobFuer, setBeobFuer] = useState(null);
  const [infoFuer, setInfoFuer] = useState(null);
  const [term, setTerm] = useState("1");
  const aktiv = useAktiv();
  const cdAktiv = aktiv("code-detektiv");
  // Auch die Herkunfts-Links sind Bruecken (Regel 3): ohne das Zielmodul fuehrt
  // der Weg ins ModuleGate — der Verweis darf dann gar nicht erst dastehen.
  const cvAktiv = aktiv("cardvote");
  const kartenAktiv = aktiv("karten");
  // Für den Themenvorschlag aus dem Stundenplan (Regel 3: ohne Kalender gibt es
  // keine Stunde, aus der man ihn lesen könnte).
  const kalenderAktiv = aktiv("kalender");
  // Wer an dem Tag gefehlt hat, wird in seiner Spalte markiert — eine 5 an einem Tag, an dem das Kind gar nicht da war, ist eine
  // Frage, keine Note. Nur mit dem Modul Orga (Regel 3): ohne es bleibt die
  // Tabelle wie bisher, kein 403.
  const orgaAktiv = aktiv("orga");
  const [fehlzeiten, setFehlzeiten] = useState({});   // { "YYYY-MM-DD": { student_id: status } }
  const [cdDialog, setCdDialog] = useState(false);
  // Kern-Themen aus core/topics.js — dieselbe Zeile stand auf sechs Seiten.
  const topics = useThemen();
  // Wie mehrere Einzelnoten zusammengefasst werden: Mittel oder Median. Merkt
  // sich die Wahl pro Browser. Die Abschnitts-Gewichtung bleibt unberuehrt.
  const [agg, setAgg] = useState(() => { try { return localStorage.getItem("noten_agg") === "median" ? "median" : "mean"; } catch { return "mean"; } });
  const [yearData, setYearData] = useState({ sections: [], rows: [] });
  const [dividers, setDividers] = useState([]); // Quartalsstriche im Verlauf: Daten ("JJJJ-MM-TT")
  // Quartal eingeklappt? Eine Ansicht, kein Inhalt — im Browser gemerkt.
  const [qEin, setQEin] = useState(() => { try { return localStorage.getItem("noten_quartal_zu") === "1"; } catch { return false; } });
  const setQEinPersist = (v) => { setQEin(v); try { localStorage.setItem("noten_quartal_zu", v ? "1" : "0"); } catch { /* egal */ } };
  // Beim Oeffnen sind IMMER alle Spalten ausgeklappt (Wunsch des Nutzers): zugeklappt gilt nur
  // fuer diese Sitzung und wird nicht gemerkt — sonst fehlen beim naechsten Mal Noten, ohne dass
  // man sich erinnert, sie eingeklappt zu haben.
  const [collapsed, setCollapsed] = useState(() => new Set());
  const toggleCollapse = (secId) => setCollapsed((prev) => {
    const n = new Set(prev);
    n.has(secId) ? n.delete(secId) : n.add(secId);
    return n;
  });
  const [menuSec, setMenuSec] = useState(null);   // Abschnitt mit offenem Menue
  // Der Kopf hat ZWEI Zeilen (Abschnitte, dann Spalten). Beide kleben; die
  // zweite braucht die Hoehe der ersten als Abstand, sonst liegen sie
  // uebereinander. Gemessen statt geraten: die erste Zeile ist je nach Inhalt
  // unterschiedlich hoch.
  const { rahmenRef, kopf1Ref, th2 } = useKlebenderKopf(`${sections.length}:${summary.length}:${loading}:${term}:${collapsed.size}:${kurz.an}`);
  // Abschnitte und Spalten ziehen beide „links/rechts neben den Nachbarn" — das
  // ist dieselbe Bauform wie bei Themen, Kartenstapeln und Karten und steht seit
  // dem Zusammenfuehren nur noch in core/ziehsortieren.js. Die Spalten laufen
  // mit `nurGleicheGruppe`: eine Spalte bleibt in ihrem Abschnitt.
  const ziehSec = useEinfuegen({ waagerecht: true });
  const ziehCol = useEinfuegen({ waagerecht: true, nurGleicheGruppe: true });

  // Umsortieren ist eine Änderung wie jede andere: sie landet im Entwurf und
  // wird mit „Speichern" geschrieben (vorher schrieb das Loslassen sofort).
  const spalteDrop = (zielId, sec) => {
    const neuCols = ziehCol.ablegen(zielId, catsVon(sec).map((c) => c.id));
    if (neuCols) entwurf.setz({ [`oc:${sec.id}`]: neuCols });
  };

  // Abschnitt per Drag & Drop verschieben — ebenfalls in den Entwurf.
  const abschnittDrop = (zielId) => {
    const neu = ziehSec.ablegen(zielId, secListe.map((x) => x.id));
    if (neu) entwurf.setz({ os: neu });
  };

  // Bereichs-/Endnote manuell setzen oder zuruecksetzen — in den Entwurf.
  const overrideSetzen = (studentId, sectionId, text) => {
    const val = parseNote(text);
    setZelle(null);
    if (val === null) return;
    entwurf.setz({ [sectionId == null ? `to:${studentId}` : `so:${studentId}:${sectionId}`]: val });
  };
  const overrideReset = (studentId, sectionId) =>
    entwurf.setz({ [sectionId == null ? `to:${studentId}` : `so:${studentId}:${sectionId}`]: null });

  // Klassenliste, Vorwahl und „zuletzt gewaehlt" — dieselben sechs Zeilen
  // standen auf fuenf Seiten; sie liegen jetzt in core/klassenwahl.js.
  useKlassenListe(setClasses, setClassId);
  useKlasseMerken(classId);

  // Noten-Zeilen kommen aus dem KURS (dedupliziert), nicht aus der Fach-Klasse.
  const loadRoster = (id) => hol(`${API}/classes/${id}/students`).then((d) => setStudents(Array.isArray(d) ? d : []));
  // Jeder Ladevorgang bekommt eine Nummer; gilt am Ende nicht mehr die eigene, ist ein neuerer
  // gestartet (Klassen-, Kurs-, Halbjahrwechsel, `classes` meldet sich erneut) und diese Antwort
  // darf nichts mehr ueberschreiben. Vorher gewann, wer ZULETZT ANKAM — nicht, wer zuletzt gefragt
  // hatte, und eine alte Antwort legte die Tabelle eines anderen Kurses ueber die neue.
  const ladeNr = useRef(0);
  // Schlaegt ein Abruf fehl (Netz, Zeitueberschreitung, 429), war das bisher eine LEERE Antwort:
  // die Tabelle zeigte keine Noten, und nichts sagte, dass sie nur nicht angekommen waren.
  const [ladefehler, setLadefehler] = useState(false);
  const holeOderWirf = async (url) => {
    const r = await fetch(url);
    if (!r.ok) throw new Error(String(r.status));
    return r.json();
  };
  const load = async (id, versuch = 0) => {
    if (!id) return;
    const meine = ++ladeNr.current;
    setLoading(true);
    loadRoster(id);
    let sec, ent, sum;
    try {
      if (term === "year") {
        const y = await holeOderWirf(`${API}/classes/${id}/year?agg=${agg}${kp}`);
        if (meine !== ladeNr.current) return;
        setYearData(y); setLoading(false); setLadefehler(false);
        return;
      }
      [sec, ent, sum] = await Promise.all([
        holeOderWirf(`${API}/classes/${id}/sections?term=${term}${kp}`),
        // term wirkt nur auf die spaltenlosen Beobachtungen (sie tragen das
        // Halbjahr selbst); Noten kommen ueber ihre Spalte ohnehin je Halbjahr.
        holeOderWirf(`${API}/classes/${id}/entries?term=${term === "year" ? "" : term}${kp}`),
        holeOderWirf(`${API}/classes/${id}/summary?term=${term}&agg=${agg}${kp}`),
      ]);
    } catch {
      if (meine !== ladeNr.current) return;
      // Einmal still nachfassen (kurze Aussetzer sind der Normalfall), danach sagen, dass es klemmt.
      if (versuch < 2) { setTimeout(() => { if (meine === ladeNr.current) load(id, versuch + 1); }, 1200 * (versuch + 1)); return; }
      setLoading(false); setLadefehler(true);
      return;
    }
    if (meine !== ladeNr.current) return;
    setLadefehler(false);
    setSections((p) => teilen(p, sec, (x) => x.id)); setEntries((p) => teilen(p, ent, (x) => x.id));
    setSummary((p) => teilen(p, sum, (x) => x.student_id)); setLoading(false);
    loadedOnce.current = true; // ab jetzt kein Skeleton mehr (Reloads z.B. bei Median/Mittel nicht flackern lassen)
    hol(`${API}/classes/${id}/quartalsstriche?term=${term}${kp}`).then((d) => setDividers(Array.isArray(d) ? d : []));
  };
  // Fehlzeiten zu den Datumsangaben der Spalten — ein Aufruf fuer alle Tage.
  //
  // NUR Spalten mit einem eingetragenen Datum. Das Anlagedatum als Ersatz zu
  // nehmen war falsch und sah aus wie ein Fehler in der Anwesenheit: eine
  // Spalte „2.1.1" ohne Datum, heute angelegt, faerbte sich rot, weil das Kind
  // HEUTE gefehlt hat — mit der Leistung in dieser Spalte hat das nichts zu
  // tun. Der Tag der Leistung ist eine Angabe, keine Vermutung; fehlt er, gibt
  // es keinen Tag, zu dem eine Abwesenheit passen koennte.
  useEffect(() => {
    if (!classId || !orgaAktiv) { setFehlzeiten({}); return; }
    const tage = [...new Set(sections.flatMap((sec) => (sec.categories || [])
      .map((c) => c.date)
      .filter(Boolean)))];
    if (!tage.length) { setFehlzeiten({}); return; }
    let ab = false;
    // `kanonisch`: die Notenzeilen sind die kanonischen SuS des Kurses
    // (kleinste id je Name). Ohne das antwortet die Anwesenheit mit den Zeilen
    // DIESER Klasse, und liegt die kanonische Zeile in einer anderen
    // Fach-Klasse, passt kein einziger Schluessel — die Faerbung blieb aus.
    // `kurs_id`: die Zeilen dieser Tabelle sind die des KURSES (jeder
    // Noten-Aufruf oben schickt ihn mit). Ohne ihn rechnet die Anwesenheit
    // ueber die Geschwisterklassen — liegt die Klasse in zwei Kursen, ist das
    // eine groessere Menge, die kanonische Zeile eine andere, und kein
    // einziger Schluessel passt: die Tabelle blieb ohne Rot.
    hol(`/api/anwesenheit/${classId}/tage?kanonisch=true&dates=${encodeURIComponent(tage.join(","))}${kp}`)
      .then((d) => { if (!ab) setFehlzeiten(d && typeof d === "object" ? d : {}); })
      .catch(() => { /* ohne Anwesenheit bleibt die Tabelle wie bisher */ });
    return () => { ab = true; };
    // `kursId` gehoert in die Abhaengigkeiten, weil er jetzt in der Adresse
    // steht: ein Kurswechsel ohne neue Spalten holte sonst die Fehlzeiten des
    // vorigen Kurses.
  }, [classId, kursId, sections, orgaAktiv]);
  // Status eines Kindes an dem Tag, den die Spalte traegt ("" = war da /
  // unbekannt / die Spalte hat gar keinen Tag).
  const statusVon = (studentId, cat) => {
    if (!cat.date) return "";
    return (fehlzeiten[cat.date] || {})[String(studentId)] || "";
  };
  // Quartalsstriche im Verlauf der Gesamtnoten: ein Strich = ein Datum. In der Tabelle gibt es keine mehr
  // (dort standen sie hinter einer Spalte und sagten im zeitlich geordneten Verlauf nichts).
  const strichSetzen = async (datum) => {
    const r = await fetch(`${API}/classes/${classId}/quartalsstriche?term=${term}${kp}`, alsJson("POST", { datum })).catch(() => null);
    if (r && r.ok) setDividers(await r.json());
  };
  const strichLoeschen = async (datum) => {
    const r = await fetch(`${API}/classes/${classId}/quartalsstriche?term=${term}&datum=${encodeURIComponent(datum)}${kp}`, { method: "DELETE" }).catch(() => null);
    if (r && r.ok) setDividers(await r.json());
  };
  useEffect(() => { if (classId) load(classId); }, [classId, kursId, classes, term, agg]);
  const setAggPersist = (m) => { setAgg(m); try { localStorage.setItem("noten_agg", m); } catch { /* egal */ } };
  // Statistik auf ganze, halbe oder Teilnoten — eine Ansicht wie Mittel/Median,
  // deshalb derselbe Ort (localStorage je Gerät) und sofort wirksam.
  const [stellen, setStellen] = useState(() => { try { return localStorage.getItem("noten_stellen") === "1" ? 1 : 2; } catch { return 2; } });
  const setStellenPersist = (v) => { const n = v === "1" ? 1 : 2; setStellen(n); try { localStorage.setItem("noten_stellen", String(n)); } catch { /* egal */ } };
  STELLEN = stellen;
  const [form, setForm] = useState(() => { try { return localStorage.getItem("noten_form") === "tendenz" ? "tendenz" : "wert"; } catch { return "wert"; } });
  const setFormPersist = (v) => { setForm(v); try { localStorage.setItem("noten_form", v); } catch { /* egal */ } };
  NOTENFORM = form;
  const [stufung, setStufung] = useState(() => { try { const v = localStorage.getItem("noten_stufen"); return v === "halb" || v === "teil" ? v : "ganz"; } catch { return "ganz"; } });
  const setStufungPersist = (v) => { setStufung(v); try { localStorage.setItem("noten_stufen", v); } catch { /* egal */ } };

  const doExport = async () => {
    if (!classId) return;
    // Export als ZIP: Daten (JSON, re-importierbar) + Zeugnis-PDF gebündelt.
    const r = await fetch(`${API}/classes/${classId}/export.zip?term=${term}&agg=${agg}${kp}`).catch(() => null);
    if (!r || !r.ok) return;
    const blob = await r.blob(); const cls = classes.find((c) => c.id === classId);
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = dateiname(`noten-${(cls?.name || "klasse")}-hj${term}.zip`); a.click(); URL.revokeObjectURL(a.href);
  };
  const doExportJson = async () => {
    if (!classId) return;
    const r = await fetch(`${API}/classes/${classId}/export?term=${term}${kp}`).catch(() => null);
    if (!r || !r.ok) return;
    const blob = await r.blob(); const cls = classes.find((c) => c.id === classId);
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = dateiname(`noten-${(cls?.name || "klasse")}-hj${term}.json`); a.click(); URL.revokeObjectURL(a.href);
  };
  const doZeugnis = async () => {
    if (!classId) return;
    const r = await fetch(`${API}/classes/${classId}/zeugnis.pdf?term=${term}&agg=${agg}${kp}`).catch(() => null);
    if (!r || !r.ok) return;
    const blob = await r.blob(); const cls = classes.find((c) => c.id === classId);
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = dateiname(`Zeugnis_${(cls?.name || "klasse")}_hj${term}.pdf`); a.click(); URL.revokeObjectURL(a.href);
  };
  const doZeugnisStudent = async (sid) => {
    if (!classId || !sid) return;
    const r = await fetch(`${API}/classes/${classId}/zeugnis.pdf?term=${term}&agg=${agg}&student_id=${sid}${kp}`).catch(() => null);
    if (!r || !r.ok) return;
    const blob = await r.blob(); const st = students.find((x) => x.id === sid);
    const a = document.createElement("a"); a.href = URL.createObjectURL(blob);
    a.download = dateiname(`Zeugnis_${(st?.name || "schueler").replace(/[^\w-]+/g, "_")}_hj${term}.pdf`); a.click(); URL.revokeObjectURL(a.href);
  };
  const doImport = async (file) => {
    if (!classId) return;
    setError("");
    try {
      const data = JSON.parse(await file.text());
      const r = await fetch(`${API}/classes/${classId}/import?term=${term}${kp}`, alsJson("POST", data));
      if (r.ok) load(classId); else setError(t("noten.importError"));
    } catch { setError(t("noten.importError")); }
  };

  const call = async (fn) => {
    setError("");
    const res = await fn().catch(() => null);
    if (!res) { setError(t("common.notWork")); return false; }
    if (!res.ok) {
      const b = await res.json().catch(() => ({}));
      setError(typeof b.detail === "string" ? b.detail : t("common.notWork"));
      return false;
    }
    // Offline gepuffert (X-Nuvora-Queued): NICHT neu laden — der Reload würde
    // offline scheitern/veralten und die optimistische Anzeige zurücksetzen.
    const queued = res.headers && res.headers.get("X-Nuvora-Queued");
    if (!queued) await load(classId);
    return queued ? "queued" : true;
  };

  // Anlegen (Abschnitt/Spalte): online frisch laden; offline (X-Nuvora-Queued)
  // die zurueckgegebene Behelfs-ID optimistisch einfuegen (insert(id)), damit
  // das neue Element sofort da ist. Beim Sync wird die Behelfs-ID umgehaengt.
  const callCreate = async (fn, insert) => {
    setError("");
    const res = await fn().catch(() => null);
    if (!res || !res.ok) { setError(t("common.notWork")); return false; }
    const j = await res.json().catch(() => ({}));
    if (res.headers && res.headers.get("X-Nuvora-Queued")) insert(j.id);
    else await load(classId);
    return true;
  };

  // Nachholbedarf aus einer themen-getaggten Klassenarbeit: schwache SuS →
  // deren Karten des Themas wieder fällig setzen (im Üben tauchen sie erneut auf).
  const runNachhol = async (cat) => {
    const res = await fetch(`${API}/categories/${cat.id}/nachholbedarf`, alsJson("POST", { threshold: 4.0 })).catch(() => null);
    if (!res || !res.ok) { const b = res ? await res.json().catch(() => ({})) : {}; showAlert(typeof b.detail === "string" ? b.detail : t("common.notWork")); return; }
    const j = await res.json();
    showAlert(t("noten.nachholDone", { weak: j.weak, cards: j.cards_requeued }));
  };

  // Tab springt zur naechsten Zelle rechts (Shift+Tab nach links), am Zeilenende
  // in die naechste Zeile. Ohne das endete jede Eingabe in einem Mausklick: der
  // Browser gibt den Fokus zwar weiter, aber die Zelle daneben ist ein Knopf und
  // kein Eingabefeld — man tippt ins Leere.
  const zellFolge = () => {
    const cats = secListe.filter((sec) => !collapsed.has(sec.id))
      .flatMap((sec) => catsVon(sec).map((c) => c.id));
    return { cats, kinder: zeilen.map((s) => s.student_id) };
  };
  const nachbar = (studentId, catId, rueckwaerts) => {
    const { cats, kinder } = zellFolge();
    const sp = cats.indexOf(catId), ze = kinder.indexOf(studentId);
    if (sp < 0 || ze < 0) return null;
    // Am Zeilenende ist Schluss — KEIN stiller Sprung in die naechste Zeile.
    // Genau das hat Noten in falsche Spalten gebracht: man tippt weiter und
    // merkt erst beim Neuladen, dass man ein Kind tiefer war.
    const nsp = sp + (rueckwaerts ? -1 : 1);
    if (nsp < 0 || nsp >= cats.length) return null;
    return `${kinder[ze]}:${cats[nsp]}`;
  };
  /** Dieselbe Spalte, naechstes Kind — so arbeitet man eine Spalte ab (Enter). */
  const darunter = (studentId, catId, hoch) => {
    const { cats, kinder } = zellFolge();
    const sp = cats.indexOf(catId), ze = kinder.indexOf(studentId);
    if (sp < 0 || ze < 0) return null;
    // Wer an dem Tag der Spalte gefehlt hat (oder als LE in einer Klassenarbeit nicht benotet
    // wird), wird uebersprungen: dort gibt es nichts einzutragen, und man tippt sonst ins Leere.
    let nze = ze + (hoch ? -1 : 1);
    while (nze >= 0 && nze < kinder.length && zelleUeberspringen(kinder[nze], cats[sp])) nze += hoch ? -1 : 1;
    if (nze < 0 || nze >= kinder.length) return null;
    return `${kinder[nze]}:${cats[sp]}`;
  };
  const zelleUeberspringen = (sid, cid) => {
    const cat = (sections || []).flatMap((x) => x.categories || []).find((c) => c.id === cid);
    if (!cat) return false;
    const st = statusVon(sid, cat);
    if (st === "fehlt" || st === "entsch") return true;
    return leKinder.has(sid) && !!cat.source_work_id;
  };

  // Note in den Entwurf legen. Leeres Feld = Note löschen (beim Speichern);
  // eine unlesbare Eingabe fasst nichts an.
  const noteSetzen = (studentId, catId, text) => {
    setZelle(null);
    // „NB" in die Zelle: dieses Kind wird in dieser Spalte nicht benotet. Gespeichert wird
    // es als Kommentar „UB" ohne Note — es zaehlt in keinen Schnitt und gilt nicht als fehlend.
    // „X": keine Note erhalten (z. B. nicht abgegeben) — ebenso ohne Wert, ohne Schnitt, nicht „fehlend", aber
    // sichtbar etwas anderes als „nicht bewertet".
    const marke = String(text).trim().toUpperCase();
    if (["UB", "NB", "X"].includes(marke)) {
      entwurf.setz({ [`n:${studentId}:${catId}`]: null, [`k:${studentId}:${catId}`]: marke === "X" ? "X" : "NB" });
      return;
    }
    const wert = parseNote(text);
    if (wert === null && String(text).trim() !== "") return;
    // Eine Note ersetzt ein „UB" an derselben Zelle.
    entwurf.setz({ [`n:${studentId}:${catId}`]: wert, ...(wert != null && istNb(studentId, catId) ? { [`k:${studentId}:${catId}`]: "" } : {}) });
  };

  // Kommentar an einer Zelle: „Formel vergessen", „krank, nachgeschrieben".
  // Er zaehlt nie in einen Schnitt — gerechnet wird die Note, der Text steht
  // daneben. (Das frühere Modul „Beobachtungen" lag neben dem Notenbuch; jetzt
  // haengt die Bemerkung an der Zelle, zu der sie gehoert.)
  const [kommentarFuer, setKommentarFuer] = useState(null);   // {sid, cid, text}
  const kommentarSetzen = (sid, cid, text) => {
    setKommentarFuer(null);
    if (istNb(sid, cid) && !text.trim()) return;   // leerer Kommentar laesst den NB-Vermerk stehen
    entwurf.setz({ [`k:${sid}:${cid}`]: text.trim() });
  };

  // ── EIN Entwurf für die ganze Tabelle ──
  //
  // Noten, Kommentare, gesetzte Bereichs-/Endnoten und die Reihenfolge von
  // Abschnitten und Spalten liegen in EINER Arbeitskopie mit EINER Leiste:
  // eine Notentabelle ist eine Maske, nicht dreihundert Einzelentscheidungen.
  // Der Plan ist flach (`n:` Note, `k:` Kommentar, `so:`/`to:` gesetzte Note,
  // `os`/`oc:` Reihenfolgen) — nur Zahlen, Zeichenketten und ID-Listen, damit
  // ein Neuladen die Arbeitskopie wieder einholt.
  // Index der Noten-Eintraege: (Kind, Spalte) -> Noten, und Spalte -> alle Werte.
  // Vorher suchte jede Zelle bei JEDEM Render mit `entries.filter/find` in allen
  // Eintraegen — bei ~1000 Noten und 1200 Zellen waren das Millionen Vergleiche pro
  // Klick. Der Index entsteht einmal je Datenstand.
  const LEER = useMemo(() => [], []);
  const { notenIndex, werteJeSpalte } = useMemo(() => {
    const idx = new Map();
    const je = new Map();
    for (const e of entries) {
      if (e.kind !== "grade") continue;
      const k = `${e.student_id}:${e.category_id}`;
      const a = idx.get(k);
      if (a) a.push(e); else idx.set(k, [e]);
      if (e.value != null) {
        const w = je.get(e.category_id);
        if (w) w.push(e.value); else je.set(e.category_id, [e.value]);
      }
    }
    return { notenIndex: idx, werteJeSpalte: je };
  }, [entries]);
  const basis = useMemo(() => {
    const o = { os: sections.map((x) => x.id) };
    sections.forEach((sec) => {
      o[`oc:${sec.id}`] = (sec.categories || []).map((c) => c.id);
      (sec.categories || []).forEach((c) => {
        summary.forEach((s) => {
          const v = s.per_category ? s.per_category[String(c.id)] : undefined;
          o[`n:${s.student_id}:${c.id}`] = v === undefined ? null : v;
          o[`k:${s.student_id}:${c.id}`] = (notenIndex.get(`${s.student_id}:${c.id}`)?.[0]?.note) || "";
        });
      });
      summary.forEach((s) => { o[`so:${s.student_id}:${sec.id}`] = s.section_overrides?.[String(sec.id)] ?? null; });
    });
    summary.forEach((s) => { o[`to:${s.student_id}`] = s.total_override ?? null; });
    return o;
  }, [sections, summary, notenIndex]);
  const frisch = useRef(false);
  const entwurf = useEntwurf(basis, async (wert) => {
    let ok = true;
    const q = (extra) => new URLSearchParams({ class_id: classId, term, ...(kursId != null ? { kurs_id: kursId } : {}), ...extra });
    for (const s of summary) {
      for (const sec of sections) {
        for (const c of (sec.categories || [])) {
          const k = `n:${s.student_id}:${c.id}`;
          if (wert[k] !== basis[k]) {
            if (wert[k] == null) {
              const alt = notenVon(s.student_id, c.id)[0];
              if (alt?.id) { const r = await fetch(`${API}/entries/${alt.id}`, { method: "DELETE" }).catch(() => null); ok = !!(r && r.ok) && ok; }
            } else {
              const r = await fetch(`${API}/entries`, alsJson("POST", { category_id: c.id, student_id: s.student_id, kind: "grade", value: wert[k], note: "" })).catch(() => null);
              ok = !!(r && r.ok) && ok;
            }
          }
          const kk = `k:${s.student_id}:${c.id}`;
          if (wert[kk] !== basis[kk])
            await fetch(`${API}/entries/comment`, alsJson("PUT", { category_id: c.id, student_id: s.student_id, text: wert[kk] })).catch(() => {});
        }
        const so = `so:${s.student_id}:${sec.id}`;
        if (wert[so] !== basis[so]) {
          if (wert[so] == null) await fetch(`${API}/overrides?${q({ student_id: s.student_id, section_id: sec.id })}`, { method: "DELETE" }).catch(() => {});
          else await fetch(`${API}/overrides`, alsJson("PUT", { class_id: classId, kurs_id: kursId, student_id: s.student_id, section_id: sec.id, term, value: wert[so] })).catch(() => {});
        }
      }
      const to = `to:${s.student_id}`;
      if (wert[to] !== basis[to]) {
        if (wert[to] == null) await fetch(`${API}/overrides?${q({ student_id: s.student_id })}`, { method: "DELETE" }).catch(() => {});
        else await fetch(`${API}/overrides`, alsJson("PUT", { class_id: classId, kurs_id: kursId, student_id: s.student_id, section_id: null, term, value: wert[to] })).catch(() => {});
      }
    }
    // Reihenfolgen zuletzt: sie ändern die Struktur, nicht die Werte.
    if ((wert.os || []).join() !== (basis.os || []).join())
      await fetch(`${API}/classes/${classId}/sections/reorder`, alsJson("PUT", { ids: wert.os })).catch(() => {});
    for (const sec of sections) {
      const ck = `oc:${sec.id}`;
      if ((wert[ck] || []).join() !== (basis[ck] || []).join())
        await fetch(`${API}/sections/${sec.id}/categories/reorder`, alsJson("PUT", { ids: wert[ck] })).catch(() => {});
    }
    if (!ok) setError(t("common.notWork"));
    // Verworfen wird nur nach einem Fehlschlag (dann zeigt die Tabelle, was
    // wirklich ankam). Nach Erfolg uebernimmt useEntwurf den frischen Stand
    // selbst — und behaelt dabei, was waehrend des Speicherns schon wieder
    // getippt wurde. Ein Verwerfen hier schluckte diese Eingabe, und beim
    // automatischen Speichern ist das kein Randfall.
    frisch.current = !ok;
    await load(classId);
    return ok;
  });
  // Noten, Kommentare und gesetzte Noten speichern sich selbst (useAutoSpeichern);
  // die Reihenfolge von Abschnitten und Spalten bleibt bei der Leiste.
  const autoSpeichern = useAutoSpeichern(entwurf, (w) => nurGeaendertIn(w, basis, (k) => /^(n|k|so|to):/.test(k)));
  // Frische Serverdaten (anderes Halbjahr, andere Klasse, nach dem Speichern)
  // beenden die Arbeitskopie — sonst zeigte die Tabelle die alten Werte weiter.
  useEffect(() => { if (frisch.current) { frisch.current = false; entwurf.verwerfen(); } });
  // Wechsel mit offenen Änderungen: nachfragen statt still verwerfen.
  const wechseln = (fn) => {
    // Wer den Wechsel bestaetigt, hat die Aenderungen aufgegeben — die
    // Arbeitskopie muss dann WEG. Ohne das blieb sie „beruehrt": der neue
    // Stand vom Server wurde nie uebernommen, und beim Zurueckwechseln
    // fragte die Seite erneut, obwohl niemand etwas getan hatte.
    if (entwurf.geaendert) {
      if (!window.confirm(t("speichern.verlassen"))) return;
      entwurf.verwerfen();
    }
    fn();
  };
  // Anzeige liest den ENTWURF: Reihenfolge, Note, Kommentar, gesetzte Note.
  // Neu angelegte Abschnitte und Spalten stehen NICHT in einer vorher gezogenen
  // Reihenfolge — sie kommen hinten dazu, statt bis zum Speichern unsichtbar
  // zu bleiben.
  const mitNeuen = (reihenfolge, alle) => (reihenfolge ? [...reihenfolge, ...alle.filter((id) => !reihenfolge.includes(id))] : alle);
  const secListe = mitNeuen(entwurf.wert.os, sections.map((x) => x.id)).map((id) => sections.find((x) => x.id === id)).filter(Boolean);
  const catsMerk = new Map();   // je Render einmal je Abschnitt (wurde je Zeile neu gerechnet)
  const catsVon = (sec) => {
    let r = catsMerk.get(sec.id);
    if (!r) {
      const nachId = new Map((sec.categories || []).map((c) => [c.id, c]));
      r = mitNeuen(entwurf.wert[`oc:${sec.id}`], (sec.categories || []).map((c) => c.id)).map((id) => nachId.get(id)).filter(Boolean);
      catsMerk.set(sec.id, r);
    }
    return r;
  };
  const noteVon = (sid, cid) => entwurf.wert[`n:${sid}:${cid}`] ?? null;
  // ── Quartal: einklappen und Quartalsnote ──
  // Der letzte Quartalsstrich dieses Halbjahrs trennt: Spalten mit Datum (Leistung, sonst Anlage) bis dahin
  // gehoeren zum Quartal. Eingeklappt verschwinden sie, und die Spalte „Q1" zeigt den Stand am Strich —
  // dieselbe Rechnung wie der Server (Mittel/Median je Abschnitt, gewichtet, ohne von Hand gesetzte Noten).
  const qTag = term !== "year" && dividers.length ? [...dividers].sort().slice(-1)[0] : null;
  const qName = qTag ? `Q${(term === "2" ? 2 : 0) + dividers.length}` : "";
  const istQ = (c) => !!qTag && !!spaltenDatum(c) && spaltenDatum(c) <= qTag;
  const zeigCats = (sec) => (qTag && qEin ? catsVon(sec).filter((c) => !istQ(c)) : catsVon(sec));
  const secZu = (sec) => collapsed.has(sec.id) || (qTag && qEin && catsVon(sec).length > 0 && zeigCats(sec).length === 0);
  const quartalNote = (s) => {
    if (!qTag || s.le) return null;
    const teile = [];
    for (const sec of secListe) {
      const werte = catsVon(sec).filter(istQ).map((c) => noteVon(s.student_id, c.id)).filter((v) => v != null);
      if (!werte.length) continue;
      let w;
      if (agg === "median") { const x = [...werte].sort((a, b) => a - b); const m = Math.floor(x.length / 2); w = x.length % 2 ? x[m] : (x[m - 1] + x[m]) / 2; }
      else w = werte.reduce((a, b) => a + b, 0) / werte.length;
      teile.push({ w, g: sec.weight || 0 });
    }
    if (!teile.length) return null;
    const gs = teile.reduce((a, x) => a + x.g, 0);
    return gs > 0 ? teile.reduce((a, x) => a + x.w * x.g, 0) / gs : teile.reduce((a, x) => a + x.w, 0) / teile.length;
  };
  // „NB" (nicht bewertet) liegt als Vermerk an der Zelle, ist aber KEIN Kommentar: der Dialog zeigt
  // ihn nicht, die Ecke sieht ihn nicht, und er zaehlt nicht als „Kommentar da".
  const rohKommentar = (sid, cid) => entwurf.wert[`k:${sid}:${cid}`] || "";
  const istNb = (sid, cid) => ["UB", "NB", "X"].includes(rohKommentar(sid, cid));
  const vermerk = (sid, cid) => (rohKommentar(sid, cid) === "X" ? "X" : "NB");
  const kommentarVon = (sid, cid) => (istNb(sid, cid) ? "" : rohKommentar(sid, cid));
  const secNoteVon = (s, secId) => (entwurf.wert[`so:${s.student_id}:${secId}`] ?? (s.section_effective?.[String(secId)] ?? null));
  const istSecOverride = (s, secId) => entwurf.wert[`so:${s.student_id}:${secId}`] != null;
  const endNoteVon = (s) => (s.le ? null : (entwurf.wert[`to:${s.student_id}`] ?? s.weighted));
  const istEndOverride = (s) => entwurf.wert[`to:${s.student_id}`] != null;

  const allCats = useMemo(() => sections.flatMap((s) => s.categories || []), [sections]);
  // Fehlende Note: in einer Spalte, in der andere schon eine haben, hat das Kind
  // keine — und war an dem Tag nicht abwesend und hat keinen Kommentar dort.
  // (Eine ganz leere Spalte ist Zukunft, kein Fehlen.)
  const spaltenMitNoten = useMemo(() => new Set(summary ? summary.flatMap((r) => Object.keys(r.per_category || {})).map(Number) : []), [summary]);
  // Reihenfolge der Kinder in der Tabelle: wie gepflegt, nach Nach- oder Vornamen, bzw. nach Klasse
  // (in gemischten Kursen). Eine Anzeigeoption je Gerät, kein Eingriff in die Daten.
  const [sortierung, setSortierungPersist] = useSortierung();   // gilt auch in der Klassenarbeit
  const mehrereKlassen = useMemo(() => new Set((summary || []).map((r) => r.klasse).filter(Boolean)).size > 1, [summary]);
  const wirksameSortierung = sortierung === "klasse" && !mehrereKlassen ? "liste" : sortierung;
  const zeilen = useMemo(() => sortiereKinder(summary || [], wirksameSortierung), [summary, wirksameSortierung]);
  const leKinder = useMemo(() => new Set((summary || []).filter((r) => r.le).map((r) => r.student_id)), [summary]);
  // Freiwillige Spalten (Raketenaufgaben, c.optional) zaehlen nie als fehlend.
  const noteFehltIn = (sid, c) => {
    // LE-Kinder werden in Klassenarbeiten nicht benotet („NB") — das ist keine Luecke.
    if (c.source_work_id && leKinder.has(sid)) return false;
    if (c.optional || !spaltenMitNoten.has(c.id) || noteVon(sid, c.id) != null || rohKommentar(sid, c.id)) return false;
    const stat = statusVon(sid, c);
    return stat !== "fehlt" && stat !== "entsch";
  };
  // Dieselbe Regel wie an den Zellen: ein LE-Kind wird nirgends als „Note fehlt" markiert — sonst war der
  // Name braun hinterlegt, ohne dass eine einzige Zelle es war.
  const notenFehlen = (sid) => !leKinder.has(sid) && allCats.some((c) => noteFehltIn(sid, c));

  const gewichtSumme = sections.reduce((n, s) => n + (s.weight || 0), 0);
  const notenVon = (sid, cid) => notenIndex.get(`${sid}:${cid}`) || LEER;
  // Besser oder schlechter? Je Bereich (Teilnote) und für alle Spalten zusammen.
  // Zeitfolge der Spalten und fertige Trends werden je Datenstand gemerkt: das Sortieren
  // mit localeCompare und das Durchsuchen aller Noten lief je Kind und Abschnitt neu.
  const zeitFolge = useMemo(() => new WeakMap(), [sections]);
  const trendMerk = useMemo(() => new WeakMap(), [sections, notenIndex]);
  const trendVon = (sid, cats) => {
    let je = trendMerk.get(cats);
    if (!je) { je = new Map(); trendMerk.set(cats, je); }
    if (je.has(sid)) return je.get(sid);
    let folge = zeitFolge.get(cats);
    if (!folge) { folge = spaltenNachZeit(cats); zeitFolge.set(cats, folge); }
    const r = notenTrend(folge.map((c) => {
      const w = notenVon(sid, c.id).filter((e) => e.value != null);
      return w.length ? w[w.length - 1].value : null;
    }).filter((v) => v != null));
    je.set(sid, r);
    return r;
  };
  // Auswertung je Spalte: Anzahl, Schnitt, Spanne über alle eingetragenen Noten.
  const colStats = (cid) => {
    const vals = [...(werteJeSpalte.get(cid) || [])].sort((a, b) => a - b);
    if (!vals.length) return null;
    const n = vals.length;
    const median = n % 2 ? vals[(n - 1) / 2] : (vals[n / 2 - 1] + vals[n / 2]) / 2;
    return { n, avg: rund(mittel(vals), 2), median: rund(median, 2), min: vals[0], max: vals[n - 1], werte: vals };
  };
  const sumOf = (studentId) => summary.find((s) => s.student_id === studentId);
  // Schluessel fuer die Zeilen-Huelle: Reihenfolge von Abschnitten/Spalten und die Eingaben
  // EINES Kindes (Note, Kommentar, gesetzte Noten). Zeichenketten, damit ein Vergleich billig ist.
  // Was die Zeile von ANDEREN Kindern abhaengt: welche Spalten irgendwo Noten haben, wer LE ist,
  // wer in der Tabelle steht (Tab/Enter springen zum Nachbarn). Als Zeichenkette statt der
  // Liste selbst — die Liste ist nach jedem Laden eine neue.
  const kinderKey = `${[...spaltenMitNoten].sort((a, b) => a - b).join(",")}#${[...leKinder].join(",")}#${zeilen.map((r) => r.student_id).join(",")}`;
  const ordnungsKey = secListe.map((sec) => `${sec.id}:${catsVon(sec).map((c) => c.id).join(",")}`).join("|");
  const zeilenKey = (s) => {
    const w = entwurf.wert;
    let k = "";
    for (const c of allCats) k += `${w[`n:${s.student_id}:${c.id}`] ?? ""}|${w[`k:${s.student_id}:${c.id}`] || ""};`;
    for (const sec of sections) k += `${w[`so:${s.student_id}:${sec.id}`] ?? ""}|`;
    return k + (w[`to:${s.student_id}`] ?? "");
  };

  if (classes.length === 0) {
    return (
      <div style={pageForm}>
        <p style={{ color: "var(--text2)", fontSize: 14 }}>
          {t("noten.needClass").split("{{link}}")[0]}
          <Link to="/classes" style={{ color: "var(--accent)" }}>{t("nav.classes")}</Link>
          {t("noten.needClass").split("{{link}}")[1]}
        </p>
      </div>
    );
  }

  const cls = classes.find((c) => c.id === classId);
  const statNoten = term === "year"
    ? (yearData.rows || []).map((r) => (r.year_override != null ? r.year_override : r.year))
    : sections.length > 0 ? (summary || []).filter((s) => !s.le).map((s) => endNoteVon(s)) : [];
  const suchTreffer = (s) => !suche.trim() || String(s.name || "").toLowerCase().includes(suche.trim().toLowerCase());

  return (
    <div>
      {/* Werkzeugleiste (components/Werkzeugleiste.jsx): links Kurs und
          Halbjahr, daneben der staendige Handgriff (neuer Abschnitt), rechts
          Ansicht (Mittel/Median) und das Mehr-Menue mit Export, Zeugnis,
          Import und der Code-Detektiv-Uebernahme. Die Beschriftung „Klassen"
          steht nur noch im title — das Auswahlfeld sagt selbst, was es ist. */}
      <Werkzeugleiste
        links={<>
          {/* `minWidth: 0`: sonst ist die Huelle so breit wie die laengste
              Klasse und die Seite laeuft auf 320 px waagerecht ueber. */}
          <span data-tour="noten-class" title={t("nav.classes")} style={{ display: "inline-flex", minWidth: 0, maxWidth: "100%" }}>
            <KursKlasseSelect value={classId} kursValue={kursId} onChange={(id, kid) => wechseln(() => { setClassId(id); setKursId(kid); })} onKurs={setKursId} />
          </span>
          {/* Kurze Beschriftungen („1. HJ"), die lange Form im title. */}
          {/* Mit Tabelle sitzt die Suche im Tabellenkopf unter „Gesamt 100 %" — dort, wo die Namen stehen. */}
          {(term === "year" || sections.length === 0) && (
            <input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={t("noten.suche")} aria-label={t("noten.suche")}
              style={{ ...toolbarInput, width: 140, minWidth: 0 }} />)}
          <span title={t("noten.term")}>
            <Tabs value={term} onChange={(v) => wechseln(() => setTerm(v))}
              options={[["1", t("noten.term1Short")], ["2", t("noten.term2Short")], ["year", t("noten.year")]]} />
          </span>
        </>}
        ansicht={
          <ViewMenu title={t("noten.ansicht")} icon={ICONS.more} items={[{
            key: "sus", label: t("noten.susModus"), hint: t("noten.susModusHint"),
            value: susModus, onChange: setSusModus,
          }, {
            key: "kurz", label: t("namen.kuerzen"), hint: t("namen.kuerzenHint"),
            value: kurz.an, onChange: kurz.umschalten,
          }, {
            key: "agg", art: "wahl",
            label: t("noten.agg"),
            hint: t("noten.aggHint"),
            // Mittel ist die Vorgabe und steht als "" — sonst leuchtet das
            // Zahnrad dauerhaft, als waere etwas umgestellt.
            value: agg === "median" ? "median" : "",
            onChange: (v) => setAggPersist(v || "mean"),
            optionen: [{ wert: "", label: t("noten.aggMean") }, { wert: "median", label: t("noten.aggMedian") }],
          }, {
            key: "sort", art: "wahl",
            label: t("noten.sort"),
            value: wirksameSortierung === "liste" ? "" : wirksameSortierung,
            onChange: setSortierungPersist,
            optionen: [{ wert: "", label: t("noten.sortListe") }, { wert: "nachname", label: t("noten.sortNachname") },
              { wert: "vorname", label: t("noten.sortVorname") }, ...(mehrereKlassen ? [{ wert: "klasse", label: t("noten.sortKlasse") }] : [])],
          }, {
            key: "stellen", art: "wahl",
            label: t("noten.stellen"),
            value: stellen === 2 ? "" : "1",
            onChange: setStellenPersist,
            optionen: [{ wert: "", label: t("noten.stellen2") }, { wert: "1", label: t("noten.stellen1") }],
          }, {
            key: "stufen", art: "wahl",
            label: t("noten.stufen"),
            value: stufung === "ganz" ? "" : stufung,
            onChange: (v) => setStufungPersist(v || "ganz"),
            optionen: [{ wert: "", label: t("noten.stufenGanz") }, { wert: "halb", label: t("noten.stufenHalb") }, { wert: "teil", label: t("noten.stufenTeil") }],
          }]} />
        }
        /* Ansicht hinter „⋯", das bisherige Mehr-Menue (Export, Zeugnis, Import) hinter einem eigenen Symbol
           (Wunsch des Nutzers, 29.11.2026): es sind Ein- und Ausgaenge, keine weiteren Einstellungen. */
        mehrIcon={ICONS.swap} mehrTitel={t("noten.importExport")}
        mehr={term !== "year" && classId ? [
          { key: "bundle", label: t("noten.exportBundle"), icon: ICONS.export, onClick: doExport },
          { key: "daten", label: t("noten.exportData"), icon: ICONS.export, onClick: doExportJson },
          { key: "zeugnis", label: t("noten.zeugnis"), icon: ICONS.pdf || ICONS.export, onClick: doZeugnis },
          { key: "import", label: t("noten.import"), icon: ICONS.import, onClick: () => dateiWaehlen(doImport) },
          (cdAktiv && sections.length > 0)
            && { key: "cd", label: t("noten.fromCd"), icon: ICONS.chart, onClick: () => setCdDialog(true) },
        ] : []}
      >
        {/* Statistik als Knopf statt als eigene Zeile ueber der Tabelle: zugeklappt kostete sie eine ganze Zeile Hoehe. */}
        {statNoten.filter((v) => v != null).length >= 2 && (
          <button onClick={() => setStatOffen((o) => !o)} title={t("noten.statTitle")} aria-label={t("noten.statTitle")} aria-pressed={statOffen}
            className="icon-btn" style={{ ...toolbarIconBtn, ...(statOffen ? { background: "var(--accent-bg, var(--bg2))", borderColor: "var(--accent)" } : null) }}>
            <Icon d={ICONS.chart} size={18} color={statOffen ? "var(--accent)" : undefined} />
          </button>)}
        {/* Mit Abschnitten sitzt das Plus im Tabellenkopf hinter dem letzten Abschnitt — dort, wo er entsteht. */}
        {term !== "year" && classId && sections.length === 0 && (
          <button data-tour="noten-add" onClick={() => setNeuAbschnitt(true)} title={t("noten.addSection")} aria-label={t("noten.addSection")}
            className="icon-btn" style={toolbarIconBtn}>
            <Icon d={ICONS.plus} size={20} color="var(--accent)" />
          </button>)
        }
      </Werkzeugleiste>

      {error && <p style={{ color: C.danger, fontSize: 13, marginBottom: 12 }}>{error}</p>}

      {neuAbschnitt && (
        <Modal title={t("noten.addSection")} onClose={() => setNeuAbschnitt(false)}>
          <SectionForm t={t} onCancel={() => setNeuAbschnitt(false)}
            onSave={async (b) => { if (await callCreate(
              () => fetch(`${API}/classes/${classId}/sections?term=${term}${kp}`, alsJson("POST", { ...b, position: sections.length })),
              (id) => setSections((prev) => [...prev, { id, name: b.name, weight: b.weight || 0, position: sections.length, term, class_id: classId, kurs_id: kursId, categories: [] }]),
            )) setNeuAbschnitt(false); }} />
        </Modal>
      )}

      {cdDialog && (
        <Modal title={t("noten.fromCd")} onClose={() => setCdDialog(false)}>
          <CodeSessionImport t={t} classId={classId} kursId={kursId} sections={sections}
            onClose={() => setCdDialog(false)} onDone={() => { setCdDialog(false); load(classId); }} />
        </Modal>
      )}

      {statsCol && (() => {
        const st = colStats(statsCol.id);
        const de1 = (n) => kommaRund(n, stellen);
        return (
          <Modal title={t("noten.colStatsTitle", { name: statsCol.name })} onClose={() => setStatsCol(null)}
            overlayStyle={{ backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)" }}>
            {!st ? <p style={{ color: "var(--text3)", fontSize: 14 }}>{t("noten.colNoGrades")}</p> : (
              <div>
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 10, marginBottom: 16 }}>
                  {/* „Schlechteste" (colWorst) entfernt — steht am Graph ohnehin. */}
                  {[[t("noten.colAvg"), de1(st.avg)], [t("noten.colMedian"), de1(st.median)], [t("noten.colBest"), de1(st.min)]].map(([lbl, val], i) => (
                    <div key={i} style={{ padding: "10px 12px", borderRadius: CONTROL_R, background: "var(--bg2)" }}>
                      <div style={{ fontSize: 12, color: "var(--text3)" }}>{lbl}</div>
                      {val !== "" && <div style={{ fontSize: 22, fontWeight: 800 }}>{val}</div>}
                    </div>
                  ))}
                </div>
                <div style={{ fontSize: 13, fontWeight: 700, color: "var(--text3)", marginBottom: 8 }}>{t("noten.colDist")}</div>
                <NotenVerteilung werte={st.werte} stufung={stufung} />
              </div>
            )}
          </Modal>
        );
      })()}

      {neuSpalteIn != null && (() => {
        const sec = sections.find((s) => s.id === neuSpalteIn);
        const pos = (sec?.categories || []).length;
        return (
          <Modal title={t("noten.addColumn")} onClose={() => setNeuSpalteIn(null)}>
            <ColForm t={t} onCancel={() => setNeuSpalteIn(null)} vorschlag={t("noten.colDefault", { n: pos + 1 })}
              onSave={async (name, datum) => { if (await callCreate(
                () => fetch(`${API}/categories`, alsJson("POST", { name, section_id: neuSpalteIn, position: pos, date: datum })),
                (id) => setSections((prev) => prev.map((s) => s.id === neuSpalteIn ? { ...s, categories: [...(s.categories || []), { id, name, section_id: neuSpalteIn, position: pos, date: datum }] } : s)),
              )) setNeuSpalteIn(null); }} />
          </Modal>
        );
      })()}

      {statOffen && !susModus && <NotenStatistik noten={statNoten} stufung={stufung} stellen={stellen} t={t} />}

      {ladefehler && loadedOnce.current && (
        <div role="alert" style={{ fontSize: 13, color: C.danger, marginBottom: 8 }}>{t("noten.ladefehlerAlt")} <button onClick={() => load(classId)} style={linkBtn}>{t("noten.nochmalLaden")}</button></div>
      )}
      {ladefehler && !loadedOnce.current ? (
        <div role="alert" style={{ ...panelStyle, padding: 16, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap", borderColor: C.danger }}>
          <span style={{ flex: 1, minWidth: 0, color: C.danger, fontWeight: 600, fontSize: 14 }}>{t("noten.ladefehler")}</span>
          <button onClick={() => load(classId)} style={toolbarBtn}>{t("noten.nochmalLaden")}</button>
        </div>
      ) : loading && !loadedOnce.current && term !== "year" ? (
        <Skeleton rows={6} height={38} />
      ) : term === "year" ? (
        <YearTable t={t} data={yearData} cls={cls} suche={suche}
          onSet={(sid, txt) => overrideSetzen(sid, null, txt)}
          onReset={(sid) => overrideReset(sid, null)}
          editing={zelle} setEditing={setZelle} onInfo={setInfoFuer} />
      ) : sections.length === 0 ? (
        // Noch keine Abschnitte: Hinweis UND Namensliste. Ohne die Liste war
        // eine Beobachtung erst moeglich, nachdem jemand eine Bewertungsstruktur
        // angelegt hatte — dabei ist „hat heute geholfen" genau das, was am
        // ersten Schultag anfaellt, lange vor der ersten Note. Eine Spalte
        // braucht eine Beobachtung nicht (category_id bleibt NULL).
        <>
          <div style={{ marginBottom: 16 }}><Empty title={t("noten.noSections")} hint={t("noten.noSectionsHint")} action={t("noten.addSection")} onAction={() => setNeuAbschnitt(true)} /></div>
          {(summary || []).length > 0 && (
            <div style={{ ...panelStyle, overflow: "hidden" }}>
              {summary.filter(suchTreffer).map((s, i) => (
                <div key={s.student_id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", borderTop: i === 0 ? "none" : "1px solid var(--border)" }}>
                  <button onClick={() => setInfoFuer(s.student_id)} title={t("noten.studentInfo")}
                    style={{ flex: 1, minWidth: 0, minHeight: 32, textAlign: "left", padding: "2px 0", border: "none", background: "none", color: "var(--text)", fontSize: 14, fontWeight: 500, cursor: "pointer" }}>
                    <span style={{ color: "var(--text3)", fontWeight: 400, marginRight: 8 }}>{i + 1}.</span>{anzeigeName(s.name)}
                  </button>
                  <button onClick={() => setBeobFuer(s.student_id)} title={t("noten.obsHeading")}
                    style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", gap: 4, border: "none", background: "none", cursor: "pointer", color: s.observations ? "var(--accent)" : "var(--text3)", fontSize: 13, padding: 4, minWidth: 32, minHeight: 32 }}>
                    {s.observations || <Icon d={ICONS.plus} size={14} />}
                  </button>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        // Eigener Scrollrahmen statt Seiten-Scroll: nur so kann der Kopf
        // wirklich stehen bleiben (ein Vorfahre mit overflow ist der Bezug fuer
        // `position: sticky`, und dieser Rahmen scrollt ohnehin waagerecht).
        // --tabellenkopf-top: 0 heisst „kleb am Rahmen, nicht unter der Navbar";
        // --kopf2 ist die gemessene Hoehe der ersten Kopfzeile, damit die zweite
        // darunter einrastet statt darauf.
        <div ref={rahmenRef} className="schiene-sichtbar" style={{ overflow: "auto", maxHeight: "calc(100vh - 260px)", minHeight: 0, border: "1px solid var(--border)", borderRadius: panelStyle.borderRadius, WebkitOverflowScrolling: "touch",
          "--tabellenkopf-top": "0px" }}>
          {/* borderCollapse: separate — mit „collapse" gehoeren die Rahmen der
              Tabelle, nicht den Zellen, und ein `position: sticky` an einer
              Kopfzelle bleibt in Chrome wirkungslos: der Kopf scrollte trotz
              aller Angaben weg. */}
          {/* SuS-Modus: alle Zellen ausser dem Namen bleiben leer — Platz und
              Raster bleiben, nur die Zahlen sind weg. */}
          {/* `color` faengt nackten Text (Quartalsnote), Hintergrund und Rahmen verrieten sonst, wo
              eine Note fehlt, wer gefehlt hat und wer LE ist. */}
          {susModus && <style>{".sus-modus tbody td:not(:first-child) { color: transparent !important; background: var(--card) !important; box-shadow: none !important; } .sus-modus tbody td:not(:first-child) > * { visibility: hidden; }"}</style>}
          {/* Die Spalte der offenen Zelle: als Tönung ÜBER der Zelle, per CSS. Als Inline-Stil
              je Zelle hing die Hervorhebung an jeder Zeile — jede geöffnete Zelle zeichnete
              die ganze Tabelle neu. Die Tönung ist durchsichtig, Markierungen darunter bleiben sichtbar. */}
          {fokusSpalte && <style>{`.noten-tab td[data-spalte="${String(fokusSpalte).replace(/[^0-9a-zA-Z_-]/g, "")}"]::after { content: ""; position: absolute; inset: 0; background: ${FOKUS_TON}; pointer-events: none; }`}</style>}
          <table className={`noten-tab${susModus ? " sus-modus" : ""}`} style={{ borderCollapse: "separate", borderSpacing: 0, fontSize: 14, minWidth: "100%" }}>
            <thead>
              <tr ref={kopf1Ref}>
                <th style={{ ...th, ...stickyLh, whiteSpace: "nowrap", textAlign: "left", fontWeight: 400, fontSize: 13, color: gewichtSumme === 100 ? "var(--text3)" : C.warning }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    {gewichtSumme !== 100 ? t("noten.weightNot100", { n: gewichtSumme }) : t("noten.weightSum", { n: gewichtSumme })}
                    {/* Neuer Abschnitt: im Kopf der Tabelle, neben der Gewichtssumme, um die es dabei geht. */}
                    <button data-tour="noten-add" onClick={() => setNeuAbschnitt(true)} title={t("noten.addSection")} aria-label={t("noten.addSection")}
                      className="icon-btn" style={{ ...iconBtn, padding: 4 }}>
                      <Icon d={ICONS.plus} size={16} color="var(--accent)" />
                    </button>
                  </span>
                </th>
                {qTag && (
                  <th rowSpan={2} style={{ ...th, borderLeft: "2px solid var(--border3)", whiteSpace: "nowrap" }} title={t("noten.quartalNoteHint", { name: qName })}>
                    <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                      {/* Einklappen: die Spalten bis zum Quartalsstrich verschwinden, die Quartalsnote bleibt. */}
                      <button onClick={() => setQEinPersist(!qEin)} className="icon-btn" style={{ ...iconBtn, padding: 1 }}
                        title={qEin ? t("noten.quartalAuf", { name: qName }) : t("noten.quartalZu", { name: qName })}
                        aria-label={qEin ? t("noten.quartalAuf", { name: qName }) : t("noten.quartalZu", { name: qName })}>
                        <Icon d={qEin ? ICONS.plus : ICONS.minus} size={14} />
                      </button>
                      {qName}
                    </span>
                  </th>
                )}
                {secListe.map((sec) => {
                  const isCol = secZu(sec);
                  const cols = isCol ? 0 : zeigCats(sec).length || 1;
                  const secSeite = ziehSec.seite(sec.id);
                  return (
                    <th key={sec.id} colSpan={cols + 1}
                      draggable
                      onDragStart={(e) => { if (nichtZiehen(e)) return; ziehSec.start(sec.id); }}
                      onDragOver={(e) => ziehSec.ueber(e, sec.id)}
                      onDragEnd={ziehSec.beenden}
                      onDrop={() => abschnittDrop(sec.id)}
                      style={{ ...th, borderLeft: secSeite === "vor" ? "3px solid var(--accent)" : "2px solid var(--border3)",
                        borderRight: secSeite === "nach" ? "3px solid var(--accent)" : undefined,
                        cursor: "grab", opacity: ziehSec.zieht === sec.id ? 0.4 : 1,
                        zIndex: menuSec === sec.id ? 6 : th.zIndex }}>
                      <StickyMitte style={{ display: "flex", alignItems: "center", gap: 6, justifyContent: "center" }}>
                        <span title={t("noten.dragHint")} style={{ display: "inline-flex", color: "var(--text3)" }}><Icon d={ICONS.grip} size={14} /></span>
                        <button onClick={() => toggleCollapse(sec.id)} className="icon-btn" style={{ ...iconBtn, padding: 1 }} title={isCol ? t("noten.expand") : t("noten.collapse")}>
                          <Icon d={isCol ? ICONS.plus : ICONS.minus} size={14} />
                        </button>
                        <span>{sec.name}</span>
                        <span style={{ color: "var(--text3)", fontWeight: 400 }}>{sec.weight} %</span>
                        <SectionMenu t={t} sec={sec}
                          onOpen={(auf) => setMenuSec(auf ? sec.id : null)}
                          onEdit={(b) => call(() => fetch(`${API}/sections/${sec.id}`, alsJson("PUT", b)))}
                          onDelete={async () => { if (await askConfirm(t("noten.delSection", { name: sec.name }))) call(() => fetch(`${API}/sections/${sec.id}`, { method: "DELETE" })); }}
                          onAddCol={() => setNeuSpalteIn(sec.id)} />
                      </StickyMitte>
                    </th>
                  );
                })}
                <th rowSpan={2} style={{ ...th, borderLeft: "2px solid var(--border3)" }}>{t("noten.total")}</th>
                <th rowSpan={2} style={{ ...th, minWidth: 40 }} title={t("noten.obsTitle")}>{t("noten.obs")}</th>
              </tr>
              <tr>
                {/* Der Klassenname bestimmt die Breite der klebenden Namensspalte
                    (`th` ist `nowrap`). „Beispielklasse (30 Karten)" sind 232 px —
                    auf einem 390-px-Handy blieben vom Rahmen 96 px fuer die Noten,
                    also knapp eine Spalte. Gekuerzt statt umgebrochen: eine
                    zweizeilige Kopfzeile verschoebe jede Zeile darunter. */}
                <th style={{ ...th2, ...stickyLh, textAlign: "left" }} title={cls?.name}>
                  {/* Die Grenze sitzt am `span`, nicht an der Zelle: bei
                      `table-layout: auto` haelt sich keine Zelle an ein
                      `max-width`, das unter ihrer Mindestbreite liegt — und
                      `nowrap` macht den ganzen Namen zur Mindestbreite. */}
                  {/* Kein Klassenname mehr: er steht in der Auswahl darueber. Stattdessen die Suche
                      (vorher ein eigenes Feld in der Werkzeugleiste). */}
                  <span style={{ display: "block", maxWidth: NAME_SPALTE_MAX }}>
                    <input type="search" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={t("noten.suche")} aria-label={t("noten.suche")}
                      style={{ ...toolbarInput, width: "100%", minWidth: 0, boxSizing: "border-box", fontWeight: 400 }} />
                  </span>
                </th>
                {secListe.map((sec) => {
                  const cols = zeigCats(sec);
                  const bereich = (
                    <th key={`sn-${sec.id}`} style={{ ...th2, borderLeft: secZu(sec) ? "2px solid var(--border3)" : undefined, borderRight: "2px solid var(--border3)", fontWeight: 500, minWidth: 56 }} title={t("noten.sectionGradeHint")}>
                      {t("noten.sectionGrade")}
                    </th>
                  );
                  if (secZu(sec)) return [bereich];
                  if (cols.length === 0) {
                    return [
                      <th key={`empty-${sec.id}`} style={{ ...th2, borderLeft: "2px solid var(--border3)", fontWeight: 400 }}>
                        {/* Spalte anlegen laeuft ueber das Kebab-Menue des
                            Abschnitts; ein zweiter +Spalte-Knopf war doppelt. */}
                        <span style={{ color: "var(--text3)", fontSize: 12 }}>{t("noten.noColumns")}</span>
                      </th>,
                      bereich,
                    ];
                  }
                  return [
                    ...cols.map((c, i) => {
                    const colSeite = ziehCol.seite(c.id);
                    return (
                    <th key={c.id}
                      draggable
                      onDragStart={(e) => { if (nichtZiehen(e)) return; ziehCol.start(c.id, sec.id); }}
                      onDragOver={(e) => ziehCol.ueber(e, c.id, sec.id)}
                      onDrop={() => spalteDrop(c.id, sec)}
                      onDragEnd={ziehCol.beenden}
                      style={{ ...th2, padding: 0, borderLeft: i === 0 ? "2px solid var(--border3)" : "1px solid var(--border)", minWidth: 70, fontWeight: 500,
                        cursor: "grab", opacity: ziehCol.zieht === c.id ? 0.4 : 1,
                        boxShadow: colSeite === "vor" ? "inset 3px 0 0 var(--accent)" : colSeite === "nach" ? "inset -3px 0 0 var(--accent)" : undefined,
                        ...(fokusSpalte === String(c.id) ? { background: FOKUS_TON_DECKEND, color: "var(--accent)" } : null) }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 3, justifyContent: "center", position: "relative" }}>
                        <button onClick={() => setRenameCol(renameCol === c.id ? null : c.id)} title={t("noten.colOverview")}
                          style={{ width: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", border: "none", background: "none", cursor: "pointer", color: "var(--text2)", fontWeight: 500, fontSize: 12, padding: "8px 6px" }}>{c.name}</button>
                        {c.source_session_id && cvAktiv ? (
                          <Link to={`/cardvote/evaluation/${c.source_session_id}`} title={t("noten.fromCardvote")} onClick={(e) => e.stopPropagation()}
                            style={{ display: "inline-flex", color: "var(--accent)", padding: "0 2px" }}>
                            <Icon d={ICONS.chart} size={13} />
                          </Link>
                        ) : c.source_kind === "karten" && kartenAktiv ? (
                          <Link to={`/karten?tab=progress&class=${classId}`} title={t("noten.fromKarten")} onClick={(e) => e.stopPropagation()}
                            style={{ display: "inline-flex", color: C.success, padding: "0 2px" }}>
                            <Icon d={ICONS.chart} size={13} />
                          </Link>
                        ) : c.source_kind === "codedetektiv" ? (
                          <span title={t("noten.fromCd")} style={{ display: "inline-flex", color: "var(--text3)", padding: "0 2px" }}>
                            <Icon d={ICONS.chart} size={13} />
                          </span>
                        ) : null}
                        {renameCol === c.id && (
                          <ColMenu t={t} cat={c} classId={classId} kursId={kursId} topics={topics} kartenAktiv={kartenAktiv} cvAktiv={cvAktiv} kalenderAktiv={kalenderAktiv} onNachhol={runNachhol} onStats={() => setStatsCol(c)}
                            onRename={async (name, topicId, datum, optional) => { if (await call(() => fetch(`${API}/categories/${c.id}`, alsJson("PUT", { name, section_id: sec.id, position: c.position ?? i, topic_id: topicId, date: datum, optional })))) setRenameCol(null); }}
                            onDelete={() => {
                              setRenameCol(null);
                              // Spalte sofort raus, 5 s Undo; erst dann Server-Delete.
                              setSections((prev) => prev.map((x) => ({ ...x, categories: (x.categories || []).filter((cc) => cc.id !== c.id) })));
                              undoDelete({ message: t("undo.deleted", { name: c.name }), undo: () => load(classId), commit: async () => { await fetch(`${API}/categories/${c.id}`, { method: "DELETE" }).catch(() => {}); load(classId); } });
                            }}
                            onClose={() => setRenameCol(null)} />
                        )}
                      </div>
                    </th>
                    ); }),
                    bereich,
                  ];
                })}
              </tr>
            </thead>
            <tbody>
              {zeilen.map((s, si) => {
                if (!suchTreffer(s)) return null;
                // Was diese Zeile lesen darf, steht hier — aendert sich nichts davon, bleibt ihr
                // DOM unberuehrt. Ein Klick auf EINE Zelle zeichnete vorher alle 1200 neu.
                const zHier = zelle && (String(zelle).startsWith(`${s.student_id}:`) || String(zelle).startsWith(`sec:${s.student_id}:`)
                  || zelle === `end:${s.student_id}`) ? zelle : null;
                return (
                <ZeilenHuelle key={s.student_id} deps={[s, si, kinderKey, sections, fehlzeiten, collapsed, ordnungsKey, zeilenKey(s), zHier, qTag, qEin, agg,
                  fokusKind === String(s.student_id), kurz.an, t, stellen, form, stufung, susModus]}
                  zeile={() => (
                <tr style={fokusKind === String(s.student_id) ? { background: FOKUS_TON } : undefined}>
                  <td style={{ ...td, ...stickyL, textAlign: "left", padding: 0,
                    ...(fokusKind === String(s.student_id) ? { background: FOKUS_TON_DECKEND, boxShadow: "inset 3px 0 0 var(--accent)" } : null) }}>
                    <button onClick={() => setInfoFuer(s.student_id)} title={t("noten.studentInfo")}
                      style={{ width: "100%", textAlign: "left", padding: "6px 8px", border: "none", background: "none", color: "var(--text)", fontWeight: 500, cursor: "pointer", whiteSpace: "nowrap" }}>
                      {/* Nummer in fester Breite, rechtsbuendig: sonst faengt
                          „10. Jamiro" weiter rechts an als „7. Selina" und die
                          Namensspalte franst aus. */}
                      <span style={{ display: "inline-block", width: 26, textAlign: "right", color: "var(--text3)", fontWeight: 400, marginRight: 8, fontVariantNumeric: "tabular-nums" }}>{si + 1}.</span><span title={!susModus && notenFehlen(s.student_id) ? t("noten.notenFehlen") : undefined}
                        style={!susModus && notenFehlen(s.student_id) ? { background: `${C.warning}33`, borderRadius: 6, padding: "1px 6px", margin: "0 -6px" } : undefined}>{kurz.name(s.name)}</span>{s.niveau && !susModus && <span title={`${t("kurse.editLevels")}: ${s.niveau}`} style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: "var(--accent)" }}>{s.niveau}</span>}{s.le && !susModus && <span title={t("kurse.leHint")} style={{ marginLeft: 6, fontSize: 11, fontWeight: 700, color: C.warning }}>LE</span>}
                    </button>
                  </td>
                  {qTag && (
                    <td style={{ ...td, fontWeight: 600, background: "var(--bg2, rgba(0,0,0,0.02))", borderLeft: "2px solid var(--border3)" }}
                      title={t("noten.quartalNoteHint", { name: qName })}>
                      {quartalNote(s) != null ? deAnz(quartalNote(s)) : <span style={{ color: "var(--border2)" }}>·</span>}
                    </td>
                  )}
                  {secListe.map((sec) => {
                    const cols = zeigCats(sec);
                    const bereichTd = (
                      <td key={`sn-${sec.id}`} style={{ ...td, padding: 0, borderLeft: secZu(sec) ? "2px solid var(--border3)" : undefined, borderRight: "2px solid var(--border3)", background: "var(--bg2, rgba(0,0,0,0.02))" }}>
                        <NoteZelle t={t}
                          editing={zelle === `sec:${s.student_id}:${sec.id}`}
                          onEdit={() => setZelle(`sec:${s.student_id}:${sec.id}`)}
                          value={secNoteVon(s, sec.id)}
                          trend={trendVon(s.student_id, sec.categories || [])}
                          isOverride={istSecOverride(s, sec.id)}
                          onSave={(txt) => overrideSetzen(s.student_id, sec.id, txt)}
                          onCancel={() => setZelle(null)}
                          onReset={() => overrideReset(s.student_id, sec.id)} />
                      </td>
                    );
                    if (secZu(sec)) return [bereichTd];
                    if (cols.length === 0) return [<td key={`e-${sec.id}`} style={{ ...td, borderLeft: "2px solid var(--border3)" }}></td>, bereichTd];
                    return [
                      ...cols.map((c, i) => {
                        const id = `${s.student_id}:${c.id}`;
                        const wert = noteVon(s.student_id, c.id);
                        // Abwesend am Tag der Spalte: Toenung plus Balken
                        // links. Eine Toenung allein sieht nach Zebrastreifen
                        // aus, sobald zwei Spalten nebeneinander markiert sind.
                        // Nur ABWESENHEIT faerbt. Eine Verspaetung erklaert
                        // keine Note — das Kind war da und hat mitgeschrieben;
                        // sie stand nur als dritte Farbe in der Tabelle.
                        const stat = statusVon(s.student_id, c);
                        const statFarbe = (stat === "fehlt" || stat === "entsch") ? C.danger : null;
                        return (
                          <td key={c.id} data-spalte={c.id} title={statFarbe ? t(`anwesenheit.${stat}`) : undefined}
                            style={{ ...td, padding: 0, position: "relative", width: 56, minWidth: 56, maxWidth: 56, borderLeft: i === 0 ? "2px solid var(--border3)" : "1px solid var(--border)", borderRight: dividers.includes(c.id) ? "3px solid var(--accent)" : undefined,
                                     // Die Spalte der offenen Zelle; die Abwesenheit geht vor (sie ist eine Aussage, die Toenung nur Orientierung).
                                     ...(statFarbe ? { background: `${statFarbe}1f`, boxShadow: `inset 3px 0 0 ${statFarbe}` } : null),
                                     // Hier fehlt die Note: die Zelle selbst leuchtet, nicht nur der Name —
                                     // sonst sucht man in einer breiten Tabelle die Luecke.
                                     ...(!s.le && noteFehltIn(s.student_id, c) ? { background: `${C.warning}38`, boxShadow: `inset 0 0 0 2px ${C.warning}` } : null),
                                     // LE-Kind in einer Klassenarbeits-Spalte: die Zelle selbst ist markiert (schraffiert), nicht nur der Name.
                                     ...(s.le && c.source_work_id ? { background: "repeating-linear-gradient(135deg, var(--bg2) 0 6px, var(--bg3) 6px 12px)" } : null) }}>
                            {zelle === id
                              ? <Zelle initial={wert != null ? de(wert) : ""}
                                  onSave={(txt) => noteSetzen(s.student_id, c.id, txt)}
                                  onCancel={() => setZelle(null)}
                                  // Tab geht NACH UNTEN: man traegt eine Spalte
                                  // am Stueck ein (eine Arbeit, Kind fuer Kind),
                                  // nicht eine Zeile quer durch alle Spalten.
                                  // Enter tut dasselbe; seitwaerts kommt man mit
                                  // den Pfeiltasten oder per Klick.
                                  onTab={(txt, hoch) => {
                                    const ziel = darunter(s.student_id, c.id, hoch);
                                    noteSetzen(s.student_id, c.id, txt);
                                    setZelle(ziel);
                                  }}
                                  onEnter={(txt, hoch) => {
                                    const ziel = darunter(s.student_id, c.id, hoch);
                                    noteSetzen(s.student_id, c.id, txt);
                                    setZelle(ziel);
                                  }}
                                  onPfeil={(txt, zurueck) => {
                                    const ziel = nachbar(s.student_id, c.id, zurueck);
                                    noteSetzen(s.student_id, c.id, txt);
                                    setZelle(ziel);
                                  }} />
                              // Die Ecke haengt an der ZELLE, nicht am inneren
                              // Block: ist die Zeile hoeher (langer Name), sitzt
                              // der Block mittig und die Ecke rutschte mit.
                              : (<div>
                                  {/* Der Kommentar hängt nicht mehr allein an der
                                      kleinen Ecke: die Zelle ist 56 px breit, die
                                      Ecke 20 — wer den Kommentar wollte, traf die
                                      Note, und mit dem Finger fast immer. Jetzt
                                      öffnet ihn auch ein RECHTSKLICK auf der Zelle
                                      und ein LANGER DRUCK (halbe Sekunde) auf dem
                                      Handy. Die Ecke bleibt als Anzeige: ein
                                      vorhandener Kommentar muss sichtbar sein. */}
                                  <button onClick={() => setZelle(id)}
                                    onContextMenu={(ev) => { ev.preventDefault(); setKommentarFuer({ sid: s.student_id, cid: c.id, text: kommentarVon(s.student_id, c.id) }); }}
                                    onPointerDown={(ev) => {
                                      if (ev.pointerType === "mouse") return;
                                      const uhr = setTimeout(() => setKommentarFuer({ sid: s.student_id, cid: c.id, text: kommentarVon(s.student_id, c.id) }), 500);
                                      const aus = () => { clearTimeout(uhr); window.removeEventListener("pointerup", aus); window.removeEventListener("pointercancel", aus); window.removeEventListener("pointermove", aus); };
                                      window.addEventListener("pointerup", aus);
                                      window.addEventListener("pointercancel", aus);
                                      window.addEventListener("pointermove", aus);
                                    }}
                                    style={{ width: "100%", minHeight: 32, border: "none", background: "none", cursor: "text", color: "var(--text)", fontSize: 14, fontWeight: wert != null ? 600 : 400 }}>
                                    {wert != null ? de(wert) : (istNb(s.student_id, c.id) || (s.le && c.source_work_id)
                                      // LE-Kind in einer Klassenarbeits-Spalte: nicht benotet, nicht „leer".
                                      ? <span title={vermerk(s.student_id, c.id) === "X" ? t("noten.xHint") : t("kurse.leHint")} style={{ color: "var(--text3)", fontSize: 12, fontWeight: 700 }}>{istNb(s.student_id, c.id) ? vermerk(s.student_id, c.id) : "NB"}</span>
                                      : <span style={{ color: "var(--border2)" }}>·</span>)}
                                  </button>
                                  {/* Ecke oben rechts. Die Trefferflaeche ist 20 px
                                      gross, das Dreieck darin nur 9 — vorher war der
                                      Knopf so gross wie das Zeichen und kaum zu
                                      treffen, erst recht nicht mit dem Finger. Das
                                      Dreieck selbst faengt keine Klicks
                                      (pointerEvents: none), sonst zielt man auf
                                      seine schraege Kante. */}
                                  <button className="komm-ecke" title={kommentarVon(s.student_id, c.id) || t("noten.commentAdd")}
                                    aria-label={t("noten.commentAdd")}
                                    onClick={(ev) => { ev.stopPropagation(); setKommentarFuer({ sid: s.student_id, cid: c.id, text: kommentarVon(s.student_id, c.id) }); }}
                                    style={{ position: "absolute", top: 0, right: 0, width: 24, height: 24, padding: 0, border: "none", cursor: "pointer",
                                      background: "transparent", lineHeight: 0,
                                      // Ohne Kommentar blass statt unsichtbar: ein
                                      // Weg, den man nur kennt, wenn man ihn schon
                                      // kennt, ist keiner.
                                      opacity: kommentarVon(s.student_id, c.id) ? 1 : 0.35 }}>
                                    <span style={{ display: "block", width: 0, height: 0, pointerEvents: "none",
                                      // Dunkel statt Warnfarbe: auf der Markierung (gelb bei fehlender Note, rot bei Abwesenheit)
                                      // war ein gelbes Dreieck nicht mehr zu sehen.
                                      borderTop: `9px solid ${kommentarVon(s.student_id, c.id) ? "var(--text)" : "var(--text3)"}`,
                                      borderLeft: "9px solid transparent", marginLeft: 15 }} />
                                  </button>
                                </div>)}
                          </td>
                        );
                      }),
                      bereichTd,
                    ];
                  })}
                  <td style={{ ...td, padding: 0, borderLeft: "2px solid var(--border3)" }}>
                    {s.le ? (
                      <div title={t("noten.nbHint")} style={{ minHeight: 32, display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text3)", fontSize: 12, fontWeight: 700 }}>NB</div>
                    ) : (
                    <NoteZelle t={t} bold
                      editing={zelle === `end:${s.student_id}`}
                      onEdit={() => setZelle(`end:${s.student_id}`)}
                      value={endNoteVon(s)}
                      trend={trendVon(s.student_id, allCats)}
                      isOverride={istEndOverride(s)}
                      onSave={(txt) => overrideSetzen(s.student_id, null, txt)}
                      onCancel={() => setZelle(null)}
                      onReset={() => overrideReset(s.student_id, null)} />
                    )}
                    {!istEndOverride(s) && s.weighted !== null && s.unweighted_fallback && (
                      <div style={{ fontWeight: 400, fontSize: 11, color: C.warning }}>{t("noten.unweighted")}</div>
                    )}
                  </td>
                  <td style={td}>
                    <button onClick={() => setBeobFuer(s.student_id)} title={t("noten.obsHeading")}
                      style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", border: "none", background: "none", cursor: "pointer", color: s.observations ? "var(--accent)" : "var(--text3)", fontSize: 13, padding: 4, minWidth: 32, minHeight: 32 }}>
                      {s.observations || <Icon d={ICONS.plus} size={14} />}
                    </button>
                  </td>
                </tr>
                  )} />
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {/* Der Satz „Der Gesamtschnitt ist eine Rechenhilfe, keine Zeugnisnote"
          stand hier unter jeder Tabelle. Er beantwortet eine Frage, die sich
          beim Eintragen niemand stellt — und wer sie stellt, findet die
          Antwort in der Hilfe (help.nt.avg). Der Hinweis auf den Klick am
          Namen bleibt: den sieht man der Tabelle nicht an. */}
      {/* Was in eine Zelle darf — man sieht es der Tabelle nicht an (Wunsch des Nutzers). Der fruehere Satz
          „Klick auf einen Namen zeigt E-/G-Kurs und Förderbedarf" ist entfallen: der Dialog zeigt das nicht mehr. */}
      {/* Negativer Rand unten: der Hinweis darf in das untere Polster des Inhalts ragen — sonst blieb
          unter der Tabelle ein leerer Streifen, den die gemessene Tabellenhoehe frei hielt. */}
      <p style={{ fontSize: 12, color: "var(--text3)", marginTop: 8, marginBottom: -40, lineHeight: 1.6 }}>
        {t("noten.eingaben")}
      </p>

      {beobFuer && (
        <Beobachtungen t={t} student={summary.find((s) => s.student_id === beobFuer)} cats={allCats}
          entries={entries.filter((e) => e.student_id === beobFuer && e.kind === "observation")}
          onClose={() => setBeobFuer(null)}
          onSave={(b) => call(() => fetch(`${API}/entries`, alsJson("POST", { ...b, class_id: classId, kurs_id: kursId ?? null, term })))}
          onDelete={(id) => call(() => fetch(`${API}/entries/${id}`, { method: "DELETE" }))}
          onEdit={(id, b) => call(() => fetch(`${API}/entries/${id}/beobachtung`, alsJson("PATCH", b)))} />
      )}

      {kommentarFuer && (
        <Modal title={t("noten.commentTitle")} onClose={() => setKommentarFuer(null)}>
          <KommentarForm t={t} initial={kommentarFuer.text}
            onCancel={() => setKommentarFuer(null)}
            onSave={(txt) => kommentarSetzen(kommentarFuer.sid, kommentarFuer.cid, txt)} />
        </Modal>
      )}

      {/* Unten schwebend, damit sie beim Rollen durch die Tabelle nicht
          verschwindet. Fixiert = ohne Einfluss auf die gemessene Kopfhöhe
          (--kopf2/--spalte1), die hier empfindlich ist. */}
      <SpeicherBalken entwurf={entwurf} zeigen={autoSpeichern.zeigen} />

      {infoFuer && (
        <StudentInfo t={t} student={students.find((st) => st.id === infoFuer)} summary={sumOf(infoFuer)} sections={sections} entries={entries} classId={classId} kursId={kursId} agg={agg} term={term} dividers={dividers} onStrichSetzen={strichSetzen} onStrichLoeschen={strichLoeschen} onZeugnis={() => doZeugnisStudent(infoFuer)} onClose={() => setInfoFuer(null)} form={form} setForm={setFormPersist} />
      )}
    </div>
  );
}

// Zeilen, die unter dem aktiven Notenfeld sichtbar bleiben sollen, plus Platz
// fuer die schwebende Speicherleiste, die ueber der Tastatur liegt.
const FREIE_ZEILEN = 3;
const LEISTE_PX = 64;

// Eine Tabellenzeile, die sich nur neu zeichnet, wenn sich eine ihrer Abhaengigkeiten aendert.
// `zeile` ist die Zeichenfunktion der LETZTEN Darstellung — gilt eine Zeile als unveraendert,
// bleiben auch ihre Handler die von damals; das ist unschaedlich, weil alles, was sie lesen
// (Zustand der Zeile, Kinder, Spalten, Fehlzeiten, Reihenfolge), in `deps` steht und
// `entwurf.setz` mit einer Funktion arbeitet (nie mit einem alten Stand).
const ZeilenHuelle = memo(function ZeilenHuelle({ zeile }) { return zeile(); },
  (a, b) => a.deps.length === b.deps.length && a.deps.every((v, i) => Object.is(v, b.deps[i])));

function scrollBehaelter(el) {
  for (let p = el?.parentElement; p && p !== document.body; p = p.parentElement) {
    const oy = getComputedStyle(p).overflowY;
    if ((oy === "auto" || oy === "scroll") && p.scrollHeight > p.clientHeight) return p;
  }
  return null;
}

function platzDarunter(feld) {
  if (!feld || typeof window === "undefined") return undefined;
  const vv = window.visualViewport;
  const pruefen = () => {
    const zeile = feld.closest("tr") || feld;
    const r = zeile.getBoundingClientRect();
    // visualViewport liefert Koordinaten im Layout-Viewport; getBoundingClientRect
    // ebenfalls — die sichtbare Unterkante ist also offsetTop + height.
    const unten = vv ? vv.offsetTop + vv.height : window.innerHeight;
    const soll = r.bottom + FREIE_ZEILEN * r.height + LEISTE_PX;
    const box = scrollBehaelter(zeile);
    // Nie weiter schieben, als die Zeile oben Platz hat: unter Navigation bzw. stehendem
    // Tabellenkopf. Sonst verschwand mit offener Tastatur genau die Zeile, in der man tippt.
    const kopf = zeile.closest("table")?.tHead?.getBoundingClientRect().height || 0;
    const oben = Math.max((vv ? vv.offsetTop : 0) + 52, box ? box.getBoundingClientRect().top : 0) + kopf;
    const fehlt = Math.min(soll - unten, r.top - oben);
    if (fehlt <= 1) return;
    if (box) box.scrollBy({ top: fehlt });
    else window.scrollBy({ top: fehlt });
  };
  const t1 = setTimeout(pruefen, 50);
  const t2 = setTimeout(pruefen, 400);   // Tastatur ist dann meist ganz oben
  vv?.addEventListener("resize", pruefen);
  return () => { clearTimeout(t1); clearTimeout(t2); vv?.removeEventListener("resize", pruefen); };
}

// Eingabefeld einer Notenzelle. Nur 1–6 mit einer Nachkommastelle ist tippbar:
// vorher liess sich „42" eintragen, und das Speichern schlug still fehl.
//
// Bewegung: Tab und Enter gehen nach UNTEN (eine Spalte am Stueck eintragen —
// so arbeitet man eine Arbeit ab), mit Shift jeweils nach oben. Seitwaerts geht
// es mit den Pfeiltasten, aber erst am Rand des Feldes, damit man im Text noch
// navigieren kann.
function Zelle({ onSave, onCancel, onTab, onEnter, onPfeil, initial = "" }) {
  const ref = useRef(null);
  const weiter = useRef(false);   // Tab hat schon gespeichert — onBlur nicht doppelt
  useEffect(() => { ref.current?.focus(); ref.current?.select(); }, []);
  // Unter dem Feld bleiben immer drei Zeilen frei: wer auf dem Handy eine Spalte
  // abarbeitet, stand sonst nach ein paar Kindern mit dem Feld direkt ueber der
  // Tastatur und musste zwischendurch selbst scrollen. Gemessen wird am
  // SICHTBAREN Ausschnitt (visualViewport) — die Tastatur verkleinert ihn, das
  // Fenster nicht. Die Tastatur kommt erst nach dem Fokus, deshalb auch beim
  // Groessenwechsel des Ausschnitts.
  useEffect(() => { return platzDarunter(ref.current); }, []);
  return (
    <input ref={ref} defaultValue={initial} size={1} inputMode="decimal" maxLength={4}
      onInput={(e) => {
        // Buchstaben: NB (nicht bewertet) und X (keine Note erhalten). Vorher filterte das Feld jeden Buchstaben
        // heraus — die Vermerke, die unter der Tabelle stehen, liessen sich gar nicht eintippen.
        const roh = e.target.value;
        if (/^[a-z]/i.test(roh.trim())) {
          e.target.value = roh.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 2);
          return;
        }
        // Zahl: eine Ziffer 1–6, dahinter bis zu zwei Nachkommastellen (2,3 oder 2,75).
        let v = roh.replace(".", ",").replace(/[^0-9,]/g, "");
        const teile = v.split(",");
        v = teile.length > 1 ? `${teile[0].slice(0, 1)},${teile.slice(1).join("").slice(0, 2)}` : v.slice(0, 1);
        if (v && !/^[1-6]/.test(v)) v = "";
        e.target.value = v;
      }}
      onBlur={(e) => { if (weiter.current) return; if (e.target.value.trim() || initial) onSave(e.target.value); else onCancel(); }}
      onKeyDown={(e) => {
        // Enter: dieselbe Spalte, naechstes Kind (so wird eine Spalte
        // abgearbeitet). Tab: dieselbe Zeile, naechste Spalte. Beides ohne
        // Sprung ueber den Rand hinaus — dort schliesst das Feld einfach.
        if (e.key === "Enter") {
          if (onEnter) { e.preventDefault(); weiter.current = true; onEnter(e.target.value, e.shiftKey); }
          else onSave(e.target.value);
        }
        if (e.key === "Escape") onCancel();
        if (e.key === "Tab" && onTab) { e.preventDefault(); weiter.current = true; onTab(e.target.value, e.shiftKey); }
        // Seitwaerts nur mit den Pfeiltasten — und nur, wenn der Cursor schon am
        // Rand des Feldes steht, sonst waere das Bewegen im Text unmoeglich.
        if ((e.key === "ArrowRight" || e.key === "ArrowLeft") && onPfeil) {
          const feld = e.target;
          const amRand = e.key === "ArrowRight"
            ? feld.selectionStart === feld.value.length
            : feld.selectionStart === 0;
          if (amRand && feld.selectionStart === feld.selectionEnd) {
            e.preventDefault(); weiter.current = true; onPfeil(feld.value, e.key === "ArrowLeft");
          }
        }
        // Hoch/runter: dieselbe Spalte, voriges/naechstes Kind. Ein einzeiliges
        // Zahlenfeld kennt keine senkrechte Cursor-Bewegung, das Abfangen ist
        // also gefahrlos — zusammen mit ←/→ ist die ganze Tabelle mit den
        // Pfeiltasten begehbar.
        if ((e.key === "ArrowDown" || e.key === "ArrowUp") && onEnter) {
          e.preventDefault(); weiter.current = true; onEnter(e.target.value, e.key === "ArrowUp");
        }
      }}
      placeholder="2,3"
      style={{ width: "100%", minHeight: 32, border: "2px solid var(--accent)", borderRadius: CONTROL_R, background: "var(--input-bg, var(--bg))", color: "var(--text)", textAlign: "center", fontSize: 14, padding: 0, boxSizing: "border-box" }} />
  );
}

// Bereichs- oder Endnote: zeigt den Schnitt, per Klick ueberschreibbar, mit
// Kreuz wieder auf den Schnitt zuruecksetzbar. Ueberschriebene Note steht in
// Akzentfarbe, damit „gerechnet" und „gesetzt" unterscheidbar bleiben.
function TrendPfeil({ t, trend }) {
  if (trend == null) return null;
  const [zeichen, farbe, titel] = trend > 0 ? ["↗", C.success, "noten.trendBesser"] : trend < 0 ? ["↘", C.danger, "noten.trendSchlechter"] : ["→", "var(--text3)", "noten.trendGleich"];
  return <span title={t(titel)} aria-label={t(titel)} style={{ color: farbe, fontWeight: 700, fontSize: 14, marginLeft: 2 }}>{zeichen}</span>;
}

function NoteZelle({ t, editing, onEdit, value, isOverride, onSave, onCancel, onReset, bold, trend = null }) {
  if (editing) return <Zelle initial={value != null ? de(value) : ""} onSave={onSave} onCancel={onCancel} />;
  return (
    <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 2, minHeight: 32 }}>
      <button onClick={onEdit} title={t("noten.overrideHint")}
        style={{ border: "none", background: "none", cursor: "pointer", color: isOverride ? "var(--accent)" : "var(--text)", fontWeight: bold ? 700 : 600, fontSize: 14, padding: "0 2px" }}>
        {value != null ? deAnz(value) : <span style={{ color: "var(--border2)" }}>·</span>}
      </button>
      <TrendPfeil t={t} trend={trend} />
      {isOverride && (
        <button onClick={onReset} className="icon-btn" style={{ ...iconBtn, padding: 1 }} title={t("noten.overrideReset")} aria-label={t("noten.overrideReset")}>
          <Icon d={ICONS.close} color={C.danger} size={12} />
        </button>
      )}
    </div>
  );
}

// Notenverteilung: das gemeinsame Feld (components/Verteilung.jsx). Die Stufung kommt
// aus dem Zahnrad und ist nur der Startwert des Ganz/Teilnoten-Schalters.
function NotenVerteilung({ werte, stufung }) {
  // Ganz/Halb/Teilnoten stellt das Ansicht-Menue ein — ein zweiter Schalter daneben waere dieselbe Frage zweimal.
  return <Verteilung noten={werte} stufung={stufung} ohneFein />;
}

// Statistische Auswertung der Halbjahresnoten — analog CardVote: Kennzahlen und
// Notenverteilung ueber die effektiven Endnoten (manuell gesetzt schlaegt
// Schnitt). Rein deskriptiv, keine Zeugnisnote.
function NotenStatistik({ noten, stufung, stellen = 2, t }) {
  noten = (noten || []).filter((v) => v != null);
  if (noten.length < 2) return null;
  const avg = mittel(noten);
  // Streuung aus der gemeinsamen Quelle: sie teilt durch n−1 (Stichprobe), hier
  // stand n (Grundgesamtheit). Dieselbe Kennzahl hatte damit je nach Seite einen
  // anderen Wert — bei kleinen Klassen sichtbar (bei 20 Noten rund 3 % Unter-
  // schied). Eine Klasse ist eine Stichprobe des Koennens, nicht die ganze Welt.
  const median = medianVon(noten);
  const sd = streuung(noten);
  // Kachel kommt aus Icons.jsx (StatCard) — hier stand eine vierte Fassung
  // derselben Sache (Wert gross, Beschriftung klein, getoente Flaeche). Der
  // Umschlag traegt nur die Breitenverteilung der Zeile.
  const tile = (label, value) => (
    <div style={{ flex: "1 0 auto", minWidth: 80 }}><StatCard label={label} value={value} /></div>
  );
  return (
    <div style={{ padding: 16, background: "var(--card)", borderRadius: cardStyle.borderRadius, border: "1px solid var(--border)", marginBottom: 16 }}>
      <div style={{ fontSize: 14, fontWeight: 700, color: "var(--text)", marginBottom: 12 }}>{t("noten.statTitle")}</div>
      {/* Nachkommastellen wie in der Tabelle (Ansicht) — vorher fest zwei. */}
      {/* Kennzahlen links, Verteilung daneben: untereinander war das Feld doppelt so hoch und schob
          die Tabelle aus dem Bild. Auf schmalem Fenster bricht es um. */}
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "stretch" }}>
        <div style={{ flex: "0 1 140px", display: "flex", flexDirection: "column", gap: 8, justifyContent: "space-between" }}>
          {tile(t("noten.statAvg"), kommaRund(avg, stellen))}
          {tile(t("noten.statMedian"), kommaRund(median, stellen))}
          {tile(t("noten.statSd"), `±${kommaRund(sd, stellen)}`)}
        </div>
        <div style={{ flex: "1 1 280px", minWidth: 0 }}>
          <NotenVerteilung werte={noten} stufung={stufung} />
        </div>
      </div>
    </div>
  );
}

// Einfaches modales Popup fuer die Anlage-Formulare (Abschnitt/Spalte).
function Modal({ title, onClose, children, overlayStyle }) {
  return <UiModal onClose={onClose} width={400} title={title} overlayStyle={overlayStyle}>{children}</UiModal>;
}

function SectionForm({ t, onSave, onCancel, initial }) {
  const [name, setName] = useState(initial?.name || "");
  const [weight, setWeight] = useState(initial?.weight ?? "");
  return (
    <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap", alignItems: "center" }}>
      <input value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder={t("noten.newSection")}
        style={{ flex: 1, minWidth: 220, ...inp }} onKeyDown={(e) => { if (e.key === "Escape") onCancel(); }} />
      <input type="number" min={0} max={100} value={weight} onChange={(e) => setWeight(e.target.value)} placeholder="%" style={{ width: 80, ...inp }} />
      <button onClick={() => name.trim() && onSave({ name: name.trim(), weight: Number(weight) || 0 })} style={btnPrimary}>{t("common.save")}</button>
      <button onClick={onCancel} style={btnSecondary}>{t("common.abort")}</button>
    </div>
  );
}

// Import einer Code-Detektiv-Session als Notenspalte: Session + Abschnitt waehlen,
// der Server matcht die (frei getippten) Spielernamen gegen die SuS des Kurses und
// rechnet geloeste Raetsel in eine Note. Nicht zuordenbare Namen werden gemeldet.
function CodeSessionImport({ t, classId, kursId, sections, onClose, onDone }) {
  const [list, setList] = useState(null);
  const [sessionId, setSessionId] = useState("");
  const [sectionId, setSectionId] = useState(sections[0] ? String(sections[0].id) : "");
  const [name, setName] = useState(`Code-Detektiv ${new Date().toLocaleDateString()}`);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [unmatched, setUnmatched] = useState(null);

  useEffect(() => {
    fetch("/api/noten/code-sessions").then((r) => (r.ok ? r.json() : [])).then((d) => {
      const l = Array.isArray(d) ? d : [];
      setList(l);
      if (l[0]) setSessionId(String(l[0].id));
    }).catch(() => setList([]));
  }, []);

  const submit = async () => {
    if (!sessionId) { setErr(t("noten.fromCdNoSession")); return; }
    if (!sectionId || !name.trim()) { setErr(t("noten.columnName")); return; }
    setBusy(true); setErr("");
    const res = await fetch("/api/noten/import-code-session", alsJson("POST", { code_session_id: Number(sessionId), class_id: classId, kurs_id: kursId, section_id: Number(sectionId), column_name: name.trim() })).catch(() => null);
    setBusy(false);
    if (res && res.ok) {
      const b = await res.json().catch(() => ({}));
      if ((b.unmatched || []).length) { setUnmatched(b.unmatched); return; }
      onDone();
    } else { const b = res ? await res.json().catch(() => ({})) : {}; setErr(typeof b.detail === "string" ? b.detail : t("common.notWork")); }
  };

  if (unmatched) return (
    <div>
      <p style={{ fontSize: 14, color: "var(--text2)", marginBottom: 12 }}>{t("noten.fromCdDone", { n: unmatched.length })}</p>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginBottom: 16 }}>
        {unmatched.map((n) => <span key={n} style={{ ...chipStyle, fontSize: 13, padding: "3px 9px", background: "var(--bg2)", color: "var(--text3)" }}>{n}</span>)}
      </div>
      <button onClick={onDone} style={btnPrimary}>{t("common.ok")}</button>
    </div>
  );

  if (list === null) return <p style={{ fontSize: 13, color: "var(--text3)" }}>…</p>;
  if (list.length === 0) return (
    <div><p style={{ fontSize: 14, color: "var(--text2)" }}>{t("noten.fromCdEmpty")}</p>
      <button onClick={onClose} style={{ ...btnSecondary, marginTop: 12 }}>{t("common.abort")}</button></div>
  );

  const lbl = { fontSize: 13, color: "var(--text2)", margin: "12px 0 5px" };
  return (
    <div>
      <div style={{ ...lbl, marginTop: 0 }}>{t("noten.fromCdSession")}</div>
      <select value={sessionId} onChange={(e) => setSessionId(e.target.value)} style={{ ...selectStyle, width: "100%" }}>
        {list.map((s) => <option key={s.id} value={s.id}>{s.code} · {t("noten.fromCdMeta", { players: s.players, puzzles: s.puzzles })}</option>)}
      </select>
      <div style={lbl}>{t("karten.masterySection")}</div>
      <select value={sectionId} onChange={(e) => setSectionId(e.target.value)} style={{ ...selectStyle, width: "100%" }}>
        {sections.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
      </select>
      <div style={lbl}>{t("noten.columnName")}</div>
      <input value={name} onChange={(e) => setName(e.target.value)} style={inp} />
      {err && <p style={{ color: C.danger, fontSize: 13, marginTop: 12 }}>{err}</p>}
      <DialogFuss onSpeichern={submit} onAbbrechen={onClose} aus={busy} />
    </div>
  );
}

// Kompaktes Kebab-Menue: haelt Spalte-hinzufuegen, Umbenennen und Loeschen,
// damit der Abschnittskopf schmal bleibt.
function SectionMenu({ t, sec, onEdit, onDelete, onAddCol, onOpen }) {
  const [open, setOpenRoh] = useState(false);
  // Nach oben melden: die Kopfzelle muss sich ueber ihre Nachbarn legen,
  // solange das Menue offen ist. Alle Kopfzellen kleben (z-index 2) und bilden
  // damit eigene Stapel — ohne das lag der Text der Nachbarzelle ueber dem
  // Menue und schluckte die Klicks.
  const setOpen = (v) => { setOpenRoh(v); onOpen?.(typeof v === "function" ? v(open) : v); };
  const [edit, setEdit] = useState(false);
  if (edit) {
    return (
      <span onClick={(e) => e.stopPropagation()} style={{ ...popoverPanel, position: "absolute", zIndex: 10, top: 50, left: 0, padding: 8 }}>
        <SectionForm t={t} initial={sec} onCancel={() => setEdit(false)} onSave={(b) => { onEdit(b); setEdit(false); }} />
      </span>
    );
  }
  const item = { display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "7px 10px", border: "none", background: "none", cursor: "pointer", color: "var(--text)", fontSize: 13, textAlign: "left", fontWeight: 400 };
  return (
    <span style={{ position: "relative", display: "inline-flex" }} onClick={(e) => e.stopPropagation()}>
      <button onClick={() => setOpen((o) => !o)} className="icon-btn" style={{ ...iconBtn, padding: 1 }} title={t("common.options")} aria-label={t("common.options")}><Icon d={ICONS.more} size={15} /></button>
      {open && (
        <>
          <span onClick={() => setOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 9 }} />
          <Popover align="right" style={{ zIndex: 10, top: 24, minWidth: 168, padding: 4 }}>
            <button style={item} onClick={() => { setOpen(false); onAddCol(); }}><Icon d={ICONS.plus} size={14} color="var(--accent)" /> {t("noten.addColumn")}</button>
            <button style={item} onClick={() => { setOpen(false); setEdit(true); }}><Icon d={ICONS.edit} size={14} /> {t("common.edit")}</button>
            <button style={{ ...item, color: C.danger }} onClick={() => { setOpen(false); onDelete(); }}><Icon d={ICONS.trash} size={14} color={C.danger} /> {t("common.delete")}</button>
          </Popover>
        </>
      )}
    </span>
  );
}

// Kleine Uebersicht zur Spalte: Anlagedatum plus Umbenennen/Loeschen.
function ColMenu({ t, cat, onStats, onRename, onDelete, onClose, classId, kursId = null, topics = [], onNachhol, kartenAktiv, cvAktiv, kalenderAktiv = false }) {
  const [name, setName] = useState(cat.name);
  const [topicId, setTopicId] = useState(cat.topic_id ?? "");
  const [datum, setDatum] = useState(cat.date || "");
  const [optional, setOptional] = useState(!!cat.optional);
  // Das Thema der Stunde steht im Kalender — es hier ein zweites Mal
  // auszuwählen ist Abtippen. Vorgeschlagen wird nur, was noch leer ist: eine
  // von Hand getroffene Wahl wird nie überschrieben, und ändern lässt sich der
  // Vorschlag wie jede andere Auswahl.
  useEffect(() => {
    if (!kalenderAktiv || !datum || topicId) return;
    let ab = false;
    const tag = parseYmd(datum);
    if (!tag) return;
    const frm = new Date(tag); frm.setHours(0, 0, 0, 0);
    const to = new Date(tag); to.setHours(23, 59, 59, 0);
    hol(`/api/kalender/entries?frm=${frm.toISOString()}&to=${to.toISOString()}`, [])
      .then((liste) => {
        if (ab || !Array.isArray(liste)) return;
        const passt = liste.find((e) => e.topic_id
          && (kursId ? e.kurs_id === kursId : true)
          && (e.class_id === classId || e.kurs_id === kursId));
        if (passt) setTopicId(String(passt.topic_id));
      })
      .catch(() => { /* ohne Kalenderdaten bleibt die Auswahl leer */ });
    return () => { ab = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [datum, kalenderAktiv]);
  const angelegt = cat.created_at ? new Date(cat.created_at).toLocaleDateString("de-DE") : "—";
  // Siehe core/topics.js: Beschriftung und Reihenfolge kommen von dort, damit
  // dieselbe Auswahl ueberall gleich heisst und gleich sortiert ist.
  const themen = themenIndex(topics);
  const kursObj = useKurs(kursId);
  // Leerer Name ist erlaubt, WENN ein Datum dasteht: dann ist das Datum der
  // Name („09.02.26"). Vorher tat der Knopf in dem Fall gar nichts — man loescht
  // den Titel, tippt ein Datum und nichts passiert.
  const save = () => {
    const titel = name.trim() || datumKurz(datum);
    if (!titel) return;
    onRename(titel, topicId === "" ? null : Number(topicId), datum || null, optional);
  };
  return (
    <>
      <span onClick={onClose} style={{ position: "fixed", inset: 0, zIndex: 9 }} />
      <Popover align="center" onClick={(e) => e.stopPropagation()} style={{ zIndex: 10, top: 26, minWidth: 210, padding: 12, textAlign: "left", fontWeight: 400 }}>
        <div style={{ fontSize: 11, color: "var(--text3)", marginBottom: 8 }}>{t("noten.colCreated")}: {angelegt}</div>
        {/* Zu einer Klassenarbeit verknuepft: „Details" ist die Arbeit selbst. */}
        {cat.source_work_id ? (
          <Link to={`/auswertung?tab=klassenarbeit&class=${classId}${kursId ? `&kurs=${kursId}` : ""}&work=${cat.source_work_id}`} onClick={onClose}
            style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, width: "100%", marginBottom: 12, padding: "7px 9px", fontSize: 13, fontWeight: 600, borderRadius: CONTROL_R, border: "1px solid var(--border2)", background: "var(--bg2)", color: "var(--text)", cursor: "pointer", textDecoration: "none" }}>
            <Icon d={ICONS.chart} size={14} color="var(--accent)" />{t("noten.colDetails")}
          </Link>
        ) : cat.source_session_id && cvAktiv ? (
          /* Aus einem CardVote-Test: „Details" ist dessen Auswertung. */
          <Link to={`/cardvote/evaluation/${cat.source_session_id}`} onClick={onClose}
            style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, width: "100%", marginBottom: 12, padding: "7px 9px", fontSize: 13, fontWeight: 600, borderRadius: CONTROL_R, border: "1px solid var(--border2)", background: "var(--bg2)", color: "var(--text)", cursor: "pointer", textDecoration: "none" }}>
            <Icon d={ICONS.chart} size={14} color="var(--accent)" />{t("noten.colDetails")}
          </Link>
        ) : (<button onClick={() => { onStats(); onClose(); }} style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 6, width: "100%", marginBottom: 12, padding: "7px 9px", fontSize: 13, fontWeight: 600, borderRadius: CONTROL_R, border: "1px solid var(--border2)", background: "var(--bg2)", color: "var(--text)", cursor: "pointer" }}>
          <Icon d={ICONS.chart} size={14} color="var(--accent)" />{t("noten.colDetails")}
        </button>
        )}
        {/* Kein „Vergleichen" mehr an der Spalte. Es war für Klassenarbeiten
            gedacht („dieselbe Arbeit in den anderen Fach-Klassen") und stand
            trotzdem an jeder Spalte: für eine mündliche Note am 07.09. gibt es
            keine gleichnamige Arbeit anderswo, und der Verlauf daneben stellte
            mündliche Noten neben Arbeiten. Klassenarbeiten haben ihren
            Vergleich als eigene Seite (/auswertung/vergleich); was diese eine
            Spalte hergibt, steht unter „Details". */}
        <div style={{ display: "flex", gap: 4, alignItems: "center", marginBottom: 12 }}>
          <input value={name} onChange={(e) => setName(e.target.value)} autoFocus
            placeholder={datumKurz(datum) || t("noten.colName")}
            onKeyDown={(e) => { if (e.key === "Enter") save(); if (e.key === "Escape") onClose(); }}
            style={{ ...toolbarInput, width: "100%" }} />
        </div>
        <div style={{ marginBottom: 12 }}>
          <div style={{ fontSize: 11, color: "var(--text3)", marginBottom: 4 }}>{t("noten.colDate")}</div>
          {/* Ein natives <input type=date> laesst sich nur umstaendlich wieder
              leeren (der eingebaute Loesch-Knopf ist winzig und fehlt auf dem
              Handy ganz). Deshalb ein sichtbares × daneben — nur, wenn ein
              Datum steht. */}
          <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} style={{ ...toolbarInput, flex: 1, minWidth: 0 }} />
            {datum && <button type="button" onClick={() => setDatum("")} className="icon-btn" style={{ ...iconBtn, padding: 6, minWidth: 32, minHeight: 32, flexShrink: 0 }} title={t("noten.colDateClear")} aria-label={t("noten.colDateClear")}><Icon d={ICONS.close} size={18} /></button>}
          </div>
        </div>
        {topics.length > 0 && (
          <div style={{ marginBottom: 12 }}>
            <div style={{ fontSize: 11, color: "var(--text3)", marginBottom: 4 }}>{t("noten.colTopic")}</div>
            <SuchSelect value={topicId} onChange={setTopicId} leerLabel={t("noten.colTopicNone")}
              style={{ width: "100%" }}
              optionen={themenFuerKurs(themen, kursObj, topicId ? [Number(topicId)] : []).map((tp) => ({ wert: String(tp.id), label: themen.auswahlLabel(tp) }))} />
          </div>
        )}
        {/* Freiwillige Abgabe: fehlende Noten werden in dieser Spalte nicht hervorgehoben. */}
        <label style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12, fontSize: 13, cursor: "pointer" }}>
          <input type="checkbox" checked={optional} onChange={(e) => setOptional(e.target.checked)} />
          <span title={t("noten.colOptionalHint")}>{t("noten.colOptional")}</span>
        </label>
        {!cat.source_session_id && cat.source_kind === "karten" && kartenAktiv && (
          <Link to={`/karten?tab=progress&class=${classId}`} onClick={onClose}
            style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", marginBottom: 12, padding: "6px 8px", fontSize: 13, fontWeight: 600, borderRadius: CONTROL_R, border: "1px solid var(--border2)", background: "var(--bg)", color: C.success, textDecoration: "none", boxSizing: "border-box" }}>
            <Icon d={ICONS.chart} size={14} color={C.success} />{t("noten.fromKarten")}
          </Link>
        )}
        {cat.source_kind === "codedetektiv" && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", marginBottom: 12, padding: "6px 8px", fontSize: 13, fontWeight: 600, borderRadius: CONTROL_R, border: "1px solid var(--border2)", background: "var(--bg)", color: "var(--text3)", boxSizing: "border-box" }}>
            <Icon d={ICONS.chart} size={14} color="var(--text3)" />{t("noten.fromCd")}
          </div>
        )}
        <div style={{ display: "flex", gap: 6, justifyContent: "space-between", alignItems: "center" }}>
          <button onClick={save} style={{ ...btnPrimary, padding: "5px 12px", fontSize: 12 }}>{t("common.save")}</button>
          <button onClick={onDelete} className="icon-btn" style={{ ...iconBtn, padding: 4 }} title={t("common.delete")} aria-label={t("common.delete")}><Icon d={ICONS.trash} color={C.danger} size={14} /></button>
        </div>
      </Popover>
    </>
  );
}

// Datumswahl ueber ein natives <input type=date>, transparent ueber dem
// Kalender-Icon: auf dem iPhone erscheinen so die Datumsraeder. Setzt den
// Spaltennamen auf TT.MM.JJJJ, der Name bleibt aber frei editierbar.

function ColForm({ t, onSave, onCancel, initial = "", vorschlag = "", initialDatum = "" }) {
  const [name, setName] = useState(initial);
  // Das Datum ist eine EIGENSCHAFT der Spalte, kein Namensbestandteil: „KA
  // 02.03.2026" als Zeichenkette kann niemand sortieren oder auswerten. Der
  // Kopf zeigt weiter nur den Titel.
  const [datum, setDatum] = useState(initialDatum);
  // Leer abschicken ist erlaubt. Steht ein Datum da, IST das der Name — genau
  // so heissen die meisten Spalten ohnehin („09.02.26"). Ohne beides gibt es
  // „Spalte 3" (der Vorschlag zaehlt die vorhandenen mit). Vorher passierte auf
  // OK gar nichts — ein Knopf, der stumm bleibt, sieht aus wie ein Fehler.
  // Weder Titel noch Datum: dann ist heute gemeint. Der Vorschlag „Spalte 3"
  // sagt nichts ueber die Leistung — das Datum schon, und es fuellt zugleich
  // die Eigenschaft, nach der der Verlauf sortiert.
  const nimm = () => {
    // Ortszeit: mit toISOString() trug eine abends angelegte Spalte das Datum
    // von morgen.
    const heute = ymd(new Date());
    const tag = datum || (name.trim() ? "" : heute);
    onSave(name.trim() || datumKurz(tag) || vorschlag || t("noten.colName"), tag || null);
  };
  return (
    <div style={{ display: "flex", gap: 8, marginTop: 4, alignItems: "center", flexWrap: "wrap" }} onClick={(e) => e.stopPropagation()}>
      {/* data-spalte: der Platzhalter ist jetzt der Namensvorschlag („Spalte 3")
          und taugt nicht mehr als Kennzeichen fuer den Browser-Test. */}
      <input data-spalte="name" value={name} onChange={(e) => setName(e.target.value)} autoFocus placeholder={vorschlag || t("noten.colName")}
        onKeyDown={(e) => { if (e.key === "Enter") nimm(); if (e.key === "Escape") onCancel(); }}
        style={{ ...toolbarInput, flex: 1, minWidth: 120 }} />
      <input type="date" value={datum} onChange={(e) => setDatum(e.target.value)} title={t("noten.colDate")} aria-label={t("noten.colDate")}
        style={toolbarInput} />
      {datum && <button type="button" onClick={() => setDatum("")} className="icon-btn" style={{ ...iconBtn, padding: 6 }} title={t("noten.colDateClear")} aria-label={t("noten.colDateClear")}><Icon d={ICONS.close} size={18} /></button>}
      <button onClick={nimm} style={toolbarBtnPrimary}>OK</button>
      <button onClick={onCancel} className="icon-btn" style={{ ...iconBtn, padding: 6 }} title={t("common.abort")} aria-label={t("common.abort")}><Icon d={ICONS.close} size={20} /></button>
    </div>
  );
}

/**
 * Zweizeiliger Tabellenkopf, der beim Scrollen stehen bleibt.
 *
 * `position: sticky` braucht einen Scroll-Container als Bezug — deshalb der
 * eigene Rahmen. Und die ZWEITE Kopfzeile muss um die Hoehe der ersten tiefer
 * kleben, sonst liegen beide aufeinander und die erste Datenzeile schiebt sich
 * darunter. Die Hoehe wird gemessen, nicht geraten: sie haengt am Inhalt.
 *
 * Beide Tabellen der Seite (Halbjahr und Jahr) nutzen denselben Haken — die
 * Jahresansicht hatte den Mechanismus zuerst nicht und sah genau so kaputt aus.
 */
function useKlebenderKopf(abhaengig) {
  const rahmenRef = useRef(null);
  const kopf1Ref = useRef(null);
  // Ohne Angabe bei jedem Render (Klassenarbeit). Die Noten geben einen Schluessel
  // mit: das Messen erzwingt ein Layout der ganzen Tabelle, und das nach JEDEM
  // Klick war ein Teil der Traegheit — der ResizeObserver unten meldet jede echte
  // Groessenaenderung ohnehin selbst.
  useLayoutEffect(() => {
    const zeile = kopf1Ref.current, rahmen = rahmenRef.current;
    if (!zeile || !rahmen) return undefined;
    // offsetHeight, nicht getBoundingClientRect: die Tabelle kann gezoomt sein, und `top` wird mitgezoomt —
    // aus gezoomten Pixeln wurde so ein Spalt. Gemessen wird eine ZELLE, nicht die Zeile: ein ResizeObserver meldet Tabellenzeilen nicht in jedem
    // Browser, der Versatz blieb alt und zwischen den Kopfzeilen schien der Inhalt durch. Abgerundet minus
    // eins: lieber ein Pixel Ueberlappung als ein Spalt.
    const zelle = zeile.querySelector("th:not([rowspan])") || zeile;
    const mess = () => {
      rahmen.style.setProperty("--kopf2", `${zelle.offsetHeight - 1}px`);
      // Breite der klebenden Namensspalte — siehe StickyMitte.
      const erste = zeile.querySelector("th");
      if (erste) rahmen.style.setProperty("--spalte1", `${erste.offsetWidth}px`);
    };
    mess();
    const beob = new ResizeObserver(mess);
    beob.observe(zelle);
    beob.observe(zeile.closest("table") || zeile);
    return () => beob.disconnect();
  }, abhaengig === undefined ? undefined : [abhaengig]);
  useFensterHoehe(rahmenRef);
  return { rahmenRef, kopf1Ref, th2: { ...th, top: "var(--kopf2, 0px)" } };
}

// Die Tabelle bekommt genau so viel Hoehe, dass alles darunter (Eingabehinweis, Fusszeile) noch ins Fenster passt:
// die SEITE scrollt nicht mehr, nur die Tabelle in sich — Kopf und Namen bleiben stehen. Gemessen statt fest
// („100vh − 210px" stimmte nur fuer eine bestimmte Leiste und schob die Fusszeile aus dem Bild). Auf dem Handy
// gilt dasselbe; mindestens 240 px, damit auf sehr kleinen Fenstern noch Zeilen zu sehen sind.
function useFensterHoehe(rahmenRef) {
  // Der Rahmen entsteht erst, wenn die Daten da sind — also bei jedem Rendern nachsehen und nur bei einem NEUEN
  // Element anhaengen (ein Effekt mit [rahmenRef] lief einmal, als es ihn noch nicht gab).
  const dran = useRef({ el: null, weg: null });
  useLayoutEffect(() => {
    const el = rahmenRef.current;
    if (el === dran.current.el) return;
    if (dran.current.weg) dran.current.weg();
    dran.current = { el, weg: null };
    if (!el) return;
    let rahmen = 0;
    const fit = () => {
      cancelAnimationFrame(rahmen);
      rahmen = requestAnimationFrame(() => {
        const zoom = parseFloat(getComputedStyle(document.getElementById("root") || document.body).zoom) || 1;
        // Was unter der Tabelle noch Platz braucht: die folgenden Geschwister (Hinweiszeile …) samt Abstand, der
        // untere Innenabstand des Inhalts und die Fusszeile.
        let unten = 0;
        for (let n = el.nextElementSibling; n; n = n.nextElementSibling) {
          const cs = getComputedStyle(n);
          if (cs.position === "fixed" || cs.display === "none") continue;
          unten += n.getBoundingClientRect().height / zoom + (parseFloat(cs.marginTop) || 0) + (parseFloat(cs.marginBottom) || 0);
        }
        const wrap = el.closest(".content-wrap");
        if (wrap) unten += parseFloat(getComputedStyle(wrap).paddingBottom) || 0;
        const fuss = document.querySelector("#root > footer");
        if (fuss) unten += fuss.getBoundingClientRect().height / zoom;
        const oben = (el.getBoundingClientRect().top + window.scrollY) / zoom;
        const h = Math.max(240, Math.floor(window.innerHeight / zoom - oben - unten - 4));
        if (el.style.maxHeight !== `${h}px`) el.style.maxHeight = `${h}px`;
      });
    };
    fit();
    window.addEventListener("resize", fit);
    const beob = new ResizeObserver(fit);
    beob.observe(document.body);
    dran.current.weg = () => { cancelAnimationFrame(rahmen); window.removeEventListener("resize", fit); beob.disconnect(); };
  });
  useEffect(() => () => { if (dran.current.weg) dran.current.weg(); }, []);
}

// Notenverlauf: eine Linie über die Kategorien in Zeitreihenfolge. Deutsche Noten
// 1 (oben, best) bis 6 (unten). Einzelne Serie -> keine Legende, Titel benennt sie.
//
// `titel` und `hinweis` kommen von aussen, weil dieselbe Kurve zwei Dinge
// zeigen kann: den laufenden Gesamtschnitt (jeder Punkt = Stand nach dieser
// Note) oder die Einzelnoten eines Abschnitts. Das muss dranstehen — eine
// Kurve, die beides sein kann, ist sonst nicht zu lesen.
/**
 * Was steht an einem Punkt der Kurve?
 *
 * Datum und Spaltenname, die Note dieser Erhebung und — wenn der Punkt ein
 * laufender Schnitt ist — auch dieser. Ohne den Text ist die Kurve nur eine
 * Form: man sieht, dass es abwaerts ging, aber nicht, woran es lag.
 */
function punktText(p, t) {
  const cat = p.cat || {};
  const tag = cat.date || (cat.created_at ? String(cat.created_at).slice(0, 10) : "");
  const datum = tag ? tag.split("-").reverse().join(".") : "";
  // Keine Herkunftszeile („Zur CardVote-Auswertung"): der Hinweis ist kein Link, und die Herkunft steht in der Tabelle.
  const zeilen = [
    [datum, cat.name].filter(Boolean).join(" · "),
    p.einzeln != null ? `${t("noten.gradeShortLabel")}: ${kommaRund(p.einzeln, 2)}` : null,
    `${p.istSchnitt ? t("noten.runningAvg") : t("noten.gradeShortLabel")}: ${kommaRund(p.value, 2)}`,
  ].filter(Boolean);
  return zeilen.join("\n");
}

function GradeChart({ series, t, titel, hinweis, rechts, striche = null, q0 = 0 }) {
  // Eigenes Hinweisfeld statt `<title>` im SVG: das zeigt der Browser
  // unzuverlaessig (und nur einzeilig, nach Verzoegerung). Hier steht es sofort
  // und mehrzeilig — Datum, Spalte, Note.
  const [zeigt, setZeigt] = useState(null);   // { x, y, text }
  // Zu wenig Punkte heisst NICHT „nichts anzeigen": der Umschalter
  // Schnitt/Einzelnoten haengt an dieser Komponente, und wer beim Umschalten
  // die ganze Karte verliert, verliert auch den Weg zurueck. Aus einem Punkt
  // wird trotzdem keine Kurve — dann steht dort ein Satz statt einer Linie.
  const zuWenig = series.length < 2;
  const W = 340, H = 170, padL = 26, padR = 12, padT = 12, padB = 20;
  const n = series.length;
  const x = (i) => padL + (n === 1 ? 0 : (i * (W - padL - padR)) / (n - 1));
  const y = (v) => padT + ((v - 1) / 5) * (H - padT - padB); // 1 oben, 6 unten
  const pts = series.map((s, i) => ({ cx: x(i), cy: y(s.value), s }));
  const line = pts.map((p, i) => `${i ? "L" : "M"}${p.cx.toFixed(1)},${p.cy.toFixed(1)}`).join(" ");
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 4 }}>
        <div style={{ fontSize: 13, fontWeight: 700, flex: 1 }}>{titel || t("noten.verlauf")}</div>
        {rechts}
      </div>
      {hinweis && <div style={{ fontSize: 12, color: "var(--text3)", marginBottom: 8 }}>{hinweis}</div>}
      {zuWenig ? (
        <p style={{ fontSize: 13, color: "var(--text3)", margin: 0 }}>{t("noten.verlaufZuWenig")}</p>
      ) : (<>
      <div style={{ position: "relative" }}>
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" style={{ display: "block" }} role="img" aria-label={t("noten.verlauf")}
        onMouseLeave={() => setZeigt(null)}>
        {[1, 2, 3, 4, 5, 6].map((g) => (
          <g key={g}>
            <line x1={padL} y1={y(g)} x2={W - padR} y2={y(g)} stroke="var(--border)" strokeWidth="1" />
            <text x={padL - 6} y={y(g) + 3.5} textAnchor="end" fontSize="10" fill="var(--text3)">{g}</text>
          </g>
        ))}
        {/* Quartalsstriche als DATUM: die Striche der Tabelle stehen hinter einer Spalte, der Verlauf ordnet nach
            Zeit. Gezeichnet wird deshalb dort, wo das Datum dieser Spalte zwischen zwei Noten liegt. */}
        {striche && strichLuecken(pts.map((p) => spaltenDatum(p.s.cat)), striche).map((i, q) => {
          const xs = (pts[i].cx + pts[i + 1].cx) / 2;
          return (
            <g key={`q${i}`} style={{ pointerEvents: "none" }}>
              <line x1={xs} y1={padT} x2={xs} y2={H - padB} stroke="var(--text3)" strokeWidth="1" strokeDasharray="4 3" />
              <text x={xs + 3} y={padT + 8} fontSize="9" fill="var(--text3)">Q{q0 + q + 2}</text>
            </g>
          );
        })}
        <path d={line} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {pts.map((p, i) => (
          <g key={i}>
            {/* Grosse, unsichtbare Trefferflaeche: der 4-px-Punkt ist mit der
                Maus kaum zu treffen. */}
            <circle cx={p.cx} cy={p.cy} r="12" fill="transparent"
              onMouseEnter={() => setZeigt({ i, text: punktText(p.s, t) })}
              onFocus={() => setZeigt({ i, text: punktText(p.s, t) })}
              tabIndex={0} style={{ cursor: "pointer", outline: "none" }} />
            <circle cx={p.cx} cy={p.cy} r={zeigt?.i === i ? 6 : 4} fill="var(--accent)"
              stroke="var(--card)" strokeWidth="1.5" style={{ pointerEvents: "none" }} />
          </g>
        ))}
      </svg>
      {zeigt && (() => {
        const p = pts[zeigt.i];
        // In Prozent umrechnen: das SVG skaliert mit der Breite, absolute
        // Pixel aus dem viewBox-System waeren daneben.
        const links = (p.cx / W) * 100;
        return (
          <div style={{ position: "absolute", left: `${links}%`, top: `${(p.cy / H) * 100}%`,
            transform: `translate(${links > 70 ? "-100%" : links < 30 ? "0" : "-50%"}, calc(-100% - 10px))`,
            background: "var(--text)", color: "var(--bg)", fontSize: 12, lineHeight: 1.45,
            padding: "6px 9px", borderRadius: popoverPanel.borderRadius, whiteSpace: "pre", pointerEvents: "none",
            boxShadow: SHADOW.schwebend, zIndex: 5 }}>
            {zeigt.text}
          </div>
        );
      })()}
      </div>
      <div style={{ fontSize: 11, color: "var(--text3)", textAlign: "right", marginTop: 4 }}>{t("noten.verlaufAxis")}</div>
      </>)}
    </div>
  );
}

// Kommentar an einer Zelle. Bewusst mehrzeilig: „krank, Arbeit nachgeschrieben
// am 12.03." ist ein Satz, kein Stichwort.
function KommentarForm({ t, initial = "", onSave, onCancel }) {
  const [text, setText] = useState(initial);
  return (
    <div onClick={(e) => e.stopPropagation()}>
      <p style={{ fontSize: 13, color: "var(--text3)", margin: "0 0 8px" }}>{t("noten.commentHint")}</p>
      <textarea value={text} onChange={(e) => setText(e.target.value)} autoFocus rows={4} maxLength={2000}
        placeholder={t("noten.commentPlaceholder")}
        onKeyDown={(e) => { if (e.key === "Escape") onCancel(); }}
        style={{ ...inp, width: "100%", fontSize: 14, padding: 10, resize: "vertical", boxSizing: "border-box" }} />
      <div style={{ display: "flex", gap: 8, marginTop: 12 }}>
        <button onClick={() => onSave(text)} style={btnPrimary}>{t("common.save")}</button>
        <button onClick={onCancel} style={btnSecondary}>{t("common.abort")}</button>
        {initial && (
          <button onClick={() => onSave("")} style={{ ...btnSecondary, marginLeft: "auto", color: C.danger }}>{t("common.delete")}</button>
        )}
      </div>
    </div>
  );
}

/**
 * Fehlzeiten dieses Kindes — die Frage, die beim Blick auf eine Note zuerst
 * kommt („war es ueberhaupt da?").
 *
 * Sie stehen im Modul Orga, nicht in der Auswertung: ohne das Modul (oder mit
 * abgeschaltetem Teil „Anwesenheit") faellt die Zeile weg, kein Fehler und kein
 * leerer Kasten (Regel 3). Gezaehlt wird ueber alles, was erfasst ist — dieselbe
 * Zusammenfassung, die die Anwesenheitsliste zeigt.
 */
function Fehlzeiten({ classId, studentId, t }) {
  const zielDa = useZielFilter();
  const an = zielDa({ modul: "orga", option: "anwesenheit" });
  const [zahlen, setZahlen] = useState(null);
  useEffect(() => {
    if (!an || !classId || !studentId) { setZahlen(null); return; }
    let ab = false;
    hol(`/api/anwesenheit/${classId}/summary`)
      .then((d) => { if (!ab) setZahlen((d && typeof d === "object" ? d[String(studentId)] : null) || null); })
      .catch(() => { /* ohne Anwesenheit bleibt die Zeile weg */ });
    return () => { ab = true; };
  }, [an, classId, studentId]);
  if (!zahlen) return null;
  const teile = [
    zahlen.fehlt ? `${zahlen.fehlt}× ${t("anwesenheit.fehlt")}` : null,
    zahlen.entsch ? `${zahlen.entsch}× ${t("anwesenheit.entsch")}` : null,
    zahlen.spaet ? `${zahlen.spaet}× ${t("anwesenheit.spaet")}` : null,
  ].filter(Boolean);
  if (!teile.length) return null;
  return (
    <div style={{ display: "flex", gap: 8, padding: "6px 0", borderBottom: "1px solid var(--border)", fontSize: 14 }}>
      <span style={{ color: "var(--text3)", minWidth: 120, flexShrink: 0 }}>{t("anwesenheit.title")}</span>
      <span style={{ fontWeight: 500 }}>{teile.join(" · ")}</span>
    </div>
  );
}

// Der Name im Dialog folgt derselben Option (ausserhalb des Hooks gelesen).
const kurzNameOrt = (n) => (kurzNameAn() ? kurzName(n) : anzeigeName(n));

/**
 * Vergleich eines Kindes: Vorjahr, Quartale, Halbjahre, Jahr — nebeneinander.
 *
 * Gerechnet wird am Server (`/students/{id}/vergleich`, dieselbe Rechnung wie die Tabelle): eine Quartalsnote ist
 * der Stand am Tag des Quartalsstrichs, das Vorjahr die Jahresnote im Vorgängerkurs. Ohne Strich gibt es keine
 * Quartale, ohne Vorgängerkurs keine Vorjahresspalte — was fehlt, fällt weg statt als leere Zelle zu stehen.
 * Ohne Abstaende zwischen den Zellen (auf Wunsch entfernt): die Noten stehen nebeneinander, das reicht zum Vergleich.
 */
function NotenVergleich({ t, classId, kursId, studentId, agg = "mean", stand = "" }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    if (!classId || !studentId) { setD(null); return; }
    let ab = false;
    const kp = kursId ? `&kurs_id=${kursId}` : "";
    hol(`${API}/classes/${classId}/students/${studentId}/vergleich?agg=${agg}${kp}`)
      .then((x) => { if (!ab) setD(x && Array.isArray(x.verlauf) ? x : null); })
      .catch(() => { if (!ab) setD(null); });
    return () => { ab = true; };
  }, [classId, kursId, studentId, agg, stand]);
  if (!d) return null;
  const zellen = [];
  if (d.vorjahr) {
    const vj = d.vorjahr;
    const hj = [vj.halbjahre?.["1"], vj.halbjahre?.["2"]].map((v) => (v == null ? "·" : deAnz(v))).join(" / ");
    zellen.push({ key: "vj", label: t("noten.vorjahr"), note: vj.jahr, vorjahr: true,
      title: `${vj.kurs}${vj.schuljahr ? ` (${vj.schuljahr})` : ""} · ${t("noten.halbjahre")}: ${hj}` });
  }
  d.verlauf.forEach((p) => zellen.push({ key: `${p.term}-${p.label}`, label: p.art === "halbjahr" ? t("noten.hjKurz", { n: p.term }) : p.label, note: p.note, halb: p.art === "halbjahr",
    title: p.bis ? t("noten.quartalStand", { datum: new Date(p.bis + "T00:00:00").toLocaleDateString() }) : undefined }));
  zellen.push({ key: "jahr", label: t("noten.jahr"), note: d.jahr, halb: true });
  if (!zellen.some((z) => z.note != null)) return null;
  return (
    <div style={{ marginBottom: 16 }}>
      <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>{t("noten.vergleich")}</div>
      <div style={{ display: "flex", gap: 4, overflowX: "auto" }}>
        {zellen.map((z) => (
          <div key={z.key} title={z.title}
            style={{ flex: "1 0 52px", minWidth: 0, textAlign: "center", padding: "6px 4px", borderRadius: CONTROL_R,
              border: "1px solid var(--border)", background: z.halb ? "var(--bg2)" : "transparent",
              borderStyle: z.vorjahr ? "dashed" : "solid" }}>
            <div style={{ fontSize: 11, color: "var(--text3)", whiteSpace: "nowrap" }}>{z.label}</div>
            <div style={{ fontSize: 16, fontWeight: z.halb ? 700 : 500, fontVariantNumeric: "tabular-nums" }}>{z.note != null ? deAnz(z.note) : "·"}</div>
          </div>
        ))}
      </div>
    </div>
  );
}

// Quartalsstriche im Verlauf: Datum wählen, setzen; jeder Strich als Chip mit Kreuz zum Entfernen.
function StrichLeiste({ t, daten, onSetzen, onLoeschen, q0 = 0 }) {
  const [tag, setTag] = useState("");
  const fmt = (iso) => { try { return new Date(iso + "T00:00:00").toLocaleDateString(); } catch { return iso; } };
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap", marginBottom: 6, fontSize: 12, color: "var(--text3)" }}>
      <span>{t("noten.striche")}</span>
      {daten.map((d, i) => (
        <span key={d} style={{ ...chipStyle, fontSize: 12, display: "inline-flex", alignItems: "center", gap: 4 }}>
          Q{q0 + i + 2} · {fmt(d)}
          <button onClick={() => onLoeschen(d)} title={t("noten.strichWeg")} aria-label={t("noten.strichWeg")}
            style={{ ...iconBtn, padding: 0, minWidth: 20, minHeight: 20 }}><Icon d={ICONS.close} size={11} /></button>
        </span>
      ))}
      <input type="date" value={tag} onChange={(e) => setTag(e.target.value)} aria-label={t("noten.strichDatum")} style={{ ...inputStyle, width: "auto", padding: "3px 6px", fontSize: 12 }} />
      <button onClick={() => { if (tag) { onSetzen(tag); setTag(""); } }} disabled={!tag} style={{ ...btnSecondary, padding: "3px 10px", fontSize: 12, opacity: tag ? 1 : 0.5 }}>{t("noten.strichSetzen")}</button>
    </div>
  );
}

function StudentInfo({ t, student, summary, sections, entries = [], classId = null, kursId = null, agg = "mean", term = "1", dividers = [], onStrichSetzen, onStrichLoeschen, onZeugnis, onClose, form, setForm }) {
  // Hook vor jedem fruehen Ausstieg: sonst haengt die Hook-Reihenfolge daran,
  // ob gerade ein Kind gewaehlt ist.
  const [bereich, setBereich] = useState("gesamt");
  const [modus, setModus] = useState("schnitt");   // „schnitt" (laufend) oder „einzeln"
  if (!student) return null;
  // Quartale zählen übers Jahr: im 2. Halbjahr beginnt es bei Q3 (Q1, 1. HJ = Q2, Q3, 2. HJ = Q4).
  const q0 = term === "2" ? 2 : 0;
  // Verlauf der GESAMTNOTE (gewichtet) über die Zeit: nach jeder neuen Note die
  // gewichtete Gesamtnote aus allen bis dahin vorhandenen Noten. Kategorien in
  // Zeitreihenfolge (created_at, sonst Reihenfolge Abschnitt/Kategorie).
  const cats = sections.flatMap((s, si) => (s.categories || []).map((c, ci) => ({ ...c, secId: s.id, ord: si * 1000 + ci })));
  // Zeitachse: das Datum der Leistung schlaegt das Anlagedatum — eine
  // nachgetragene Arbeit vom Maerz gehoert in den Verlauf an ihren Platz, nicht
  // ans Ende, nur weil die Spalte gestern entstand.
  const wann = (c) => c.date || (c.created_at ? String(c.created_at).slice(0, 10) : "");
  cats.sort((a, b) => (wann(a) && wann(b) ? wann(a).localeCompare(wann(b)) : a.ord - b.ord));
  const gradeOf = (cid) => {
    const es = entries.filter((e) => e.student_id === student.id && e.category_id === cid && e.kind === "grade" && e.value != null);
    return es.length ? es[es.length - 1].value : null;
  };
  const overallUpTo = (prefixIds) => {
    const secAvgs = [];
    sections.forEach((sec) => {
      const vals = (sec.categories || []).filter((c) => prefixIds.has(c.id)).map((c) => gradeOf(c.id)).filter((v) => v != null);
      if (vals.length) secAvgs.push({ avg: vals.reduce((a, b) => a + b, 0) / vals.length, w: sec.weight || 0 });
    });
    if (!secAvgs.length) return null;
    const tw = secAvgs.reduce((a, s) => a + s.w, 0);
    return tw > 0 ? secAvgs.reduce((a, s) => a + s.avg * s.w, 0) / tw : secAvgs.reduce((a, s) => a + s.avg, 0) / secAvgs.length;
  };
  const prefix = new Set();
  const gesamt = [];
  cats.forEach((c) => {
    prefix.add(c.id);
    // Ein Punkt nur, wo DIESES Kind eine Note hat: sonst stand nach jeder Spalte ohne Note (gefehlt, noch nicht
    // eingetragen) ein unveraenderter Punkt mehr da, und Schnitt- und Einzelansicht hatten verschieden viele.
    if (gradeOf(c.id) == null) return;
    const v = overallUpTo(prefix);
    if (v != null) gesamt.push({ cat: c, value: v, istSchnitt: true, einzeln: gradeOf(c.id) });
  });
  // Je Abschnitt die EINZELNEN Noten in Zeitreihenfolge — der laufende
  // Gesamtschnitt glaettet alles weg (er mittelt ja jedes Mal neu ueber alles),
  // und genau daran war er nicht zu gebrauchen: eine 5 sieht darin aus wie eine
  // kleine Delle. Fuer „wie lief dieser Bereich?" braucht es die Rohwerte.
  const einzeln = (secId) => cats.filter((c) => c.secId === secId)
    .map((c) => ({ cat: c, value: gradeOf(c.id) }))
    .filter((p) => p.value != null);
  // Laufender Schnitt INNERHALB eines Bereichs: nach jeder Note der Mittelwert
  // aller bisherigen Noten dieses Bereichs. Das ist die Zahl, die auch in der
  // Liste unten steht — der Verlauf zeigt, wie sie dorthin gekommen ist.
  const schnittLauf = (secId) => {
    const bisher = [];
    return einzeln(secId).map((p) => {
      bisher.push(p.value);
      return { cat: p.cat, value: bisher.reduce((a, b) => a + b, 0) / bisher.length,
               istSchnitt: true, einzeln: p.value };
    });
  };
  const alleEinzeln = cats.map((c) => ({ cat: c, value: gradeOf(c.id) })).filter((p) => p.value != null);
  const waehlbar = sections.filter((sec) => einzeln(sec.id).length >= 2);
  const serie = bereich === "gesamt"
    ? (modus === "einzeln" ? alleEinzeln : gesamt)
    : (modus === "einzeln" ? einzeln(bereich) : schnittLauf(bereich));
  const secName = sections.find((x) => x.id === bereich)?.name || "";
  return (
    // Hintergrund weichgezeichnet: die Uebersicht eines Kindes soll sich dem
    // Kind selbst zeigen lassen, ohne dass dahinter die Notentabelle der
    // anderen lesbar bleibt. Stark genug fuer Ziffern, schwach genug, dass die
    // Seite als Ort erkennbar bleibt.
    <UiModal onClose={onClose} width={460} label={kurzNameOrt(student.name)}
      overlayStyle={{ backdropFilter: "blur(10px)", WebkitBackdropFilter: "blur(10px)" }}>
        {/* Zu ist das Kreuz oben rechts (DialogKopf) — ein zweiter
            „Schliessen"-Knopf unter einer langen Maske ist derselbe Weg,
            nur weiter unten. */}
        <DialogKopf titel={kurzNameOrt(student.name)} onClose={onClose} schliessenLabel={t("noten.close")} style={{ marginBottom: 12 }}>
          {onZeugnis && <button onClick={onZeugnis} style={{ ...btnSecondary, padding: "6px 12px", fontSize: 13, whiteSpace: "nowrap" }} title={t("noten.zeugnisHint")}>{t("noten.zeugnis")}</button>}
        </DialogKopf>

        {/* Aus dem Notenbuch heraus wird nur ANGESEHEN, nicht gepflegt: hier
            sitzt die Lehrkraft an den Noten und will wissen, was es zu dem Kind
            gibt. Was leer ist, faellt weg — eine Ueberschrift ohne Inhalt sagt
            nichts und kostet die halbe Maske. Geaendert wird im Kurs und auf der
            Personenseite; dieselbe Komponente, nur ohne Felder. */}
        {/* Notenform (Tendenz oder Zahl): gilt fuer die ganze Tabelle, wird aber hier eingestellt. */}
        {setForm && (
          <div style={{ marginBottom: 12 }}>
            <span title={t("noten.formTitel")}>
              <Segment>
                <button onClick={() => setForm("wert")} aria-pressed={form === "wert"}
                  style={{ ...segmentBtn, fontWeight: form === "wert" ? 700 : 500, color: form === "wert" ? "var(--accent)" : "var(--text2)" }}>2,5</button>
                <button onClick={() => setForm("tendenz")} aria-pressed={form === "tendenz"}
                  style={{ ...segmentBtn, fontWeight: form === "tendenz" ? 700 : 500, color: form === "tendenz" ? "var(--accent)" : "var(--text2)" }}>2+</button>
              </Segment>
            </span>
          </div>
        )}
        <Fehlzeiten classId={classId} studentId={student.id} t={t} />
        {/* E/G und Foerderbedarf stehen nicht mehr hier (auf Wunsch entfernt): beim Blick auf die Noten am Beamer
            gehoeren sie nicht ins Bild. Gepflegt und gelesen werden sie im Kurs und auf der Personenseite. */}
        <NotenVergleich t={t} classId={classId} kursId={kursId} studentId={student.id} agg={agg}
          stand={`${entries.length}|${dividers.join(",")}|${summary?.weighted ?? ""}|${summary?.total_override ?? ""}`} />

        {/* Quartalsstriche setzt man mit einem Datum und löscht sie dort wieder — sie gelten für den ganzen Kurs. */}
        {bereich === "gesamt" && onStrichSetzen && (
          <StrichLeiste t={t} q0={q0} daten={dividers} onSetzen={onStrichSetzen} onLoeschen={onStrichLoeschen} />
        )}
        <GradeChart series={serie} t={t} q0={q0} striche={bereich === "gesamt" && dividers.length ? dividers : null}
          titel={bereich === "gesamt" ? t("noten.verlauf") : t("noten.verlaufSection", { name: secName })}
          hinweis={modus === "einzeln" ? t("noten.verlaufSingle")
                   : bereich === "gesamt" ? t("noten.verlaufRunning") : t("noten.verlaufRunningSection")}
          rechts={(
            /* Umschalter Schnitt/Einzelnoten — der Schnitt beantwortet „wo
               stehe ich?", die Einzelnoten „woran lag es?". */
            <Toggle checked={modus === "einzeln"} onChange={(v) => setModus(v ? "einzeln" : "schnitt")}
              label={<span style={{ fontSize: 13, color: "var(--text2)" }}>{t("noten.verlaufSingleToggle")}</span>} />
          )} />

        <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 8 }}>{t("noten.gradesBySection")}</div>
        {sections.length === 0 || !summary ? (
          <p style={{ fontSize: 13, color: "var(--text3)" }}>{t("noten.noGrades")}</p>
        ) : (
          <div style={{ marginBottom: 16 }}>
            {/* Die Liste IST die Auswahl fuer die Kurve darueber — ein zweiter
                Chip-Streifen daneben waere dieselbe Sache zweimal. Bereiche mit
                weniger als zwei Noten bleiben unklickbar: aus einem Punkt wird
                kein Verlauf. */}
            {sections.map((sec) => {
              const v = summary.per_section?.[String(sec.id)];
              const klickbar = waehlbar.some((x) => x.id === sec.id);
              const an = bereich === sec.id;
              return (
                <div key={sec.id} onClick={() => klickbar && setBereich(an ? "gesamt" : sec.id)}
                  title={klickbar ? t("noten.verlaufPick") : undefined}
                  style={{ display: "flex", justifyContent: "space-between", padding: "5px 6px", borderBottom: "1px solid var(--border)", fontSize: 14,
                    cursor: klickbar ? "pointer" : "default", borderRadius: CONTROL_R,
                    background: an ? "var(--bg2)" : "transparent",
                    boxShadow: an ? "inset 3px 0 0 var(--accent)" : undefined }}>
                  {/* Prozente rechtsbuendig in fester Spalte: sonst enden „5 %"
                      und „50 %" an verschiedenen Stellen und die Namen springen. */}
                  <span style={{ display: "inline-flex", gap: 6, minWidth: 0 }}>
                    <span style={{ color: "var(--text3)", width: 42, textAlign: "right", flexShrink: 0, fontVariantNumeric: "tabular-nums" }}>{sec.weight} %</span>
                    <span style={{ color: "var(--text3)" }}>·</span>
                    <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{sec.name}</span>
                  </span>
                  <span style={{ display: "inline-flex", gap: 4, alignItems: "center" }}>
                    <TrendPfeil t={t} trend={notenTrend(einzeln(sec.id).map((p) => p.value))} />
                    <strong>{v !== undefined ? deAnz(v) : "·"}</strong>
                  </span>
                </div>
              );
            })}
            <div onClick={() => setBereich("gesamt")} title={t("noten.verlaufPick")}
              style={{ display: "flex", justifyContent: "space-between", padding: "8px 6px 4px", fontSize: 14, fontWeight: 700,
                cursor: "pointer", borderRadius: CONTROL_R, background: bereich === "gesamt" ? "var(--bg2)" : "transparent",
                boxShadow: bereich === "gesamt" ? "inset 3px 0 0 var(--accent)" : undefined }}>
              <span>{t("noten.total")}</span>
              <span><TrendPfeil t={t} trend={notenTrend(alleEinzeln.map((p) => p.value))} />{" "}{summary.weighted !== null ? deAnz(summary.weighted) : "·"}{summary.unweighted_fallback ? ` (${t("noten.unweighted")})` : ""}</span>
            </div>
          </div>
        )}

    </UiModal>
  );
}

function Beobachtungen({ t, student, cats, entries, onClose, onSave, onDelete, onEdit }) {
  // Beobachtungen haengen an KEINER Spalte (grade_entries.category_id ist bei
  // ihnen NULL): sie zaehlen nie in einen Schnitt, brauchen also auch keine
  // Zelle. Vorher war das eine Sackgasse — „hat heute geholfen" faellt am
  // ersten Schultag an, lange bevor irgendeine Bewertungsstruktur steht.
  // `cats` dient nur noch dazu, den Spaltennamen von BESTANDS-Beobachtungen
  // anzuzeigen.
  const [tendency, setTendency] = useState(1);
  const [note, setNote] = useState("");
  // Nachtraeglich: der Tag ist waehlbar (vorbelegt heute). Gespeichert wird Mittag, damit keine Zeitzone den Tag
  // verschiebt. Bearbeitet wird eine Zeile in derselben Form (`bearb`).
  const heute = () => new Date().toISOString().slice(0, 10);
  const [tag, setTag] = useState(heute);
  const alsZeit = (ymd) => `${ymd}T12:00:00Z`;
  const [bearb, setBearb] = useState(null);   // { id, tendency, note, tag }
  // Eine Beobachtung ohne Text sagt nichts: erst mit Text laesst sie sich
  // speichern — sonst sammeln sich leere Zeilen, die niemand mehr zuordnet.
  const speichern = () => {
    if (!note.trim()) return;
    onSave({ student_id: student.student_id, kind: "observation", tendency, note: note.trim(), date: alsZeit(tag || heute()) });
    setNote("");
  };
  return (
    <UiModal onClose={onClose} width={460} label={student?.name}>
        <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{student?.name}</h3>
        <p style={{ fontSize: 13, color: "var(--text3)", marginBottom: 16 }}>{t("noten.obsSub")}</p>
        {vergessenZahl(entries).length > 0 && (
          <p style={{ fontSize: 13, fontWeight: 600, marginTop: -8, marginBottom: 16 }}>{vergessenZahl(entries).map(([v, n]) => `${v}: ${n}`).join(" · ")}</p>
        )}
        <div style={{ display: "flex", gap: 6, marginBottom: 12 }}>
          {[[1, "+"], [0, "·"], [-1, "−"]].map(([v, label]) => (
            <button key={v} onClick={() => setTendency(v)} style={{ width: 38, cursor: "pointer", fontSize: 16, borderRadius: CONTROL_R, fontWeight: 700, border: tendency === v ? "1px solid var(--accent)" : "1px solid var(--border2)", background: tendency === v ? "var(--accent-bg)" : "var(--card)", color: tendency === v ? "var(--accent)" : "var(--text2)" }}>{label}</button>
          ))}
          <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={2000} placeholder={t("noten.obsPlaceholder")}
            onKeyDown={(e) => { if (e.key === "Enter") speichern(); }}
            style={{ ...inp, flex: 1, minWidth: 140 }} />
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 16 }}>
          <input type="date" value={tag} onChange={(e) => setTag(e.target.value)} aria-label={t("noten.obsDatum")} title={t("noten.obsDatum")}
            style={{ ...inp, width: "auto" }} />
          <button onClick={speichern} disabled={!note.trim()} style={{ ...btnPrimary, opacity: note.trim() ? 1 : 0.4 }}>{t("noten.note")}</button>
        </div>
        {entries.map((e) => {
          const k = cats.find((c) => c.id === e.category_id);
          if (bearb && bearb.id === e.id) {
            const fertig = () => {
              if (!bearb.note.trim()) return;
              onEdit(e.id, { note: bearb.note.trim(), tendency: bearb.tendency, date: alsZeit(bearb.tag) });
              setBearb(null);
            };
            return (
              <div key={e.id} style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 6, padding: "7px 0", borderTop: "1px solid var(--border)", fontSize: 13 }}>
                <input type="date" value={bearb.tag} onChange={(ev) => setBearb({ ...bearb, tag: ev.target.value })} style={{ ...inp, width: "auto" }} aria-label={t("noten.obsDatum")} />
                {[[1, "+"], [0, "·"], [-1, "−"]].map(([v, label]) => (
                  <button key={v} onClick={() => setBearb({ ...bearb, tendency: v })} style={{ width: 32, cursor: "pointer", borderRadius: CONTROL_R, fontWeight: 700, border: bearb.tendency === v ? "1px solid var(--accent)" : "1px solid var(--border2)", background: bearb.tendency === v ? "var(--accent-bg)" : "var(--card)", color: bearb.tendency === v ? "var(--accent)" : "var(--text2)" }}>{label}</button>
                ))}
                <input value={bearb.note} onChange={(ev) => setBearb({ ...bearb, note: ev.target.value })} maxLength={2000} autoFocus
                  onKeyDown={(ev) => { if (ev.key === "Enter") fertig(); if (ev.key === "Escape") setBearb(null); }}
                  style={{ ...inp, flex: 1, minWidth: 140 }} />
                <button onClick={fertig} disabled={!bearb.note.trim()} style={{ ...btnPrimary, padding: "4px 10px" }}>{t("common.save")}</button>
                <button onClick={() => setBearb(null)} className="icon-btn" style={iconBtn} title={t("common.abort")} aria-label={t("common.abort")}><Icon d={ICONS.close} /></button>
              </div>
            );
          }
          return (
            <div key={e.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 0", borderTop: "1px solid var(--border)", fontSize: 13 }}>
              <span style={{ width: 62, color: "var(--text3)" }}>{new Date(e.date).toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "2-digit" })}</span>
              <span style={{ width: 14, fontWeight: 700, color: e.tendency > 0 ? C.success : e.tendency < 0 ? C.danger : "var(--text3)" }}>{e.tendency > 0 ? "+" : e.tendency < 0 ? "−" : "·"}</span>
              {/* Spaltenname nur bei Bestands-Beobachtungen, die noch an einer
                  Spalte haengen. */}
              <span style={{ flex: 1, minWidth: 0 }}>{k && <span style={{ color: "var(--text3)" }}>{k.name}: </span>}{e.note}</span>
              {onEdit && <button onClick={() => setBearb({ id: e.id, tendency: e.tendency ?? 0, note: e.note || "", tag: String(e.date).slice(0, 10) })} className="icon-btn" style={iconBtn} title={t("common.edit")} aria-label={t("common.edit")}><Icon d={ICONS.edit} /></button>}
              <button onClick={() => onDelete(e.id)} className="icon-btn" style={iconBtn} title={t("common.delete")} aria-label={t("common.delete")}><Icon d={ICONS.trash} color={C.danger} /></button>
            </div>
          );
        })}
        <button onClick={onClose} style={{ ...btnSecondary, marginTop: 16 }}>{t("noten.close")}</button>
    </UiModal>
  );
}

// Jahresuebersicht: Bereichsnoten beider Halbjahre, die zwei Halbjahresnoten
// und die Jahresnote (Mittel der beiden, per Klick ueberschreibbar).
function YearTable({ t, data, cls, onSet, onReset, editing, setEditing, onInfo, suche = "" }) {
  const { sections = [], rows = [] } = data || {};
  // Derselbe Kopf-Mechanismus wie in der Halbjahres-Tabelle: eigener
  // Scrollrahmen, zweite Kopfzeile klebt um die gemessene Hoehe der ersten
  // tiefer. Ohne das lagen beide Zeilen aufeinander und die erste Schuelerzeile
  // schob sich darunter — genau das war in der Jahresansicht zu sehen.
  const { rahmenRef, kopf1Ref, th2 } = useKlebenderKopf();
  const sec1 = sections.filter((s) => s.term === "1");
  const sec2 = sections.filter((s) => s.term === "2");
  if (rows.length === 0) return <p style={{ fontSize: 14, color: "var(--text3)", marginTop: 8 }}>{t("noten.noStudents")}</p>;
  const grp = { ...th, borderLeft: "2px solid var(--border3)", fontSize: 13 };
  const secCols = (secs) => secs.map((s, i) => (
    <th key={s.id} style={{ ...th2, borderLeft: i === 0 ? "2px solid var(--border3)" : "1px solid var(--border)", minWidth: 56, fontWeight: 500 }}>{s.name}</th>
  ));
  return (
    <div ref={rahmenRef} className="schiene-sichtbar" style={{ overflow: "auto", maxHeight: "calc(100vh - 210px)", border: "1px solid var(--border)", borderRadius: panelStyle.borderRadius, WebkitOverflowScrolling: "touch", "--tabellenkopf-top": "0px" }}>
      <table style={{ borderCollapse: "separate", borderSpacing: 0, fontSize: 14, minWidth: "100%" }}>
        <thead>
          <tr ref={kopf1Ref}>
            <th style={{ ...th, ...stickyLh, whiteSpace: "nowrap" }}></th>
            <th colSpan={sec1.length + 1} style={grp}>{t("noten.term1")}</th>
            <th colSpan={sec2.length + 1} style={grp}>{t("noten.term2")}</th>
            <th rowSpan={2} style={{ ...grp, fontWeight: 700 }}>{t("noten.yearGrade")}</th>
          </tr>
          <tr>
            <th style={{ ...th2, ...stickyLh, textAlign: "left" }}>{cls?.name}</th>
            {secCols(sec1)}
            <th style={{ ...th2, borderLeft: "1px solid var(--border)", fontWeight: 700 }}>{t("noten.termGrade")}</th>
            {secCols(sec2)}
            <th style={{ ...th2, borderLeft: "1px solid var(--border)", fontWeight: 700 }}>{t("noten.termGrade")}</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, ri) => (suche.trim() && !String(r.name || "").toLowerCase().includes(suche.trim().toLowerCase())) ? null : (
            <tr key={r.student_id}>
              <td style={{ ...td, ...stickyL, textAlign: "left", padding: 0 }}>
                <button onClick={() => onInfo(r.student_id)} title={t("noten.studentInfo")}
                  style={{ width: "100%", textAlign: "left", padding: "6px 8px", border: "none", background: "none", color: "var(--text)", fontWeight: 500, cursor: "pointer" }}>
                  <span style={{ color: "var(--text3)", fontWeight: 400, marginRight: 8 }}>{ri + 1}.</span>{anzeigeName(r.name)}
                </button>
              </td>
              {sec1.map((s, i) => (
                <td key={s.id} style={{ ...td, borderLeft: i === 0 ? "2px solid var(--border3)" : "1px solid var(--border)" }}>
                  {r.section_grades[String(s.id)] != null ? de(r.section_grades[String(s.id)]) : <span style={{ color: "var(--border2)" }}>·</span>}
                </td>
              ))}
              <td style={{ ...td, borderLeft: "1px solid var(--border)", fontWeight: 700 }}>
                {r.term_ends["1"] != null ? de(r.term_ends["1"]) : <span style={{ color: "var(--border2)" }}>·</span>}
              </td>
              {sec2.map((s, i) => (
                <td key={s.id} style={{ ...td, borderLeft: i === 0 ? "2px solid var(--border3)" : "1px solid var(--border)" }}>
                  {r.section_grades[String(s.id)] != null ? de(r.section_grades[String(s.id)]) : <span style={{ color: "var(--border2)" }}>·</span>}
                </td>
              ))}
              <td style={{ ...td, borderLeft: "1px solid var(--border)", fontWeight: 700 }}>
                {r.term_ends["2"] != null ? de(r.term_ends["2"]) : <span style={{ color: "var(--border2)" }}>·</span>}
              </td>
              <td style={{ ...td, padding: 0, borderLeft: "2px solid var(--border3)" }}>
                <NoteZelle t={t} bold
                  editing={editing === `end:${r.student_id}`}
                  onEdit={() => setEditing(`end:${r.student_id}`)}
                  value={r.year}
                  isOverride={r.year_override != null}
                  onSave={(txt) => onSet(r.student_id, txt)}
                  onCancel={() => setEditing(null)}
                  onReset={() => onReset(r.student_id)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

const inp = { ...inputStyle, width: "100%" };
// Aus dem Kern abgeleitet (Icons.jsx), nicht neu gebaut: die Notentabelle
// braucht nur eine kraeftigere Kopflinie und relative Zellen fuer die
// Spalten-Menues.
// position bewusst NICHT auf relative setzen: thBasis klebt (sticky), und
// „relative" hat das stillschweigend abgeschaltet — nur die Zellen mit eigenem
// sticky (die Namensspalte) blieben dann beim Scrollen stehen, der Rest lief
// weg. Als Bezug fuer die absolut gesetzten Menues taugt sticky genauso.
const th = { ...thBasis, borderBottom: "2px solid var(--border3)" };
const td = tdBasis;
// Links klebende Spalte. Der Kopf klebt oben (th in Icons.jsx, z-index 2) —
// eine Zelle, die BEIDES tut, muss darueber liegen, sonst rutscht der Name
// beim Scrollen unter die Kopfzeile.
// Links klebende Zellen. Der Kopf klebt oben (th in Icons.jsx) — eine Zelle,
// die BEIDES tut, muss ueber den Datenzellen UND ueber den uebrigen Kopfzellen
// liegen, sonst schiebt sich beim Scrollen eine Zeile darueber.
// Die klebende erste Spalte kommt aus Icons.jsx (sechs Stellen hatten sie).
const stickyL = klebtLinks, stickyLh = klebtLinksOben;
// Breitengrenze der klebenden Namensspalte. Keine Abstandsstufe, sondern eine
// Inhaltsbreite: darunter passt „Aleksandra Ivanović" nicht mehr, darueber
// bleibt auf dem Handy kein Platz fuer die Noten daneben.
const NAME_SPALTE_MAX = 180;

// Widgets der Startseite — kleine Ansichten, die zeigen statt zu verlinken.
//
// Der Unterschied zur Kachel ist der ganze Punkt: eine Kachel sagt „hier geht
// es zum Kalender", ein Widget sagt „heute ist Sommerferien". Deshalb kann man
// je Modul beides haben, eins von beiden oder keins — und deshalb stand hier
// vorher ein Widerspruch: der Kalender war Widget UND Kachel, doppelt auf
// derselben Seite, ohne dass man eins davon loswerden konnte.
//
// Regel 3 gilt auch hier: jedes Widget nennt sein Modul, und die Startseite
// zeigt nur die, deren Modul läuft. Ein Widget, das ins Leere zeigt, ist
// schlimmer als keins.
//
// Wer eins ergänzt, trägt es in WIDGETS ein — mehr ist nicht nötig; die
// Startseite und der Bearbeiten-Bereich zählen die Liste zur Laufzeit durch.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { COLORS as C, CONTROL_R, btnSmall, btnSecondary, cardStyle, chipStyle, Icon, ICONS, inputStyle, linkBtn, selectStyle, Skeleton } from "./Icons.jsx";
import { alsJson, hol } from "../core/melden.js";
import { foerderTermine } from "../core/faellig.js";
import { ymd } from "../core/datum.js";
import { useLanguage } from "../i18n/index.jsx";

// ── Platz fuer ein Widget, bevor es da ist ──
// Die Widgets holen ihre Daten selbst und zeichneten bis dahin NICHTS: beim Laden der Startseite
// sprang jede Kachel erst auf, und alles darunter rutschte mit. Dieser Rahmen merkt sich, wie hoch
// das Widget beim letzten Mal war (localStorage, je Geraet), und haelt genau diesen Platz frei —
// mit einem Skeleton darin, bis der Inhalt da ist. War es beim letzten Mal leer (Hoehe 0), bleibt
// auch jetzt kein Platz stehen: dann springt nichts, denn es kommt auch nichts.
// Beim allerersten Besuch gibt es noch keine Erinnerung; dort bleibt alles wie vorher, danach springt nichts mehr.
const HOEHE_KEY = (id) => `nuvora_widget_h_${id}`;
const gemerkteHoehe = (id) => {
  try { const v = localStorage.getItem(HOEHE_KEY(id)); return v == null ? null : Number(v); } catch { return null; }
};
const LEER_NACH_MS = 2500; // so lange gilt „null Hoehe" noch als „laedt", erst danach als „leer"

export function WidgetPlatz({ id, children, abstand = 16 }) {
  const innen = useRef(null);
  const [h] = useState(() => gemerkteHoehe(id));   // zuletzt bekannte Hoehe, null = unbekannt
  const [inhalt, setInhalt] = useState(false);           // ist der Inhalt da?
  const [abgelaufen, setAbgelaufen] = useState(false);   // Wartezeit fuer „leer" vorbei

  useEffect(() => { const z = setTimeout(() => setAbgelaufen(true), LEER_NACH_MS); return () => clearTimeout(z); }, []);

  useLayoutEffect(() => {
    const el = innen.current;
    if (!el) return undefined;
    let timer = null;
    const messen = () => {
      const nh = Math.round(el.offsetHeight);
      setInhalt(nh > 0);
      clearTimeout(timer);
      // Entprellt: eine Kachel waehrend des Aufbaus nicht bei jedem Zwischenstand merken.
      timer = setTimeout(() => {
        if (nh > 0) { try { localStorage.setItem(HOEHE_KEY(id), String(nh + abstand)); } catch { /* egal */ } }
      }, 400);
    };
    messen();
    const beob = new ResizeObserver(messen);
    beob.observe(el);
    return () => { clearTimeout(timer); beob.disconnect(); };
  }, [id, abstand]);

  // Leer gemeldet: Hoehe 0 erinnern, sobald die Wartezeit um ist und noch immer nichts kam.
  useEffect(() => {
    if (abgelaufen && !inhalt) { try { localStorage.setItem(HOEHE_KEY(id), "0"); } catch { /* egal */ } }
  }, [abgelaufen, inhalt, id]);

  // Platz halten, solange der Inhalt fehlt — und nur, wenn beim letzten Mal einer da war.
  // Ohne Erinnerung (erster Besuch) wird nichts geraten: ein falsch geschaetzter Platz springt genauso.
  const reserviert = !inhalt && !abgelaufen && h != null && h > 0;
  const platz = h ?? 0;
  // EIN Container: das Skeleton liegt HINTER dem Inhalt (absolut), nicht davor. Lagen beide
  // untereinander, standen sie einen Frame lang zusammen da — genau der Sprung, den es zu
  // vermeiden gilt. Der Inhalt deckt das Skeleton ab, sobald er etwas zeichnet.
  return (
    <div style={{ position: "relative", minHeight: reserviert ? platz : undefined }}>
      {reserviert && (
        <div style={{ position: "absolute", top: 0, left: 0, right: 0, bottom: abstand }} aria-hidden="true">
          <div style={{ ...cardStyle, padding: 16, height: "100%", boxSizing: "border-box", overflow: "hidden" }}>
            <Skeleton rows={Math.max(1, Math.floor((platz - abstand - 32) / 40))} height={28} gap={12} />
          </div>
        </div>
      )}
      <div ref={innen} style={{ position: "relative" }}>{children}</div>
    </div>
  );
}

// Gemeinsamer Rahmen: Überschrift mit Weg ins Modul, darunter der Inhalt.
// Ohne den hätte jedes Widget seinen eigenen Kasten erfunden — genau das, was
// bei den Werkzeugleisten schon einmal passiert ist.
export function WidgetKarte({ titel, zu, zuLabel, children, leer }) {
  return (
    <div style={{ ...cardStyle, padding: 16 }}>
      <div style={{ display: "flex", alignItems: "baseline", gap: 10, marginBottom: 10 }}>
        <span style={{ fontSize: 16, fontWeight: 700, flex: 1, minWidth: 0 }}>{titel}</span>
        {zu && (
          <Link to={zu} style={{ ...linkBtn, textDecoration: "none", fontSize: 13, whiteSpace: "nowrap" }}>
            {zuLabel} →
          </Link>
        )}
      </div>
      {children || <p style={{ fontSize: 13, color: "var(--text3)", margin: 0 }}>{leer}</p>}
    </div>
  );
}

const zeile = {
  display: "flex", alignItems: "center", gap: 10, padding: "7px 0",
  borderTop: "1px solid var(--border)", fontSize: 14, color: "var(--text)",
  textDecoration: "none",
};

// ── Nächste Klassenarbeit ──
// Die Übersicht rechnet ohnehin schon, wie viele Stunden bis dahin bleiben —
// das ist die Zahl, die man morgens wissen will, und dafür soll man nicht in
// einen Reiter wechseln müssen.
function NaechsteArbeit() {
  const { t } = useLanguage();
  const [rows, setRows] = useState(null);
  useEffect(() => { hol("/api/kalender/klassenarbeiten/uebersicht").then((d) => setRows(Array.isArray(d) ? d : [])); }, []);
  if (rows === null) return null;
  const naechste = rows.slice(0, 3);
  return (
    <WidgetKarte titel={t("widget.arbeit")} zu="/kalender?view=klassenarbeit" zuLabel={t("widget.zumPlan")}
      leer={t("widget.arbeitLeer")}>
      {naechste.length > 0 && (
        <div>
          {naechste.map((e) => (
            <Link key={e.id} to="/kalender?view=klassenarbeit" style={zeile}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {e.kurs || e.klasse || "—"}{e.title ? ` · ${e.title}` : ""}
              </span>
              <span style={{ fontSize: 12, color: "var(--text3)", whiteSpace: "nowrap" }}>
                {new Date(e.date).toLocaleDateString()}
              </span>
              {/* Die Reststunden sind der eigentliche Befund: „in 3 Wochen"
                  sagt weniger als „noch 4 Stunden". */}
              <span style={{ ...chipStyle, fontWeight: 700, color: e.stunden <= 2 ? C.danger : "var(--text2)" }}>
                {t("widget.arbeitStunden", { n: e.stunden })}
              </span>
            </Link>
          ))}
        </div>
      )}
    </WidgetKarte>
  );
}

// ── Offene Aufgaben ──
function OffeneTodos() {
  const { t } = useLanguage();
  const [rows, setRows] = useState(null);
  useEffect(() => { hol("/api/todo").then((d) => setRows(Array.isArray(d) ? d : [])); }, []);
  if (rows === null) return null;
  const heute = ymd(new Date());
  const inEinerWoche = ymd(new Date(Date.now() + 7 * 86400000));
  // Fällige zuerst, dann der Rest — und höchstens fünf: eine Liste, die man
  // scrollen muss, liest morgens niemand.
  const offen = rows.filter((x) => !x.done)
    .sort((a, b) => (a.due_date || "9999").localeCompare(b.due_date || "9999"))
    .slice(0, 5);
  return (
    // Beide Wege fuehren auf den Reiter AUFGABEN, nicht auf die Notizen: das
    // Widget zeigt offene Aufgaben, und wer darauf klickt, will sie abhaken —
    // bisher landete er auf den Notizzetteln und musste noch einmal wechseln.
    <WidgetKarte titel={t("widget.todo")} zu="/notizbrett?tab=aufgaben" zuLabel={t("notizbrett.tabTodos")}
      leer={t("widget.todoLeer")}>
      {offen.length > 0 && (
        <div>
          {offen.map((x) => {
            // Dieselbe Ampel wie auf der Aufgabenseite (pages/Todo.jsx): vorbei
            // = rot, innerhalb einer Woche = gelb, sonst neutral. Zwei Regeln
            // fuer dasselbe Datum hiessen, dass der Punkt hier anders aussieht
            // als dort, wo man ihn abhakt.
            const faellig = x.due_date && x.due_date < heute;
            const bald = x.due_date && !faellig && x.due_date <= inEinerWoche;
            const farbe = faellig ? C.danger : bald ? C.warning : "var(--text3)";
            return (
              <Link key={x.id} to="/notizbrett?tab=aufgaben" style={zeile}>
                <Icon d={ICONS.check} size={14} color={farbe} />
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.text}</span>
                {x.due_date && (
                  <span style={{ fontSize: 12, color: farbe, whiteSpace: "nowrap" }}>
                    {new Date(x.due_date).toLocaleDateString()}
                  </span>
                )}
              </Link>
            );
          })}
        </div>
      )}
    </WidgetKarte>
  );
}

// ── Notizbrett ──
function Notizen() {
  const { t } = useLanguage();
  const [rows, setRows] = useState(null);
  useEffect(() => { hol("/api/notizblock").then((d) => setRows(Array.isArray(d) ? d : [])); }, []);
  if (rows === null) return null;
  const drei = rows.slice(0, 3);
  return (
    <WidgetKarte titel={t("widget.notiz")} zu="/notizbrett" zuLabel={t("widget.zumNotizbrett")}
      leer={t("widget.notizLeer")}>
      {drei.length > 0 && (
        <div>
          {drei.map((n) => (
            <Link key={n.id} to="/notizbrett" style={{ ...zeile, alignItems: "flex-start", flexDirection: "column", gap: 2 }}>
              {n.title && <span style={{ fontWeight: 600 }}>{n.title}</span>}
              {/* Nur die erste Zeile: das Brett ist der Ort zum Lesen, das
                  Widget der Ort zum Erinnern, dass da etwas steht. */}
              <span style={{ fontSize: 13, color: "var(--text2)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: "100%" }}>
                {(n.content || "").split("\n")[0] || t("widget.notizOhneText")}
              </span>
            </Link>
          ))}
        </div>
      )}
    </WidgetKarte>
  );
}

// ── Ausleihe: was ist noch draußen? ──
function Ausleihe() {
  const { t } = useLanguage();
  const [rows, setRows] = useState(null);
  useEffect(() => { hol("/api/ausleihe/loans?open=true").then((d) => setRows(Array.isArray(d) ? d : [])); }, []);
  if (rows === null) return null;
  const offen = rows.slice(0, 5);
  return (
    <WidgetKarte titel={t("widget.ausleihe")} zu="/orga?tab=ausleihe" zuLabel={t("widget.zurAusleihe")}
      leer={t("widget.ausleiheLeer")}>
      {offen.length > 0 && (
        <div>
          {offen.map((l) => (
            <Link key={l.id} to="/orga?tab=ausleihe" style={zeile}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{l.borrower || "—"}</span>
              {l.out_at && (
                <span style={{ fontSize: 12, color: "var(--text3)", whiteSpace: "nowrap" }}>
                  {t("widget.seit", { d: new Date(l.out_at).toLocaleDateString() })}
                </span>
              )}
            </Link>
          ))}
        </div>
      )}
    </WidgetKarte>
  );
}

// ── Förderplan / Nachteilsausgleich: was ist zu überprüfen? ──
// Zeigt nur, wenn etwas ansteht (bis in 14 Tagen). `sensibel`: die Namen sagen,
// wer gefördert wird — nicht am Beamer.
function Faellig({ url, titel, zu, art }) {
  const { t } = useLanguage();
  const [rows, setRows] = useState(null);
  useEffect(() => { hol(url, []).then((d) => setRows(Array.isArray(d) ? d : [])); }, [url]);
  const bald = ymd(new Date(Date.now() + 14 * 864e5));
  const liste = (art === "plan" ? foerderTermine(rows, []) : foerderTermine([], rows)).filter((x) => x.date <= bald);
  if (rows === null || liste.length === 0) return null;
  return (
    <WidgetKarte titel={t(titel)} zu={zu} zuLabel={t("widget.alle")}>
      {liste.slice(0, 5).map((x) => (
        <Link key={x.id} to={x.pfad} style={zeile}>
          <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{x.name}</span>
          <span style={{ fontSize: 12, color: x.date <= ymd(new Date()) ? C.danger : "var(--text3)", whiteSpace: "nowrap" }}>
            {new Date(`${x.date}T12:00:00`).toLocaleDateString()}
          </span>
        </Link>
      ))}
    </WidgetKarte>
  );
}
const FoerderFaellig = () => <Faellig url="/api/foerderplan" titel="widget.foerder" zu="/foerderplan" art="plan" />;
const NtaFaellig = () => <Faellig url="/api/nta" titel="widget.nta" zu="/nta" art="nta" />;

/**
 * Das Register der Widgets.
 *
 * `modul` ist der Schlüssel aus MODUL_KEYS (core/modules.js) — die Startseite
 * blendet ein Widget aus, wenn sein Modul nicht läuft. `an` ist die
 * Voreinstellung für Konten, die noch nie etwas eingestellt haben: die beiden
 * bisherigen Ansichten bleiben an, damit sich für niemanden über Nacht die
 * Startseite leert.
 */
// `option` haengt ein Widget zusaetzlich an einen abschaltbaren TEIL seines
// Moduls (dieselben Schluessel wie in core/ziele.js). Ohne das stand ein Widget
// weiter auf der Startseite, obwohl der Teil, aus dem es seine Zahlen holt, im
// Zahnrad abgeschaltet war — eine Kachel, die auf etwas zeigt, das es fuer
// dieses Konto nicht gibt.
// ── Schwache Lernende (Fruehwarnung) ──
// Auf Wunsch (Voreinstellung: AUS): die Kinder, die ueber mehrere Tests und Arbeiten hinweg hinter der
// Klasse zurueckliegen. Die Rechnung steht in app/fruehwarnung.py; hier wird nur gezeigt, was sie meldet.
// Sie laeuft je Klasse und ist nicht billig — deshalb ist das Widget ausgeschaltet, bis jemand es will,
// und fragt die Klassen nacheinander statt alle auf einmal. Es ist eine Beobachtung, nie eine Diagnose.
function SchwacheSuS() {
  const { t } = useLanguage();
  const [rows, setRows] = useState(null);
  useEffect(() => {
    let weg = false;
    (async () => {
      const klassen = await hol("/api/classes", []);
      const liste = (Array.isArray(klassen) ? klassen : []).filter((k) => !k.archived && !k.archived_at).slice(0, 8);
      const aus = [];
      for (const k of liste) {
        const d = await hol(`/api/classes/${k.id}/fruehwarnung`, null);
        (d?.schueler || []).filter((s) => s.status === "melden").forEach((s) => aus.push({ klasse: k, kind: s }));
      }
      aus.sort((a, b) => (a.kind.abstand_median ?? 0) - (b.kind.abstand_median ?? 0));
      if (!weg) setRows(aus);
    })();
    return () => { weg = true; };
  }, []);
  // Meldet die Fruehwarnung niemanden, steht hier nichts: eine Kachel „zurzeit niemand" ist nur Platz.
  if (rows === null || rows.length === 0) return null;
  return (
    <WidgetKarte titel={t("widget.schwacheSus")}>
      {rows.slice(0, 8).map(({ klasse, kind }) => (
        <Link key={`${klasse.id}-${kind.card_id}`} to={`/cardvote/student-evaluation/${klasse.id}/${kind.card_id}`} style={zeile} title={kind.begruendung || ""}>
          <span style={{ flex: 1, minWidth: 0, fontWeight: 600 }}>{kind.name}</span>
          {kind.abstand_median != null && (
            <span style={{ color: C.danger, fontWeight: 700, fontSize: 13 }}>{kind.abstand_median > 0 ? "+" : "\u2212"}{Math.abs(Math.round(kind.abstand_median))} Pp</span>
          )}
          <span style={{ ...chipStyle, fontSize: 12 }}>{klasse.name}</span>
        </Link>
      ))}
    </WidgetKarte>
  );
}

// ── Einfache Listen-Widgets: holen, bis zu fuenf Zeilen, jede ein Weg ins Ziel. ──
function ListenWidget({ url, titel, zu, leer, zeilen, ohneLeer }) {
  const { t } = useLanguage();
  const [rows, setRows] = useState(null);
  useEffect(() => { hol(url, []).then((d) => setRows(Array.isArray(d) ? d : [])); }, [url]);
  if (rows === null) return null;
  const liste = zeilen(rows, t).slice(0, 5);
  if (ohneLeer && liste.length === 0) return null;
  return (
    <WidgetKarte titel={t(titel)} zu={zu} zuLabel={t("widget.alle")} leer={t(leer)}>
      {liste.length > 0 && (
        <div>
          {liste.map((z) => (
            <Link key={z.key} to={z.to} style={zeile}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{z.text}</span>
              {z.rechts && <span style={{ fontSize: 12, color: "var(--text3)", whiteSpace: "nowrap" }}>{z.rechts}</span>}
            </Link>
          ))}
        </div>
      )}
    </WidgetKarte>
  );
}
const tag = (s) => new Date(`${String(s).slice(0, 10)}T12:00:00`).toLocaleDateString(undefined, { weekday: "short", day: "2-digit", month: "2-digit" });

const MeineKurse = () => (
  <ListenWidget url="/api/kurse" titel="widget.kurse" zu="/kurse" leer="widget.kurseLeer"
    zeilen={(rows, t) => rows.map((k) => ({ key: k.id, to: "/kurse", text: k.name, rechts: t("widget.kinder", { n: k.kinder || 0 }) }))} />
);
function Termine() {
  // Die Adresse einmal je Aufbau bilden: sie ist der Ausloeser zum Laden.
  const [url] = useState(() => `/api/kalender/entries?frm=${ymd(new Date())}T00:00:00&to=${ymd(new Date(Date.now() + 7 * 864e5))}T23:59:59`);
  return (
    <ListenWidget url={url} titel="widget.termine" zu="/kalender" leer="widget.termineLeer"
      // Serien tragen das Datum ihres ERSTEN Termins — hier nur, was mit eigenem Datum im Fenster liegt.
      zeilen={(rows) => rows.filter((e) => !e.rrule && String(e.date).slice(0, 10) >= ymd(new Date()))
        .sort((a, b) => String(a.date).localeCompare(String(b.date)))
        .map((e) => ({ key: e.id, to: `/kalender?date=${String(e.date).slice(0, 10)}`, text: e.title || "—", rechts: tag(e.date) }))} />
  );
}
// Die naechsten freien Tage: der erste gross (darauf wartet man), die folgenden darunter.
function Ferien() {
  const { t } = useLanguage();
  const [rows, setRows] = useState(null);
  useEffect(() => { hol("/api/kalender/breaks", []).then((d) => setRows(Array.isArray(d) ? d : [])); }, []);
  if (rows === null) return null;
  const tage = (b) => Math.ceil((new Date(`${String(b.start_date).slice(0, 10)}T00:00:00`) - Date.now()) / 864e5);
  const kommende = rows.filter((b) => String(b.end_date).slice(0, 10) >= ymd(new Date()));
  // Gross: der naechste, der noch NICHT laeuft.
  const naechster = kommende.find((b) => tage(b) > 0);
  return (
    <WidgetKarte titel={t("widget.ferien")} zu="/kalender?view=breaks" zuLabel={t("widget.alle")} leer={t("widget.ferienLeer")}>
      {kommende.length > 0 && (
        <div>
          {naechster && (
            <div style={{ display: "flex", alignItems: "baseline", gap: 8, paddingBottom: 8 }}>
              <span style={{ fontSize: 22, fontWeight: 800, color: "var(--accent)" }}>{t("widget.inTagen", { n: tage(naechster) })}</span>
              <span style={{ fontSize: 14, color: "var(--text2)" }}>{naechster.label}</span>
            </div>
          )}
          {kommende.filter((b) => b !== naechster).slice(0, 3).map((b) => (
            <Link key={b.id} to="/kalender?view=breaks" style={zeile}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{b.label || tag(b.start_date)}</span>
              <span style={{ fontSize: 12, color: "var(--text3)", whiteSpace: "nowrap" }}>{tage(b) > 0 ? tag(b.start_date) : t("widget.laeuft")}</span>
            </Link>
          ))}
        </div>
      )}
    </WidgetKarte>
  );
}
const Tafeln = () => (
  <ListenWidget url="/api/tafel" titel="widget.tafeln" zu="/tafel" leer="widget.tafelnLeer"
    zeilen={(rows, t) => [...rows].sort((a, b) => String(b.updated_at).localeCompare(String(a.updated_at)))
      .map((b) => ({ key: b.id, to: "/tafel", text: b.name || t("widget.ohneName"), rechts: b.updated_at ? tag(b.updated_at) : "" }))} />
);
const Stapel = () => (
  <ListenWidget url="/api/karten/decks" titel="widget.stapel" zu="/karten" leer="widget.stapelLeer"
    zeilen={(rows, t) => [...rows].sort((a, b) => b.id - a.id)
      .map((d) => ({ key: d.id, to: `/karten?deck=${d.id}`, text: d.name, rechts: t("widget.kartenZahl", { n: (d.cards || []).length }) }))} />
);
// Nur wenn gerade eine Abstimmung laeuft — sonst waere es eine Kachel „nichts".
const LaufendeQuiz = () => (
  <ListenWidget url="/api/sessions/active" titel="widget.laufend" zu="/cardvote/session" leer="widget.laufend" ohneLeer
    zeilen={(rows) => rows.map((s) => ({ key: s.id, to: "/cardvote/session", text: s.name || s.code, rechts: s.class_name || "" }))} />
);

// ── Schuljahr: wie weit sind wir? (Daten aus Profil → Unterricht) ──
function Schuljahr() {
  const { t } = useLanguage();
  const [me, setMe] = useState(null);
  useEffect(() => { hol("/api/auth/me", null).then((d) => setMe(d || {})); }, []);
  if (me === null) return null;
  const d = (s) => new Date(`${s}T12:00:00`).getTime();
  const von = me.hj1_start ? d(me.hj1_start) : 0, bis = me.jahr_ende ? d(me.jahr_ende) : 0;
  const da = von && bis && bis > von;
  const anteil = da ? Math.min(100, Math.max(0, Math.round(((Date.now() - von) / (bis - von)) * 100))) : 0;
  const wochen = da ? Math.max(0, Math.ceil((bis - Date.now()) / (7 * 864e5))) : 0;
  return (
    <WidgetKarte titel={t("widget.schuljahr")} zu="/profile" zuLabel={t("widget.einstellen")} leer={t("widget.schuljahrLeer")}>
      {da && (
        <div>
          <div style={{ display: "flex", alignItems: "baseline", gap: 8, marginBottom: 8 }}>
            <span style={{ fontSize: 22, fontWeight: 800, color: "var(--accent)" }}>{anteil} %</span>
            <span style={{ fontSize: 13, color: "var(--text2)" }}>{t("widget.wochenNoch", { n: wochen })}</span>
          </div>
          <div role="progressbar" aria-valuenow={anteil} aria-valuemin={0} aria-valuemax={100} style={{ height: 8, background: "var(--accent-bg)", borderRadius: CONTROL_R, overflow: "hidden" }}>
            <div style={{ width: `${anteil}%`, height: "100%", background: "var(--accent)" }} />
          </div>
        </div>
      )}
    </WidgetKarte>
  );
}

// ── Aufgabe notieren, ohne die Seite zu wechseln ──
function SchnellAufgabe() {
  const { t } = useLanguage();
  const [text, setText] = useState("");
  const [stand, setStand] = useState("");
  const anlegen = async (e) => {
    e.preventDefault();
    if (!text.trim()) return;
    const r = await fetch("/api/todo", alsJson("POST", { text: text.trim() })).catch(() => null);
    if (r && r.ok) { setText(""); setStand(t("widget.notiert")); } else setStand(t("common.error"));
  };
  return (
    <WidgetKarte titel={t("widget.schnell")} zu="/notizbrett?tab=aufgaben" zuLabel={t("widget.alle")}>
      <form onSubmit={anlegen} style={{ display: "flex", gap: 8 }}>
        <input value={text} onChange={(e) => { setText(e.target.value); setStand(""); }} maxLength={500}
          aria-label={t("widget.schnell")} placeholder={t("widget.schnellHint")} style={{ ...inputStyle, flex: 1, minWidth: 0 }} />
        <button type="submit" disabled={!text.trim()} style={{ ...btnSecondary, opacity: text.trim() ? 1 : 0.5 }}>{t("common.add")}</button>
      </form>
      {stand && <div role="status" style={{ fontSize: 13, color: "var(--text2)", marginTop: 8 }}>{stand}</div>}
    </WidgetKarte>
  );
}

// ── Zufallskind: eines aus dem Kurs, ohne Umweg. Nichts wird gemerkt. ──
function Zufallskind() {
  const { t } = useLanguage();
  const [kurse, setKurse] = useState(null);
  const [kurs, setKurs] = useState("");
  const [name, setName] = useState("");
  useEffect(() => { hol("/api/kurse", []).then((d) => setKurse((Array.isArray(d) ? d : []).filter((k) => k.kinder > 0))); }, []);
  if (kurse === null) return null;
  const gewaehlt = kurs || String(kurse[0]?.id || "");
  const ziehen = async () => {
    const d = await hol(`/api/kurse/${gewaehlt}/kinder`, []);
    const andere = (Array.isArray(d) ? d : []).map((k) => k.name).filter((n) => n !== name);
    if (andere.length) setName(andere[Math.floor(Math.random() * andere.length)]);
  };
  return (
    <WidgetKarte titel={t("widget.zufall")} zu="/zufall" zuLabel={t("widget.mehr")} leer={t("widget.kurseLeer")}>
      {kurse.length > 0 && (
        <div>
          <div style={{ display: "flex", gap: 8 }}>
            <select value={gewaehlt} onChange={(e) => { setKurs(e.target.value); setName(""); }} aria-label={t("widget.kurse")} style={{ ...selectStyle, flex: 1, minWidth: 0 }}>
              {kurse.map((k) => <option key={k.id} value={String(k.id)}>{k.name}</option>)}
            </select>
            <button type="button" onClick={ziehen} style={btnSecondary}>{t("widget.ziehen")}</button>
          </div>
          {name && <div role="status" style={{ fontSize: 22, fontWeight: 800, color: "var(--accent)", marginTop: 12, textAlign: "center" }}>{name}</div>}
        </div>
      )}
    </WidgetKarte>
  );
}

// ── Kurzzeit-Wecker ──
function Wecker() {
  const { t } = useLanguage();
  const [ende, setEnde] = useState(0);
  const [rest, setRest] = useState(0);
  useEffect(() => {
    if (!ende) return undefined;
    const takt = setInterval(() => {
      const r = Math.max(0, Math.ceil((ende - Date.now()) / 1000));
      setRest(r);
      if (r === 0) setEnde(0);
    }, 250);
    return () => clearInterval(takt);
  }, [ende]);
  const start = (min) => { setRest(min * 60); setEnde(Date.now() + min * 60000); };
  return (
    <WidgetKarte titel={t("widget.wecker")}>
      <div style={{ fontSize: 22, fontWeight: 800, textAlign: "center", fontVariantNumeric: "tabular-nums", color: rest === 0 ? "var(--text3)" : "var(--accent)" }}>
        {Math.floor(rest / 60)}:{String(rest % 60).padStart(2, "0")}
      </div>
      <div style={{ display: "flex", gap: 8, justifyContent: "center", marginTop: 8, flexWrap: "wrap" }}>
        {[1, 3, 5, 10].map((m) => <button key={m} type="button" onClick={() => start(m)} style={{ ...btnSecondary, ...btnSmall }}>{m} min</button>)}
        <button type="button" onClick={() => { setEnde(0); setRest(0); }} disabled={!rest} style={{ ...btnSecondary, ...btnSmall, opacity: rest ? 1 : 0.5 }}>{t("widget.stopp")}</button>
      </div>
    </WidgetKarte>
  );
}

export const WIDGETS = [
  { key: "heute", modul: "kalender", labelKey: "widget.heute", an: true },
  { key: "schwach", modul: "cardvote", labelKey: "widget.schwach", an: true },
  { key: "arbeit", modul: "kalender", labelKey: "widget.arbeit", an: true, komponente: NaechsteArbeit },
  { key: "todo", modul: "notizbrett", option: "aufgaben", labelKey: "widget.todo", an: true, komponente: OffeneTodos },
  { key: "notiz", modul: "notizbrett", option: "notizen", labelKey: "widget.notiz", an: true, komponente: Notizen },
  { key: "ausleihe", modul: "orga", option: "ausleihe", labelKey: "widget.ausleihe", an: true, komponente: Ausleihe },
  { key: "foerderFaellig", modul: "foerderplan", labelKey: "widget.foerder", an: true, sensibel: true, komponente: FoerderFaellig },
  { key: "ntaFaellig", modul: "nta", labelKey: "widget.nta", an: true, sensibel: true, komponente: NtaFaellig },
  { key: "schwacheSus", modul: "cardvote", labelKey: "widget.schwacheSus", an: false, sensibel: true, komponente: SchwacheSuS },
  // `modul: null` = gehoert zum Kern.
  { key: "kurse", modul: null, labelKey: "widget.kurse", an: true, komponente: MeineKurse },
  { key: "termine", modul: "kalender", labelKey: "widget.termine", an: true, komponente: Termine },
  { key: "ferien", modul: "kalender", option: "freieTage", labelKey: "widget.ferien", an: true, komponente: Ferien },
  { key: "tafeln", modul: "tafel", labelKey: "widget.tafeln", an: true, komponente: Tafeln },
  { key: "stapel", modul: "karten", labelKey: "widget.stapel", an: true, komponente: Stapel },
  { key: "laufend", modul: "cardvote", labelKey: "widget.laufend", an: true, komponente: LaufendeQuiz },
  { key: "schnell", modul: "notizbrett", option: "aufgaben", labelKey: "widget.schnell", an: true, komponente: SchnellAufgabe },
  { key: "schuljahr", modul: null, labelKey: "widget.schuljahr", an: true, komponente: Schuljahr },
  { key: "zufall", modul: "zufall", labelKey: "widget.zufall", an: true, komponente: Zufallskind },
  { key: "wecker", modul: null, labelKey: "widget.wecker", an: true, komponente: Wecker },
];

// Kartenlernen für Schüler — KEIN Login, Zugriff über den Token in der URL.
// Öffentliche Route: läuft ohne Nuvora-Konto. Der Token ist die Identität.
//
// Übersetzt wie jede andere Seite: der LanguageProvider liegt in main.jsx um
// ALLE Routen, also auch um die öffentlichen. Harte deutsche Zeichenketten
// standen hier nur, weil die Seite kein Konto braucht — die lernende Person
// liest sie trotzdem.
import React, { useState, useEffect, useCallback } from "react";
import CardFace from "../components/CardFace.jsx";
import { COLORS as C, CONTROL_R, REIFE_COLORS, Icon, ICONS, Tabs, btnPrimary, btnSecondary, cardStyle } from "../components/Icons.jsx";
import { useParams } from "react-router-dom";
import RechtsFuss from "../components/RechtsFuss.jsx";
import { useLanguage } from "../i18n/index.jsx";
import { alsJson } from "../core/melden.js";
import PapEditor from "../components/PapEditor.jsx";
import WaageEditor from "../components/WaageEditor.jsx";

const API = "/api/karten";

export default function Lernen() {
  const { t } = useLanguage();
  const { token } = useParams();
  const [data, setData] = useState(null);   // { name, cards, total }
  const [i, setI] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [results, setResults] = useState(null); // CardVote-Ergebnisse (Token-öffentlich)
  const [noten, setNoten] = useState([]);       // aktuelle Note(n) aus dem Notenbuch
  const [arbeiten, setArbeiten] = useState([]); // freigegebene Klassenarbeiten (Rueckmeldung)
  const [tab, setTab] = useState(null);         // "karten" | "ergebnisse" | "pap"
  // PAP-Aufgaben dieses Kindes. Leer, wenn das Modul aus ist oder es keine
  // gibt — dann erscheint der Reiter gar nicht erst.
  const [papListe, setPapListe] = useState([]);
  // Waage-Blätter — dieselbe Regel: ohne Modul oder ohne Blatt kein Reiter.
  const [waageListe, setWaageListe] = useState([]);
  useEffect(() => {
    fetch(`/api/lernen/${token}/waage`).then((r) => (r.ok ? r.json() : []))
      .then((d) => setWaageListe(Array.isArray(d) ? d : [])).catch(() => setWaageListe([]));
  }, [token]);

  useEffect(() => {
    fetch(`/api/lernen/${token}/pap`).then((r) => (r.ok ? r.json() : []))
      .then((d) => setPapListe(Array.isArray(d) ? d : [])).catch(() => setPapListe([]));
  }, [token]);

  useEffect(() => {
    fetch(`${API}/lernen/${token}/aktuelle-note`).then((r) => (r.ok ? r.json() : []))
      .then((d) => setNoten(Array.isArray(d) ? d : [])).catch(() => setNoten([]));
  }, [token]);

  useEffect(() => {
    fetch(`${API}/lernen/${token}/arbeiten`).then((r) => (r.ok ? r.json() : []))
      .then((d) => setArbeiten(Array.isArray(d) ? d : [])).catch(() => setArbeiten([]));
  }, [token]);

  useEffect(() => {
    fetch(`${API}/lernen/${token}/results`).then((r) => (r.ok ? r.json() : [])).then((d) => setResults(Array.isArray(d) ? d : [])).catch(() => setResults([]));
  }, [token]);

  // all=true: freiwilliges Weiteruben — alle Karten, auch nicht faellige.
  const load = useCallback((all = false) => {
    fetch(`${API}/lernen/${token}${all ? "?all=1" : ""}`)
      .then((r) => (r.ok ? r.json() : Promise.reject(r.status)))
      .then((d) => { setData(d); setI(0); setFlipped(false); setDone((d.cards || []).length === 0); })
      .catch(() => setError(t("lernen.invalid")));
  }, [token, t]);
  useEffect(() => { load(); }, [load]);

  const bewerten = async (grade) => {
    const card = data.cards[i];
    // Bewertung MUSS ankommen, sonst geht Fortschritt verloren und die Sitzung
    // beginnt spaeter von vorn. Schlaegt der Aufruf fehl, hier stoppen und
    // melden statt still weiterzublaettern.
    try {
      const r = await fetch(`${API}/lernen/${token}/review`, alsJson("POST", { card_id: card.card_id, grade }));
      console.debug("[Karten] Review", card.card_id, "grade", grade, "→", r.status, r.ok);
      if (!r.ok) { setError(t("lernen.saveFailed", { status: r.status })); return; }
    } catch (e) {
      console.error("[Karten] Review-Aufruf fehlgeschlagen:", e);
      setError(t("lernen.offline"));
      return;
    }
    setFlipped(false);
    // "Nochmal" (grade 0): Karte kommt in dieser Sitzung erneut dran — ans Ende
    // der Warteschlange. Sonst ist sie fuer heute erledigt und faellt raus.
    const rest = data.cards.filter((_, idx) => idx !== i);
    const queue = grade === 0 ? [...rest, card] : rest;
    // Fertig: frisch vom Server laden, damit "gelernt" und Reifegrad die eben
    // gesendeten Bewertungen zeigen und nicht den Stand vom Seitenaufruf.
    if (queue.length === 0) { load(); return; }
    setData({ ...data, cards: queue });
    // Nicht dieselbe Karte direkt noch einmal: war sie die letzte, vorne weiter.
    setI(i >= queue.length || (grade === 0 && i >= queue.length - 1) ? 0 : i);
  };

  if (error) return <Center hinweis={t("lernen.footerHint")}><p style={{ color: C.danger }}>{error}</p></Center>;
  if (!data) return <Center hinweis={t("lernen.footerHint")}><p style={{ color: "var(--text3)" }}>{t("common.loading")}</p></Center>;

  // Hat der Schüler überhaupt Karten? Ohne Karten-Modul/Stapel gibt es keine —
  // dann zeigt die Seite nur die Testergebnisse.
  const hatKarten = (data.total || 0) > 0 || (data.cards || []).length > 0 || (data.learned || 0) > 0;
  const aktiverTab = tab || (hatKarten ? "karten" : "ergebnisse");
  const tabOpts = [
    ...(hatKarten ? [["karten", t("karten.tabCards")]] : []),
    ["ergebnisse", t("lernen.tabResults")],
    ...(papListe.length ? [["pap", t("pap.titel")]] : []),
    ...(waageListe.length ? [["waage", t("waage.titel")]] : []),
  ];
  const tabBar = tabOpts.length > 1 ? (
    <div style={{ display: "flex", justifyContent: "center", marginBottom: 16 }}>
      <Tabs value={aktiverTab} onChange={setTab} options={tabOpts} />
    </div>
  ) : null;

  if (aktiverTab === "waage") {
    return (
      <Center hinweis={t("lernen.footerHint")}>
        <div style={{ width: "100%", maxWidth: 900 }}>
          {tabBar}
          <WaageAufgaben token={token} liste={waageListe} t={t} />
        </div>
      </Center>
    );
  }

  if (aktiverTab === "pap") {
    return (
      <Center hinweis={t("lernen.footerHint")}>
        <div style={{ width: "100%", maxWidth: 900 }}>
          {tabBar}
          <PapAufgaben token={token} liste={papListe} t={t} />
        </div>
      </Center>
    );
  }

  if (aktiverTab === "ergebnisse") {
    return <Center hinweis={t("lernen.footerHint")}><div style={{ width: "100%", maxWidth: 780 }}>{tabBar}<Ergebnisse t={t} results={results} noten={noten} arbeiten={arbeiten} /></div></Center>;
  }

  if (done) {
    return (
      <Center hinweis={t("lernen.footerHint")}>
        <div style={{ textAlign: "center", width: "100%", maxWidth: 460 }}>
          {tabBar}
          <div style={{ marginBottom: 8 }}><Icon d={ICONS.check} size={48} color={C.success} /></div>
          <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>{t("lernen.doneTitle")}</h2>
          <p style={{ color: "var(--text2)", marginBottom: 16 }}>{t("lernen.doneHint")}</p>
          {data.next_due && (
            <p style={{ fontSize: 14, color: "var(--text)", marginBottom: 16 }}>
              {t("lernen.nextLearning")} <strong>{new Date(data.next_due).toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long" })}</strong>
            </p>
          )}
          <MeinFortschritt data={data} t={t} />
          {data.total > 0 && (
            <button onClick={() => load(true)} style={{ ...btnSecondary, marginTop: 16 }}>
              {t("lernen.practiceMore")}
            </button>
          )}
        </div>
      </Center>
    );
  }

  const card = data.cards[i];
  return (
    <Center hinweis={t("lernen.footerHint")}>
      <div style={{ width: "100%", maxWidth: 460 }}>
        {tabBar}
        <div style={{ fontSize: 13, color: "var(--text3)", textAlign: "center", marginBottom: 12 }}>
          {data.name} · {t("lernen.cardOf", { i: i + 1, n: data.cards.length })}
        </div>
        <div onClick={() => !flipped && setFlipped(true)} style={{ cursor: flipped ? "default" : "pointer" }}>
          <CardFace
            text={flipped ? card.back : card.front}
            imageUrl={(flipped ? card.has_back_image : card.has_front_image)
              ? `${API}/lernen/${token}/image/${card.card_id}/${flipped ? "back" : "front"}` : null}
          />
        </div>

        {!flipped ? (
          <button onClick={() => setFlipped(true)} style={{ ...btnPrimary, width: "100%", marginTop: 16 }}>{t("lernen.flip")}</button>
        ) : (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr 1fr 1fr", gap: 8, marginTop: 16 }}>
            <Grade label={t("lernen.gradeAgain")} color={C.danger} onClick={() => bewerten(0)} />
            <Grade label={t("lernen.gradeHard")} color={C.warning} onClick={() => bewerten(1)} />
            <Grade label={t("lernen.gradeGood")} color={C.success} onClick={() => bewerten(2)} />
            <Grade label={t("lernen.gradeEasy")} color={C.info} onClick={() => bewerten(3)} />
          </div>
        )}
      </div>
    </Center>
  );
}

// Eigener Fortschritt fuer die lernende Person: gelernt-Anteil und die
// Reifegrad-Verteilung als kleiner gestapelter Balken. Die Beschriftung kommt
// aus der Uebersetzung, die Farbe aus REIFE_COLORS (Icons.jsx) — dieselbe
// Staffelung wie in der Lehrer-Ansicht.
const REIFE = [
  ["neu", "lernen.reifeNeu"],
  ["lernen", "lernen.reifeLernen"],
  ["kurz", "lernen.reifeKurz"],
  ["mittel", "lernen.reifeMittel"],
  ["lang", "lernen.reifeLang"],
];

function MeinFortschritt({ data, t }) {
  const hist = data?.hist || {};
  const total = data?.total || 0;
  if (!total) return null;
  const learned = data?.learned || 0;
  return (
    <div style={{ ...cardStyle, textAlign: "left" }}>
      <div style={{ fontSize: 14, fontWeight: 700, marginBottom: 4 }}>{t("lernen.myProgress")}</div>
      <div style={{ fontSize: 13, color: "var(--text2)", marginBottom: 12 }}>{t("lernen.learnedOf", { n: learned, total })}</div>
      {/* Balken und Punkt sind reine Grafik: der Radius ist jeweils die halbe
          Kante (12/2 bzw. 8/2), also ein rundes Ende, kein Bedienelement. */}
      <div style={{ display: "flex", height: 12, borderRadius: 6, overflow: "hidden", marginBottom: 8 }}>
        {REIFE.map(([k]) => {
          const n = hist[k] || 0;
          return n > 0 ? <div key={k} style={{ width: `${(n / total) * 100}%`, background: REIFE_COLORS[k] }} title={`${n}`} /> : null;
        })}
      </div>
      {/* Je Reifegrad eine Zeile: wie viele Karten dort liegen und wann sie
          wiederkommen. Die blosse Zahl beantwortet „wie weit bin ich?", nicht
          „wann ist das wieder dran?" — und danach fragt man am Schluss. */}
      <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
        {REIFE.map(([k, label]) => {
          const n = hist[k] || 0;
          const wann = (data?.hist_due || {})[k];
          return (
            <div key={k} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, color: n ? "var(--text2)" : "var(--text3)" }}>
              <span style={{ width: 8, height: 8, borderRadius: 4, background: REIFE_COLORS[k], flexShrink: 0 }} />
              <span style={{ flex: 1, minWidth: 0 }}>{t(label)}</span>
              <span style={{ fontWeight: n ? 700 : 400 }}>{n}</span>
              {n > 0 && wann && (
                <span style={{ color: "var(--text3)", minWidth: 0 }}>
                  · {t("lernen.wiederAm", { datum: new Date(wann).toLocaleDateString(undefined, { day: "numeric", month: "short" }) })}
                </span>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}

// CardVote-Testergebnisse des Schülers (öffentlich über den Token).
function Ergebnisse({ results, noten = [], arbeiten = [], t }) {
  if (results === null) return <p style={{ color: "var(--text3)", textAlign: "center" }}>{t("common.loading")}</p>;
  if (!results.length && !noten.length && !arbeiten.length) return (
    <div style={{ textAlign: "center", padding: "40px 0" }}>
      <div style={{ marginBottom: 8 }}><Icon d={ICONS.chart} size={42} color="var(--text3)" /></div>
      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 8 }}>{t("lernen.noResultTitle")}</h2>
      <p style={{ color: "var(--text2)" }}>{t("lernen.noResultHint")}</p>
    </div>
  );
  return (
    <div>
      <h2 style={{ fontSize: 22, fontWeight: 700, marginBottom: 12, textAlign: "center" }}>{t("lernen.resultsTitle")}</h2>
      {/* Übersicht: die aktuelle Note aus dem Notenbuch (je Kurs), mit Tendenz.
          Quizze vor der letzten Klassenarbeit liefert der Server gar nicht mehr aus. */}
      {/* Handy: alles untereinander. PC: Noten und Lernstand nebeneinander, die Tests darunter
          in voller Breite (reines CSS-Raster, kein eigener Umbruchpunkt im Code). */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 320px), 1fr))", gap: 12, alignItems: "start", marginBottom: 12 }}>
      {noten.length > 0 && (
        <div style={{ display: "grid", gap: 12 }}>
          {noten.map((n, i) => (
            <div key={i} style={{ ...cardStyle, padding: "16px", textAlign: "center", flex: "1 1 120px" }}>
              <div style={{ fontSize: 12, color: "var(--text3)" }}>{t("lernen.aktuelleNote")}{n.kurs ? ` · ${n.kurs}` : ""}</div>
              <div style={{ fontSize: 22, fontWeight: 800, color: n.wert <= 4.4 ? C.success : C.danger }}>{n.note.replace("-", "−")}
                {n.trend != null && n.trend !== 0 && (
                  <span title={t(n.trend > 0 ? "noten.trendBesser" : n.trend < 0 ? "noten.trendSchlechter" : "noten.trendGleich")}
                    style={{ marginLeft: 6, color: n.trend > 0 ? C.success : n.trend < 0 ? C.danger : "var(--text3)" }}>{n.trend > 0 ? "↗" : n.trend < 0 ? "↘" : "→"}</span>
                )}</div>
              {/* Quartale und Halbjahre nebeneinander (Q1 · 1. HJ · Q3 · 2. HJ) — nur, was es schon gibt. */}
              {/* Das laufende Halbjahr fehlt: seine Note IST die aktuelle Note darueber (Wunsch des Nutzers). */}
              {(n.verlauf || []).some((v) => v.label !== `${n.halbjahr}. HJ`) && (
                <div style={{ display: "flex", gap: 6, justifyContent: "center", flexWrap: "wrap", marginTop: 10 }}>
                  {n.verlauf.filter((v) => v.label !== `${n.halbjahr}. HJ`).map((v) => (
                    <span key={v.label} style={{ border: "1px solid var(--border)", borderRadius: CONTROL_R, padding: "4px 10px", fontSize: 13 }}>
                      <span style={{ color: "var(--text3)", marginRight: 6 }}>{v.label}</span>
                      <strong>{String(v.note).replace("-", "−")}</strong>
                    </span>
                  ))}
                </div>
              )}
              {/* Teilnoten = die Bereiche (Muendlich, Klassenarbeiten …): eine ruhige Tabelle —
                  Name links, Note und Gewicht in festen Spalten rechts. */}
              {(n.teilnoten || []).length > 0 && (
                <div style={{ marginTop: 12, paddingTop: 10, borderTop: "1px solid var(--border)", display: "grid",
                  gridTemplateColumns: "1fr auto 3.2em", gap: "6px 12px", alignItems: "baseline", textAlign: "left", fontSize: 14 }}>
                  {n.teilnoten.map((x, k) => (
                    <React.Fragment key={k}>
                      <span style={{ color: "var(--text2)", overflowWrap: "anywhere" }}>{x.name}</span>
                      <strong style={{ textAlign: "right" }}>{String(x.note).replace("-", "−")}</strong>
                      <span style={{ textAlign: "right", fontSize: 12, color: "var(--text3)" }}>{x.gewicht > 0 ? `${x.gewicht} %` : ""}</span>
                    </React.Fragment>
                  ))}
                </div>
              )}
            </div>
          ))}
          {/* Rechtlicher Vorbehalt (Wunsch des Nutzers, 28.11.2026): die Anzeige ist ein gerechneter
              Zwischenstand, keine erteilte Note — verbindlich ist nur, was die Lehrkraft gibt. */}
          <p style={{ fontSize: 12, color: "var(--text3)", lineHeight: 1.5, margin: 0 }}>{t("lernen.notenVorbehalt")}</p>
        </div>
      )}
      <Lernstand results={results} t={t} />
      </div>
      {arbeiten.length > 0 && <Arbeiten arbeiten={arbeiten} t={t} />}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {results.map((r, idx) => (
          <div key={idx} style={{ ...cardStyle, padding: "12px 16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                {/* Der Testname beginnt mit der Klasse („7.5 — …"): die kennen die Kinder selbst. Und er
                    wird umgebrochen statt abgeschnitten — der Rest ist oft das Wichtigste. */}
                <div style={{ fontWeight: 600, overflowWrap: "anywhere", lineHeight: 1.3 }}>{ohneKlasse(r.name)}</div>
                <div style={{ fontSize: 12, color: "var(--text3)" }}>{r.date ? new Date(r.date).toLocaleDateString() : ""}</div>
              </div>
              {/* Rechts EIN Ergebnis gross (Note, sonst Prozent) und darunter klein, was dazugehoert. */}
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.2, color: r.pct >= 50 ? C.success : C.danger }}>{r.note ? r.note.replace("-", "−") : `${r.pct} %`}</div>
                <div style={{ fontSize: 12, color: "var(--text3)" }}>
                  {r.le ? t("lernen.leHinweis") : r.unbenotet ? t("lernen.unbenotet") : r.note ? `${r.pct} %` : ""}
                </div>
              </div>
            </div>
            {/* Was aus den Themen folgt, steht NUR oben im Lernstand (ueber alle Tests) — je Test
                dieselbe Aussage noch einmal war doppelt. */}
          </div>
        ))}
      </div>
    </div>
  );
}

// Freigegebene Klassenarbeiten: dasselbe Blatt wie der gedruckte Rueckmeldebogen
// (Punkte, Note, was sass, was fehlt, ein Rat zur haeufigsten Fehlerart) — ohne
// jeden Vergleich mit der Klasse.
function Arbeiten({ arbeiten, t }) {
  const chips = (liste, farbe) => (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 4 }}>
      {liste.map((x, k) => (
        <span key={k} style={{ border: `1px solid ${farbe}`, color: farbe, borderRadius: CONTROL_R, padding: "2px 8px", fontSize: 13 }}>{x.label}</span>
      ))}
    </div>
  );
  return (
    <div style={{ marginBottom: 12 }}>
      <div style={{ fontSize: 14, fontWeight: 700, margin: "4px 0 8px" }}>{t("lernen.arbeiten")}</div>
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {arbeiten.map((a, idx) => (
          <div key={idx} style={{ ...cardStyle, padding: "12px 16px" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, overflowWrap: "anywhere", lineHeight: 1.3 }}>{a.name}</div>
                <div style={{ fontSize: 12, color: "var(--text3)" }}>{a.date ? new Date(a.date).toLocaleDateString() : ""}</div>
              </div>
              <div style={{ textAlign: "right", flexShrink: 0 }}>
                <div style={{ fontSize: 16, fontWeight: 800, lineHeight: 1.2, color: a.pct >= 50 ? C.success : C.danger }}>{a.note ? a.note.replace("-", "−") : `${a.pct} %`}</div>
                <div style={{ fontSize: 12, color: "var(--text3)" }}>{t("bogen.punkte", { p: String(a.punkte).replace(".", ","), max: String(a.max).replace(".", ",") })}</div>
              </div>
            </div>
            {a.sass.length > 0 && (<div style={{ marginTop: 10, fontSize: 13 }}><strong>{t("bogen.sass")}</strong>{chips(a.sass, C.success)}</div>)}
            {a.offen.length > 0 && (<div style={{ marginTop: 10, fontSize: 13 }}><strong>{t("bogen.offen")}</strong>{chips(a.offen, C.danger)}</div>)}
            {a.haupt && (
              <p style={{ margin: "10px 0 0", fontSize: 13, color: "var(--text2)", lineHeight: 1.5 }}>
                <strong>{t(`klassenarbeit.fehler.${a.haupt}`)}:</strong> {t(`bogen.rat.${a.haupt}`)}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}

// `100dvh` statt `100vh`: auf dem Handy rechnet `vh` mit der EINGEKLAPPTEN
// Adressleiste — zusammen mit der Fusszeile ergab das eine Seite, die immer ein
// Stueck laenger war als das Fenster, also eine Scrollleiste ohne Inhalt.
// Und der Inhalt steht OBEN statt senkrecht mittig: zentriert klaffte ueber den
// Reitern eine leere Flaeche, waehrend die Karte nach unten rutschte.
const Center = ({ children, hinweis }) => (
  <div style={{ minHeight: "var(--voll, 100dvh)", display: "flex", flexDirection: "column", background: "var(--bg)" }}>
    <div style={{ flex: 1, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "24px 16px" }}>
      {children}
    </div>
    {/* Pflichtangaben auch hier: diese Seite sehen Lernende ohne Konto. */}
    <RechtsFuss />
  </div>
);

// Bewertungsknopf: dieselbe Pille wie ueberall, nur die Farbe sagt, was sie tut.
function Grade({ label, color, onClick }) {
  return (
    <button onClick={onClick} style={{ ...btnPrimary, background: color, color: C.aufAkzent, width: "100%", boxSizing: "border-box", padding: "12px 4px", fontSize: 13 }}>
      {label}
    </button>
  );
}


// Der ueberwachte Weg: die Aufgabe der Lehrkraft, im selben Editor. Gespeichert
// wird auf Knopfdruck (die Speichern-Regel gilt auch hier) — und „abgeben" ist
// ein zweiter Knopf, weil Zwischenstand und Abgabe nicht dasselbe sind: das
// Kind soll aufhoeren duerfen, ohne zu behaupten, es sei fertig.
function PapAufgaben({ token, liste, t }) {
  const [gewaehlt, setGewaehlt] = useState(liste[0]?.id ?? null);
  const [stand, setStand] = useState(() => Object.fromEntries(
    liste.map((a) => [a.id, a.daten || a.vorlage || { knoten: [], kanten: [] }])));
  const [meldung, setMeldung] = useState("");
  const a = liste.find((x) => x.id === gewaehlt);
  if (!a) return null;

  const sende = async (abgegeben) => {
    const r = await fetch(`/api/lernen/${token}/pap/${a.id}`,
      alsJson("PUT", { daten: stand[a.id], abgegeben })).catch(() => null);
    setMeldung(r && r.ok ? t(abgegeben ? "pap.abgegeben" : "common.saved") : t("lernen.offline"));
  };

  return (
    <div style={{ ...cardStyle, padding: 16 }}>
      {liste.length > 1 && (
        <select value={gewaehlt} onChange={(e) => setGewaehlt(Number(e.target.value))}
          style={{ marginBottom: 12, padding: 6 }}>
          {liste.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
        </select>
      )}
      <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{a.title}</h2>
      {a.beschreibung && <p style={{ fontSize: 13, color: "var(--text2)", marginTop: 0 }}>{a.beschreibung}</p>}
      <PapEditor wert={stand[a.id]} onChange={(d) => setStand((v) => ({ ...v, [a.id]: d }))} />
      <div style={{ display: "flex", gap: 8, marginTop: 12, alignItems: "center", flexWrap: "wrap" }}>
        <button onClick={() => sende(false)} style={btnSecondary}>{t("common.save")}</button>
        <button onClick={() => sende(true)} style={btnPrimary}>{t("pap.abgeben")}</button>
        {meldung && <span style={{ fontSize: 13, color: "var(--text3)" }}>{meldung}</span>}
      </div>
    </div>
  );
}


// Ein Waage-Blatt: Gleichungen nacheinander, je eine Waage. Speichern und
// Abgeben wie beim PAP — „gelöst" rechnet der Server nach und meldet es zurück.
function WaageAufgaben({ token, liste, t }) {
  const [gewaehlt, setGewaehlt] = useState(liste[0]?.id ?? null);
  const [daten, setDaten] = useState(() => Object.fromEntries(liste.map((a) => [a.id, a.daten || {}])));
  const [nr, setNr] = useState(0);
  const [meldung, setMeldung] = useState("");
  const a = liste.find((x) => x.id === gewaehlt);
  if (!a) return null;
  const meine = daten[a.id] || {};
  const g = a.gleichungen[nr] || a.gleichungen[0];

  const sende = async (abgegeben) => {
    const r = await fetch(`/api/lernen/${token}/waage/${a.id}`, alsJson("PUT", { daten: meine, abgegeben })).catch(() => null);
    if (r && r.ok) {
      const j = await r.json();
      setDaten((v) => ({ ...v, [a.id]: j.daten || meine }));
      setMeldung(abgegeben ? t("pap.abgegeben") : t("waage.gespeichert", { n: j.geloest, gesamt: a.gleichungen.length }));
    } else setMeldung(t("lernen.offline"));
  };

  return (
    <div style={{ ...cardStyle, padding: 16 }}>
      {liste.length > 1 && (
        <select value={gewaehlt} onChange={(e) => { setGewaehlt(Number(e.target.value)); setNr(0); }} style={{ marginBottom: 12, padding: 6 }}>
          {liste.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
        </select>
      )}
      <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{a.title}</h2>
      {a.beschreibung && <p style={{ fontSize: 13, color: "var(--text2)", marginTop: 0 }}>{a.beschreibung}</p>}
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        {a.gleichungen.map((_, i) => {
          const d = meine[String(i)];
          return (
            <button key={i} onClick={() => setNr(i)}
              style={{ ...btnSecondary, padding: "4px 12px", fontWeight: i === nr ? 700 : 500,
                borderColor: i === nr ? "var(--accent)" : undefined, color: d && d.geloest ? C.success : undefined }}>
              {i + 1}{d && d.geloest ? " ✓" : ""}
            </button>
          );
        })}
      </div>
      <WaageEditor key={`${a.id}-${nr}`} start={g} wert={meine[String(nr)] || { schritte: [] }}
        onChange={(weg) => setDaten((v) => ({ ...v, [a.id]: { ...(v[a.id] || {}), [String(nr)]: weg } }))} />
      <div style={{ display: "flex", gap: 8, marginTop: 12, alignItems: "center", flexWrap: "wrap" }}>
        <button onClick={() => sende(false)} style={btnSecondary}>{t("common.save")}</button>
        <button onClick={() => sende(true)} style={btnPrimary}>{t("pap.abgeben")}</button>
        {meldung && <span style={{ fontSize: 13, color: "var(--text3)" }}>{meldung}</span>}
      </div>
    </div>
  );
}

// Lernstand ueber ALLE Tests: je Thema die Punkte aller Fragen zusammen — daraus folgt,
// was sich das Kind als Naechstes ansehen sollte. Nur die eigenen Themen, kein Vergleich.
// Themen entstehen nur aus Fragen, die einem Thema zugeordnet sind (Quiz-Editor).
function Lernstand({ results, t }) {
  const je = new Map();
  for (const r of results || []) {
    for (const x of r.themen || []) {
      const a = je.get(x.label) || { erreicht: 0, max: 0 };
      a.erreicht += x.erreicht; a.max += x.max;
      je.set(x.label, a);
    }
  }
  const liste = [...je.entries()].map(([label, a]) => {
    // „Rationale Zahlen / Addieren": der Oberbegriff steht einmal als Kopf, nicht in jeder Zeile.
    const i = label.indexOf(" / ");
    return { label, ober: i > 0 ? label.slice(0, i) : "", unter: i > 0 ? label.slice(i + 3) : label, pct: a.max ? Math.round((a.erreicht / a.max) * 100) : 0, max: a.max };
  }).sort((x, y) => x.pct - y.pct);
  const gruppen = [...liste.reduce((m, x) => m.set(x.ober, [...(m.get(x.ober) || []), x]), new Map())];
  if (!liste.length) return null;
  const offen = liste.filter((x) => x.pct < 50);
  const stufe = (pct) => (pct >= 75 ? { farbe: C.success, text: t("lernen.stand.sitzt") } : pct >= 50 ? { farbe: C.warning, text: t("lernen.stand.fast") } : { farbe: C.danger, text: t("lernen.stand.nochmal") });
  return (
    <div style={{ ...cardStyle, padding: 16 }}>
      <div style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>{t("lernen.stand.titel")}</div>
      {/* Die Aussage oben muss zu den Balken darunter passen: „alles sitzt" nur, wenn wirklich jedes Thema sitzt. */}
      {offen.length > 0 ? (
        <p style={{ fontSize: 14, margin: "0 0 12px", color: "var(--text)" }}>
          <Icon d={ICONS.bulb} size={14} color={C.warning} />{" "}
          <strong>{t("lernen.stand.zuerst")}</strong> {offen.slice(0, 3).map((x) => x.unter).join(", ")}
        </p>
      ) : liste.every((x) => x.pct >= 75) ? (
        <p style={{ fontSize: 14, margin: "0 0 12px", color: "var(--text2)" }}>{t("lernen.stand.allesGut")}</p>
      ) : null}
      {gruppen.map(([ober, zeilen]) => (
        <div key={ober} style={{ marginTop: 10 }}>
          {ober && <div style={{ fontSize: 12, fontWeight: 700, color: "var(--text3)", marginBottom: 4 }}>{ober}</div>}
          <div style={{ display: "grid", gap: 8 }}>
            {zeilen.map((x) => {
              const st = stufe(x.pct);
              return (
                <div key={x.label}>
                  <div style={{ display: "flex", justifyContent: "space-between", gap: 8, fontSize: 14 }}>
                    <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{x.unter}</span>
                    <span style={{ color: st.farbe, fontWeight: 700, whiteSpace: "nowrap" }}>{x.pct} %{x.pct < 75 ? ` · ${st.text}` : ""}</span>
                  </div>
                  <div style={{ height: 5, borderRadius: "3px", background: "var(--bg2)", marginTop: 3 }}>
                    <div style={{ width: `${x.pct}%`, height: "100%", borderRadius: "3px", background: st.farbe }} />
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}

// „7.5 — 1 Rationale Zahlen" -> „1 Rationale Zahlen": der Name einer Sitzung beginnt mit der Klasse.
export function ohneKlasse(name) {
  const n = String(name || "");
  const i = n.indexOf(" — ");
  return i > 0 && i < 20 ? n.slice(i + 3).trim() || n : n;
}

// Modul Karten (Lehrer): Stapel & Karten verwalten, QR-Tokens drucken,
// Fortschritt sehen. Schüler lernen kontenlos über den Token (siehe Lernen.jsx).
import { dateiname } from "../core/dateiname.js";
import { anzeigeName } from "../core/namen.js";
import { useState, useEffect, useMemo, useRef } from "react";
import { createPortal } from "react-dom";
import { askConfirm, askPrompt, showAlert } from "../core/dialog.jsx";
import { Link, useSearchParams } from "react-router-dom";
import { AddButton, btnPrimary, btnSecondary, btnSmall, cardStyle, chipStyle, COLORS as C, CONTROL_H, CONTROL_R, dateiWaehlen, DialogKopf, Empty, Icon, iconBtn, ICONS, inputStyle, menuRow, Modal as UiModal, modalOverlay, modalPanel, NiveauToggle, overlayGuard, pageApp, pageForm, panelStyle, Popover, REIFE_COLORS, Skeleton, td as tdBasis, th as thBasis, Toggle, toolbarBtn, toolbarBtnPrimary, toolbarIconBtn, toolbarInput } from "../components/Icons.jsx";
import Werkzeugleiste from "../components/Werkzeugleiste.jsx";
import Speicherleiste, { DialogFuss, useEntwurf } from "../components/Speichern.jsx";
import { themenIndex } from "../core/topics.js";
import KursKlasseSelect from "../components/KursKlasseSelect.jsx";
import SuchSelect from "../components/SuchSelect.jsx";
import Themenstand from "../components/Themenstand.jsx";
import AuthImage from "../components/AuthImage.jsx";
import { useLanguage } from "../i18n/index.jsx";
import { useAktiv } from "../core/modules.js";
import { swr } from "../core/cache.js";
import { useKlasseMerken, useKlassenListe } from "../core/klassenwahl.js";
import PublishModal from "../components/PublishModal.jsx";
import DateiMenu from "../components/DateiMenu.jsx";
import VerknuepfungDialog, { themenNamen } from "../components/Verknuepfung.jsx";
import Latex from "../components/Latex.jsx";
import { oeffentlicheBasis } from "../core/basis.js";
import { formelEinfuegen, LATEX_TASTEN, spalteAnhaengen, TABELLE_GERUEST, zeileAnhaengen } from "../core/latextabelle.js";
import { alsJson, hol, sende } from "../core/melden.js";
import { mondayOf } from "../core/datum.js";
import { istVorfahre, ordnerMitId, pfadZu } from "../core/ordnerbaum.js";
import { useAblegeZiel, useEinfuegen } from "../core/ziehsortieren.js";


// „Als Note übernehmen" gab es hier einmal: aus dem Reifegrad wurde über die
// Notenskala eine Note. Entfernt am 18.09.2026 auf Wunsch des Nutzers — „dafür
// gibt es keinen Umrechnungsfaktor". Stimmt: der Reifegrad sagt, wie oft und
// wie sicher jemand geübt hat, nicht, was er kann; eine Skala dazwischen wäre
// eine erfundene Umrechnung. Wer eine Note braucht, schreibt eine Arbeit.
// Der gemeinsame Baustein `components/NotenUebernahme.jsx` bleibt — die
// Klassenarbeit rechnet mit echten Punkten und benutzt ihn weiter.

const API = "/api/karten";

export default function Karten() {
  const { t } = useLanguage();
  const [classes, setClasses] = useState([]);
  const [classId, setClassId] = useState(null);
  const [kursId, setKursId] = useState(null); // Karten hängen am Kurs (Fach)
  // Die vollstaendige Kursliste: an sie wird ein Stapel ausgerollt.
  const [alleKurse, setAlleKurse] = useState([]);
  // Alle Kurse der Lehrkraft: die Stapel-Sammlung wird ihnen zugewiesen, und
  // der Kurs sagt auch, ob mit E/G gearbeitet wird (niveau_aktiv).
  // Filter der Sammlung: null = alle Stapel, sonst „nur Stapel dieses Kurses".
  // Bewusst ein Filter und keine Voraussetzung mehr — die Stapel liegen in der
  // Sammlung, nicht in einer Klasse.
  const [decks, setDecks] = useState([]);
  const [progress, setProgress] = useState([]);
  const [tokens, setTokens] = useState(null);
  const [params] = useSearchParams();
  const view = params.get("tab") || "cards"; // cards | progress | qr — aus der Navbar
  const [error, setError] = useState("");
  const [detail, setDetail] = useState(null); // { student, cards } — Einzelstatistik
  const [topics, setTopics] = useState([]);
  // Ziel eines Karten-Imports (Stapel + Thema) — gewaehlt, nicht geraten.
  const [importZiel, setImportZiel] = useState(null);
  const aktiv = useAktiv();
  // Themen-Bindung ist nur mit Kalender sinnvoll (Auto-Freischaltung). Ohne das
  // Modul bleibt die Option aus (Regel 3: Zusatz, nie Voraussetzung).
  const kalenderAktiv = aktiv("kalender");

  useEffect(() => {
    if (kalenderAktiv) return swr("topics", "/api/topics", (d) => setTopics(Array.isArray(d) ? d : []));
  }, [kalenderAktiv]);


  // Klassenliste, Vorwahl und „zuletzt gewaehlt" aus core/klassenwahl.js.
  // `vorzug` ist die Klasse aus der Adresse (?class=, z.B. Link aus dem
  // Kalender) — sie geht der zuletzt gewaehlten vor.
  useKlassenListe(setClasses, setClassId, { vorzug: Number(params.get("class")) || null });
  useKlasseMerken(classId);

  // Gelöschte Stapel und Karten liegen im gemeinsamen Papierkorb des Kerns
  // (/papierkorb) — das Modul löscht nur noch.
  const kq = kursId != null ? `?kurs_id=${kursId}` : "";
  const [loadingDecks, setLoadingDecks] = useState(true);
  const decksLoadedOnce = useRef(false); // Skeleton nur beim ersten Laden, nicht bei Klassen-/Kurswechsel
  // Laufende Nummer je Ladevorgang: KursKlasseSelect meldet den Kurs bewusst
  // erst NACH dem Laden der Kursgruppen, der Effekt feuert also immer zweimal —
  // erst ohne Kurs, dann mit. Kommt die erste (klassenweite) Antwort als zweite
  // an, stehen die Stapel der ganzen Klasse statt der des Kurses da. Nur die
  // juengste Antwort darf schreiben.
  //
  // JE LADEWEG EIN EIGENER ZAEHLER. Mit einem gemeinsamen verwarfen sich die
  // beiden gegenseitig: loadDecks und loadFolders laufen im selben Effekt,
  // loadFolders zaehlte hoch, und die Antwort der Stapel galt danach als
  // veraltet — die Stapelliste blieb leer, ein neu angelegter Stapel war nach
  // dem Neuladen "verschwunden". Ein Wettlaufschutz, der selbst Daten
  // verschluckt, ist schlimmer als der Wettlauf.
  const ladenrDecks = useRef(0);
  const ladenrFolders = useRef(0);
  // Die ganze Sammlung, wahlweise auf einen Kurs gefiltert.
  const loadDecks = () => {
    const meine = ++ladenrDecks.current;
    setLoadingDecks(true);
    return hol(`${API}/decks`).then((d) => {
      if (meine === ladenrDecks.current) setDecks(Array.isArray(d) ? d : []);
    }).finally(() => { setLoadingDecks(false); decksLoadedOnce.current = true; });
  };
  // Ordner (wie CardVote) zum Gruppieren der Stapel — pro Klasse/Kurs.
  const [cardFolders, setCardFolders] = useState([]);
  const [currentCardFolder, setCurrentCardFolder] = useState(null); // null = Wurzel
  // Ein „+" mit Untermenü (Stapel/Ordner) statt zwei getrennter Knöpfe (wie CardVote).
  const [addMenuOpen, setAddMenuOpen] = useState(false);
  const [addMode, setAddMode] = useState(null); // null | "deck" | "folder"
  const [addName, setAddName] = useState("");
  const loadFolders = () => {
    const meine = ++ladenrFolders.current;
    hol(`${API}/card-folders`).then((d) => {
      if (meine === ladenrFolders.current) setCardFolders(Array.isArray(d) ? d : []);
    });
  };
  // Die Sammlung haengt an keiner Klasse mehr — neu geladen wird nur, wenn sich
  // der Kurs-Filter aendert.
  useEffect(() => { loadDecks(); loadFolders(); setCurrentCardFolder(null); }, []); // eslint-disable-line
  // Deep-Link ?deck=<id> (aus dem Kalender): in den Ordner des Stapels springen,
  // der Stapel klappt sich per autoOpen einmalig auf und scrollt hin.
  const [autoDeck, setAutoDeck] = useState(Number(params.get("deck")) || null);
  // Kurs des verlinkten Stapels (aus dem Kalender): KursKlasseSelect wählt ihn
  // vor, damit der kursgebundene Stapel überhaupt in der Liste erscheint.
  const [wantKurs] = useState(Number(params.get("kurs")) || null);
  useEffect(() => {
    if (!autoDeck || !decks.length) return;
    const d = decks.find((x) => x.id === autoDeck);
    if (d) setCurrentCardFolder(d.folder_id ?? null);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [decks]);
  // Drag&Drop: Ordner in einen anderen Ordner (oder über den Breadcrumb nach oben)
  // ziehen. Das Ziel wird beim Ziehen hervorgehoben (Vorschau, wohin es landet).
  const [dragFolder, setDragFolder] = useState(null);
  const [dragDeckId, setDragDeckId] = useState(null); // Stapel-Drag (in Ordner verschieben)
  // Baum-Wege aus core/ordnerbaum.js — Methoden.jsx hatte dieselben Schleifen.
  // Die dortige Zyklus-Bremse fehlte hier: ein Ordner, der (durch kaputte
  // Daten) sein eigener Vorfahre ist, haette diese while-Schleife nie verlassen.
  const folderById = (id) => ordnerMitId(cardFolders, id);
  const isAncestor = (aId, bId) => istVorfahre(cardFolders, aId, bId);
  const canDropInto = (dragId, targetId) => dragId != null && targetId !== dragId && !isAncestor(dragId, targetId) && ((folderById(dragId)?.parent_id ?? null) !== (targetId ?? null));
  const moveFolderTo = async (fId, parentId) => { const f = folderById(fId); if (!f) return; await sende(`${API}/card-folders/${fId}`, alsJson("PUT", { name: f.name, parent_id: parentId }), t("karten.moveFolder")); loadFolders(); };
  // Generisch: gilt ein Ablegen auf targetId (Ordner oder Wurzel)? Für Ordner mit
  // Zyklus-Schutz, für Stapel wenn er nicht schon dort liegt.
  const canDrop = (targetId) => {
    if (dragFolder != null) return canDropInto(dragFolder, targetId);
    if (dragDeckId != null) { const d = decks.find((x) => x.id === dragDeckId); return d && (d.folder_id ?? null) !== (targetId ?? null); }
    return false;
  };
  const doDrop = (targetId) => {
    if (dragFolder != null) moveFolderTo(dragFolder, targetId);
    else if (dragDeckId != null) { const d = decks.find((x) => x.id === dragDeckId); if (d) moveDeck(d, targetId); }
  };
  // Ziel-Hervorhebung und die drei Handler kommen aus core/ziehsortieren.js —
  // hier standen sie viermal inline (beide Brotkrumen, die Ordnerkarte) und
  // jedes Mal ein bisschen anders. Methoden.jsx hatte dieselbe Gruppe.
  const ablage = useAblegeZiel({ erlaubt: canDrop, ablegen: (t) => { doDrop(t); endDrag(); } });
  const endDrag = () => { setDragFolder(null); setDragDeckId(null); ablage.zuruecksetzen(); ziehDeck.beenden(); };
  // Stapel-Reorder INNERHALB des Ordners: einen Stapel auf einen anderen ziehen.
  // Einfuegemarke aus core/ziehsortieren.js — dieselbe Bauform wie bei Themen,
  // Karten und Notenbuch-Spalten. `nurGleicheGruppe` ist der Ordner: umsortiert
  // wird nur innerhalb desselben Ordners, sonst greift das Ablegen IN einen
  // Ordner (eine Zeile weiter oben).
  const ziehDeck = useEinfuegen({ nurGleicheGruppe: true });
  // Die Reihenfolge der Stapel im aktuellen Ordner ist ein ENTWURF: das Ziehen
  // ordnet nur die Anzeige, zum Server geht sie erst per „Speichern". Sonst
  // aendert ein Verrutschen beim Scrollen die Sammlung, ohne dass jemand etwas
  // bestaetigt hat.
  const imOrdner = useMemo(
    () => decks.filter((d) => (d.folder_id ?? null) === currentCardFolder),
    [decks, currentCardFolder]);
  const ordnungGespeichert = useMemo(() => ({ ids: imOrdner.map((d) => d.id) }), [imOrdner]);
  const ordnung = useEntwurf(ordnungGespeichert, async (wert) => {
    const r = await fetch(`${API}/decks/reorder`, alsJson("PUT", { ids: wert.ids })).catch(() => null);
    if (!r || !r.ok) { setError(t("common.notWork")); return false; }
    await loadDecks();
  });
  // WELCHE Stapel es gibt, sagt der Server; in welcher REIHENFOLGE sie stehen,
  // sagt der Entwurf. Solange nichts offen ist, zieht `useEntwurf` den neuen
  // Stand selbst nach — nur bei einer OFFENEN Umsortierung muss die Liste von
  // Hand abgeglichen werden: ein inzwischen angelegter Stapel darf nicht
  // unsichtbar bleiben und ein geloeschter nicht stehen. (Nicht ungefragt
  // `setz` rufen: das gilt als „angefasst" und der Knopf bliebe stehen.)
  useEffect(() => {
    if (!ordnung.geaendert) return;
    const ids = imOrdner.map((d) => d.id);
    if (String([...ordnung.wert.ids].sort()) === String([...ids].sort())) return;
    ordnung.setz((v) => ({ ids: [...v.ids.filter((id) => ids.includes(id)), ...ids.filter((id) => !v.ids.includes(id))] }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [imOrdner]);
  const sichtbareDecks = ordnung.wert.ids.map((id) => imOrdner.find((d) => d.id === id)).filter(Boolean);
  const dropDeck = (targetId) => {
    const neu = ziehDeck.ablegen(targetId, sichtbareDecks.map((d) => d.id));
    setDragFolder(null); setDragDeckId(null); ablage.zuruecksetzen();
    if (neu) ordnung.setz({ ids: neu });
  };
  const folderPath = (fid) => pfadZu(cardFolders, fid);
  const createFolder = async (name) => { if (!name || !name.trim()) return; await sende(`${API}/card-folders`, alsJson("POST", { name: name.trim(), parent_id: currentCardFolder }), t("karten.newFolderItem")); loadFolders(); };
  // askPrompt nimmt ein Optionen-Objekt, keinen zweiten Text: der bisherige Name
  // gehoert unter „initial", sonst startet das Feld leer und die Lehrkraft muss
  // ihn abtippen (oder speichert versehentlich einen leeren Ordnernamen).
  const renameFolder = async (f) => { const n = await askPrompt(t("karten.renameFolder"), { initial: f.name }); if (n == null || !n.trim()) return; await sende(`${API}/card-folders/${f.id}`, alsJson("PUT", { name: n.trim(), parent_id: f.parent_id ?? null }), t("karten.renameFolder")); loadFolders(); };
  const deleteFolder = async (f) => { if (!await askConfirm(t("karten.delFolderConfirm"))) return; await sende(`${API}/card-folders/${f.id}`, { method: "DELETE" }, t("common.delete")); if (currentCardFolder === f.id) setCurrentCardFolder(f.parent_id ?? null); loadFolders(); loadDecks(); };
  // Der Stapel wandert optisch sofort; ohne Meldung sah eine abgelehnte
  // Verschiebung so aus, als wäre er beim Ziehen verlorengegangen.
  const moveDeck = async (deck, folderId) => { await sende(`${API}/decks/${deck.id}`, alsJson("PUT", { name: deck.name, topic_id: deck.topic_id ?? null, niveau: deck.niveau || "", niveau_aktiv: !!deck.niveau_aktiv, folder_id: folderId }), t("karten.moveDeck")); loadDecks(); };
  // Aus dem „+"-Menü gewählten Typ anlegen (Stapel im aktuellen Ordner / Ordner).
  const commitAdd = async () => {
    const name = addName.trim(); if (!name) return;
    // Ohne Kurs-Filter entsteht der Stapel unzugewiesen — erlaubt, er ist dann
    // nur noch nicht ausgerollt. Mit Filter erbt er genau diesen Kurs.
    if (addMode === "deck") { await call(() => fetch(`${API}/decks`, alsJson("POST", { name, folder_id: currentCardFolder}))); }
    else if (addMode === "folder") { await createFolder(name); }
    setAddName(""); setAddMode(null);
  };
  // Seitenweiter Import: eine JSON/CSV-Datei wird zu einem Stapel im aktuellen
  // Ordner. Wohin genau, entscheidet die Lehrkraft — vorher entstand immer ein
  // neuer Stapel, auch wenn derselbe schon dalag, und ein Thema bekam er nie.
  const importDeck = () => dateiWaehlen(async (f) => {
      const text = await f.text();
      let name = f.name.replace(/\.[^.]+$/, "");
      let themaVorschlag = "";
      try {
        const j = JSON.parse(text);
        if (j && j.name) name = String(j.name);
        if (j && j.topic_name) themaVorschlag = String(j.topic_name);
      } catch { /* CSV */ }
      const cards = parseCards(text);
      if (!cards.length) { showAlert(t("karten.importEmpty")); return; }
      // Themen kommen sonst nur mit dem Kalender (Regel 3) — fuer die Wahl
      // hier werden sie bei Bedarf nachgeholt.
      const themen = topics.length ? topics : ((await hol("/api/topics")) || []);
      setImportZiel({
        cards,
        zeilen: [
          { key: "deck", label: t("verkn.stapel"), vorschlag: name,
            optionen: decks.map((d) => ({ id: d.id, name: d.name })),
            hinweis: t("karten.importDeckHint") },
          { key: "topic", label: t("verkn.thema"), vorschlag: themaVorschlag,
            leerLabel: t("karten.ohneThema"),
            optionen: themenNamen(Array.isArray(themen) ? themen : []),
            hinweis: t("karten.importThemaHint") },
        ],
      });
  }, ".json,.csv,.tsv,.txt");

  /** Karten-Import, nachdem Ziel-Stapel und Thema feststehen. */
  const importAusfuehren = async ({ cards }, werte) => {
    setImportZiel(null);
    let deckId = werte.deck.id;
    if (!deckId) {
      // Neues Thema? Erst anlegen — ein Stapel haelt eine topic_id, keinen Namen.
      let topicId = werte.topic.id;
      if (!topicId && werte.topic.name) {
        const r = await fetch("/api/topics", alsJson("POST", { name: werte.topic.name, parent_id: null })).catch(() => null);
        if (r && r.ok) topicId = (await r.json()).id;
      }
      const r = await fetch(`${API}/decks`, alsJson("POST", { name: werte.deck.name, folder_id: currentCardFolder, topic_id: topicId || null })).catch(() => null);
      if (!r || !r.ok) return;
      deckId = (await r.json()).id;
    }
    await sende(`${API}/decks/${deckId}/import`, alsJson("POST", { cards }), t("common.import"));
    loadDecks();
  };

  const call = async (fn) => {
    setError("");
    const res = await fn();
    if (!res.ok) { const b = await res.json().catch(() => ({})); setError(typeof b.detail === "string" ? b.detail : t("common.notWork")); return false; }
    await loadDecks();
    return true;
  };

  const loadProgress = () => hol(`${API}/classes/${classId}/progress${kq}`).then(setProgress);
  const openDetail = async (p) => {
    const cards = await fetch(`${API}/classes/${classId}/students/${p.student_id}/cards${kq}`).then((r) => (r.ok ? r.json() : [])).catch(() => []);
    setDetail({ student: p, cards });
  };
  const rotateTokens = async () => {
    if (!(await askConfirm(t("karten.rotateConfirm")))) return;
    const r = await fetch(`${API}/classes/${classId}/tokens/rotate`,
      { method: "POST" }).then((x) => (x.ok ? x.json() : null)).catch(() => null);
    if (r) setTokens(r);
  };
  // Die Tokens kommen per POST (der Aufruf legt fehlende an). `hol` macht
  // immer ein GET und gab sein ZWEITES Argument als Ersatzwert zurueck — hier
  // stand dort versehentlich `{ method: "POST" }`, also landete dieses Objekt
  // als "Liste" im Zustand und die Seite stuerzte beim `.map` ab: der QR-Reiter
  // zeigte nur noch "Diese Seite konnte nicht geladen werden".
  const loadTokens = () => fetch(`${API}/classes/${classId}/tokens`, { method: "POST" })
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => [])
    .then((d) => setTokens(Array.isArray(d) ? d : []));
  // Daten laden, wenn der Tab (aus der Navbar) oder die Klasse wechselt.
  useEffect(() => {
    if (!classId) return;
    if (view === "progress") loadProgress(); // eslint-disable-line
    if (view === "qr") loadTokens();
  }, [view, classId, kursId]);

  // Die Adresse im QR-Code ist die oeffentliche (SITE_URL), nicht die des
  // Browsers — im Schulnetz waere das die LAN-Adresse, und die ist zu Hause tot.
  const [qrBasis, setQrBasis] = useState(() => window.location.origin);
  useEffect(() => { oeffentlicheBasis().then(setQrBasis); }, []);

  // Kurse: fuer die Zuweisung UND die Frage, ob mit E/G gearbeitet wird.
  useEffect(() => {
    hol("/api/kurse").then((d) => setAlleKurse(Array.isArray(d) ? d : []));
  }, []);

  // Name je Kurs und „arbeitet dieser Stapel mit E/G?" — ein Stapel kann in
  // mehreren Kursen liegen; sobald EINER Niveaus fuehrt, gilt die G-Vorgabe.

  if (classes.length === 0) {
    return (
      <div style={pageForm}>
        <p style={{ color: "var(--text2)", fontSize: 14 }}>
          {t("karten.needClass").split("{{link}}")[0]}<Link to="/classes" style={{ color: "var(--accent)" }}>{t("nav.classes")}</Link>{t("karten.needClass").split("{{link}}")[1]}
        </p>
      </div>
    );
  }

  return (
    <div style={{ ...pageApp }}>
      <Werkzeugleiste style={{ marginBottom: 16 }} links={<>
        {/* Kein Kurs-Filter mehr in der Sammlung: seit die Zuordnung ueber die
            Stunde laeuft, gehoert ein Stapel keinem Kurs mehr „an" — ein Filter
            darauf sortierte nach etwas, das die Lehrkraft gar nicht mehr setzt.
            Fortschritt und Zugangs-Codes brauchen dagegen weiter eine Klasse
            (ihre SuS). */}
        {view === "cards" ? null : (
          <span data-tour="karten-class" style={{ display: "inline-flex" }}><KursKlasseSelect value={classId} kursValue={wantKurs} onChange={(id, kid) => { setClassId(id); setKursId(kid); setTokens(null); }} onKurs={setKursId} /></span>
        )}
      </>} />

      {error && <p style={{ color: C.danger, fontSize: 13, marginBottom: 8 }}>{error}</p>}

      {view === "cards" && (
        <>
          {/* Stapel erreichen die Kinder über eine Stunde im Kalender. Ohne das
              Modul lässt sich hier alles bauen, drucken und durchgehen — nur
              ausgerollt wird nichts. Das gehört gesagt, nicht verschwiegen:
              sonst legt jemand Karten an und wundert sich, warum sie nirgends
              ankommen. Karteikarten bleiben ohne Kalender voll bedienbar (kein
              403, keine leere Liste). */}
          {!kalenderAktiv && (
            <div style={{ ...panelStyle, marginBottom: 16, fontSize: 13, color: "var(--text2)" }}>
              {t("karten.needKalender")}{" "}
              <Link to="/modules" style={{ color: "var(--accent)" }}>{t("nav.modules")}</Link>
            </div>
          )}
          {/* Brotkrume und Anlegen sind EINE Leiste: „wo bin ich" und „was lege
              ich hier an" gehoeren zusammen — vorher standen sie in zwei Zeilen
              untereinander, jede mit eigenen Massen. */}
          <Werkzeugleiste style={{ marginBottom: 16 }} links={
            <span style={{ display: "inline-flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
              <button onClick={() => setCurrentCardFolder(null)}
                {...ablage.props(null)}
                style={krumeBtn(ablage.aktiv(null), currentCardFolder == null)}>{t("karten.allDecks")}</button>
              {folderPath(currentCardFolder).map((f, i, arr) => (
                <span key={f.id} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                  <span style={{ color: "var(--text3)" }}>›</span>
                  <button onClick={() => setCurrentCardFolder(f.id)}
                    {...ablage.props(f.id)}
                    style={krumeBtn(ablage.aktiv(f.id), i === arr.length - 1)}>{f.name}</button>
                </span>
              ))}
            </span>
          }>
            {addMode ? (
              <>
                <input value={addName} onChange={(e) => setAddName(e.target.value)} autoFocus
                  placeholder={addMode === "deck" ? t("karten.newDeck") : t("karten.newFolder")}
                  onKeyDown={(e) => { if (e.key === "Enter") commitAdd(); if (e.key === "Escape") { setAddName(""); setAddMode(null); } }}
                  style={{ ...toolbarInput, flex: 1, minWidth: 160, maxWidth: 320 }} />
                <button onClick={commitAdd} disabled={!addName.trim()} style={{ ...toolbarBtnPrimary, opacity: addName.trim() ? 1 : 0.4 }}>{t("common.add")}</button>
                <button onClick={() => { setAddName(""); setAddMode(null); }} style={toolbarBtn}>{t("common.abort")}</button>
              </>
            ) : (
              <div data-tour="karten-new" style={{ position: "relative", display: "inline-flex" }}>
                <AddButton onClick={() => setAddMenuOpen((v) => !v)} title={t("common.add")} />
                {addMenuOpen && (<>
                  <div onClick={() => setAddMenuOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 40 }} />
                  <Popover style={{ minWidth: 190, padding: 4 }}>
                    <button onClick={() => { setAddMenuOpen(false); setAddMode("deck"); }} style={menuRow}><Icon d={ICONS.plus} size={15} /> {t("karten.newDeckItem")}</button>
                    <button onClick={() => { setAddMenuOpen(false); setAddMode("folder"); }} style={menuRow}><Icon d={ICONS.folder} size={15} /> {t("karten.newFolderItem")}</button>
                  </Popover>
                </>)}
              </div>
            )}
            <DateiMenu label={t("importMenu.label")} gruppen={[
              [{ label: t("karten.importDeck"), onClick: importDeck }],
              [{ label: t("karten.jsonTemplate"), href: "/beispiel-karten.json" }],
            ]} />
          </Werkzeugleiste>

          {/* Unterordner des aktuellen Ordners — per Drag&Drop verschiebbar. */}
          {cardFolders.filter((f) => (f.parent_id ?? null) === currentCardFolder).map((f) => {
            const isDrag = dragFolder === f.id;
            const isTarget = ablage.aktiv(f.id);
            return (
            <div key={f.id} draggable
              onDragStart={(e) => { setDragFolder(f.id); e.dataTransfer.effectAllowed = "move"; }}
              onDragEnd={endDrag}
              {...ablage.props(f.id)}
              style={{ ...cardStyle, display: "flex", alignItems: "center", gap: 8, padding: "12px 16px", marginBottom: 8, opacity: isDrag ? 0.4 : 1, cursor: "grab",
                ...(isTarget ? { background: "var(--accent-bg, rgba(10,132,255,0.10))", border: "1px solid var(--accent)" } : null) }}>
              <span className="drag-handle" style={{ color: "var(--text3)", cursor: "grab", display: "inline-flex", flexShrink: 0 }}><Icon d={ICONS.grip} size={15} /></span>
              <button onClick={() => setCurrentCardFolder(f.id)} style={{ flex: 1, display: "flex", alignItems: "center", gap: 8, background: "none", border: "none", cursor: "pointer", textAlign: "left", minWidth: 0, color: "var(--text)" }}>
                <Icon d={ICONS.folder} size={18} />
                <strong style={{ fontSize: 16 }}>{f.name}{isTarget ? ` — ${t("karten.dropHere")}` : ""}</strong>
              </button>
              <button onClick={() => renameFolder(f)} className="icon-btn" style={iconBtn} title={t("common.edit")} aria-label={t("common.edit")}><Icon d={ICONS.edit} size={15} /></button>
              <button onClick={() => deleteFolder(f)} className="icon-btn" style={iconBtn} title={t("common.delete")} aria-label={t("common.delete")}><Icon d={ICONS.trash} size={15} color={C.danger} /></button>
            </div>
            );
          })}

          {loadingDecks && !decksLoadedOnce.current ? <Skeleton rows={3} height={60} />
            : (sichtbareDecks.length === 0 && cardFolders.filter((f) => (f.parent_id ?? null) === currentCardFolder).length === 0) ? <Empty title={t("karten.noDecks")} hint={t("karten.noDecksHint")} action={t("karten.neuerStapel")} onAction={() => setAddMode("deck")} /> : null}
          {/* Eigene Zeile, keine Werkzeugleiste: die Leiste oben hat ihre feste
              Hoehe, und ein Speichern-Knopf gehoert dorthin, wo die Aenderung
              passiert ist — ueber die Liste, die gerade umsortiert wurde. */}
          {ordnung.geaendert && (
            <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 8 }}>
              <Speicherleiste entwurf={ordnung} />
            </div>
          )}
          {sichtbareDecks.map((d) => <Deck key={d.id} deck={d} kursId={kursId} t={t} call={call} topics={topics} kurse={alleKurse} showTopic={kalenderAktiv} folders={cardFolders} onMove={moveDeck} onDragStartDeck={() => { setDragDeckId(d.id); ziehDeck.start(d.id, d.folder_id ?? null); }} onDragEndDeck={endDrag} dragging={dragDeckId === d.id} autoOpen={autoDeck === d.id} onAutoOpened={() => setAutoDeck(null)} onReorderOver={(e) => ziehDeck.ueber(e, d.id, d.folder_id ?? null)} onReorderDrop={() => dropDeck(d.id)} dropSide={ziehDeck.seite(d.id)} />)}
        </>
      )}

      {/* Themenstand: wie sicher sitzt welches Thema — dieselbe Komponente wie
          in der Auswertung, damit es nicht zwei Rechnungen gibt. Sie holt sich
          alles selbst und zeigt nichts, wo nichts gemessen ist. */}
      {view === "progress" && classId && <Themenstand classId={classId} kursId={kursId} />}

      {view === "progress" && (() => {
        // Die Kartenzahl gilt JE KIND: der Server filtert sie nach Niveau
        // (E-Kind sieht E- und neutrale Karten, G-Kind G- und neutrale). Hier
        // stand `progress[0].total` — die Zahl des ersten Kindes als Nenner fuer
        // alle. Ein G-Kind bekam damit Rueckstand fuer Karten angerechnet, die
        // es nie zu sehen bekommt; genau das verbietet die E/G-Regel.
        const gesamtIrgendwo = progress.some((p) => (p.total || 0) > 0);
        // Klassen-Reifegrad zeigt nur aktiv gelernte Karten — "Neu" (noch nicht
        // angefasst) bleibt aussen vor, sonst spiegelt der Balken vor allem
        // Wochenansicht: wer hat diese Woche (ab Montag) gelernt, wer noch nie.
        const wochStart = mondayOf(new Date()).getTime();
        const nStud = progress.length;
        const dieseWoche = progress.filter((p) => p.last_reviewed && new Date(p.last_reviewed).getTime() >= wochStart).length;
        const nieGelernt = progress.filter((p) => !p.last_reviewed).length;
        return (
          <>
            {!gesamtIrgendwo ? (
              <p style={{ fontSize: 14, color: "var(--text3)", marginBottom: 16 }}>{t("karten.noRolledOut")}</p>
            ) : (
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
                <span style={{ fontSize: 14, fontWeight: 700 }}>{t("karten.progress")}</span>
                <span style={{ ...chipStyle, background: C.success + "1f", color: C.success }}>{t("karten.thisWeek")}: {dieseWoche}/{nStud}</span>
                {nieGelernt > 0 && <span style={chipStyle}>{t("karten.neverLearned")}: {nieGelernt}</span>}
              </div>
            )}
            <div style={{ ...cardStyle, padding: 0, overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
                <thead><tr>
                  <th style={{ ...th, textAlign: "left" }}>{t("common.name")}</th>
                  <th style={{ ...th, textAlign: "left", minWidth: 120 }}>{t("karten.maturity")}</th>
                  <th style={th}>{t("karten.reviewed")}</th>
                  <th style={th}>{t("karten.due")}</th>
                  <th style={th}>{t("karten.lastLearned")}</th>
                </tr></thead>
                <tbody>
                  {progress.map((p) => (
                    <tr key={p.student_id}>
                      <td style={{ ...td, textAlign: "left" }}>
                        <button onClick={() => openDetail(p)} style={{ border: "none", background: "none", color: "var(--accent)", cursor: "pointer", fontWeight: 600, fontSize: 14, padding: 4, textAlign: "left" }}>{p.name}</button>
                      </td>
                      <td style={{ ...td, textAlign: "left" }}><ReifeBar hist={p.hist} /></td>
                      <td style={td}>{p.reviewed}{p.total ? ` / ${p.total}` : ""}</td>
                      <td style={{ ...td, color: p.due ? C.warning : "var(--text3)" }}>{p.due || "—"}</td>
                      <td style={{ ...td, color: "var(--text3)", fontSize: 13 }}>{p.last_reviewed ? new Date(p.last_reviewed).toLocaleDateString() : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {/* Die andere Blickrichtung: nicht „wie weit ist WER?", sondern
                „welche KARTE faellt schwer?". */}
            <KartenAuswertung decks={decks.filter((d) => (d.cards || []).length > 0)} kursId={kursId} t={t} />
          </>
        );
      })()}

      {view === "qr" && (
        <div>
          <p style={{ fontSize: 13, color: "var(--text3)", marginBottom: 12 }}>{t("karten.qrHint")}</p>
          {/* Drucken ist der Alltag, „neu vergeben" die Ausnahme mit Folgen:
              ein weitergegebener Link zeigt dauerhaft Lernstand und
              Testergebnisse eines Kindes, neu vergeben macht jeden Ausdruck
              ungueltig. Deshalb steht es im ⋯-Menue. */}
          <Werkzeugleiste style={{ marginBottom: 16 }}
            mehr={[{ key: "rotate", label: t("karten.rotate"), icon: ICONS.refresh, gefahr: true, onClick: rotateTokens }]}>
            <button onClick={() => window.print()} style={toolbarBtn}><Icon d={ICONS.print} size={15} /> {t("karten.print")}</button>
          </Werkzeugleiste>
          {/* Feste Papierfarben statt Theme-Variablen: diese Kaertchen werden
              ausgedruckt und ausgeschnitten. Papier ist immer weiss, die
              Schrift immer schwarz — im dunklen Design waeren sie sonst am
              Bildschirm richtig und auf dem Blatt unbrauchbar. */}
          {/* Gedruckt wird NICHT dieses Raster, sondern eine eigene Fassung in Seiten
              (QrDruck): ein Raster auf der Seite reisst am Seitenende mitten durch
              einen Code, und ein zerschnittener QR-Code ist unbrauchbar. */}
          <QrDruck tokens={tokens || []} api={API} basis={qrBasis} />
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 12 }}>
            {(tokens || []).map((s) => (
              <div key={s.student_id} style={{ ...panelStyle, textAlign: "center", padding: 12, background: "#fff" }}>
                {/* Klick oeffnet die Seite des Kindes (wie der Scan) in einem neuen Tab — zum Nachsehen ohne Handy. */}
                <a href={`/lernen/${s.token}`} target="_blank" rel="noopener noreferrer" title={t("karten.qrOeffnen")} aria-label={`${t("karten.qrOeffnen")}: ${anzeigeName(s.name)}`}
                  style={{ display: "block", width: 120, margin: "0 auto 6px" }}>
                  <img src={`${API}/qr/${s.token}.png?base=${encodeURIComponent(qrBasis)}`} alt="" width={120} height={120} style={{ display: "block" }} />
                </a>
                <div style={{ fontSize: 13, fontWeight: 600, color: "#111" }}>{anzeigeName(s.name)}</div>
                <div style={{ fontSize: 11, color: "#666" }}>#{s.card_id}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {importZiel && (
        <VerknuepfungDialog
          titel={t("karten.importTitel")}
          zeilen={importZiel.zeilen}
          okLabel={t("common.import")}
          onAbbruch={() => setImportZiel(null)}
          onFertig={(werte) => importAusfuehren(importZiel, werte)} />
      )}

      {detail && <StudentDetail detail={detail} t={t} onClose={() => setDetail(null)} />}
    </div>
  );
}


// Einzelstatistik je Schueler: alle Karten mit Reifegrad, Faelligkeit und
// Fehlversuchen. Nur Anzeige.
function StudentDetail({ detail, t, onClose }) {
  const { student, cards } = detail;
  // Nach Set/Stapel gruppieren: je Set ein Reifegrad-Balken mit der aktuellen
  // Zuordnung, statt jede einzelne Karte aufzulisten.
  const sets = {};
  for (const c of cards) {
    const key = c.deck || "—";
    (sets[key] ||= { hist: {}, learned: 0, total: 0 });
    sets[key].hist[c.bucket] = (sets[key].hist[c.bucket] || 0) + 1;
    sets[key].total += 1;
    if (c.bucket !== "neu") sets[key].learned += 1;
  }
  const rows = Object.entries(sets);
  return (
    <UiModal onClose={onClose} width={520} label={anzeigeName(student.name)}>
        <DialogKopf titel={anzeigeName(student.name)} onClose={onClose} schliessenLabel={t("common.close")} style={{ marginBottom: 8 }} />
        <div style={{ fontSize: 13, color: "var(--text3)", marginBottom: 16 }}>{student.reviewed} / {student.total} {t("karten.reviewed").toLowerCase()} · {student.due || 0} {t("karten.due").toLowerCase()}</div>
        {rows.length === 0 ? (
          <p style={{ fontSize: 14, color: "var(--text3)" }}>{t("karten.noRolledOut")}</p>
        ) : rows.map(([name, s]) => (
          <div key={name} style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline", marginBottom: 8 }}>
              <span style={{ fontSize: 14, fontWeight: 600 }}>{name}</span>
              <span style={{ fontSize: 12, color: "var(--text3)" }}>{s.learned} / {s.total} {t("karten.reviewed").toLowerCase()}</span>
            </div>
            <ReifeBar hist={s.hist} height={12} />
          </div>
        ))}
    </UiModal>
  );
}

function Deck({ kurse = [], deck, kursId = null, t, call, topics = [], showTopic = false, folders = [], onMove, onDragStartDeck, onDragEndDeck, dragging = false, autoOpen = false, onAutoOpened, onReorderOver, onReorderDrop, dropSide = null }) {
  const [planDate, setPlanDate] = useState("");
  const [publishing, setPublishing] = useState(false);
  const [importing, setImporting] = useState(false);
  // Standard eingeklappt: nur Kopf zeigen; ausgeklappt kommen Einstellungen,
  // Karten und Eingabe dazu. Offen IST der Name das Eingabefeld.
  const [collapsed, setCollapsed] = useState(true);
  const [einstellungen, setEinstellungen] = useState(false); // Thema/Niveau (selten, deshalb im ⋯)
  const rootRef = useRef(null);
  // Deep-Link (?deck=<id> aus dem Kalender): einmalig aufklappen + hinscrollen.
  useEffect(() => {
    if (!autoOpen) return;
    setCollapsed(false);
    rootRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
    onAutoOpened && onAutoOpened();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoOpen]);
  const [nameHover, setNameHover] = useState(false);
  const [nameFocus, setNameFocus] = useState(false);
  const [moveOpen, setMoveOpen] = useState(false); // „Verschieben"-Popover (Ziel-Ordner)
  const [rollOpen, setRollOpen] = useState(false);  // Ausrollen-Untermenü
  // Die Kurse, an die dieser Stapel geht. Der Serverstand ist die Grundlage;
  // geschrieben wird erst auf Knopfdruck.
  const [kursWahl, setKursWahl] = useState(deck.kurs_ids || []);
  useEffect(() => { setKursWahl(deck.kurs_ids || []); }, [deck.kurs_ids]);
  // Deck als Ganzes ziehbar, aber nur wenn der Zug am Griff (⠿) beginnt — sonst
  // bliebe Text-/Button-Interaktion im Deck kaputt. Der Griff setzt das Flag per
  // mousedown; das Wurzel-draggable prüft es beim dragstart.
  const dragFromHandle = useRef(false);
  // folder_id IMMER mitschicken, sonst nullt ein Speichern (Name/Thema/Niveau)
  // die Ordner-Zuordnung.
  const saveDeck = (patch) => call(() => fetch(`${API}/decks/${deck.id}`, alsJson("PUT", { name: deck.name, topic_id: deck.topic_id ?? null, niveau: deck.niveau || "", niveau_aktiv: !!deck.niveau_aktiv, mischen: !!deck.mischen, folder_id: deck.folder_id ?? null, ...patch })));

  // ─── Der ganze Stapel als EIN Entwurf ───
  //
  // Name, Kartenreihenfolge, das E/G-Zeichen je Karte und der Ausroll-Stand
  // sind Aenderungen an derselben Sache — also ein Entwurf und ein Speichern-
  // Knopf, nicht vier Wege mit vier Verhaltensweisen. Nichts davon geht zum
  // Server, bevor jemand speichert.
  //
  // `niveaus` laeuft parallel zu `ordnung` (Arrays aus einfachen Werten, damit
  // der flache Vergleich in useEntwurf greift).
  //
  // `ausrollen` steht als volle Sekunde (Unix-Zeit als Text), nicht als ISO-
  // Zeichenkette: der Server gibt den Zeitpunkt mit Mikrosekunden und eigener
  // Zonen-Schreibweise zurueck, ein Textvergleich waere danach fuer immer
  // „geaendert" — der Speichern-Knopf ginge nie wieder weg.
  const alsSekunde = (iso) => (iso ? String(Math.floor(new Date(iso).getTime() / 1000)) : "");
  const gespeichert = useMemo(() => ({
    name: deck.name || "",
    ausrollen: alsSekunde(deck.released_at),
    ordnung: (deck.cards || []).map((c) => c.id),
    niveaus: (deck.cards || []).map((c) => c.niveau || ""),
  }), [deck]);
  const roh = (url, opt) => fetch(url, opt).then((r) => r.ok).catch(() => false);
  const entwurf = useEntwurf(gespeichert, async (wert) => {
    let ok = true;
    const karten = Object.fromEntries((deck.cards || []).map((c) => [c.id, c]));
    const altNiveau = Object.fromEntries(gespeichert.ordnung.map((id, i) => [id, gespeichert.niveaus[i]]));
    // 1. Reihenfolge
    const jsonPut = (body) => (alsJson("PUT", body));
    if (String(wert.ordnung) !== String(gespeichert.ordnung))
      ok = (await roh(`${API}/decks/${deck.id}/cards/reorder`, jsonPut({ ids: wert.ordnung }))) && ok;
    // 2. E/G je Karte — nur die wirklich geaenderten
    for (let i = 0; i < wert.ordnung.length; i++) {
      const id = wert.ordnung[i], n = wert.niveaus[i] || "";
      const c = karten[id];
      if (!c || (altNiveau[id] || "") === n) continue;
      ok = (await roh(`${API}/cards/${id}`, jsonPut({ front: c.front, back: c.back, niveau: n }))) && ok;
    }
    // 3. Ausrollen / Zurueckziehen
    if (wert.ausrollen !== gespeichert.ausrollen)
      ok = (await roh(`${API}/decks/${deck.id}/release`, alsJson("POST", wert.ausrollen ? { released_at: new Date(Number(wert.ausrollen) * 1000).toISOString() } : {}))) && ok;
    // 4. Name — und zugleich das Neuladen der Liste (call meldet auch Fehler).
    //    Leerer Name behaelt den alten, statt einen namenlosen Stapel zu bauen.
    const okName = await saveDeck({ name: wert.name.trim() || deck.name });
    return ok && okName;
  });
  // WELCHE Karten es gibt, sagt der Server (eine neue Karte, eine geloeschte);
  // in welcher Reihenfolge und mit welchem E/G-Zeichen sie stehen, sagt der
  // Entwurf. Nur wenn etwas OFFEN ist, muss das von Hand abgeglichen werden —
  // sonst zoege eine neu angelegte Karte den Entwurf aus dem Tritt. Ohne
  // offene Aenderung uebernimmt `useEntwurf` den neuen Stand selbst.
  useEffect(() => {
    if (!entwurf.geaendert) return;
    const ids = (deck.cards || []).map((c) => c.id);
    if (String([...entwurf.wert.ordnung].sort()) === String([...ids].sort())) return;
    entwurf.setz((v) => {
      const ord = [...v.ordnung.filter((id) => ids.includes(id)), ...ids.filter((id) => !v.ordnung.includes(id))];
      return { ordnung: ord, niveaus: ord.map((id) => {
        const i = v.ordnung.indexOf(id);
        return i >= 0 ? v.niveaus[i] : ((deck.cards || []).find((c) => c.id === id)?.niveau || "");
      }) };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck.cards]);

  // Was der Entwurf gerade zeigt (nicht, was auf dem Server liegt).
  const kartenById = Object.fromEntries((deck.cards || []).map((c) => [c.id, c]));
  const cards = entwurf.wert.ordnung.map((id) => kartenById[id]).filter(Boolean);
  const niveauVon = (id) => entwurf.wert.niveaus[entwurf.wert.ordnung.indexOf(id)] || "";
  // Karten-Bilder je Seite (oben-zentral). imgVer erzwingt ein Neu-Laden der
  // Vorschau nach Upload/Löschen (gleiche URL, neuer Inhalt).
  const [imgVer, setImgVer] = useState(0);
  const uploadCardImg = (cardId, side, file) => {
    if (!file) return;
    const fd = new FormData(); fd.append("file", file);
    call(() => fetch(`${API}/cards/${cardId}/image/${side}`, { method: "POST", body: fd })).then(() => setImgVer((v) => v + 1));
  };
  const removeCardImg = (cardId, side) => call(() => fetch(`${API}/cards/${cardId}/image/${side}`, { method: "DELETE" })).then(() => setImgVer((v) => v + 1));

  // Karten innerhalb des Stapels per Drag & Drop sortieren — mit Vorschau, wo
  // die Karte landet (Linie ober-/unterhalb der Zielzeile).
  const [hoverCard, setHoverCard] = useState(null); // Zeile leuchtet auf: sie ist anklickbar
  const ziehKarte = useEinfuegen();
  // Karte bearbeiten (Text + Bilder) — in einem Popup.
  const [editCard, setEditCard] = useState(null); // Karten-id im Edit
  const saveEditCard = (id, front, back, niveau) => call(() => fetch(`${API}/cards/${id}`, alsJson("PUT", { front, back, niveau: niveau || "" }))).then(() => setEditCard(null));
  // Neue Karte per Popup (wie Bearbeiten) statt Inline-Formular.
  const [newOpen, setNewOpen] = useState(false);
  const createCard = async (frontV, backV, niveauV) => {
    if (!frontV.trim() && !backV.trim()) return;
    await call(() => fetch(`${API}/decks/${deck.id}/cards`, alsJson("POST", { front: frontV.trim(), back: backV.trim(), niveau: niveauV || "" })));
    setNewOpen(false);
  };
  // Gelöschte Karten liegen im gemeinsamen Papierkorb des Kerns (/papierkorb).
  const [studying, setStudying] = useState(false); // Lernmodus (Karten durchgehen)
  // Ablegen ordnet nur den ENTWURF um (sofort sichtbar) — zum Server geht die
  // neue Reihenfolge erst mit „Speichern".
  const dropCard = (targetId) => {
    const neu = ziehKarte.ablegen(targetId, cards.map((c) => c.id));
    if (!neu) return;
    // Die E/G-Zeichen ziehen mit ihrer Karte um, sonst haengen sie an der
    // Position statt an der Karte.
    entwurf.setz((v) => ({ ordnung: neu, niveaus: neu.map((id) => v.niveaus[v.ordnung.indexOf(id)] || "") }));
  };
  const exportDeck = () => {
    const data = { type: "nuvora_karten_deck", version: 1, name: deck.name || "", cards: deck.cards.map((c) => ({ front: c.front, back: c.back, niveau: c.niveau || "" })) };
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }));
    a.download = dateiname(`${(deck.name || "stapel").replace(/[^\w-]+/g, "_")}.json`); a.click(); URL.revokeObjectURL(a.href);
  };
  /** Zuklappen/Verlassen mit offenem Entwurf: fragen, nie still verwerfen. */
  const zuklappen = async () => {
    if (entwurf.geaendert && !await askConfirm(t("karten.unsavedName"))) return;
    entwurf.verwerfen();
    setCollapsed(true);
  };
  // Siehe core/topics.js — eine Quelle fuer Beschriftung UND Reihenfolge.
  const themen = themenIndex(topics);
  // Ausrollen ist eine Aenderung wie jede andere: das Menue setzt nur den
  // Entwurf, zum Server geht sie mit „Speichern".
  const setRelease = (datum) => entwurf.setz({ ausrollen: datum ? String(Math.floor(datum.getTime() / 1000)) : "" });

  const zugewiesen = deck.kurs_ids || [];
  const now = Date.now();
  const rel = entwurf.wert.ausrollen ? Number(entwurf.wert.ausrollen) * 1000 : null;
  const status = rel === null ? "entwurf" : rel > now ? "geplant" : "aus";

  return (
    <div ref={rootRef} draggable={!!onDragStartDeck}
      onDragStart={onDragStartDeck ? (e) => { if (!dragFromHandle.current) { e.preventDefault(); return; } e.dataTransfer.effectAllowed = "move"; onDragStartDeck(); } : undefined}
      onDragEnd={onDragStartDeck ? () => { dragFromHandle.current = false; onDragEndDeck && onDragEndDeck(); } : undefined}
      onDragOver={onReorderOver} onDrop={onReorderDrop}
      style={{ ...cardStyle, position: "relative", marginBottom: 12, opacity: dragging ? 0.4 : 1,
        // Kein Schatten, sondern die Einfuege-Marke: eine Linie oben oder unten,
        // die zeigt, wo der Stapel landet. EINE Staerke (MARKE) fuer Stapel und
        // Karten — vorher waren es 3 px hier und 2 px eine Ebene tiefer.
        boxShadow: dropSide === "vor" ? `inset 0 ${MARKE}px 0 var(--accent)` : dropSide === "nach" ? `inset 0 -${MARKE}px 0 var(--accent)` : undefined }}>
      {/* Kopf des Stapels als Werkzeugleiste: sichtbar bleibt, was man staendig
          braucht (Aufklappen, Name, Durchgehen) — Export, Import, Veroeffentlichen
          und Verschieben liegen im ⋯-Menue. Vorher standen hier bis zu elf
          Bedienelemente in einer Reihe. */}
      <Werkzeugleiste style={{ marginBottom: collapsed ? 0 : 12 }}
        links={<>
        {onDragStartDeck && (
          <span onMouseDown={() => { dragFromHandle.current = true; }}
            className="drag-handle" title={t("karten.moveToFolder")} style={{ color: "var(--text3)", cursor: "grab", display: "inline-flex", flexShrink: 0, userSelect: "none" }}><Icon d={ICONS.grip} size={15} /></span>
        )}
        <button onClick={() => (collapsed ? setCollapsed(false) : zuklappen())} className="icon-btn" style={toolbarIconBtn} title={collapsed ? t("karten.expandDeck") : t("karten.collapseDeck")}>
          <span style={{ display: "inline-flex", transform: collapsed ? "none" : "rotate(90deg)", transition: "transform 0.15s", color: "var(--text3)" }}><Icon d={ICONS.open} size={16} /></span>
        </button>
        {/* Offen IST der Name das Eingabefeld — kein Stift daneben, der einen
            zweiten Zustand aufmacht. Rahmen und Hintergrund zeigt es nur beim
            Überfahren und beim Schreiben: sonst stünde dauerhaft ein Kasten um
            eine Überschrift. Zugeklappt bleibt es schlichter Text. */}
        {collapsed ? (
          <strong onClick={() => setCollapsed(false)} style={{ fontSize: 16, cursor: "pointer" }}>{deck.name || t("karten.deck")}</strong>
        ) : (
          <input value={entwurf.wert.name} onChange={(e) => entwurf.setz({ name: e.target.value })}
            title={t("karten.deckName")} aria-label={t("karten.deckName")}
            size={Math.max(6, Math.min(36, entwurf.wert.name.length + 1))}
            onMouseEnter={() => setNameHover(true)} onMouseLeave={() => setNameHover(false)}
            onFocus={() => setNameFocus(true)}
            onBlur={() => setNameFocus(false)}
            onKeyDown={(e) => {
              if (e.key === "Enter") { entwurf.speichern(); e.currentTarget.blur(); }
              if (e.key === "Escape") { entwurf.verwerfen(); e.currentTarget.blur(); }
            }}
            style={{
              ...toolbarInput, fontSize: 16, fontWeight: 700, minWidth: 80,
              // Wie eine Überschrift, bis man sie anfasst.
              border: `1px solid ${nameHover || nameFocus ? "var(--border2)" : "transparent"}`,
              background: nameHover || nameFocus ? "var(--bg)" : "transparent",
            }} />
        )}
        {/* Im Kopf steht, WELCHER Stapel das ist, wie viele Karten er hat und ob
            er draussen ist. Thema, Niveau und das geplante Datum standen hier
            einmal als weitere Chips: das Thema war abgeschnitten und damit
            unlesbar, das Datum nannte eine Uhrzeit auf die Sekunde, die niemand
            gesetzt hat. Sie stehen jetzt in den Stapel-Einstellungen und im
            Ausrollen-Menue. Die KARTENZAHL war mit ihnen verschwunden und ist
            auf Wunsch zurueck (18.09.2026): zugeklappt sagt sonst nichts, ob in
            dem Stapel drei Karten liegen oder achtzig. */}
        <span style={chipStyle}>{cards.length} {t("karten.cards")}</span>
        {status === "aus" && (
          <span style={{ ...chipStyle, background: C.success + "1f", color: C.success }}>{t("karten.rolledOut")}</span>
        )}
        </>}
        mehr={collapsed ? [] : [
          // Das Auge war ein Menue mit einem einzigen Eintrag neben einem
          // zweiten Menue — zwei Flaechen fuer anderthalb Funktionen. Der
          // Lernmodus steht jetzt als erster Eintrag im ⋯.
          cards.length > 0 && { key: "study", label: t("karten.study"), icon: ICONS.eye, onClick: () => setStudying(true) },
          // Die Auswertung steht im ⋯ und nicht als eigener Knopf in der Leiste:
          // links liegen schon Griff, Aufklappen, Name und die zwei Chips, rechts
          // der Haupthandgriff (Ausrollen) — ein sechstes Bedienelement waere
          // genau die Reihe, die diese Leiste einmal aufgeloest hat.
          { key: "einstellungen", label: t("karten.deckSettings"), icon: ICONS.settings, onClick: () => setEinstellungen(true) },
          deck.cards.length > 0 && { key: "export", label: t("karten.export"), icon: ICONS.export, onClick: exportDeck },
          { key: "import", label: t("karten.import"), icon: ICONS.import, onClick: () => setImporting(true) },
          deck.cards.length > 0 && { key: "publish", label: t("karten.publish"), icon: ICONS.share, onClick: () => setPublishing(true) },
          (onMove && folders.length > 0) && { key: "move", label: t("karten.moveToFolder"), icon: ICONS.moveAll, onClick: () => setMoveOpen(true) },
          // Der Papierkorb hing bisher am Umbenennen-Zustand, den es nicht mehr
          // gibt. Gefährliches gehört ohnehin ins Menü (und dort nach unten).
          { key: "del", label: t("common.delete"), icon: ICONS.trash, gefahr: true,
            onClick: async () => { if (await askConfirm(t("karten.delDeck", { name: deck.name }))) call(() => fetch(`${API}/decks/${deck.id}`, { method: "DELETE" })); } },
        ]}>
        {/* Rechts, kurz vor den Menüs: links steht, WELCHER Stapel das ist,
            rechts, was man mit ihm tut — dieselbe Leserichtung wie in jeder
            anderen Werkzeugleiste. Ausrollen ist der Haupthandgriff und bleibt
            deshalb sichtbar, statt im ⋯ zu verschwinden. */}
        {!collapsed && deck.cards.length > 0 && (
          <span style={{ position: "relative", display: "inline-flex" }}>
            <button onClick={() => setRollOpen((v) => !v)} style={toolbarBtn}>
              {t("karten.rollout")} <Icon d={ICONS.open} size={10} style={{ transform: "rotate(90deg)" }} />
            </button>
            {rollOpen && (<>
              <div onClick={() => setRollOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 30 }} />
              <Popover style={{ zIndex: 31, padding: 8, minWidth: 240 }}>
                {/* Der Stand steht dort, wo man ihn aendert — knapp und nur mit
                    dem Tag. Am Kopf stand dafuer eine zweite Zeile mit einer
                    Uhrzeit auf die Sekunde. */}
                {status === "geplant" && (
                  <div style={{ padding: "4px 10px 8px", fontSize: 12, color: C.warning }}>
                    {t("karten.plannedFor", { date: new Date(rel).toLocaleDateString() })}
                  </div>
                )}
                {/* Ohne Stunde im Kalender erreicht der Stapel niemanden — das
                    gehoert hierher, nicht in den Kopf. */}
                {!zugewiesen.length && (
                  <div style={{ padding: "4px 10px 8px", fontSize: 12, color: C.warning }} title={t("karten.noStundeHint")}>
                    {t("karten.noStunde")}
                  </div>
                )}
                {status !== "aus" && <button onClick={() => { setRollOpen(false); setRelease(new Date()); }} style={{ ...menuRow }}><Icon d={ICONS.upload} size={15} color="var(--accent)" /> {t("karten.rollOutNow")}</button>}
                {status !== "aus" && (
                  <div style={{ padding: "8px 10px" }}>
                    <div style={{ fontSize: 12, color: "var(--text3)", marginBottom: 4 }}>{t("karten.planLabel")}</div>
                    <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                      {/* Nur Datum wählen — freigeschaltet wird immer 07:00 morgens des Tages. */}
                      <input type="date" value={planDate} onChange={(e) => setPlanDate(e.target.value)} style={{ ...toolbarInput, flex: 1, minWidth: 150 }} />
                      <button disabled={!planDate} onClick={() => { if (planDate) { const [y, mo, d] = planDate.split("-").map(Number); setRollOpen(false); setRelease(new Date(y, mo - 1, d, 7, 0, 0)); } }}
                        style={{ ...toolbarBtnPrimary, opacity: planDate ? 1 : 0.4 }}>{t("karten.plan")}</button>
                    </div>
                    <div style={{ fontSize: 11, color: "var(--text3)", marginTop: 4 }}>{t("karten.planTime")}</div>
                  </div>
                )}
                {/* An WEN? Das lief lange nur ueber den Kalender: wer einen
                    Stapel in einer Stunde einplant, gibt ihn damit fuer deren
                    Kurs frei. Das reicht nicht — ein Stapel fuer die AG oder
                    fuer „alle meine Siebten" haengt an keiner einzelnen Stunde,
                    und ohne Kalendermodul erreichte er ueberhaupt niemanden.
                    Die API dafuer gab es die ganze Zeit (PUT .../kurse), nur
                    die Hand in der Oberflaeche fehlte. */}
                {kurse.length > 0 && (
                  <div style={{ padding: "8px 10px", borderTop: "1px solid var(--border)" }}>
                    <div style={{ fontSize: 12, color: "var(--text3)", marginBottom: 4 }}>{t("karten.kurseLabel")}</div>
                    <div style={{ display: "grid", gap: 2, maxHeight: 180, overflowY: "auto" }}>
                      {kurse.map((k) => (
                        <label key={k.id} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, padding: "2px 0" }}>
                          <input type="checkbox" checked={kursWahl.includes(k.id)}
                            onChange={(ev) => setKursWahl(ev.target.checked ? [...kursWahl, k.id] : kursWahl.filter((x) => x !== k.id))} />
                          {k.name}
                        </label>
                      ))}
                    </div>
                    {/* Ueber `call`: es zeigt einen Fehler des Servers an UND
                        laedt die Stapel neu. Vorher ging der Aufruf ins Leere
                        (`Promise.resolve()` hat kein `.ok`) — die Zuweisung war
                        gespeichert, die Liste zeigte weiter „keinem Kurs
                        zugewiesen", und ein 404 blieb unsichtbar. */}
                    <button onClick={async () => {
                      const ok = await call(() => fetch(`${API}/decks/${deck.id}/kurse`, alsJson("PUT", { kurs_ids: kursWahl })));
                      if (ok) setRollOpen(false);
                    }} style={{ ...toolbarBtnPrimary, marginTop: 6, width: "100%" }}>{t("karten.kurseSpeichern")}</button>
                  </div>
                )}
                {status !== "entwurf" && <button onClick={() => { setRollOpen(false); setRelease(null); }} style={{ ...menuRow, color: C.danger }}><Icon d={ICONS.ban} size={15} color={C.danger} /> {t("karten.withdraw")}</button>}
              </Popover>
            </>)}
          </span>
        )}
      </Werkzeugleiste>
      {/* Eigene Zeile statt in der Leiste: dort gilt eine feste Hoehe fuer
          alles, und der Hinweis „nicht gespeichert" gehoert unter das, was
          gerade geaendert wurde — Name, Reihenfolge, E/G oder Ausrollen. */}
      {entwurf.geaendert && (
        <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 12 }}>
          <Speicherleiste entwurf={entwurf} />
        </div>
      )}
      {/* Ziel-Ordner zum Verschieben — aus dem ⋯-Menue geoeffnet, deshalb
          rechtsbuendig unter der Leiste. */}
      {moveOpen && !collapsed && onMove && (<>
        <div onClick={() => setMoveOpen(false)} style={{ position: "fixed", inset: 0, zIndex: 40 }} />
        <Popover align="right" style={{ top: CONTROL_H + 24, right: 16, minWidth: 180, maxHeight: 260, overflow: "auto", padding: 8 }}>
          {[{ id: null, name: `– ${t("karten.rootFolder")} –` }, ...folders].map((f) => {
            const active = (deck.folder_id ?? null) === f.id;
            return (
              <button key={f.id ?? "root"} onClick={() => { setMoveOpen(false); if (!active) onMove(deck, f.id); }}
                style={{ ...menuRow, fontSize: 13, background: active ? "var(--bg2)" : "none", color: active ? "var(--text3)" : "var(--text)", fontWeight: active ? 700 : 500, cursor: active ? "default" : "pointer" }}>
                <Icon d={active ? ICONS.check : ICONS.folder} size={15} />
                {f.name}
              </button>
            );
          })}
        </Popover>
      </>)}
      {einstellungen && <StapelEinstellungenModal deck={deck} t={t} themen={themen} showTopic={showTopic}
        onClose={() => setEinstellungen(false)}
        onSave={async (werte) => { const ok = await saveDeck(werte); if (ok) setEinstellungen(false); return ok; }} />}
      {publishing && <PublishModal name={deck.name || t("karten.deck")} onClose={() => setPublishing(false)}
        onPublish={(description) => fetch(`/api/marketplace/publish/deck`, alsJson("POST", { deck_id: deck.id, description })).catch(() => null)} />}

      {!collapsed && (<>
      <div style={{ marginBottom: 8, display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <button onClick={() => setNewOpen(true)} style={{ ...btnPrimary, padding: "8px 16px", display: "inline-flex", alignItems: "center", gap: 4 }}><Icon d={ICONS.plus} size={15} color="var(--bg)" /> {t("karten.newCard")}</button>
      </div>
      {cards.map((c) => {
        const kartenSeite = ziehKarte.seite(c.id);
        return (
        <div key={c.id} onDragOver={(e) => ziehKarte.ueber(e, c.id)} onDrop={() => dropCard(c.id)}
          onMouseEnter={() => setHoverCard(c.id)} onMouseLeave={() => setHoverCard(null)}
          style={{ display: "flex", alignItems: "center", gap: 8, padding: "8px 0", borderTop: "1px solid var(--border)", fontSize: 14,
            opacity: ziehKarte.zieht === c.id ? 0.4 : 1,
            // Die ganze Zeile öffnet die Karte — das Aufleuchten beim Überfahren
            // ist der Ersatz für das Stift-Symbol, das hier stand.
            background: hoverCard === c.id ? "var(--bg2)" : "transparent",
            boxShadow: kartenSeite === "vor" ? `inset 0 ${MARKE}px 0 var(--accent)` : kartenSeite === "nach" ? `inset 0 -${MARKE}px 0 var(--accent)` : undefined }}>
          {/* Dieselbe Zeile wie bei einer CardVote-Frage (Dashboard.jsx): Griff,
              Niveau-Zeichen, Text. Rechts steht gar nichts mehr — der Klick auf
              die Zeile öffnet den Editor, ein Stift daneben wäre ein zweiter Weg
              zur selben Sache. Vorher standen hier vier Knöpfe nebeneinander,
              zwei davon Bildvorschauen; in einer Liste, durch die man scrollt
              und zieht, ist das eine Reihe von Fallen. */}
          <span draggable onDragStart={(e) => { e.stopPropagation(); e.dataTransfer.effectAllowed = "move"; ziehKarte.start(c.id); }} onDragEnd={ziehKarte.beenden}
            className="drag-handle" title={t("karten.reorderHint")} style={{ color: "var(--text3)", width: 20, display: "inline-flex", justifyContent: "center", cursor: "grab", flexShrink: 0, userSelect: "none" }}><Icon d={ICONS.grip} size={15} /></span>
          {/* Der EINZIGE Weg, das Niveau zu setzen — im Bearbeiten-Dialog gibt
              es ihn bewusst nicht mehr. Arbeitet der Kurs mit E/G, faellt der
              dritte Zustand („gilt fuer alle") weg. */}
          {/* Nur wo die Differenzierung am Stapel eingeschaltet ist — sonst
              stuende ein Umschalter da, der nichts bewirkt. */}
          {deck.niveau_aktiv && (
            <NiveauToggle wert={niveauVon(c.id)} mitLeer={false} title={t("karten.cardNiveauHint")}
              onChange={(v) => entwurf.setz((s) => ({ niveaus: s.niveaus.map((n, i) => (s.ordnung[i] === c.id ? v : n)) }))} />
          )}
          {/* Eine Zeile, dann Auslassungspunkte: lange Karten liefen ueber zwei
              bis drei Zeilen und die Liste zerfiel. Der volle Text steht im
              Editor (ein Klick) und im title. `display: block` ist noetig,
              damit `nowrap` auch die von KaTeX erzeugten Knoten haelt. */}
          <span role="button" tabIndex={0} onClick={() => setEditCard(c.id)}
            onKeyDown={(e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); setEditCard(c.id); } }}
            title={`${c.front} → ${c.back}`}
            style={{ flex: 1, minWidth: 0, cursor: "pointer", display: "block",
              whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            <strong><Latex>{c.front}</Latex></strong> <span style={{ color: "var(--text3)" }}>→ <Latex>{c.back}</Latex></span>
            {(c.has_front_image || c.has_back_image) && <Icon d={ICONS.image} size={18} color="var(--accent)" style={{ marginLeft: 4 }} />}
          </span>
        </div>
        );
      })}
      {editCard != null && cards.find((c) => c.id === editCard) && (
        // Das Niveau reist aus dem Entwurf mit: sonst schriebe ein Speichern im
        // Dialog das Zeichen zurueck, das an der Zeile gerade umgestellt wurde.
        <CardEditModal card={{ ...cards.find((c) => c.id === editCard), niveau: niveauVon(editCard) }} imgVer={imgVer} onUpload={uploadCardImg} onRemove={removeCardImg}
          onDelete={async (id) => {
            if (!await askConfirm(t("karten.delCardConfirm"))) return;
            setEditCard(null);
            call(() => fetch(`${API}/cards/${id}`, { method: "DELETE" }));
          }}
          onSave={saveEditCard} onClose={() => setEditCard(null)} t={t} />
      )}
      </>)}
      {newOpen && (
        // Karteikarten sind G, solange nicht anders gesagt — aber nur, wo der
        // Kurs mit E/G arbeitet. Sonst startet die neue Karte neutral.
        <CardEditModal card={{ id: null, front: "", back: "", niveau: deck.niveau_aktiv ? "G" : "", has_front_image: false, has_back_image: false }} imgVer={imgVer}
          onSave={(_id, f, b, n) => createCard(f, b, n)} onClose={() => setNewOpen(false)} t={t} />
      )}
      {studying && <StudyModal cards={cards} deckName={deck.name || t("karten.deck")} t={t} onClose={() => setStudying(false)} />}
      {importing && <ImportModal deckName={deck.name || t("karten.deck")} t={t}
        onClose={() => setImporting(false)}
        onImport={async (cards) => call(() => fetch(`${API}/decks/${deck.id}/import`, alsJson("POST", { cards })))} />}
    </div>
  );
}

// Thema und Niveau des Stapels — beides selten geändert und deshalb aus dem
// Kopf ins ⋯ gewandert. Im Kopf stand dafür ein Auswahlfeld neben einem
// Umschalter neben einem Chip: drei Formen für dieselbe Art Angabe.
//
// Geändert wird auch hier nur über „Speichern": kein Feld schreibt von selbst.
// Derselbe Entwurfs-Baustein wie überall (components/Speichern.jsx) — inklusive
// Warnung, wenn jemand mit offenem Entwurf die Seite verlässt.
function StapelEinstellungenModal({ deck, t, themen, showTopic, onClose, onSave }) {
  const gespeichert = useMemo(() => ({
    topic_id: deck.topic_id ?? "", niveau: deck.niveau || "", niveau_aktiv: !!deck.niveau_aktiv,
    mischen: !!deck.mischen,
  }), [deck]);
  const e = useEntwurf(gespeichert, (wert) => onSave({
    topic_id: wert.topic_id ? Number(wert.topic_id) : null,
    niveau: wert.niveau, niveau_aktiv: wert.niveau_aktiv, mischen: wert.mischen,
  }));
  const topicId = e.wert.topic_id, niveau = e.wert.niveau, niveauAktiv = e.wert.niveau_aktiv;
  return (
    <UiModal onClose={onClose} width={440} label={t("karten.deckSettings")}>
      <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>{t("karten.deckSettings")}</h3>
      {showTopic && (<>
        <div style={{ fontSize: 13, color: "var(--text2)", marginBottom: 4 }}>{t("karten.topicHint")}</div>
        <div style={{ marginBottom: 12 }}>
          <SuchSelect value={topicId ? String(topicId) : ""} onChange={(v) => e.setz({ topic_id: v })} leerLabel={`– ${t("karten.freeCards")} –`}
            style={{ width: "100%" }}
            optionen={themen.geordnet.map((tp) => ({ wert: String(tp.id), label: themen.auswahlLabel(tp) }))} />
        </div>
      </>)}
      <div style={{ fontSize: 13, color: "var(--text2)", marginBottom: 4 }}>{t("karten.niveauHint")}</div>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <NiveauToggle wert={niveau} onChange={(v) => e.setz({ niveau: v })} title={t("karten.niveauHint")} />
        <span style={{ fontSize: 12, color: "var(--text3)" }}>
          {niveau === "E" ? t("karten.niveauE") : niveau === "G" ? t("karten.niveauG") : t("karten.niveauAll")}
        </span>
      </div>
      {/* E/G je Karte — zum Einschalten, wie am CardVote-Quiz. Aus heisst: das
          Niveau einzelner Karten spielt keine Rolle, alle sehen alles. */}
      <div style={{ marginTop: 16 }}>
        <Toggle checked={niveauAktiv} onChange={(v) => e.setz({ niveau_aktiv: v })} label={t("karten.niveauAktiv")} />
        <p style={{ fontSize: 12, color: "var(--text3)", margin: "4px 0 0" }}>{t("karten.niveauAktivHint")}</p>
      </div>
      {/* Zufaellige Reihenfolge: gilt dem STAPEL, nicht dem Kind — „in
          beliebiger Folge" ist eine Entscheidung ueber den Stoff. Gemischt wird
          je Sitzung; die gespeicherte Reihenfolge bleibt, wie sie ist. */}
      <div style={{ marginTop: 16 }}>
        <Toggle checked={e.wert.mischen} onChange={(v) => e.setz({ mischen: v })} label={t("karten.mischen")} />
      </div>
      {/* Umbrechend und rechtsbuendig: „nicht gespeichert" plus drei Knoepfe
          passten nicht in die Dialogbreite und schoben „Schliessen" hinaus.
          „Schliessen" faellt weg, sobald etwas offen ist — dann sind Speichern
          und Abbrechen die Antwort, und ein dritter Knopf daneben waere die
          Frage, was er anders macht als Abbrechen. */}
      <div style={{ display: "flex", gap: 8, marginTop: 16, alignItems: "center", flexWrap: "wrap", justifyContent: "flex-end" }}>
        {/* `immer`: im Dialog steht der Knopf an seinem festen Platz, auch
            solange nichts geaendert wurde — sonst waere der Dialog leer unten. */}
        <Speicherleiste entwurf={e} immer />
        {!e.geaendert && <button onClick={onClose} style={btnSecondary}>{t("common.close")}</button>}
      </div>
    </UiModal>
  );
}

// Lernmodus: Karten des Stapels durchgehen. Vorderseite → tippen/Leertaste
// deckt die Rückseite auf → weiter. Nur zum Anschauen, speichert nichts.
function StudyModal({ cards, deckName, t, onClose }) {
  const shuffle = (arr) => { const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  const [order, setOrder] = useState(() => cards.map((_, i) => i));
  const [pos, setPos] = useState(0);
  const [flipped, setFlipped] = useState(false);
  const c = cards[order[pos]];
  const go = (d) => { setFlipped(false); setPos((p) => Math.min(cards.length - 1, Math.max(0, p + d))); };
  const flip = () => setFlipped((f) => !f);
  useEffect(() => {
    const onKey = (e) => {
      if (e.key === "Escape") { onClose(); }
      else if (e.key === " " || e.key === "Enter") { e.preventDefault(); flipped ? go(1) : setFlipped(true); }
      else if (e.key === "ArrowRight") go(1);
      else if (e.key === "ArrowLeft") go(-1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [flipped]);
  if (!c) return null;
  const img = flipped ? (c.has_back_image ? "back" : null) : (c.has_front_image ? "front" : null);
  const txt = flipped ? c.back : c.front;
  const done = pos + 1;
  return (
    <div style={{ ...modalOverlay, background: "rgba(0,0,0,0.72)" }} {...overlayGuard(onClose)}>
      <div style={{ width: "100%", maxWidth: 640, display: "flex", flexDirection: "column", gap: 12 }}>
        {/* Der Lernmodus liegt auf einem dunklen Vorhang (rgba(0,0,0,0.72)) —
            weisse Schrift gilt hier in beiden Designs, das ist keine
            vergessene Theme-Variable. */}
        <div style={{ display: "flex", alignItems: "center", gap: 8, color: "#fff" }}>
          <strong style={{ fontSize: 16 }}>{deckName}</strong>
          <span style={{ fontSize: 13, opacity: 0.7 }}>{done} / {cards.length}</span>
          <span style={{ flex: 1 }} />
          <button onClick={() => { setOrder(shuffle(cards.map((_, i) => i))); setPos(0); setFlipped(false); }} className="icon-btn" style={{ ...iconBtn, color: "#fff" }} title={t("zufall.reroll")} aria-label={t("zufall.reroll")}><Icon d={ICONS.shuffle} size={18} color="#fff" /></button>
          <button onClick={onClose} className="icon-btn" style={{ ...iconBtn, color: "#fff" }} title={t("common.close")} aria-label={t("common.close")}><Icon d={ICONS.close} size={18} color="#fff" /></button>
        </div>
        {/* Fortschrittsbalken */}
        {/* Reine Grafik: der Radius ist die halbe Kante (4/2) — eine runde
            Balkenkappe, kein Bedienelement. */}
        <div style={{ height: 4, borderRadius: 2, background: "rgba(255,255,255,0.18)", overflow: "hidden" }}>
          <div style={{ height: "100%", width: `${(done / cards.length) * 100}%`, background: "var(--accent)", transition: "width .2s" }} />
        </div>
        {/* Karte: klick dreht */}
        <div onClick={flip}
          style={{ ...modalPanel, boxShadow: "none", maxHeight: "none", minHeight: 300, padding: 24,
            display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 16, cursor: "pointer", textAlign: "center" }}>
          <span style={{ fontSize: 12, fontWeight: 700, letterSpacing: 0.5, textTransform: "uppercase", color: flipped ? "var(--accent)" : "var(--text3)" }}>
            {flipped ? t("karten.back") : t("karten.front")}
          </span>
          {img && <AuthImage src={`${API}/cards/${c.id}/image/${img}`} style={{ maxHeight: 200, maxWidth: "100%", objectFit: "contain", borderRadius: CONTROL_R }} />}
          <div style={{ fontSize: 22, fontWeight: 600, lineHeight: 1.4 }}><Latex>{txt}</Latex></div>
          {!flipped && <span style={{ fontSize: 13, color: "var(--text3)" }}>{t("karten.tapToFlip")}</span>}
        </div>
        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
          <button onClick={() => go(-1)} disabled={pos === 0} style={{ ...btnSecondary, opacity: pos === 0 ? 0.4 : 1, display: "inline-flex", alignItems: "center", gap: 4 }}><Icon d={ICONS.arrowLeft} size={14} /> {t("karten.prev")}</button>
          <button onClick={flip} style={{ ...btnSecondary, flex: 1 }}>{flipped ? t("karten.showFront") : t("karten.reveal")}</button>
          {pos + 1 < cards.length
            ? <button onClick={() => go(1)} style={{ ...btnPrimary, display: "inline-flex", alignItems: "center", gap: 4 }}>{t("karten.next")} <Icon d={ICONS.arrowRight} size={14} color="var(--bg)" /></button>
            : <button onClick={onClose} style={{ ...btnPrimary }}>{t("karten.finish")}</button>}
        </div>
      </div>
    </div>
  );
}

// Karte bearbeiten im Popup: Vorder-/Rückseite als Text + Bild-Upload je Seite.
function CardEditModal({ card, imgVer, onUpload, onRemove, onSave, onDelete, onClose, t }) {
  const [front, setFront] = useState(card.front || "");
  const [back, setBack] = useState(card.back || "");
  // Das Niveau wird an der ZEILE umgeschaltet, nicht hier. Es reist nur mit,
  // damit ein Speichern es nicht zurueckstellt — zwei Wege zu derselben Sache
  // enden damit, dass einer weniger kann als der andere.
  const niveau = card.niveau || "";
  const inpS = { ...inputStyle, width: "100%", resize: "vertical" };
  const lbl = { fontSize: 13, color: "var(--text2)", margin: "12px 0 4px" };
  // LaTeX-Schnelltasten fügen in das zuletzt fokussierte Feld ein (wie in der Anlege-Maske).
  const frontRef = useRef(null), backRef = useRef(null), activeField = useRef("front");
  // Die Zeichenarbeit steht in core/latextabelle.js — Dashboard.jsx hatte dieselbe.
  const insertLatex = (tex, offset) => {
    const isBack = activeField.current === "back";
    const input = isBack ? backRef.current : frontRef.current;
    const setter = isBack ? setBack : setFront;
    if (!input) return;
    const { text, pos } = formelEinfuegen(isBack ? back : front, input.selectionStart || 0, input.selectionEnd || 0, tex, offset);
    setter(text);
    setTimeout(() => { input.focus(); input.setSelectionRange(pos, pos); }, 0);
  };
  // Tabellen-Tasten. Sie schreiben ihr eigenes `$$…$$` — die Automatik von
  // insertLatex passt hier nicht, eine Tabelle ist abgesetzter Formelsatz.
  const tabelle = (art) => {
    const isBack = activeField.current === "back";
    const input = isBack ? backRef.current : frontRef.current;
    const val = isBack ? back : front;
    const setter = isBack ? setBack : setFront;
    if (!input) return;
    const start = input.selectionStart || 0, end = input.selectionEnd || 0;
    let neu, pos;
    if (art === "neu") {
      neu = val.slice(0, start) + TABELLE_GERUEST + val.slice(end);
      pos = start + TABELLE_GERUEST.indexOf("\\hline ") + "\\hline ".length;  // erste Zelle
    } else {
      const r = art === "zeile" ? zeileAnhaengen(val, start) : spalteAnhaengen(val, start);
      if (!r) return;
      neu = r.text; pos = r.pos;
    }
    setter(neu);
    setTimeout(() => { input.focus(); input.setSelectionRange(pos, pos); }, 0);
  };
  // Zeile/Spalte nur zeigen, wo es etwas zu erweitern gibt — sonst stünden zwei
  // Tasten herum, die nichts tun.
  const hatTabelle = /\\begin\{(array|tabular)\}/.test(`${front}\n${back}`);
  return (
    <UiModal onClose={onClose} width={480} style={{ maxHeight: "90vh", overflowY: "auto" }} label={card.id ? t("karten.editCard") : t("karten.newCard")}>
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
          <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0, flex: 1 }}>{card.id ? t("karten.editCard") : t("karten.newCard")}</h3>
          <button onClick={onClose} className="icon-btn" style={toolbarIconBtn} title={t("common.close")} aria-label={t("common.close")}><Icon d={ICONS.close} size={18} /></button>
        </div>

        {/* LaTeX-Schnelltasten (fügen ins zuletzt fokussierte Feld). */}
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center", margin: "4px 0 6px" }}>
          {LATEX_TASTEN.map((b) => (
            <button key={b.label} type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => insertLatex(b.tex, b.cursor)}
              style={{ ...btnSecondary, ...btnSmall, fontFamily: "serif" }}>{b.label}</button>
          ))}
          <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => tabelle("neu")}
            title={t("karten.latexTable")} aria-label={t("karten.latexTable")}
            style={{ ...btnSecondary, ...btnSmall, fontFamily: "serif" }}>⊞</button>
          {hatTabelle && (<>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => tabelle("zeile")}
              style={{ ...btnSecondary, ...btnSmall }}>{t("karten.latexRow")}</button>
            <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => tabelle("spalte")}
              style={{ ...btnSecondary, ...btnSmall }}>{t("karten.latexCol")}</button>
          </>)}
          <span style={{ fontSize: 11, color: "var(--text3)", marginLeft: 4 }}>{t("karten.latexHint")}</span>
        </div>

        <div style={lbl}>{t("karten.front")}</div>
        <textarea ref={frontRef} onFocus={() => (activeField.current = "front")} value={front} onChange={(e) => setFront(e.target.value)} rows={2} style={inpS} />
        {card.id && (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
            <span style={{ fontSize: 12, color: "var(--text3)" }}>{t("karten.imgFront")}</span>
            <CardImgCtl cardId={card.id} side="front" has={card.has_front_image} imgVer={imgVer} onUpload={onUpload} onRemove={onRemove} t={t} />
          </div>
        )}

        <div style={lbl}>{t("karten.back")}</div>
        <textarea ref={backRef} onFocus={() => (activeField.current = "back")} value={back} onChange={(e) => setBack(e.target.value)} rows={2} style={inpS} />
        {card.id ? (
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 8 }}>
            <span style={{ fontSize: 12, color: "var(--text3)" }}>{t("karten.imgBack")}</span>
            <CardImgCtl cardId={card.id} side="back" has={card.has_back_image} imgVer={imgVer} onUpload={onUpload} onRemove={onRemove} t={t} />
          </div>
        ) : (
          <div style={{ fontSize: 12, color: "var(--text3)", marginTop: 8 }}>{t("karten.imgAfterSave")}</div>
        )}

        {(front.includes("$") || back.includes("$")) && (
          <div style={{ ...panelStyle, marginTop: 12, padding: "8px 12px", background: "var(--bg2)", fontSize: 14 }}>
            <Latex>{front}</Latex> <span style={{ color: "var(--text3)" }}>→ <Latex>{back}</Latex></span>
          </div>
        )}

        <DialogFuss onSpeichern={() => onSave(card.id, front.trim(), back.trim(), niveau)} onAbbrechen={onClose}>
          {/* Loeschen liegt hier statt in der Zeile: dort lag der Papierkorb
              beim Ziehen und Scrollen unter dem Finger. Ganz rechts, in
              Gefahrenfarbe, mit Rueckfrage. */}
          {card.id && onDelete && (
            <button onClick={() => onDelete(card.id)}
              style={{ ...btnSecondary, marginLeft: "auto", color: C.danger, display: "inline-flex", alignItems: "center", gap: 4 }}>
              <Icon d={ICONS.trash} size={15} color={C.danger} /> {t("common.delete")}
            </button>
          )}
        </DialogFuss>
    </UiModal>
  );
}

// Bild-Steuerung je Kartenseite: Thumbnail + Entfernen, sonst Upload-Knopf.
function CardImgCtl({ cardId, side, has, imgVer, onUpload, onRemove, t }) {
  if (has) {
    return (
      <span style={{ display: "inline-flex", alignItems: "center", gap: 4, flexShrink: 0 }}>
        <AuthImage src={`${API}/cards/${cardId}/image/${side}`} reloadKey={imgVer}
          style={{ height: 32, width: 32, objectFit: "cover", borderRadius: CONTROL_R, border: "1px solid var(--border2)" }} />
        {/* Muelleimer, kein Minus: „−" liest sich wie „kleiner machen", nicht
            wie „weg". Ueberall dasselbe Bild fuers Loeschen. */}
        <button onClick={() => onRemove(cardId, side)} className="icon-btn" style={iconBtn} title={t("karten.imgRemove")} aria-label={t("karten.imgRemove")}><Icon d={ICONS.trash} size={14} color={C.danger} /></button>
      </span>
    );
  }
  return (
    <label className="icon-btn" style={{ ...iconBtn, cursor: "pointer", flexShrink: 0 }} title={`${t("karten.imgAdd")} (${side === "front" ? t("karten.front") : t("karten.back")})`}>
      <Icon d={ICONS.upload} size={14} color="var(--text3)" />
      <input type="file" accept="image/*" style={{ display: "none" }} onChange={(e) => { const f = e.target.files[0]; e.target.value = ""; onUpload(cardId, side, f); }} />
    </label>
  );
}

// CSV/TSV/Text in {front, back}-Paare. Trenner automatisch erkannt (Tab,
// Semikolon, Komma). Kopfzeilen (mit '#') werden uebersprungen.
function parseCards(text) {
  // JSON zuerst: { "cards": [{front, back}] } oder direktes Array [{front, back}].
  const trimmed = (text || "").trim();
  if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
    try {
      const data = JSON.parse(trimmed);
      const arr = Array.isArray(data) ? data : (Array.isArray(data.cards) ? data.cards : []);
      // Niveau mitnehmen, damit ein Export dieser App verlustfrei zurueckkommt
      // (der Export schreibt es mit). Unbekanntes fällt auf "" zurück.
      return arr.map((c) => ({ front: String(c.front ?? "").trim(), back: String(c.back ?? "").trim(),
                               niveau: ["E", "G"].includes(c.niveau) ? c.niveau : "" }))
        .filter((c) => c.front || c.back);
    } catch { /* kein gültiges JSON — als CSV/Text weiter */ }
  }
  const lines = text.split(/\r?\n/).filter((l) => l.trim() && !l.trim().startsWith("#"));
  if (!lines.length) return [];
  // Trenner an der ersten Datenzeile bestimmen: Tab > Semikolon > Komma.
  const first = lines[0];
  const delim = first.includes("\t") ? "\t" : first.includes(";") ? ";" : ",";
  const splitLine = (line) => {
    // Einfaches CSV mit Anfuehrungszeichen: "a,b","c" bleibt zusammen.
    const out = []; let cur = ""; let q = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"') { if (q && line[i + 1] === '"') { cur += '"'; i++; } else q = !q; }
      else if (ch === delim && !q) { out.push(cur); cur = ""; }
      else cur += ch;
    }
    out.push(cur);
    return out;
  };
  return lines.map(splitLine).filter((c) => c.length >= 2 && (c[0].trim() || c[1].trim()))
    .map((c) => ({ front: c[0].trim(), back: c[1].trim() }));
}

function ImportModal({ deckName, onClose, onImport, t }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const parsed = parseCards(text);
  const onFile = (e) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const r = new FileReader();
    r.onload = () => setText(String(r.result || ""));
    r.readAsText(f);
  };
  const doImport = async () => {
    if (!parsed.length || busy) return;
    setBusy(true);
    const ok = await onImport(parsed);
    setBusy(false);
    if (ok) onClose();
  };
  return (
    <UiModal onClose={onClose} width={560} label={t("karten.importTitle", { name: deckName })}>
        <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>{t("karten.importTitle", { name: deckName })}</h3>
        <p style={{ fontSize: 13, color: "var(--text3)", margin: "0 0 12px" }}>{t("karten.importHint")}</p>
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 8, flexWrap: "wrap" }}>
          <input type="file" accept=".csv,.tsv,.txt,.json" onChange={onFile} style={{ fontSize: 13 }} />
          <a href="/beispiel-karten.json" download style={{ fontSize: 13, color: "var(--accent)" }}>{t("karten.jsonTemplate")}</a>
        </div>
        <textarea value={text} onChange={(e) => setText(e.target.value)} placeholder={t("karten.importPlaceholder")} rows={8}
          style={{ ...inp, width: "100%", boxSizing: "border-box", fontFamily: "monospace", fontSize: 13, resize: "vertical" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 12 }}>
          <button onClick={doImport} disabled={!parsed.length || busy} style={{ ...btnPrimary, opacity: (parsed.length && !busy) ? 1 : 0.4 }}>
            {busy ? t("karten.importing") : t("karten.importCount", { n: parsed.length })}
          </button>
          <button onClick={onClose} style={btnSecondary}>{t("common.abort")}</button>
        </div>
    </UiModal>
  );
}

// Reifegrade fuer das Histogramm. Die Farben kommen aus REIFE_COLORS (Icons.jsx) —
// dieselbe Karte muss hier und auf der Schuelerseite gleich eingefaerbt sein.
const REIFE = [
  ["neu", "Neu"],
  ["lernen", "Am Lernen"],
  ["kurz", "Kurzfristig"],
  ["mittel", "Mittelfristig"],
  ["lang", "Langfristig"],
];

// Gestapelter Reifegrad-Balken aus einem hist-Objekt {neu,lernen,...}.
// ─── Auswertung eines Stapels ───
//
// Die Fortschrittsseite beantwortet „wie weit ist WER?"; das hier die andere
// Haelfte derselben Frage: „an WELCHER Karte haengt es?". Gerechnet wird nichts:
// Quote, Mindestzahl und Reihenfolge kommen fertig vom Server (eine Rechnung,
// nicht zwei — dieselbe Regel wie beim Themenstand). Namen stehen bewusst nicht
// drin: wer wo steht, zeigt die Detailsicht im Reiter „Fortschritt".
const quoteFarbe = (q) => (q < 50 ? C.danger : q < 75 ? C.warning : C.success);
// Wie beim Reifegrad-Balken: die Rundung ist die halbe Kante, keine eigene
// Radius-Stufe (siehe die Leiter in Icons.jsx).
const QUOTE_H = 8;

// „Welche Karte faellt schwer?" — im Reiter FORTSCHRITT, nicht an der
// Stapelliste: dort stand jede Karte zweimal (einmal zum Bearbeiten, einmal
// mit Zahlen), und das war dieselbe Liste doppelt (gemeldet 18.09.2026). Hier
// beantwortet sie die Frage neben „wie weit ist WER?" — dieselbe Seite, andere
// Blickrichtung: das Kind dort, die Karte hier.
function KartenAuswertung({ decks, kursId, t }) {
  const [deckId, setDeckId] = useState(null);
  const [daten, setDaten] = useState(null);   // null = laedt, false = Fehler
  const gewaehlt = deckId ?? (decks[0]?.id ?? null);
  useEffect(() => {
    if (!gewaehlt) { setDaten(false); return undefined; }
    let weg = false;
    setDaten(null);
    hol(`${API}/decks/${gewaehlt}/auswertung${kursId ? `?kurs_id=${kursId}` : ""}`, null)
      .then((d) => { if (!weg) setDaten(d || false); });
    return () => { weg = true; };
  }, [gewaehlt, kursId]);
  if (!decks.length) return null;
  return (
    <div style={{ marginTop: 24 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        <span style={{ fontSize: 14, fontWeight: 700 }}>{t("karten.analysisCards")}</span>
        {decks.length > 1 && (
          <SuchSelect value={String(gewaehlt)} onChange={(v) => setDeckId(Number(v))} style={{ minWidth: 0, maxWidth: 320 }}
            optionen={decks.map((d) => ({ wert: String(d.id), label: d.name || t("karten.deck") }))} />
        )}
        {daten && daten.versuche > 0 && (<>
          <span style={chipStyle}>{daten.kinder} {t("karten.students")}</span>
          <span style={chipStyle}>{daten.versuche} {t("karten.tries")}</span>
          {daten.quote != null && (
            <span style={{ ...chipStyle, background: quoteFarbe(daten.quote) + "1f", color: quoteFarbe(daten.quote) }}>
              {t("karten.hitRate")}: {daten.quote} %
            </span>
          )}
        </>)}
      </div>
      {daten === false ? <p style={{ fontSize: 13, color: "var(--text3)" }}>{t("karten.analysisEmptyHint")}</p>
        : !daten ? <Skeleton rows={3} height={28} />
        : !daten.versuche ? <Empty title={t("karten.analysisEmpty")} hint={t("karten.analysisEmptyHint")} />
        : (
          <div style={{ ...cardStyle, padding: 0, overflowX: "auto" }}>
            <table style={{ borderCollapse: "collapse", width: "100%", fontSize: 14 }}>
              <thead><tr>
                <th style={{ ...th, textAlign: "left" }}>{t("karten.card")}</th>
                <th style={{ ...th, textAlign: "left", minWidth: 120 }}>{t("karten.hitRate")}</th>
                <th style={th}>{t("karten.tries")}</th>
                <th style={th}>{t("karten.students")}</th>
                <th style={{ ...th, textAlign: "left", minWidth: 100 }}>{t("karten.maturity")}</th>
              </tr></thead>
              <tbody>
                {/* Der Server liefert schwerste zuerst; Karten ohne Aussage
                    stehen am Ende. */}
                {daten.cards.map((z) => (
                  <tr key={z.card_id}>
                    <td style={{ ...td, textAlign: "left", maxWidth: 360 }}>
                      <span title={z.front} style={{ display: "block", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                        <Latex>{z.front}</Latex>
                      </span>
                    </td>
                    <td style={{ ...td, textAlign: "left" }}>
                      {z.genug ? (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                          <span style={{ width: 70, height: QUOTE_H, borderRadius: QUOTE_H / 2, background: "var(--bg2)", overflow: "hidden" }}>
                            <span style={{ display: "block", width: `${z.quote}%`, height: "100%", background: quoteFarbe(z.quote) }} />
                          </span>
                          <span style={{ color: quoteFarbe(z.quote), fontWeight: 700 }}>{z.quote} %</span>
                        </span>
                      ) : (
                        // Keine 0 %: zwei Zuege sagen nichts, und eine Karte
                        // ohne Aussage darf nicht wie die schwerste aussehen.
                        <span style={{ color: "var(--text3)", fontSize: 13 }} title={t("karten.tooFewHint", { n: daten.mindest })}>{t("karten.tooFew")}</span>
                      )}
                    </td>
                    <td style={td}>{z.versuche}</td>
                    <td style={td}>{z.kinder}</td>
                    <td style={{ ...td, textAlign: "left" }}><ReifeBar hist={z.hist} /></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
    </div>
  );
}

function ReifeBar({ hist, height = 10 }) {
  const total = REIFE.reduce((s, [k]) => s + (hist?.[k] || 0), 0);
  if (!total) return <span style={{ fontSize: 12, color: "var(--text3)" }}>—</span>;
  return (
    <div style={{ display: "flex", height, borderRadius: height / 2, overflow: "hidden", minWidth: 80 }} title={REIFE.map(([k, l]) => `${l}: ${hist[k] || 0}`).join(" · ")}>
      {REIFE.map(([k]) => {
        const n = hist?.[k] || 0;
        return n > 0 ? <div key={k} style={{ width: `${(n / total) * 100}%`, background: REIFE_COLORS[k] }} /> : null;
      })}
    </div>
  );
}

const inp = { ...inputStyle };
// Einfuege-Marke beim Ziehen (kein Schatten): eine Linie ober- oder unterhalb
// der Zielzeile. EINE Staerke fuer Stapel und Karten.
const MARKE = 3;
// Stufe der Brotkrume. Sie steht in einer Werkzeugleiste, also gilt auch hier
// CONTROL_H/CONTROL_R; der Rahmen ist nur beim Ziehen sichtbar (Ablege-Ziel),
// bleibt aber immer reserviert, damit nichts springt.
const krumeBtn = (ziel, aktuell) => ({
  height: CONTROL_H, borderRadius: CONTROL_R, padding: "0 8px", fontSize: 13, fontWeight: 600,
  display: "inline-flex", alignItems: "center", cursor: "pointer", boxSizing: "border-box",
  background: ziel ? "var(--accent-bg, rgba(10,132,255,0.12))" : "none",
  border: `1px solid ${ziel ? "var(--accent)" : "transparent"}`,
  color: aktuell ? "var(--text)" : "var(--accent)",
});
// Aus dem Kern abgeleitet: nur Innenabstand und Kopflinie weichen ab.
const th = { ...thBasis, padding: "8px 10px", borderBottom: "2px solid var(--border)" };
const td = { ...tdBasis, padding: "7px 10px" };

// Druckfassung der QR-Zettel: feste Seiten mit je 12 Zetteln (3 × 4), jede Seite
// beginnt oben (`.druck-seite`, siehe index.html) und kein Zettel wird zerteilt.
// Am Bildschirm unsichtbar (`.druck-huelle`); beim Drucken ersetzt sie die App.
// Feste Papierfarben: Papier ist weiss, die Schrift schwarz.
const QR_PRO_SEITE = 12;
function QrDruck({ tokens, api, basis }) {
  if (typeof document === "undefined" || !tokens.length) return null;
  const seiten = [];
  for (let i = 0; i < tokens.length; i += QR_PRO_SEITE) seiten.push(tokens.slice(i, i + QR_PRO_SEITE));
  return createPortal(
    <div className="druck-huelle" style={{ background: "#fff", color: "#111" }}>
      {seiten.map((seite, k) => (
        <div key={k} className="druck-seite" style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gridAutoRows: "54mm", gap: "4mm", padding: "4mm", boxSizing: "border-box" }}>
          {seite.map((s) => (
            <div key={s.student_id} style={{ border: "1px dashed #999", borderRadius: 6, padding: "3mm", textAlign: "center", breakInside: "avoid", overflow: "hidden" }}>
              <img src={`${api}/qr/${s.token}.png?base=${encodeURIComponent(basis)}`} alt="" style={{ display: "block", margin: "0 auto 2mm", width: "34mm", height: "34mm" }} />
              <div style={{ fontSize: 13, fontWeight: 600, color: "#111" }}>{anzeigeName(s.name)}</div>
              <div style={{ fontSize: 11, color: "#555" }}>#{s.card_id}</div>
            </div>
          ))}
        </div>
      ))}
    </div>,
    document.body,
  );
}

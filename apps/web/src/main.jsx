import React, { useState, useEffect, useRef } from "react";
import ReactDOM from "react-dom/client";
// Inter lokal gebundelt statt Google Fonts (DSGVO: keine IP-Uebermittlung an Google)
import "@fontsource/inter/400.css";
import "@fontsource/inter/500.css";
import "@fontsource/inter/600.css";
import "@fontsource/inter/700.css";
import "@fontsource/inter/800.css";
import { LanguageProvider, useLanguage, uebersetze } from "./i18n/index.jsx";
import { istOeffentlich } from "./core/oeffentlich.js";
import { enqueue, classify, newTmp, flush as flushOutbox, setKonfliktFrage, leeren as outboxLeeren, count as outboxCount } from "./core/outbox.js";
import { raeumeBrowser } from "./core/abmelden.js";
// Optimistisches Sperren: gelesene Staende merken, beim Schreiben mitschicken
// (Gegenstueck: app/versionierung.py).
import { KOPF as VERSION_KOPF, merke as merkeVersion, fuer as versionFuer, vergiss as vergissVersion } from "./core/versionen.js";
import { vorladen } from "./core/vorladen.js";
import { dauerhaftAnfragen } from "./core/ablage.js";
// Jeder Speicherzugriff im Rahmen laeuft ueber core/speicher.js: in Safaris
// privatem Modus wirft `localStorage` schon beim Zugriff, und ein Wurf HIER
// (im globalen fetch) haette jeden einzelnen API-Aufruf mitgerissen.
import { lies, liesJson, schreib, schreibJson, loesche, speicherNutzbar } from "./core/speicher.js";

// Global fetch interceptor: add auth token to all /api/ requests
const _origFetch = window.fetch;
window.fetch = function(input, init) {
  const url = typeof input === "string" ? input : input?.url;
  if (url && url.startsWith("/api/") && !url.includes("/auth/login") && !url.includes("/auth/register")) {
    const token = lies("token");
    if (token) {
      init = init || {};
      const h = new Headers(init.headers || {});
      if (!h.has("Authorization")) h.set("Authorization", `Bearer ${token}`);
      init = { ...init, headers: h };
    }
  }
  const isApi = url && url.startsWith("/api/");
  // Schreibender Aufruf auf eine Einzelressource: die zuletzt GELESENE Version
  // mitschicken. Der Server lehnt dann ab, wenn die Zeile inzwischen eine
  // andere ist (409) — und nur dann. Kennen wir keine, bleibt alles wie bisher.
  const schreibt = isApi && ["PUT", "PATCH"].includes(((init && init.method) || "GET").toUpperCase());
  const basisVersion = schreibt ? versionFuer(url) : null;
  if (basisVersion != null) {
    init = init || {};
    const hv = new Headers(init.headers || {});
    if (!hv.has(VERSION_KOPF)) hv.set(VERSION_KOPF, String(basisVersion));
    init = { ...init, headers: hv };
  }
  // Mit WELCHEM Token ist dieser Aufruf losgelaufen? Wird unten beim 401
  // gebraucht: eine Absage auf einen Aufruf von VOR der Anmeldung darf die
  // frische Anmeldung nicht wieder wegwerfen.
  const tokenBeimStart = isApi ? (lies("token") || "") : "";
  // 429 (Rate-Limit) ist meist ein kurzer Engpass: bis zu 3 Versuche mit
  // kleinem Backoff, bevor der Aufrufer den Status sieht — sonst poppen bei
  // kleinen Aussetzern staendig Fehler auf. Netzwerkfehler (throw) gehen direkt
  // in die Offline-Behandlung unten, ohne Retry.
  const withRetry = (n) => _origFetch.call(this, input, init).then((res) => {
    if (isApi && res.status === 429 && n < 2) {
      return new Promise((r) => setTimeout(r, 350 * (n + 1))).then(() => withRetry(n + 1));
    }
    return res;
  });
  const begonnen = isApi ? performance.now() : 0;
  return withRetry(0).then((res) => {
    // Ins Protokoll (core/protokoll.js) — hier laeuft ohnehin jeder Aufruf
    // durch, eine zweite Stelle gaebe es nicht. Was mitgeschrieben wird, ist
    // dort hart begrenzt: Methode, Pfad ohne IDs, Status, Dauer. Keine Inhalte.
    if (isApi) { try { notiereAufruf((init && init.method) || "GET", url, res.status, performance.now() - begonnen); } catch { /* egal */ } }
    // Server ist erreichbar (auch bei 4xx/5xx) → online.
    // ABER: der Service-Worker beantwortet API-Aufrufe offline aus seinem
    // Zwischenspeicher, und zwar mit HTTP 200. Die waren hier bisher nicht von
    // einer echten Antwort zu unterscheiden — jede gecachte Antwort meldete
    // "online" und loeschte den Offline-Balken wieder weg. Genau der Fall, vor
    // dem der Balken warnen soll: die Lehrkraft liest alte Daten und haelt sie
    // fuer aktuell. Der Worker kennzeichnet solche Antworten deshalb (sw.js).
    if (isApi) {
      const gecacht = res.headers.get("X-Nuvora-Cache");
      window.dispatchEvent(new CustomEvent(gecacht ? "cardvote:offline" : "cardvote:online"));
    }
    // Was gelesen wurde, merkt sich core/versionen.js — daraus entsteht die
    // Kopfzeile beim naechsten Schreiben. Nebenlaeufig: der Rumpf wird nur
    // geklont und geparst, der Aufrufer wartet darauf nicht.
    if (isApi && res.ok && (res.headers.get("Content-Type") || "").includes("json")) {
      try { res.clone().json().then((d) => merkeVersion(url, d)).catch(() => {}); } catch { /* egal */ }
    }
    if (isApi && ((init && init.method) || "GET").toUpperCase() === "DELETE" && res.ok) vergissVersion(url);
    // Sliding-Renewal: schickt der Server einen frischen Token, uebernehmen.
    // So bleibt ein aktiver Nutzer angemeldet, statt nach fester Frist rauszufliegen.
    if (isApi) { try { const rt = res.headers.get("X-Refresh-Token"); if (rt) schreib("token", rt); } catch { /* egal */ } }
    // 401 heisst „abgemeldet" — aber nur, wenn die Absage dem Token gilt, der
    // JETZT gilt. Die Startseite feuert vor der Anmeldung mehrere Aufrufe ab;
    // beantwortet der Server einen davon erst, nachdem die Anmeldung den Token
    // abgelegt hat, warf dieser Zweig ihn sofort wieder weg — man landete
    // wieder auf der Startseite, als haette die Anmeldung nicht funktioniert.
    // In der Desktop-Huelle war das reproduzierbar (der Rundgang kam nie ueber
    // die Anmeldung hinaus), im Browser traf es die langsame Leitung. Der
    // 429-Wiederholer oben verzoegert Antworten zusaetzlich um bis zu einer
    // Sekunde und vergroessert das Fenster.
    // Ohne Token gibt es nichts abzumelden. Die oeffentlichen Seiten
    // (/lernen/<token>, /cd/<code>) rufen ueber gemeinsame Bausteine auch mal
    // eine Route, die ein Konto braucht — die 401 ist dort die richtige
    // Antwort, kein Rausflug. Vorher lud die Seite daraufhin neu, holte
    // dieselbe Route wieder, bekam wieder 401: eine Endlosschleife, in der die
    // Schuelerseite auf dem Ladeskelett stehen blieb. Genau der Weg, den die
    // Kinder nehmen.
    // Auch der CalDAV-Weg ist ausgenommen: dort heisst 401 „kein oder falsches
    // GERAETE-Passwort" und nie „deine Sitzung ist abgelaufen". Er meldet sich
    // ausdruecklich mit Basic an, nicht mit dem Token der Oberflaeche — ohne
    // diese Ausnahme wirft die Verbindungspruefung im Teilen-Dialog die
    // Lehrkraft aus ihrem eigenen Konto und laedt die Seite neu.
    // Konflikt: jemand anderes (zweites Geraet, zweite Sitzung) hat dieselbe
    // Zeile geaendert, seit diese Seite sie gelesen hat. Online ist das der
    // seltene Fall — deshalb wird hier gefragt und nicht geraten. Sagt die
    // Lehrkraft „meine Fassung", geht derselbe Aufruf noch einmal hinaus, mit
    // „*" statt einer Nummer.
    if (res.status === 409 && isApi && basisVersion != null) {
      return konfliktKlaeren(res, input, init, url);
    }
    // Oeffentliche Wege: dort heisst 401 „dieser ausgeteilte Zugang gilt nicht
    // mehr" (Modul aus, Klasse archiviert, Token rotiert) — nie „deine Sitzung
    // ist abgelaufen". Die Ausnahme stand als Absicht im Kommentar darueber,
    // im Code fehlte sie: eine Lehrkraft, die den QR-Link ihres Kindes oeffnet,
    // flog aus ihrem eigenen Konto.
    const oeffentlicherWeg = istOeffentlich(url, location.pathname);
    if (res.status === 401 && isApi && !url.includes("/auth/")
        && !url.includes("/api/caldav/") && !oeffentlicherWeg && tokenBeimStart) {
      const tokenJetzt = lies("token") || "";
      if (tokenJetzt === tokenBeimStart) {
        // Abgelaufene Sitzung ist ein Abmelden wie jedes andere — und der
        // haeufigste. Ohne dieselbe Raeumung bliebe hier alles liegen.
        raeumeBrowser().finally(() => location.reload());
      }
    }
    return res;
  }).catch(async (err) => {
    // Netzwerkfehler (Server nicht erreichbar) → offline melden.
    if (isApi) window.dispatchEvent(new CustomEvent("cardvote:offline"));
    if (isApi) { try { notiereAufruf((init && init.method) || "GET", url, 0, performance.now() - begonnen); } catch { /* egal */ } }
    // Offline-Outbox (Phase 1): gefahrlose Writes puffern statt zu verlieren.
    // Der Aufrufer bekommt eine synthetische OK-Antwort und macht optimistisch
    // weiter; bei Verbindung wird der Eintrag automatisch nachgespielt.
    const method = (init && init.method) || "GET";
    let bodyObj = null;
    // Ein Koerper, der kein JSON ist (FormData beim Datei-Upload), laesst sich
    // nicht ablegen — dann lieber der ehrliche Netzwerkfehler als ein Puffern,
    // das beim Nachspielen einen leeren Aufruf schickt.
    const hatKoerper = !!(init && init.body != null);
    let koerperOk = !hatKoerper;
    if (hatKoerper && typeof init.body === "string") {
      try { bodyObj = JSON.parse(init.body); koerperOk = true; } catch { koerperOk = false; }
    }
    const kind = isApi ? classify(method, url, bodyObj, koerperOk) : null;
    if (kind) {
      const hdr = { "Content-Type": "application/json", "X-Nuvora-Queued": "1" };
      // Die Antwort traegt zurueck, was hingeschickt wurde. Die Seite arbeitet
      // optimistisch damit weiter — und viele Seiten lesen aus der Antwort
      // Felder aus, die sie gerade selbst gesendet haben (Name, Farbe, Reihung).
      // Ein blosses {queued:true} liess genau die leer werden, bis jemand neu
      // lud: die Karte war da, hiess aber "undefined".
      const echo = { ...(bodyObj && typeof bodyObj === "object" && !Array.isArray(bodyObj) ? bodyObj : {}), queued: true };
      if (kind === "create") {
        // Behelfs-ID vergeben; beim Sync vergibt der Server die echte ID und
        // haengt alle wartenden Aufrufe um, die auf sie zeigen (outbox.flush).
        const tmp = newTmp();
        await enqueue(method, url, bodyObj, { kind: "create", tmp });
        return new Response(JSON.stringify({ ...echo, id: tmp }), { status: 200, headers: hdr });
      }
      // Der zuletzt gelesene Stand geht mit in die Warteschlange: beim
      // Nachspielen ist er die Grundlage fuer die Konfliktfrage.
      await enqueue(method, url, bodyObj, { kind, version: versionFuer(url) });
      return new Response(JSON.stringify(echo), { status: 200, headers: hdr });
    }
    throw err;
  });
};

// Ein 409 klaeren: den Serverstand lesen, fragen, und bei „meine Fassung"
// denselben Aufruf mit `*` wiederholen. Sagt die Lehrkraft „Serverstand
// behalten", bekommt die Seite die 409 zurueck und laedt neu — sonst stuende
// Feld-fuer-Feld-Vergleich fuer den Konfliktdialog: „deine Aenderung" gegen den
// „Serverstand". Gezeigt werden die Felder, die die eigene Aenderung anfasst
// (Schluessel im gesendeten Rumpf) und die sich vom Server unterscheiden —
// alles andere waere Rauschen. Bytes/technische Felder liefert der Server gar
// nicht erst mit (siehe versionierung._serverwerte).
function _konfliktWert(v) {
  if (v == null || v === "") return "—";
  if (typeof v === "boolean") return v ? "ja" : "nein";
  if (Array.isArray(v) || typeof v === "object") { try { return JSON.stringify(v); } catch { return String(v); } }
  return String(v);
}
function KonfliktVergleich({ lokal, server }) {
  // Gezeigt wird ALLES, was die eigene Aenderung anfasst — nicht nur das
  // Abweichende: eine leere Tabelle („es unterscheidet sich nichts, was ich
  // sehe") liess die Frage unbeantwortbar, und genau daran stand die
  // Entscheidung. Was sich unterscheidet, ist hervorgehoben; ist alles gleich,
  // sagt eine Zeile das ausdruecklich.
  const alle = Object.keys(lokal || {}).filter((k) => !["id", "version"].includes(k));
  const andersAls = (k) => !server || !(k in server) || _konfliktWert(lokal[k]) !== _konfliktWert(server[k]);
  const abweichend = alle.filter(andersAls);
  const felder = abweichend.length ? [...abweichend, ...alle.filter((k) => !abweichend.includes(k))] : alle;
  const z = { padding: "4px 8px", verticalAlign: "top", fontSize: 13, borderTop: "1px solid var(--border)", wordBreak: "break-word" };
  const wann = server && server.geaendert_at ? new Date(server.geaendert_at) : null;
  return (
    <div>
      <div style={{ fontSize: 16, marginBottom: 10 }}>{uebersetze("konflikt.frage")}</div>
      {!abweichend.length && felder.length > 0 && (
        <div style={{ fontSize: 13, color: "var(--text3)", marginBottom: 8 }}>{uebersetze("konflikt.gleich")}</div>
      )}
      {felder.length > 0 && (
        <div style={{ maxHeight: "40vh", overflowY: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", tableLayout: "fixed" }}>
          <thead><tr>
            <th style={{ ...z, borderTop: "none", textAlign: "left", width: "30%", color: "var(--text3)", fontWeight: 600 }}></th>
            <th style={{ ...z, borderTop: "none", textAlign: "left", color: "var(--accent)", fontWeight: 700 }}>{uebersetze("konflikt.spalteMeine")}</th>
            <th style={{ ...z, borderTop: "none", textAlign: "left", color: "var(--text2)", fontWeight: 700 }}>{uebersetze("konflikt.spalteServer")}</th>
          </tr></thead>
          <tbody>
            {felder.map((k) => {
              const anders = andersAls(k);
              return (
                <tr key={k}>
                  <td style={{ ...z, color: "var(--text3)" }}>{k}</td>
                  <td style={{ ...z, fontWeight: anders ? 700 : 400, opacity: anders ? 1 : 0.6 }}>{_konfliktWert(lokal[k])}</td>
                  <td style={{ ...z, color: "var(--text2)", fontWeight: anders ? 700 : 400, opacity: anders ? 1 : 0.6 }}>{server ? _konfliktWert(server[k]) : "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        </div>
      )}
      {wann && (
        <div style={{ fontSize: 12, color: "var(--text3)", marginTop: 8 }}>
          {uebersetze("konflikt.standVom", { zeit: wann.toLocaleString() })}
        </div>
      )}
    </div>
  );
}

// die verworfene Eingabe weiter auf dem Bildschirm.
async function konfliktKlaeren(res, input, init, url) {
  let stand = {};
  try { const d = await res.clone().json(); stand = (d && d.detail) || d || {}; } catch { /* dann eben ohne Details */ }
  if (stand.fehler !== "konflikt") return res;
  const { askChoice } = await import("./core/dialog.jsx");
  let lokal = {};
  try { lokal = init && typeof init.body === "string" ? JSON.parse(init.body) : (init && init.body) || {}; } catch { /* egal */ }
  const wahl = await askChoice(
    <KonfliktVergleich lokal={lokal} server={{ ...(stand.daten || {}), geaendert_at: stand.geaendert_at }} />,
    [{ key: "meine", label: uebersetze("konflikt.meine") },
     { key: "server", label: uebersetze("konflikt.server") }],
  );
  if (wahl !== "meine") {
    window.dispatchEvent(new CustomEvent("nuvora:konflikt-verworfen"));
    return res;
  }
  const h = new Headers((init && init.headers) || {});
  h.set(VERSION_KOPF, "*");
  return _origFetch.call(window, input, { ...(init || {}), headers: h });
}

// Dieselbe Frage fuer die Warteschlange — dort aber nur, wenn der Serverstand
// wirklich NEUER ist als die eigene Offline-Aenderung (siehe outbox.js).
setKonfliktFrage(async (eintrag, stand) => {
  const { askChoice } = await import("./core/dialog.jsx");
  const wahl = await askChoice(
    <KonfliktVergleich lokal={eintrag && eintrag.body} server={{ ...(stand.daten || {}), geaendert_at: stand.geaendert_at }} />,
    [{ key: "server", label: uebersetze("konflikt.neuer") },
     { key: "meine", label: uebersetze("konflikt.meine"), danger: true }],
  );
  return wahl === "meine";
});

// Auto-Sync der Outbox: bei echtem Reconnect (window online), beim Start (Reste
// aus der letzten Sitzung) und beim Übergang offline→online, der über die
// API-Aufrufe erkannt wird. flush nutzt den Original-fetch (keine Endlosschleife).
let _wasOffline = false;
const _flush = () => flushOutbox(_origFetch);
window.addEventListener("online", _flush);
window.addEventListener("cardvote:offline", () => { _wasOffline = true; });
window.addEventListener("cardvote:online", () => { if (_wasOffline) { _wasOffline = false; _flush(); } });
setTimeout(_flush, 2000);
import { createBrowserRouter, RouterProvider, Routes, Route, NavLink, Link, Navigate, useLocation, useNavigate, useNavigationType } from "react-router-dom";
// Statisch bleibt nur, was fuer das erste Bild gebraucht wird: Rahmen, Landing,
// Login und die Startseite. Alles andere wuerde beim Start einen Ladezustand
// aufblitzen lassen, ohne dass jemand die Seite ueberhaupt sehen will.
import Login from "./pages/Login.jsx";
import Landing from "./pages/Landing.jsx";
import NuvoraHome from "./pages/NuvoraHome.jsx";
import GuidedTour, { tourFor, tourFuerOrt } from "./components/GuidedTour.jsx";
import { uebernehmen as ansichtenUebernehmen, vergessen as ansichtenVergessen } from "./core/ansichten.js";
import Suche from "./components/Suche.jsx";
import { useModules, useZielFilter } from "./core/modules.js";
import { istBetreiber } from "./core/admin.js";
import { DialogHost } from "./core/dialog.jsx";
import { UndoHost } from "./core/undo.jsx";
import { OutboxHost } from "./core/OutboxHost.jsx";
import Fehlermelder from "./components/Fehlermelder.jsx";
import InstallHinweis from "./components/InstallHinweis.jsx";
import { sparsamAn, setzeSparsam } from "./core/sparsam.js";
import { BEAMER_MODULE, beamerFreigeben, useBeamer } from "./core/beamer.js";
import AppUpdate from "./components/AppUpdate.jsx";
import Seitenleiste, { Bereiche } from "./components/Seitenleiste.jsx";
import WasIstNeu from "./components/WasIstNeu.jsx";
import { notiereAufruf, notiereSeite, protokollStarten } from "./core/protokoll.js";
import { debugEinrichten } from "./core/debug.js";
import { btnPrimary, btnSecondary, btnSmall, Skeleton, pageApp, pageForm, pageTitle, pageIntro,
  COLORS as C, Icon, ICONS, iconBtn, cardStyle, chipStyle, menuRow, popoverPanel, SHADOW, CONTROL_R } from "./components/Icons.jsx";

// Den Datensparen-Schalter beim Start in den Worker-Cache schreiben: der
// Service-Worker liest ihn beim Installieren von dort (core/sparsam.js), und
// nach einem Wechsel der Cache-Fassung waere er sonst verloren. Steht hier und
// nicht weiter oben: ein Aufruf VOR seinem Import laeuft nur durch das Hoisten
// der Module und liest sich wie ein Fehler (CodeQL js/use-before-declaration).
setzeSparsam(sparsamAn());

// Alle uebrigen Seiten kommen erst beim Aufruf ueber die Leitung. Vorher lag
// jedes Modul im selben Bundle: wer nur den Kalender oeffnet, lud auch Scanner,
// Karten und Code-Detektiv (samt @dnd-kit und lzma) mit.
const Dashboard = React.lazy(() => import("./pages/Dashboard.jsx"));
const Session = React.lazy(() => import("./pages/Session.jsx"));
const Scanner = React.lazy(() => import("./pages/Scanner.jsx"));
const Classes = React.lazy(() => import("./pages/Classes.jsx"));
const Kurse = React.lazy(() => import("./pages/Kurse.jsx"));
const Tests = React.lazy(() => import("./pages/Tests.jsx"));
const Evaluation = React.lazy(() => import("./pages/Evaluation.jsx"));
const ClassEvaluation = React.lazy(() => import("./pages/ClassEvaluation.jsx"));
const StudentEvaluation = React.lazy(() => import("./pages/StudentEvaluation.jsx"));
const Profile = React.lazy(() => import("./pages/Profile.jsx"));
const Legal = React.lazy(() => import("./pages/Legal.jsx"));
const Marketplace = React.lazy(() => import("./pages/Marketplace.jsx"));
const ResetPassword = React.lazy(() => import("./pages/ResetPassword.jsx"));
const VerifyEmail = React.lazy(() => import("./pages/VerifyEmail.jsx"));
const ConfirmEmailChange = React.lazy(() => import("./pages/ConfirmEmailChange.jsx"));
const Contact = React.lazy(() => import("./pages/Contact.jsx"));
const Help = React.lazy(() => import("./pages/Help.jsx"));
const Modules = React.lazy(() => import("./pages/Modules.jsx"));
const Topics = React.lazy(() => import("./pages/Topics.jsx"));
const Papierkorb = React.lazy(() => import("./pages/Papierkorb.jsx"));
const Wiederherstellung = React.lazy(() => import("./pages/Wiederherstellung.jsx"));
// Sicherungen: Serververwaltung, KEIN Modul — deshalb kein REGISTRY-Eintrag
// und kein ModuleGate, sondern nur fuer die Administration (Nutzer-ID 1),
// genau wie der Administrationsteil in /profile.
const Backup = React.lazy(() => import("./pages/Backup.jsx"));
const ThemaAnsicht = React.lazy(() => import("./pages/ThemaAnsicht.jsx"));
const LernpfadModule = React.lazy(() => import("./pages/LernpfadModule.jsx"));
const CodeDetektiv = React.lazy(() => import("./codedetektiv/CodeDetektiv.jsx"));
const PublicCd = React.lazy(() => import("./codedetektiv/PublicCd.jsx"));
const Cards = React.lazy(() => import("./pages/Cards.jsx"));
const Tutorial = React.lazy(() => import("./pages/Tutorial.jsx"));
const Auswertung = React.lazy(() => import("./pages/Auswertung.jsx"));
const Lernen = React.lazy(() => import("./pages/Lernen.jsx"));
const Karten = React.lazy(() => import("./pages/Karten.jsx"));
const Kalender = React.lazy(() => import("./pages/Kalender.jsx"));
const Unterrichtsplanung = React.lazy(() => import("./pages/Unterrichtsplanung.jsx"));
const Zufall = React.lazy(() => import("./pages/Zufall.jsx"));
const Orga = React.lazy(() => import("./pages/Orga.jsx"));
// Benannter Export — lazy will ein default, deshalb hier umgehaengt.
const KlassenarbeitVergleich = React.lazy(() => import("./pages/Klassenarbeit.jsx").then((m) => ({ default: m.KlassenarbeitVergleich })));
const Notizbrett = React.lazy(() => import("./pages/Notizbrett.jsx"));
const Mathefussball = React.lazy(() => import("./pages/Mathefussball.jsx"));
const Koerper = React.lazy(() => import("./pages/Koerper.jsx"));
const Zahlenstrahl = React.lazy(() => import("./pages/Zahlenstrahl.jsx"));
const Tafel = React.lazy(() => import("./pages/Tafel.jsx"));
const Pap = React.lazy(() => import("./pages/Pap.jsx"));
const Personen = React.lazy(() => import("./pages/Personen.jsx"));
const PapFrei = React.lazy(() => import("./pages/PapFrei.jsx"));
const Waage = React.lazy(() => import("./pages/Waage.jsx"));
const Reihen = React.lazy(() => import("./pages/Reihen.jsx"));
const Foerderplan = React.lazy(() => import("./pages/Foerderplan.jsx"));
const Nta = React.lazy(() => import("./pages/Nta.jsx"));
const Abb = React.lazy(() => import("./pages/Abb.jsx"));
const GutachtenSeite = React.lazy(() => import("./pages/Gutachten.jsx"));
const WaageFrei = React.lazy(() => import("./pages/WaageFrei.jsx"));
const RennenFrei = React.lazy(() => import("./pages/RennenFrei.jsx"));
const Rennen = React.lazy(() => import("./pages/Rennen.jsx"));
const NichtGefunden = React.lazy(() => import("./pages/NichtGefunden.jsx"));

// Ladezustand fuer nachgeladene Seiten: dieselben pulsierenden Balken wie beim
// Datenladen — eine Textzeile „laedt…" wuerde die Seite kurz zusammenfallen lassen.
const PageFallback = () => <Skeleton rows={4} height={56} />;

// Seiten werden erst beim Aufruf nachgeladen. Faellt so ein Nachladen aus —
// neue Version ist ausgerollt und die alte Datei gibt es nicht mehr, oder das
// Schul-WLAN hakt kurz —, warf React bisher den ganzen Baum weg: weisse Seite,
// keine Navigation, nichts anklickbar. Die Lehrkraft haette raten muessen, dass
// ein Neuladen hilft.
// Deshalb: einmal automatisch neu laden (danach liegt die neue Datei vor), und
// falls das auch nicht hilft, wenigstens eine Erklaerung mit Knopf zeigen.
class LadeFehler extends React.Component {
  constructor(props) { super(props); this.state = { fehler: null }; }
  static getDerivedStateFromError(fehler) { return { fehler }; }
  componentDidCatch(fehler) {
    // Nur ein fehlgeschlagenes Nachladen rechtfertigt einen Reload — ein echter
    // Fehler in der Seite wuerde sonst in einer Schleife enden.
    const nachladefehler = /dynamically imported module|Importing a module script failed|Failed to fetch/i.test(fehler?.message || "");
    let schonProbiert = true;
    try { schonProbiert = sessionStorage.getItem("nuvora_chunk_reload") === "1"; } catch { /* egal */ }
    if (nachladefehler && !schonProbiert) {
      try { sessionStorage.setItem("nuvora_chunk_reload", "1"); } catch { /* egal */ }
      window.location.reload();
    }
  }
  componentDidUpdate(prev) {
    // Andere Seite aufgerufen: nochmal versuchen, statt den Fehler kleben zu lassen.
    if (prev.pfad !== this.props.pfad && this.state.fehler) this.setState({ fehler: null });
  }
  render() {
    if (!this.state.fehler) return this.props.children;
    return (
      <div style={{ padding: "48px 16px", textAlign: "center" }}>
        <p style={{ fontSize: 14, color: "var(--text2)", marginBottom: 16, lineHeight: 1.6 }}>
          {uebersetze("ladefehler.text")}
        </p>
        <button onClick={() => { try { sessionStorage.removeItem("nuvora_chunk_reload"); } catch { /* egal */ } window.location.reload(); }} style={btnPrimary}>{uebersetze("ladefehler.reload")}</button>
      </div>
    );
  }
}
// Navigation ist modulbezogen: die Shell zeigt die Punkte des Moduls, in dem
// man gerade ist. Ausserhalb eines Moduls navigiert Nuvora selbst.
const CV = "/cardvote";

// Bereich fuer die kontextsensitive Hilfe aus dem aktuellen Pfad.
function helpArea(pathname) {
  if (pathname.startsWith("/cardvote")) return "cardvote";
  if (pathname.startsWith("/lernpfad")) return "lernpfad";
  if (pathname.startsWith("/auswertung")) return "auswertung";
  if (pathname.startsWith("/unterrichtsplanung")) return "unterrichtsplanung";
  if (pathname.startsWith("/karten")) return "karten";
  if (pathname.startsWith("/kalender")) return "kalender";
  if (pathname.startsWith("/code-detektiv")) return "code-detektiv";
  if (pathname.startsWith("/orga")) return "orga";
  if (pathname.startsWith("/zufall")) return "zufall";
  if (pathname.startsWith("/notizbrett")) return "notizbrett";
  if (pathname.startsWith("/tafel")) return "tafel";
  // Nicht startsWith("/pap") — das faengt auch /papierkorb, und der gehoert dem Kern.
  if (pathname === "/pap" || pathname.startsWith("/pap/")) return "pap";
  if (pathname.startsWith("/mathespiele")) return "mathespiele";
  if (pathname.startsWith("/koerper")) return "koerper";
  if (pathname.startsWith("/zahlenstrahl")) return "zahlenstrahl";
  // Nicht startsWith("/waage") — das faengt auch /waage-frei (oeffentlich).
  if (pathname === "/waage" || pathname.startsWith("/waage/")) return "waage";
  // Nicht startsWith("/rennen") — das faengt auch /rennen-frei (oeffentlich).
  if (pathname === "/rennen" || pathname.startsWith("/rennen/")) return "rennen";
  if (pathname.startsWith("/reihen")) return "reihen";
  if (pathname.startsWith("/foerderplan")) return "foerderplan";
  if (pathname === "/nta" || pathname.startsWith("/nta/")) return "nta";
  if (pathname === "/abb" || pathname.startsWith("/abb/")) return "abb";
  if (pathname === "/gutachten" || pathname.startsWith("/gutachten/")) return "gutachten";
  return "core";
}
const LP = "/lernpfad";
const AUSW = "/auswertung";
const CD = "/code-detektiv";
const KA = "/karten";
const KAL = "/kalender";
const UPLAN = "/unterrichtsplanung";
const ZUF = "/zufall";
const ORG = "/orga";
const NOTIZBRETT = "/notizbrett";
const PAP = "/pap";
const MATHEF = "/mathespiele";
const KOERPER = "/koerper";
const ZAHLENSTRAHL = "/zahlenstrahl";
const WAAGE = "/waage";
const REIHEN = "/reihen";
const FOERDERPLAN = "/foerderplan";
const NTA = "/nta";
const ABB = "/abb";
const GUTACHTEN = "/gutachten";
const RENNEN = "/rennen";
const TAFEL = "/tafel";

// Menue passend zum Bereich. Man soll im Modul-Menue bleiben, auch auf
// modulneutralen Seiten (Hilfe, Impressum), solange man aus einem Modul kam —
// dafuer traegt der Hilfe-Link ?area, sonst greift der Pfad.
// Module, deren Seite keine eigene Ueberschrift hat, bekommen sie hier — EINE Stelle, damit jede Seite
// gleich beginnt (wie Kurse und Profil). Tafel fehlt: sie braucht die volle Hoehe. Schluessel = erster Pfadteil.
const TITEL_PFADE = {
  auswertung: "auswertung", karten: "karten", kalender: "kalender", zufall: "zufall", orga: "orga",
  lernpfad: "lernpfad", pap: "pap", koerper: "koerper", zahlenstrahl: "zahlenstrahl", waage: "waage",
  reihen: "reihen", foerderplan: "foerderplan", nta: "nta", rennen: "rennen", mathespiele: "mathespiele",
};
function SeitenTitel() {
  const { t } = useLanguage();
  const { pathname } = useLocation();
  const { modules } = useModules();
  const key = TITEL_PFADE[pathname.split("/")[1]];
  const modul = key && modules.find((m) => m.key === key);
  if (!modul) return null;
  const name = t(`mod.${key}.name`);
  return <div style={pageApp}><h1 style={{ ...pageTitle, marginBottom: 16 }}>{name === `mod.${key}.name` ? modul.name : name}</h1></div>;
}

const getModuleNavItems = (t, location, user) => {
  const { pathname, search } = location;
  const params = new URLSearchParams(search);
  const area = pathname.startsWith(CV) ? "cardvote"
    : pathname.startsWith(LP) ? "lernpfad"
    : pathname.startsWith(AUSW) ? "auswertung"
    : pathname.startsWith(CD) ? "code-detektiv"
    : pathname.startsWith(KAL) ? "kalender"
    : pathname.startsWith(UPLAN) ? "unterrichtsplanung"
    : pathname.startsWith(ZUF) ? "zufall"
    : pathname.startsWith(ORG) ? "orga"
    : pathname.startsWith(NOTIZBRETT) ? "notizbrett"
    : pathname.startsWith(MATHEF) ? "mathespiele"
    : pathname.startsWith(KOERPER) ? "koerper"
    : pathname.startsWith(ZAHLENSTRAHL) ? "zahlenstrahl"
    : (pathname === WAAGE || pathname.startsWith(`${WAAGE}/`)) ? "waage"
    : (pathname === RENNEN || pathname.startsWith(`${RENNEN}/`)) ? "rennen"
    : pathname.startsWith(REIHEN) ? "reihen"
    : pathname.startsWith(FOERDERPLAN) ? "foerderplan"
    : (pathname === NTA || pathname.startsWith(`${NTA}/`)) ? "nta"
    : (pathname === ABB || pathname.startsWith(`${ABB}/`)) ? "abb"
    : (pathname === GUTACHTEN || pathname.startsWith(`${GUTACHTEN}/`)) ? "gutachten"
    : pathname.startsWith(TAFEL) ? "tafel"
    // Nicht startsWith("/pap") — das faengt auch /papierkorb (Kern).
    : (pathname === PAP || pathname.startsWith(`${PAP}?`) || pathname.startsWith(`${PAP}/`)) ? "pap"
    : pathname.startsWith(KA) ? "karten"
    // Bereich aus der Query (Hilfe, Marktplatz). Der Einstiege-Marktplatz nutzt
    // weiterhin area=methoden — auf die Navbar von „Unterrichtsplanung" mappen.
    : (params.get("area") === "methoden" ? "unterrichtsplanung" : params.get("area"));

  if (area === "cardvote") {
    return [
      { to: `${CV}/questions`, label: t("nav.questions") },
      { to: `${CV}/session`, label: t("nav.session") },
      { to: `${CV}/tests`, label: t("nav.tests") },
      { to: `${CV}/cards`, label: t("nav.cards") },
      { to: `${CV}/marketplace`, label: t("nav.marketplace") },
    ];
  }
  if (area === "lernpfad") {
    // Tabs der eingebetteten App: steuern das iframe per ?tab. Aktiv = tab-Query.
    const cur = params.get("tab") || "aufgaben";
    return [
      { to: `${LP}?tab=aufgaben`, label: t("nav.exercises"), active: cur === "aufgaben" },
      { to: `${LP}?tab=generator`, label: "Lernleiter generieren", active: cur === "generator" },
      { to: `${LP}?tab=lernpfade`, label: "Lernpfade", active: cur === "lernpfade" },
    ];
  }
  if (area === "auswertung") {
    const cur = params.get("tab");
    const verg = pathname.startsWith(`${AUSW}/vergleich`);
    // Der Vergleich stand frueher nur neben den Klassenarbeiten. Das war eine
    // Falle: wer ihn sucht, steht meist im Notenbuch, sieht ihn dort nicht und
    // haelt ihn fuer verschwunden. Jetzt immer — ein Reiter mehr ist billiger
    // als ein Weg, den man nur mit Vorwissen findet.
    return [
      { to: `${AUSW}?tab=noten`, label: t("auswertung.tabGrades"), active: !verg && cur !== "klassenarbeit", modul: "auswertung", option: "noten" },
      { to: `${AUSW}?tab=klassenarbeit`, label: t("auswertung.tabWorks"), active: !verg && cur === "klassenarbeit", modul: "auswertung", option: "klassenarbeit" },
      { to: `${AUSW}/vergleich`, label: t("klassenarbeit.navCompare"), active: verg, modul: "auswertung", option: "klassenarbeit" },
    ];
  }
  if (area === "kalender") {
    const cur = params.get("view");
    return [
      { to: KAL, label: t("kalender.title"), active: !["timetable", "breaks", "klassenarbeit", "zeitleiste"].includes(cur) },
      { to: `${KAL}?view=timetable`, label: t("kalender.timetable"), active: cur === "timetable", modul: "kalender", option: "stundenplan" },
      { to: `${KAL}?view=zeitleiste`, label: t("zeitleiste.tab"), active: cur === "zeitleiste", modul: "kalender", option: "zeitleiste" },
      { to: `${KAL}?view=breaks`, label: t("kalender.breaksTab"), active: cur === "breaks", modul: "kalender", option: "freieTage" },
      { to: `${KAL}?view=klassenarbeit`, label: t("kalender.examsTab"), active: cur === "klassenarbeit" },
    ];
  }
  if (area === "unterrichtsplanung") {
    const markt = pathname.startsWith("/marktplatz");
    return [
      { to: UPLAN, label: t("unterrichtsplanung.tabEinstiege"), active: !markt },
      { to: "/marktplatz?area=methoden&kind=method", label: t("nav.marketplace"), active: markt },
    ];
  }
  if (area === "zufall") {
    const cur = params.get("tab");
    return [
      { to: ZUF, label: t("zufall.navDraw"), active: cur !== "gruppen" },
      { to: `${ZUF}?tab=gruppen`, label: t("zufall.navGroups"), active: cur === "gruppen" },
    ];
  }
  if (area === "notizbrett") {
    const cur = params.get("tab");
    return [
      { to: `${NOTIZBRETT}?tab=notizen`, label: t("notizbrett.tabNotes"), active: cur !== "aufgaben", modul: "notizbrett", option: "notizen" },
      { to: `${NOTIZBRETT}?tab=aufgaben`, label: t("notizbrett.tabTodos"), active: cur === "aufgaben", modul: "notizbrett", option: "aufgaben" },
    ];
  }
  if (area === "mathespiele") return [{ to: MATHEF, label: t("mathefussball.title") }];
  if (area === "koerper") return [{ to: KOERPER, label: t("koerper.title") }];
  if (area === "zahlenstrahl") return [{ to: ZAHLENSTRAHL, label: t("zahlenstrahl.title") }];
  if (area === "rennen") return [{ to: RENNEN, label: t("rennen.titel") }];
  if (area === "waage") {
    const cur = params.get("tab");
    return [
      { to: WAAGE, label: t("waage.tabUeben"), active: cur !== "aufgaben" },
      { to: `${WAAGE}?tab=aufgaben`, label: t("waage.tabAufgaben"), active: cur === "aufgaben" },
    ];
  }
  if (area === "reihen") return [{ to: REIHEN, label: t("reihen.title") }];
  if (area === "foerderplan") {
    const cur = params.get("tab");
    return [
      { to: FOERDERPLAN, label: t("foerder.title"), active: cur !== "diagnose" && cur !== "massnahmen" },
      { to: `${FOERDERPLAN}?tab=massnahmen`, label: t("foerder.tabMassnahmen"), active: cur === "massnahmen" },
      { to: `${FOERDERPLAN}?tab=diagnose`, label: t("foerder.tabDiagnose"), active: cur === "diagnose" },
    ];
  }
  if (area === "nta") return [{ to: NTA, label: t("nta.title") }];
  if (area === "abb") return [{ to: ABB, label: t("abb.title") }];
  if (area === "gutachten") return [{ to: GUTACHTEN, label: t("gutachten.title") }];
  if (area === "tafel") return [{ to: TAFEL, label: t("tafel.title") }];
  if (area === "pap") {
    const cur = params.get("tab");
    return [
      { to: PAP, label: t("pap.tabZeichnen"), active: cur !== "aufgaben" },
      { to: `${PAP}?tab=aufgaben`, label: t("pap.tabAufgaben"), active: cur === "aufgaben" },
    ];
  }
  if (area === "orga") {
    const tab = params.get("tab");
    // Welche Reiter es gibt, entscheidet jetzt das Modul-Zahnrad (REGISTRY-
    // Optionen), nicht mehr eine eigene Liste im localStorage und ein eigener
    // Reiter „Optionen". Der war doppelt gemoppelt — jedes andere Modul regelt
    // dasselbe im ViewMenu — und stand als vermeintlicher INHALT des Moduls in
    // der Suche und auf der Startseiten-Kachel.
    return [
      { to: `${ORG}?tab=checklisten`, label: t("orga.tabChecklists"), active: !["anwesenheit", "ausleihe", "sitzplan", "optionen"].includes(tab) },
      { to: `${ORG}?tab=anwesenheit`, label: t("anwesenheit.title"), active: tab === "anwesenheit", modul: "orga", option: "anwesenheit" },
      { to: `${ORG}?tab=ausleihe`, label: t("ausleihe.title"), active: tab === "ausleihe", modul: "orga", option: "ausleihe" },
      { to: `${ORG}?tab=sitzplan`, label: t("sitzplan.title"), active: tab === "sitzplan", modul: "orga", option: "sitzplan" },
    ];
  }
  if (area === "code-detektiv") {
    // Nativ eingebunden: die Nuvora-Navbar steuert die Bereiche der App direkt.
    // Beim Öffnen (Index) startet die App im Erstellen-Bereich — den heben wir
    // dann auch in der Navbar hervor.
    const p = pathname.replace(/\/$/, "");
    const create = p === CD || p.startsWith(`${CD}/admin`);
    return [
      { to: `${CD}/admin`, label: t("cd.create"), active: create },
      { to: `${CD}/home?join=1`, label: t("cd.join"), active: p.startsWith(`${CD}/home`) },
      { to: `${CD}/solo`, label: t("cd.solo"), active: p.startsWith(`${CD}/solo`) },
    ];
  }
  if (area === "karten") {
    // Tabs der Kartenseite laufen ueber die Nuvora-Navbar (?tab). Auf dem
    // Marktplatz darf KEIN Karten-Tab aktiv sein — sonst leuchtet „Karten".
    const markt = pathname.startsWith("/marktplatz");
    const cur = markt ? null : params.get("tab") || "cards";
    return [
      { to: `${KA}?tab=cards`, label: t("karten.tabCards"), active: cur === "cards" },
      { to: `${KA}?tab=progress`, label: t("karten.tabProgress"), active: cur === "progress", modul: "karten", option: "fortschritt" },
      { to: `${KA}?tab=qr`, label: t("karten.tabQr"), active: cur === "qr" },
      { to: "/marktplatz?area=karten&kind=karten_deck", label: t("nav.marketplace"), active: markt },
    ];
  }
  // Kern: der Nuvora-Schriftzug links fuehrt zur Startseite.
  return [
    // „Klassen" ist aus der Navigation raus (Umbau vom 06.09.2026): Kinder
    // werden im KURS gepflegt, und wer ein einzelnes Kind sucht, geht ueber
    // „Personen". Die Seite selbst bleibt erreichbar — sie ist noch der Ort
    // fuer Bestandsklassen, und alte Lesezeichen sollen nicht ins Leere gehen.
    { to: "/kurse", label: t("kurse.title") },
    { to: "/personen", label: t("personen.titel") },
    { to: "/topics", label: t("nav.topics") },
    { to: "/modules", label: t("nav.modules") },
    // Der Papierkorb ist gemeinsam (Kern) — kein Modul hat einen eigenen.
    // Sicherungen enthalten die Daten ALLER Konten (inkl. DSGVO Art. 9) —
    // nur die Administration sieht den Punkt ueberhaupt. Die Schranke sitzt
    // trotzdem im Server (_require_admin), nicht hier.
  ];
};

// Ein Modul ist nur erreichbar, wenn es aktiviert ist — sonst waere das
// Register reine Anzeige. Wer eine Modul-Adresse aufruft ohne es aktiviert zu
// haben, landet bei der Modulauswahl statt auf einer kaputten Seite.
function ModuleGate({ moduleKey, children }) {
  const { modules, loading, bekannt } = useModules();
  const beamer = useBeamer();
  // Beim ersten Besuch (noch kein Modul-Cache) und auf langsamer Verbindung
  // stand hier ein leerer Bereich unter der Navigation. Dieselben Ladebalken wie
  // beim Nachladen der Seite: die Lehrkraft sieht, dass etwas kommt.
  if (loading) return <PageFallback />;
  // Konnte die Modulliste gar nicht geladen werden, ist "nicht aktiviert" eine
  // Vermutung — und die falsche. Frueher warf ein kurzer 429 oder eine Sekunde
  // ohne Netz die Lehrkraft aus ihrer Modulseite auf /modules, als haette sie
  // das Modul nie eingeschaltet. Lieber ehrlich sagen, dass es klemmt.
  if (!bekannt) return <ModulstandUnklar />;
  const mod = modules.find((m) => m.key === moduleKey);
  if (!mod?.active) return <Navigate to="/modules" replace />;
  // Beamer-Modus: Kalender und Noten zeigen sich nicht, solange andere
  // mitsehen. Ein Klick holt sie bis zum Neuladen zurück.
  if (beamer.aktiv && BEAMER_MODULE.includes(moduleKey)) {
    return (
      <div style={{ ...pageForm, textAlign: "center", padding: "40px 0" }}>
        <h1 style={{ ...pageTitle, marginBottom: 10 }}>{uebersetze("beamer.title")}</h1>
        <p style={{ ...pageIntro, marginBottom: 18 }}>{uebersetze("beamer.text")}</p>
        <button onClick={beamerFreigeben} style={btnPrimary}>{uebersetze("beamer.zeigen")}</button>
      </div>
    );
  }
  return children;
}

function ModulstandUnklar() {
  return (
    <div style={{ ...pageForm, textAlign: "center", padding: "40px 0" }}>
      <h1 style={{ ...pageTitle, marginBottom: 10 }}>{uebersetze("modulstand.title")}</h1>
      <p style={{ ...pageIntro, marginBottom: 18 }}>{uebersetze("modulstand.text")}</p>
      <button onClick={() => window.location.reload()} style={btnPrimary}>
        {uebersetze("modulstand.retry")}
      </button>
    </div>
  );
}

// Ruhige Auskunft statt leerem Bereich: wer ohne Recht auf eine Adresse der
// Administration geht, soll wissen, woran es liegt — und einen Weg zurueck haben.
function NurAdministration() {
  return (
    <div style={{ ...pageForm, textAlign: "center", padding: "40px 0" }}>
      <h1 style={{ ...pageTitle, marginBottom: 10 }}>{uebersetze("nuradmin.title")}</h1>
      <p style={{ ...pageIntro, marginBottom: 18 }}>{uebersetze("nuradmin.text")}</p>
      {/* Als Link abgeleitet, nicht neu gebaut: `btnPrimary` ist fuer <button>
          gedacht, ein <a> braucht zusaetzlich inline-block. */}
      <Link to="/" style={{ ...btnPrimary, display: "inline-block", textDecoration: "none" }}>{uebersetze("nuradmin.home")}</Link>
    </div>
  );
}

function ConnectionMonitor() {
  // Startwert aus dem Browser: nach einem Neuladen OHNE Netz gibt es kein
  // "offline"-Ereignis mehr (das feuert nur beim Wechsel), und die erste Probe
  // braucht ihre Zeit. Bis dahin stand der Balken auf "alles gut".
  const [online, setOnline] = useState(navigator.onLine !== false);
  const [reason, setReason] = useState("server"); // "server" | "db"

  const check = async (aliveRef) => {
    const ctrl = new AbortController();
    const to = setTimeout(() => ctrl.abort(), 4000); // toter Host darf nicht in den langen TCP-Timeout laufen
    try {
      const r = await _origFetch("/api/health", { cache: "no-store", signal: ctrl.signal });
      if (aliveRef && !aliveRef.alive) return;
      // 429 = Server ist da, nur rate-limited — NICHT offline melden (sonst
      // pollt der Monitor schneller und heizt den Sturm weiter an).
      if (r.ok || r.status === 429) { setOnline(true); return; }
      // Server antwortet, aber nicht ok → z.B. Datenbank down (503 db_down)
      let body = {};
      try { body = await r.json(); } catch {}
      setReason(body.status === "db_down" ? "db" : "server");
      setOnline(false);
    } catch {
      if (aliveRef && !aliveRef.alive) return;
      setReason("server");
      setOnline(false);
    } finally {
      clearTimeout(to);
    }
  };

  useEffect(() => {
    const ref = { alive: true };
    check(ref);
    // 30 s statt 5 s, und im verborgenen Tab gar nicht.
    //
    // Solange alles laeuft, sagt diese Abfrage jedes Mal dasselbe — sie ist nur
    // dafuer da, einen Ausfall zu bemerken. Bei 5 s waren das rund 17.000
    // Anfragen je offenem Tab und Tag; ein Kollegium mit einem Dutzend offenen
    // Tabs erzeugte damit dauerhaft Grundlast auf Server und Netz, rund um die
    // Uhr, auch nachts im vergessenen Browserfenster. Einen echten Ausfall
    // meldet ohnehin der erste fehlgeschlagene API-Aufruf sofort (Interceptor
    // oben) — und sobald wir offline sind, prueft der zweite Effekt unten weiter
    // alle 4 s, damit die Rueckkehr schnell auffaellt.
    const iv = setInterval(() => { if (!document.hidden) check(ref); }, 30000);
    // Beim Zurueckkehren in den Tab einmal sofort nachsehen, statt bis zum
    // naechsten Takt einen veralteten Zustand zu zeigen.
    const onVis = () => { if (!document.hidden) check(ref); };
    document.addEventListener("visibilitychange", onVis);
    const goOff = () => { setReason("server"); setOnline(false); };
    const goOn = () => setOnline(true);
    const onBrowserOffline = () => { setReason("server"); setOnline(false); };
    const onBrowserOnline = () => check(ref);
    window.addEventListener("cardvote:offline", goOff);
    window.addEventListener("cardvote:online", goOn);
    window.addEventListener("offline", onBrowserOffline);
    window.addEventListener("online", onBrowserOnline);
    return () => {
      ref.alive = false;
      clearInterval(iv);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("cardvote:offline", goOff);
      window.removeEventListener("cardvote:online", goOn);
      window.removeEventListener("offline", onBrowserOffline);
      window.removeEventListener("online", onBrowserOnline);
    };
  }, []);

  // Im Offline-Zustand schneller nachprüfen (bestätigt DB-/Server-Status live)
  useEffect(() => {
    if (online) return;
    const ref = { alive: true };
    const fast = setInterval(() => check(ref), 4000);
    return () => { ref.alive = false; clearInterval(fast); };
  }, [online]);

  // Kein Auto-Reload mehr bei Reconnect: offline getippte Änderungen werden von
  // der Outbox gepuffert und beim Wiederverbinden nachgespielt (siehe _flush /
  // cardvote:online). Ein ganzseitiger Reload riss laufende Eingaben unnötig raus.
  // Der Offline-Banner unten bleibt als Info; er verschwindet, sobald wieder online.

  // Nav-Header per CSS-Variable unter den Offline-Balken schieben (statt zu überdecken)
  useEffect(() => {
    const root = document.documentElement;
    if (!online) {
      root.style.setProperty("--offline-banner-h", "calc(34px + env(safe-area-inset-top, 0px))");
      // Solange der Balken steht, ist ER das oberste Element — die
      // Navigationsleiste darunter darf die Aussparung nicht ein zweites Mal
      // aufschlagen, sonst klafft in der installierten App eine Luecke.
      root.style.setProperty("--safe-top", "0px");
    } else {
      root.style.removeProperty("--offline-banner-h");
      root.style.removeProperty("--safe-top");
    }
    return () => { root.style.removeProperty("--offline-banner-h"); root.style.removeProperty("--safe-top"); };
  }, [online]);

  if (online) return null;

  const text = uebersetze(reason === "db" ? "offline.db" : "offline.weg");

  return (
    <div style={{
      position: "fixed", top: 0, left: 0, right: 0, zIndex: 200, minHeight: 34,
      background: C.danger, color: C.aufAkzent,
      display: "flex", alignItems: "center", justifyContent: "center", gap: 8,
      padding: "6px 14px", paddingTop: "calc(6px + env(safe-area-inset-top, 0px))",
      fontSize: 13, fontWeight: 600, textAlign: "center",
      boxShadow: SHADOW.schwebend,
    }}>
      <style>{`@keyframes cmspin{to{transform:rotate(360deg)}}`}</style>
      <Icon d={ICONS.spinner} size={15} color={C.aufAkzent} style={{ animation: "cmspin 0.9s linear infinite", flexShrink: 0 }} />
      <span>{text}</span>
    </div>
  );
}

function DarkModeToggle() {
  const [dark, setDark] = useState(() => document.documentElement.classList.contains("dark"));
  const toggle = () => {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    schreib("darkMode", String(next));
  };
  return (
    <button onClick={toggle} className="icon-btn" style={{ ...iconBtn, flexShrink: 0, color: "var(--text2)" }}
      title={dark ? "Light Mode" : "Dark Mode"}>
      {dark ? (
        <Icon d={ICONS.sun} size={20} color="currentColor" />
      ) : (
        <Icon d={ICONS.moon} size={20} color="currentColor" />
      )}
    </button>
  );
}

function Nav({ user, onLogout }) {
  // Der angemeldete Nutzer kommt als Eigenschaft herein, das Aktualisieren
  // ueber den Kontext (dieselbe Quelle wie in Wurzel) — die Tour merkt sich am
  // Konto, dass sie gelaufen ist.
  const { setUser } = React.useContext(RahmenKontext);
  const location = useLocation();
  const nav = useNavigate();
  // Laeuft die Oberflaeche in einem Fenster OHNE Adressleiste? Desktop-Huelle
  // oder installierte PWA. Nur dort fehlt der Zurueck-Pfeil des Browsers.
  const inHuelle = typeof window !== "undefined" && (
    !!window.nuvora || !!window.nuvoraDesktop
    || (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches)
    || window.navigator.standalone === true);
  const [menuOpen, setMenuOpen] = useState(false);
  const { t } = useLanguage();
  // Re-Render, wenn ein Modul-Zahnrad die sichtbaren Reiter ändert (localStorage).
  const [, setTick] = useState(0);
  useEffect(() => {
    const h = () => setTick((x) => x + 1);
    window.addEventListener("nuvora:settings", h);
    return () => window.removeEventListener("nuvora:settings", h);
  }, []);

  // Geführte Touren: Kern-Tour (Navbar) und je-Modul-Touren. Über ein Event
  // startbar (detail.tour), das Tutorial dispatcht "kern".
  // Modul-Touren starten zusätzlich einmalig beim ersten Besuch der Modulseite.
  // Globale Suche: ⌘K / Strg+K von ueberall, und ein Event, damit die
  // Startseite ihr Suchfeld darauf zeigen lassen kann.
  const [sucheOffen, setSucheOffen] = useState(false);
  useEffect(() => {
    const taste = (e) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === "k" || e.key === "K")) { e.preventDefault(); setSucheOffen(true); }
    };
    const oeffne = () => setSucheOffen(true);
    window.addEventListener("keydown", taste);
    window.addEventListener("nuvora:suche", oeffne);
    return () => { window.removeEventListener("keydown", taste); window.removeEventListener("nuvora:suche", oeffne); };
  }, []);

  const [tourId, setTourId] = useState(null);
  // „Schon gesehen" steht am KONTO (user.tours_done). Vorher nur im
  // localStorage: mit zwei Geraeten lief jede Tour zweimal, und auf dem Handy
  // immer wieder — Safari raeumt den Speicher einer Seite nach ein paar Tagen
  // ohne Besuch. Der localStorage-Schluessel bleibt als Bestand gelesen (wer
  // die Tour schon weggeklickt hat, soll sie nicht erneut sehen) und wird
  // weiter mitgeschrieben, damit es auch offline haelt.
  const doneKey = (id) => (id === "kern" ? "nuvora_kerntour_done" : `nuvora_tour_${id}_done`);
  const tourGesehen = (id) => {
    if ((user?.tours_done || []).includes(id)) return true;
    try { return !!localStorage.getItem(doneKey(id)); } catch { return false; }
  };
  useEffect(() => {
    const h = (e) => setTourId((e.detail && e.detail.tour) || "kern");
    window.addEventListener("nuvora:start-tour", h);
    return () => window.removeEventListener("nuvora:start-tour", h);
  }, []);
  useEffect(() => {
    if (!user) return;
    // Nach Ort UND Reiter: /auswertung?tab=klassenarbeit hat eine eigene Tour.
    const id = tourFuerOrt(location.pathname, location.search);
    if (!id) return;
    if (tourGesehen(id)) return;
    // Nie ueber einen offenen Dialog („Was ist neu", ein Formular): zwei Fenster uebereinander
    // versteht niemand. Dann warten, bis er zu ist.
    let timer;
    const starten = () => {
      if (document.querySelector('[role="dialog"]')) { timer = setTimeout(starten, 900); return; }
      setTourId((cur) => {
        if (cur) return cur;
        merkeGesehen(id);
        return id;
      });
    };
    timer = setTimeout(starten, 900);
    return () => clearTimeout(timer);
  }, [location.pathname, location.search, user]);
  // Gesehen heisst: sie ist gelaufen — nicht „sie wurde bis zum letzten Schritt
  // durchgeklickt". Wer sie wegklickt, das Fenster schliesst oder mitten in der
  // Tour auf einen Reiter geht, hat sie trotzdem gesehen; wurde sie erst am Ende
  // vermerkt, fing sie auf jedem Geraet (und nach jedem Abbruch) wieder von vorn
  // an. Deshalb wird beim START vermerkt und am Ende nur noch bestaetigt.
  const merkeGesehen = (id) => {
    if (!id) return;
    try { localStorage.setItem(doneKey(id), "1"); } catch { /* egal */ }
    fetch("/api/auth/tour-done", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tour: id }),
    }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d?.tours_done) setUser((u) => (u ? { ...u, tours_done: d.tours_done } : u));
    }).catch(() => { /* offline: der localStorage-Eintrag reicht bis zum naechsten Mal */ });
  };
  const endTour = () => {
    const id = tourId;
    setTourId(null);
    try { localStorage.setItem(doneKey(id), "1"); } catch { /* egal */ }
    if (!id) return;
    fetch("/api/auth/tour-done", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tour: id }),
    }).then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d?.tours_done) setUser((u) => (u ? { ...u, tours_done: d.tours_done } : u));
    }).catch(() => { /* offline: der localStorage-Eintrag reicht bis zum naechsten Mal */ });
  };

  // Abgeschaltete Modul-Teile verschwinden aus der Leiste — der GERADE offene
  // Reiter aber nie: sonst steht man auf einer Seite, die die Navigation nicht
  // mehr kennt, und findet nicht zurueck.
  const zielDa = useZielFilter();
  const navItems = getModuleNavItems(t, location, user)
    .filter((i) => i.active || zielDa({ modul: i.modul || null, option: i.option }));
  const allPages = [...navItems, { to: "/tutorial", label: t("nav.tutorial") }, { to: `${CV}/scan`, label: t("nav.scanner") }, { to: "/profile", label: t("nav.profile") }, { to: `${CV}/evaluation`, label: t("nav.evaluation") }, { to: "/login", label: t("nav.login") }];
  const pageTitle = allPages.find((item) => location.pathname.startsWith(item.to))?.label || "";

  const showNav = !!user;
  // Seitenleiste nicht, wo die Seite dem Beamer bzw. dem Spiel gehoert.
  const mitLeiste = !!user && !location.pathname.startsWith(CD) && !location.pathname.startsWith("/session") && !location.pathname.startsWith(`${CV}/session`);
  useEffect(() => {
    document.documentElement.classList.toggle("mit-leiste", mitLeiste);
    return () => document.documentElement.classList.remove("mit-leiste");
  }, [mitLeiste]);
  // Die Kern-Liste (Kurse, Personen …) steht in der Seitenleiste; oben bleiben dort nur Modul-Reiter.
  const kernListe = navItems.some((i) => i.to === "/kurse");

  return (
    <>
      <style>{`
        @media (max-width: 640px) {
          .nav-links-desktop { display: none !important; }
          .nav-burger { display: flex !important; }
          .nav-profile-name { display: none !important; }
          .nav-page-title { display: block !important; }
          .page-title { display: none !important; }
        }
        @media (min-width: 641px) {
          .nav-links-desktop { display: flex !important; }
          .nav-profile-name { display: inline !important; }
          .nav-page-title { display: none !important; }
        }
        @media (min-width: 641px) and (max-width: 1023px) { .nav-burger { display: flex !important; } }
        @media (min-width: 1024px) {
          .nav-burger, .nav-mobile-menu { display: none !important; }
        }
      `}</style>
      <nav data-tour="nav" style={{
        padding: "0 16px",
        borderBottom: "1px solid var(--nav-border)",
        background: "var(--nav-bg)",
        backdropFilter: "saturate(180%) blur(20px)",
        WebkitBackdropFilter: "saturate(180%) blur(20px)",
        position: "sticky",
        top: "var(--offline-banner-h, 0px)",
        zIndex: 100,
        display: "flex",
        alignItems: "center",
        // In der installierten App reicht die Seite unter die Statusleiste
        // (viewport-fit=cover). Die Leiste klebt oben und stuende sonst unter
        // der Uhrzeit — sie traegt die Aussparung deshalb selbst, als Polster
        // ueber ihren 52 Pixeln. Steht der Offline-Balken darueber, ist
        // --safe-top auf 0 gesetzt (ConnectionMonitor): dann traegt ihn der
        // Balken, und zwei Polster uebereinander gibt es nie.
        paddingTop: "var(--safe-top, 0px)",
        height: "calc(52px + var(--safe-top, 0px))",
        gap: 4,
      }}>
        {/* Zurueck — nur in der App-Huelle und in der installierten PWA.
            Im Browser gibt es dafuer den Pfeil des Browsers; in einem Fenster
            ohne Adressleiste gibt es ihn nicht, und wer sich verklickt hat,
            musste ueber die Navigation zurueckfinden. Kein Vorwaerts daneben:
            das braucht man erst, wenn man zurueckgegangen ist, und dann steht
            es im Menue der App (Cmd+]). */}
        {inHuelle && (
          <button onClick={() => nav(-1)} className="icon-btn" style={{ ...iconBtn, flexShrink: 0, color: "var(--text)" }}
            title={t("common.back")} aria-label={t("common.back")}>
            <Icon d={ICONS.chevronLeft} size={20} color="currentColor" />
          </button>
        )}
        <NavLink to="/" data-tour="home" className="nur-ohne-leiste" onClick={() => setMenuOpen(false)} style={{ textDecoration: "none", flexShrink: 0 }}>
          <div style={{
            fontWeight: 700,
            fontSize: 22,
            marginRight: 8,
            color: "var(--text)",
            letterSpacing: "-0.5px",
          }}>
            Nuvora
          </div>
        </NavLink>

        {showNav && (
          <button
            className="nav-burger"
            onClick={() => setMenuOpen(!menuOpen)}
            // Ohne Beschriftung war der Knopf fuer Screenreader ein namenloses
            // Bild. Der Satz „Menü öffnen" faellt auf „Mehr" zurueck, bis das
            // Woerterbuch ihn kennt.
            title={menuOpen ? t("common.close") : t("nav.menuOpen")}
            aria-label={menuOpen ? t("common.close") : t("nav.menuOpen")}
            aria-expanded={menuOpen}
            style={{ ...iconBtn, display: "none", color: "var(--text)", minWidth: 32, minHeight: 32 }}
          >
            {menuOpen ? (
              <Icon d={ICONS.close} size={20} color="currentColor" />
            ) : (
              <Icon d={ICONS.menu} size={20} color="currentColor" />
            )}
          </button>
        )}

        {/* `minWidth: 0` und Ellipse am Seitentitel: ohne sie schrumpft er
            nicht unter seine Textbreite, und die Leiste wird breiter als das
            Fenster — auf 320 px lief sie um bis zu 10 px ueber (gemessen auf
            /zufall und /mathespiele). Schuld sah der Profil-Eintrag ganz rechts
            aus, weil er als letzter herausragt; gegeben hat ihn der Titel. */}
        {showNav && (
          <span className="nav-page-title" style={{
            display: "none", fontSize: 16, fontWeight: 600, color: "var(--text)",
            flex: 1, minWidth: 0, textAlign: "center",
            overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap",
          }}>
            {pageTitle}
          </span>
        )}

        <div data-tour="modules" className={showNav ? `nav-links-desktop${kernListe || navItems.length === 1 ? " nur-ohne-leiste" : ""}` : ""} style={{ display: showNav ? "flex" : "block", gap: 4, overflow: "auto", WebkitOverflowScrolling: "touch", scrollbarWidth: "none", msOverflowStyle: "none", flex: 1, minWidth: 0, marginLeft: 8 }}>
          {showNav && navItems.map((item) => {
            const isActive = item.active !== undefined ? item.active : location.pathname.startsWith(item.to.split("?")[0]) && !item.to.includes("?");
            return (
              <NavLink
                key={item.to}
                to={item.to}
                style={{
                  // 32 px Tippziel: mit dem Polster allein war der Reiter 29 hoch.
                  padding: "6px 12px", minHeight: 32, boxSizing: "border-box",
                  display: "inline-flex", alignItems: "center",
                  borderRadius: chipStyle.borderRadius,
                  textDecoration: "none",
                  fontSize: 14,
                  fontWeight: isActive ? 600 : 400,
                  color: isActive ? "var(--text)" : "var(--text2)",
                  background: isActive ? "var(--bg2)" : "transparent",
                  transition: "all 0.2s ease",
                  letterSpacing: "-0.1px",
                  whiteSpace: "nowrap",
                  flexShrink: 0,
                }}
              >
                {item.label}
              </NavLink>
            );
          })}
        </div>

        {/* Kein Suchknopf in der Leiste: sie soll den aktuellen Bereich zeigen,
            nicht mit Werkzeugen zustellen. Die Suche liegt auf der Startseite
            und ueberall auf ⌘K / Strg+K. */}
        <span style={{ marginLeft: "auto" }} />
        {showNav && (
          <NavLink to="/tutorial" data-tour="help" title={t("nav.tutorial")} aria-label={t("nav.tutorial")} className="icon-btn"
            style={{ ...iconBtn, flexShrink: 0, minWidth: 32, minHeight: 32, display: "inline-flex", alignItems: "center", justifyContent: "center", textDecoration: "none", color: "var(--text2)", fontSize: 16, fontWeight: 700 }}>?</NavLink>
        )}
        <DarkModeToggle />
        <NavLink to={user ? "/profile" : "/login"} data-tour="profile" onClick={() => { setMenuOpen(false); if (!user) window.dispatchEvent(new Event("cardvote:reset-login-mode")); }} style={{
          padding: 6,
          borderRadius: chipStyle.borderRadius,
          textDecoration: "none",
          fontSize: 14,
          fontWeight: 500,
          color: "var(--text2)",
          background: "transparent",
          whiteSpace: "nowrap",
          flexShrink: 0,
          display: "flex", alignItems: "center", gap: 8,
        }}>
          <Icon d={ICONS.user} size={22} color="currentColor" />
          <span className="nav-profile-name">{user ? t("nav.profile") : t("nav.login")}</span>
        </NavLink>
      </nav>

      {showNav && menuOpen && (
        // Dasselbe Panel wie jedes andere Menue (popoverPanel), nur als volle
        // Flaeche: die Ecken oben wuerden am Bildschirmrand nur stoeren.
        <div className="nav-mobile-menu" style={{
          ...popoverPanel,
          position: "fixed", top: "calc(52px + var(--safe-top, 0px))", left: 0, right: 0, bottom: 0, zIndex: 99, maxWidth: "none",
          // Kein Radius-Token, sondern gar keine Ecken: das Panel geht von Rand
          // zu Rand, gerundete Ecken haetten dort nichts, woran sie sitzen.
          borderRadius: "unset", border: "none", borderTop: "1px solid var(--border)",
          background: "var(--card)",   // deckend: durchscheinend lag die Seite blass hinter der Liste
          // Viele Module = laengere Liste als der Bildschirm; unten bleibt der
          // Wischstrich des iPhones frei.
          overflowY: "auto", WebkitOverflowScrolling: "touch",
          padding: 8, paddingBottom: "max(16px, env(safe-area-inset-bottom))",
        }}>
          {/* Schmal: erst die Reiter des Bereichs, dann alle Bereiche — dieselbe Liste wie die Seitenleiste. */}
          {!kernListe && (<>
          {navItems.map((item) => {
            const isActive = item.active !== undefined ? item.active : location.pathname.startsWith(item.to.split("?")[0]) && !item.to.includes("?");
            return (
              <NavLink
                key={item.to}
                to={item.to}
                onClick={() => setMenuOpen(false)}
                style={{
                  ...menuRow, padding: 12, borderRadius: CONTROL_R,
                  textDecoration: "none", fontSize: 16, fontWeight: isActive ? 700 : 500,
                  color: isActive ? "var(--text)" : "var(--text2)",
                  background: isActive ? "var(--bg2)" : "transparent",
                  marginBottom: 4,
                }}
              >
                {item.label}
              </NavLink>
            );
          })}
            <div className="leiste-kopf">Nuvora</div>
          </>)}
          <Bereiche t={t} onClick={() => setMenuOpen(false)} />
        </div>
      )}
      {mitLeiste && <Seitenleiste t={t} />}
      {tourId && user && tourFor(tourId) && <GuidedTour steps={tourFor(tourId)} t={t} onDone={endTour} />}
      <Suche offen={sucheOffen} onClose={() => setSucheOffen(false)} />
    </>
  );
}

// Die Fusszeilen-Links sind 12 px gross und standen ohne Polster in einer
// Zeile — gemessen 19 px hoch, auf dem Handy also vier Tippziele unter der
// Groesse, die ein Finger sicher trifft. Das Polster hebt sie auf 32 px; der
// senkrechte Abstand der Zeile bleibt, weil die Fusszeile ohnehin Luft hat.
const footerLink = { color: "var(--text3)", textDecoration: "none", whiteSpace: "nowrap", display: "inline-block", padding: "7px 0" };
const footerSep = { color: "var(--text3)" };

function ContentWrapper({ children }) {
  const location = useLocation();
  const p = location.pathname;
  // Die Live-Session laeuft voll ueber die Breite (Beamer). Alles andere ist
  // einheitlich zentriert — dieselbe Spaltenbreite auf jeder Seite, damit die
  // Oberflaeche nicht je Modul anders links klebt.
  const isSession = p.startsWith("/session") || p.startsWith("/cardvote/session");
  if (isSession) return <div style={{ padding: "24px 16px 64px", flex: "1 0 auto" }}>{children}</div>;
  // Code-Detektiv laeuft ohne Nuvora-Navbar im Vollbild — kein Padding, keine
  // Spaltenbreite, damit das Spiel den ganzen Platz nutzt.
  if (p.startsWith(CD)) return children;
  // Tabellen (Notenbuch, Klassenarbeit) nehmen am PC die ganze Breite: zwanzig Spalten in 1080 px heisst
  // waagerecht scrollen, waehrend links und rechts die Haelfte des Bildschirms leer steht.
  const breit = p.startsWith(AUSW) || p.startsWith(RENNEN);
  return (
    <>
      <style>{`@media (max-width: 640px) { .content-wrap { padding: 16px 12px 64px !important; } }`}</style>
      <div className="content-wrap" style={{ padding: "32px 32px 64px", maxWidth: breit ? "none" : 1080, margin: "0 auto", width: "100%", flex: "1 0 auto", boxSizing: "border-box" }}>{children}</div>
    </>
  );
}

function AppRoutes({ user, setUser, logout }) {
  const location = useLocation();
  const { t } = useLanguage();
  const navigate = useNavigate();

  const handleLogin = (u) => {
    setUser(u);
    navigate("/");
  };

  return (
    <>
      <Nav user={user} onLogout={logout} />
      {/* Nur in einer App-Huelle sichtbar, und nur bis jemand sie wegklickt —
          je Fassung (components/AppUpdate.jsx). */}
      <AppUpdate />
      <ContentWrapper>
        <LadeFehler pfad={location.pathname}>
        {user && <SeitenTitel />}
        <React.Suspense fallback={<PageFallback />}>
        <Routes>
          {/* ─── Nuvora-Rahmen ─── */}
          <Route path="/" element={user ? <NuvoraHome user={user} /> : <Landing />} />
          <Route path="/modules" element={user ? <Modules /> : <Landing />} />
          <Route path="/classes" element={user ? <Classes /> : <Landing />} />
          <Route path="/kurse" element={user ? <Kurse /> : <Landing />} />
          <Route path="/topics" element={user ? <Topics /> : <Landing />} />
          {/* Kern: ein Kind ueber alle Kurse hinweg (Personen-Ebene). */}
          <Route path="/personen" element={user ? <Personen /> : <Landing />} />
          <Route path="/papierkorb" element={user ? <Papierkorb /> : <Landing />} />
          <Route path="/wiederherstellung" element={user ? <Wiederherstellung /> : <Landing />} />
          {/* Der Navigationspunkt war bereits auf die Administration beschraenkt,
              die Route nicht: jede Lehrkraft sah eine Seite voller Absagen der
              API. Dieselbe Quelle (`istAdmin`) entscheidet jetzt beides. */}
          <Route path="/backup" element={user ? (istBetreiber(user) ? <Backup /> : <NurAdministration />) : <Landing />} />
          <Route path="/thema/:id" element={user ? <ThemaAnsicht /> : <Landing />} />
          <Route path="/login" element={user ? <NuvoraHome user={user} /> : <Login onLogin={handleLogin} />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/verify-email" element={<VerifyEmail />} />
          <Route path="/confirm-email-change" element={<ConfirmEmailChange />} />
          <Route path="/profile" element={user ? <Profile user={user} onLogout={logout} onUserUpdate={setUser} /> : <Landing />} />
          <Route path="/legal" element={<Legal />} />
          <Route path="/contact" element={<Contact />} />
          <Route path="/help" element={<Help />} />

          {/* ─── Modul Noten ─── */}
          <Route path={AUSW} element={user ? <ModuleGate moduleKey="auswertung"><Auswertung /></ModuleGate> : <Landing />} />

          {/* ─── Modul Karten ─── */}
          <Route path={KA} element={user ? <ModuleGate moduleKey="karten"><Karten /></ModuleGate> : <Landing />} />
          <Route path={KAL} element={user ? <ModuleGate moduleKey="kalender"><Kalender /></ModuleGate> : <Landing />} />
          <Route path={UPLAN} element={user ? <ModuleGate moduleKey="unterrichtsplanung"><Unterrichtsplanung /></ModuleGate> : <Landing />} />
          <Route path={ZUF} element={user ? <ModuleGate moduleKey="zufall"><Zufall /></ModuleGate> : <Landing />} />
          <Route path={NOTIZBRETT} element={user ? <ModuleGate moduleKey="notizbrett"><Notizbrett /></ModuleGate> : <Landing />} />
          <Route path={MATHEF} element={user ? <ModuleGate moduleKey="mathespiele"><Mathefussball /></ModuleGate> : <Landing />} />
          <Route path={KOERPER} element={user ? <ModuleGate moduleKey="koerper"><Koerper /></ModuleGate> : <Landing />} />
          <Route path={ZAHLENSTRAHL} element={user ? <ModuleGate moduleKey="zahlenstrahl"><Zahlenstrahl /></ModuleGate> : <Landing />} />
          <Route path={WAAGE} element={user ? <ModuleGate moduleKey="waage"><Waage /></ModuleGate> : <Landing />} />
          <Route path={REIHEN} element={user ? <ModuleGate moduleKey="reihen"><Reihen /></ModuleGate> : <Landing />} />
          <Route path={FOERDERPLAN} element={user ? <ModuleGate moduleKey="foerderplan"><Foerderplan /></ModuleGate> : <Landing />} />
          <Route path={GUTACHTEN} element={user ? <ModuleGate moduleKey="gutachten"><GutachtenSeite /></ModuleGate> : <Landing />} />
          <Route path={ABB} element={user ? <ModuleGate moduleKey="abb"><Abb /></ModuleGate> : <Landing />} />
          <Route path={NTA} element={user ? <ModuleGate moduleKey="nta"><Nta /></ModuleGate> : <Landing />} />
          <Route path={RENNEN} element={user ? <ModuleGate moduleKey="rennen"><Rennen /></ModuleGate> : <Landing />} />
          <Route path={TAFEL} element={user ? <ModuleGate moduleKey="tafel"><Tafel /></ModuleGate> : <Landing />} />
          <Route path={PAP} element={user ? <ModuleGate moduleKey="pap"><Pap /></ModuleGate> : <Landing />} />
          <Route path={`${AUSW}/vergleich`} element={user ? <ModuleGate moduleKey="auswertung"><KlassenarbeitVergleich /></ModuleGate> : <Landing />} />
          <Route path={ORG} element={user ? <ModuleGate moduleKey="orga"><Orga /></ModuleGate> : <Landing />} />

          {/* ─── Modul Code-Detektiv ─── */}
          <Route path={`${CD}/*`} element={user ? <ModuleGate moduleKey="code-detektiv"><CodeDetektiv /></ModuleGate> : <Landing />} />

          {/* ─── Modul Lernpfad ─── */}
          {/* Die App laeuft eingebettet (siehe LernpfadModule) — nicht in React
              nachgebaut. Ihre eigene Navigation bleibt darin erhalten. */}
          <Route path={LP} element={user ? <ModuleGate moduleKey="lernpfad"><LernpfadModule /></ModuleGate> : <Landing />} />

          {/* ─── Modul CardVote ─── */}
          <Route path={CV} element={user ? <Navigate to={`${CV}/questions`} replace /> : <Landing />} />
          <Route path={`${CV}/questions`} element={user ? <ModuleGate moduleKey="cardvote"><Dashboard /></ModuleGate> : <Landing />} />
          <Route path={`${CV}/session`} element={user ? <ModuleGate moduleKey="cardvote"><Session /></ModuleGate> : <Landing />} />
          <Route path={`${CV}/session/:id`} element={user ? <ModuleGate moduleKey="cardvote"><Session /></ModuleGate> : <Landing />} />
          <Route path={`${CV}/tests`} element={user ? <ModuleGate moduleKey="cardvote"><Tests /></ModuleGate> : <Landing />} />
          <Route path={`${CV}/evaluation/:id`} element={user ? <ModuleGate moduleKey="cardvote"><Evaluation /></ModuleGate> : <Landing />} />
          <Route path={`${CV}/class-evaluation/:id`} element={user ? <ModuleGate moduleKey="cardvote"><ClassEvaluation /></ModuleGate> : <Landing />} />
          <Route path={`${CV}/student-evaluation/:classId/:cardId`} element={user ? <ModuleGate moduleKey="cardvote"><StudentEvaluation /></ModuleGate> : <Landing />} />
          <Route path={`${CV}/scan`} element={user ? <ModuleGate moduleKey="cardvote"><Scanner /></ModuleGate> : <Landing />} />
          <Route path="/tutorial" element={user ? <Tutorial user={user} /> : <Landing />} />
          <Route path={`${CV}/cards`} element={user ? <ModuleGate moduleKey="cardvote"><Cards /></ModuleGate> : <Landing />} />
          <Route path={`${CV}/marketplace`} element={user ? <ModuleGate moduleKey="cardvote"><Marketplace fixedKind="cardvote_questionset" /></ModuleGate> : <Landing />} />
          {/* Marktplatz teilt Quizze, Karten und Einstiege — modulübergreifend, nur Login nötig. */}
          <Route path="/marktplatz" element={user ? <Marketplace /> : <Landing />} />

          {/* Alte CardVote-Adressen (Lesezeichen, Links in Mails) umleiten. */}
          <Route path={`${CV}/classes`} element={<Navigate to="/classes" replace />} />
          {["questions", "session", "tests", "scan", "marketplace"].map((p) => (
            <Route key={p} path={`/${p}/*`} element={<Navigate to={`${CV}/${p}${location.search}`} replace />} />
          ))}

          {/* Alles, was keine Route oben getroffen hat: eigene 404-Seite statt
              Navigation ueber einer leeren Flaeche. Steht bewusst ganz unten —
              die oeffentlichen Wege (/lernen/:token, /cd/:code) liegen ausserhalb
              dieses Routers und werden davon nicht beruehrt. */}
          <Route path="*" element={<NichtGefunden user={user} />} />
        </Routes>
        </React.Suspense>
        </LadeFehler>
      </ContentWrapper>
      <footer style={{ textAlign: "center", padding: "16px 0 24px", fontSize: 12, color: "var(--text3)" }}>
        {/* Der Rueckmeldungs-Satz ist weg: Fehler meldet man mit dem Knopf
            unten rechts, der auf JEDER Seite steht und Protokoll und Umgebung
            mitnimmt. Ein zweiter Weg ueber das Kontaktformular fuehrte zu
            Meldungen ohne all das — und stand als Absatz unter jeder Seite. */}
        {/* Auf schmalen Bildschirmen brach "Impressum & Datenschutz" mitten im
            Link um und las sich wie zwei Eintraege — es ist aber eine Seite.
            Deshalb umbruchfest, und die Trenner duerfen umbrechen statt der
            Beschriftungen. Kontakt steht vor den Rechtsseiten: er wird
            haeufiger gebraucht. */}
        <span style={{ display: "inline-flex", flexWrap: "wrap", justifyContent: "center", alignItems: "center", gap: "0 8px", padding: "0 16px" }}>
          <Link to={`/help?area=${helpArea(location.pathname)}`} style={footerLink}>{t("footer.help")}</Link>
          <span style={footerSep}>·</span>
          <Link to="/contact" style={footerLink}>{t("footer.contact")}</Link>
          <span style={footerSep}>·</span>
          <Link to="/legal" style={footerLink}>{t("footer.legal")}</Link>
          <span style={footerSep}>·</span>
          <a href="https://github.com/norbert-me/Nuvora" target="_blank" rel="noopener noreferrer" style={footerLink}>GitHub</a>
        </span>
      </footer>
    </>
  );
}

// Eine neue Fassung liegt fertig im Browser, darf aber erst nach dem Neuladen
// uebernehmen — sonst risse sie laufende Eingaben raus. Deshalb nur eine
// schmale Leiste unten statt eines Modals: wer gerade arbeitet, arbeitet weiter.
function UpdateBanner() {
  const [ready, setReady] = useState(false);
  const regRef = useRef(null);

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    let alive = true;
    const offer = (reg) => {
      // Ohne bisherigen Controller ist es die Erstinstallation, kein Update.
      if (!navigator.serviceWorker.controller) return;
      regRef.current = reg;
      if (alive) setReady(true);
    };
    navigator.serviceWorker.ready.then((reg) => {
      if (!reg) return;
      if (reg.waiting) offer(reg);
      reg.addEventListener("updatefound", () => {
        const sw = reg.installing;
        if (!sw) return;
        sw.addEventListener("statechange", () => { if (sw.state === "installed") offer(reg); });
      });
    }).catch(() => { /* egal */ });
    return () => { alive = false; };
  }, []);

  if (!ready) return null;

  const reload = () => {
    // Der wartende Worker uebernimmt erst auf Zuruf; sobald er das Ruder hat,
    // laedt die Seite genau einmal neu (controllerchange).
    const sw = regRef.current?.waiting;
    let done = false;
    navigator.serviceWorker.addEventListener("controllerchange", () => { if (!done) { done = true; location.reload(); } });
    if (sw) sw.postMessage({ type: "SKIP_WAITING" });
    // Kein wartender Worker (schon aktiv): direkt neu laden.
    else { done = true; location.reload(); }
    setTimeout(() => { if (!done) { done = true; location.reload(); } }, 1500);
  };

  return (
    <div style={{
      position: "fixed", left: 16, right: 16, bottom: "max(16px, env(safe-area-inset-bottom))", zIndex: 250,
      maxWidth: 460, margin: "0 auto",
      display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap",
      ...cardStyle, padding: 12, boxShadow: SHADOW.schwebend,
      fontSize: 13, color: "var(--text2)",
    }}>
      <span style={{ flex: 1, minWidth: 160 }}>{uebersetze("update.ready")}</span>
      <button onClick={reload} style={{ ...btnPrimary, ...btnSmall }}>{uebersetze("update.reload")}</button>
      <button onClick={() => setReady(false)} style={{ ...btnSecondary, ...btnSmall }}>{uebersetze("update.later")}</button>
    </div>
  );
}

/**
 * Hinweisstreifen, wenn der Browser nichts speichern darf.
 *
 * Safari im privaten Modus (und blockierte Website-Daten) lassen `localStorage`
 * werfen. Nuvora arbeitet dann weiter — der Token liegt im Arbeitsspeicher und
 * traegt die Sitzung, solange der Tab offen bleibt. Was NICHT geht, ist
 * angemeldet zu bleiben: nach dem Neuladen ist alles weg. Genau das steht hier,
 * ohne Fachbegriffe und mit einem Weg heraus. Ohne diesen Streifen wuerde die
 * Lehrkraft beim naechsten Neuladen ein zweites Mal ueberrascht.
 */
function SpeicherHinweis() {
  const { t } = useLanguage();
  const [gesperrt, setGesperrt] = useState(() => !speicherNutzbar());
  const [weg, setWeg] = useState(false);

  useEffect(() => {
    // Die Anmeldung meldet sich, falls das Ablegen erst dort auffliegt.
    const merken = () => setGesperrt(true);
    window.addEventListener("nuvora:speicher-gesperrt", merken);
    return () => window.removeEventListener("nuvora:speicher-gesperrt", merken);
  }, []);

  if (!gesperrt || weg) return null;

  return (
    <div role="status" style={{
      position: "fixed", left: 16, right: 16, bottom: "max(16px, env(safe-area-inset-bottom))", zIndex: 260,
      maxWidth: 520, margin: "0 auto",
      display: "flex", alignItems: "flex-start", gap: 12, flexWrap: "wrap",
      ...cardStyle, padding: 12, boxShadow: SHADOW.schwebend,
      fontSize: 13, color: "var(--text2)", lineHeight: 1.5,
    }}>
      <span style={{ flex: 1, minWidth: 200 }}>
        <strong style={{ color: "var(--text)" }}>{t("speicher.titel")}</strong>{" "}
        {t("speicher.text")}
      </span>
      <button onClick={() => setWeg(true)} style={{ ...btnSecondary, ...btnSmall }}>{t("speicher.verstanden")}</button>
    </div>
  );
}

function App() {
  const [user, setUser] = useState(() => liesJson("user"));
  // Token beim Laden gegen den Server prüfen: localStorage allein beweist nichts
  // (abgelaufen, widerrufen, manuell gesetzt). Erst wenn /auth/me den Token
  // bestätigt, gilt der Nutzer als eingeloggt — bis dahin keine geschützte Seite.
  const hasToken = !!lies("token");
  const [checking, setChecking] = useState(hasToken);

  useEffect(() => {
    if (!hasToken) { setChecking(false); return; }
    let alive = true;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((u) => {
        if (!alive) return;
        if (u) {
          setUser(u); schreibJson("user", u);
          // Ansichts-Einstellungen (Startseite, Kalender) kommen mit dem Konto
          // herein und gelten ab sofort auf DIESEM Geraet.
          ansichtenUebernehmen(u.ansichten);
        }
        else { loesche("token"); loesche("user"); setUser(null); }
      })
      .catch(() => { /* offline: Interceptor kickt bei 401, sonst optimistisch */ })
      .finally(() => { if (alive) setChecking(false); });
    return () => { alive = false; };
  }, []); // eslint-disable-line

  // Ist jemand angemeldet, einmal am Tag alle Listen im Hintergrund holen —
  // damit die App danach auch offline mehr zeigt als leere Seiten. Absichtlich
  // verzoegert: die Seite, die gerade geoeffnet wird, hat Vorrang.
  useEffect(() => {
    if (!user) return;
    const timer = setTimeout(() => {
      // Zusammen mit dem Vorrat: die Bitte um dauerhafte Ablage. Sie kostet
      // nichts, zeigt keinen Dialog und wird vom Browser aus Heuristiken
      // beantwortet (Home-Bildschirm, regelmaessige Benutzung) — ein „nein"
      // heute kann morgen ein „ja" sein, deshalb bei jedem Start einmal.
      dauerhaftAnfragen();
      vorladen();
    }, 4000);
    return () => clearTimeout(timer);
  }, [user]);

  const logout = async () => {
    // Erst abgeben, dann raeumen: was offline getippt wurde, liegt in der
    // Warteschlange und ist noch nirgends gespeichert. Geht es hinaus, ist sie
    // hinterher leer; geht es nicht, bleibt sie liegen — mit dem Konto daran,
    // damit die naechste Person sie nicht unter ihrem Namen abschickt
    // (siehe kontoId in outbox.js).
    try {
      if (navigator.onLine && (await outboxCount()) > 0) {
        await flushOutbox();
        if ((await outboxCount()) === 0) await outboxLeeren();
      }
    } catch { /* kein Netz, kein IndexedDB: dann bleibt sie eben liegen */ }
    // Der Rest an EINER Stelle (core/abmelden.js): Token, Nutzer, die
    // Zwischenspeicher, die Tafel, der Code-Detektiv, die Lernpfad-Namen —
    // und der API-Vorrat des Service-Workers, in dem nach `vorladen()` die
    // Noten und die Anwesenheit aller Klassen liegen.
    await raeumeBrowser();
    // Ansichts-Einstellungen: der naechste Nutzer an diesem Browser soll nicht
    // die Startseite des vorigen sehen.
    ansichtenVergessen();
    setUser(null);
  };

  // Solange der Token noch gegen /auth/me geprüft wird, keine geschützte Seite
  // zeigen (checking ist nur bei vorhandenem Token true).
  if (checking) return null;

  return (
    <LanguageProvider>
      <RahmenKontext.Provider value={{ user, setUser, logout }}>
        <RouterProvider router={ROUTER} />
      </RahmenKontext.Provider>
    </LanguageProvider>
  );
}

// Datenrouter statt BrowserRouter — sonst gibt es `useBlocker` nicht, und ohne
// den laesst sich ein Seitenwechsel mit ungespeicherten Aenderungen nicht
// aufhalten. Die Routen bleiben, wie sie waren: eine einzige Auffangroute, die
// den bisherigen Baum rendert. Der Router entsteht genau EINMAL (Modulebene) —
// ein bei jedem Neuzeichnen neu gebauter Router wuerfe den Zustand der ganzen
// Anwendung weg. Was sich aendert (angemeldeter Nutzer), kommt deshalb ueber
// einen Kontext herein, nicht ueber Eigenschaften am Routen-Element.
const RahmenKontext = React.createContext({ user: null, setUser: () => {}, logout: () => {} });
const ROUTER = createBrowserRouter([{ path: "*", element: <Wurzel /> }]);

function Wurzel() {
  const { user, setUser, logout } = React.useContext(RahmenKontext);
  // Der Weg zur Seite ist die halbe Fehlermeldung — ohne ihn steht in jeder
  // Meldung „ich war irgendwo und dann ging es nicht".
  const ort = useLocation();
  useEffect(() => { notiereSeite(ort.pathname + ort.search); }, [ort.pathname, ort.search]);
  // Eine neue Seite faengt oben an. Ohne das behaelt der Browser die
  // Scrollposition der vorigen: wer unten im Impressum-Link klickt, landet in
  // der Mitte des Impressums und haelt es fuer halb geladen.
  //
  // Nur beim VORWAERTS-Gehen. „Zurueck" (POP) soll dort landen, wo man war —
  // sonst verliert eine lange Liste bei jedem Zurueck ihre Stelle.
  const richtung = useNavigationType();
  useEffect(() => {
    if (richtung === "POP") return;
    window.scrollTo(0, 0);
  }, [ort.pathname, richtung]);
  return (
    <>
        <ConnectionMonitor />
        <DialogHost />
        <UndoHost />
        <OutboxHost />
        {/* Angeheftet unten rechts (die Outbox sitzt links). Angemeldet immer;
            ohne Konto nur auf den Schuelerseiten und nur, wenn die
            Administration es erlaubt hat. */}
        {/* Nicht in der laufenden Sitzung: dort haengt der Knopf ueber dem
            Beamerbild, und gemeldet wird ohnehin nichts, waehrend eine Klasse
            zuschaut. */}
        {user && !ort.pathname.startsWith("/cardvote/session") && <Fehlermelder />}
        {!user && istOeffentlich("", ort.pathname) && <Fehlermelder ohneKonto />}
        {/* Nach einem Update: die Aenderungsliste beim ersten Anmelden danach. */}
        {user && <WasIstNeu />}
        {/* Nur auf dem iPhone in Safari und nur, solange Nuvora dort noch im
            Browser laeuft — der Weg auf den Home-Bildschirm steht nirgends
            sonst. Nur fuer Angemeldete: wer den QR-Code eines Kindes oeffnet,
            soll nichts installieren. */}
        {user && <InstallHinweis />}
        <UpdateBanner />
        <SpeicherHinweis />
        {/* Die beiden oeffentlichen Seiten liegen ausserhalb des Rahmens und
            brauchen deshalb ihre eigene Ladehuelle. */}
        <LadeFehler>
          <React.Suspense fallback={<div style={{ padding: "32px 16px" }}><PageFallback /></div>}>
            <Routes>
              {/* Kartenlernen der Schueler: oeffentlich, ohne Login, ueber Token. */}
              <Route path="/lernen/:token" element={<Lernen />} />
              {/* PAP-Editor ohne Login: der unueberwachte Weg. Nichts wird
                  zugeordnet, gespeichert wird im Browser des Kindes. */}
              <Route path="/pap-frei" element={<PapFrei />} />
              {/* Waage ohne Login: freies Üben, gespeichert im Browser. */}
              <Route path="/waage-frei" element={<WaageFrei />} />
              {/* KI-Rennen ohne Login: rechnet nur im Browser. */}
              <Route path="/rennen-frei" element={<RennenFrei />} />
              {/* Code-Detektiv: öffentliches Beitreten der Schüler ohne Login. */}
              <Route path="/cd/:code/*" element={<PublicCd />} />
              <Route path="/*" element={<AppRoutes user={user} setUser={setUser} logout={logout} />} />
            </Routes>
          </React.Suspense>
        </LadeFehler>
    </>
  );
}

protokollStarten();
debugEinrichten();   // nuvoraDebug.karten("Name") in der Entwicklerkonsole

ReactDOM.createRoot(document.getElementById("root")).render(<App />);

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("/sw.js").then((reg) => {
    // Ein Tab bleibt oft tagelang offen. Ohne Nachfrage merkt er von einem
    // Deploy nichts; beim Zurueckwechseln pruefen wir deshalb einmal nach.
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") reg.update().catch(() => {});
    });
  }).catch(() => {});

  // ── Haengt die Service-Worker-Ablage? ──
  //
  // Chromium kann sie in einem Profil festfahren: `getRegistrations()` antwortet
  // dann NIE — keine Ablehnung, keine Meldung, die Zusage bleibt offen. Die App
  // laeuft weiter und liest offline trotzdem nichts mehr. Genau so faellt es im
  // Desktop-Test auf, und in der Hand einer Lehrkraft faellt es gar nicht auf.
  //
  // Deshalb fragen wir MIT FRIST. Antwortet nichts, verwirft die Huelle den
  // Zwischenspeicher und startet neu (nur `serviceworkers`/`cachestorage` —
  // Anmeldung und Warteschlange bleiben). Hoechstens einmal am Tag: waere die
  // Ablage dauerhaft kaputt, liefe die App sonst in eine Neustartschleife.
  const MARKE = "nuvora_sw_reparatur";
  const FRIST_MS = 8000;
  const TAG_MS = 24 * 60 * 60 * 1000;
  setTimeout(() => {
    let antwortete = false;
    navigator.serviceWorker.getRegistrations().then(() => { antwortete = true; }).catch(() => { antwortete = true; });
    setTimeout(async () => {
      if (antwortete) return;
      const huelle = window.nuvora;
      if (!huelle || typeof huelle.offlineReset !== "function") return;   // im Browser gibt es den Weg nicht
      let zuletzt = 0;
      try { zuletzt = Number(localStorage.getItem(MARKE) || 0); } catch { /* egal */ }
      if (Date.now() - zuletzt < TAG_MS) return;
      try { localStorage.setItem(MARKE, String(Date.now())); } catch { /* egal */ }
      await huelle.offlineReset().catch(() => {});
    }, FRIST_MS);
    // Erst nach dem Start fragen: waehrend des ersten Ladens ist die Ablage
    // ohnehin beschaeftigt, und eine Frist darauf waere ein Fehlalarm.
  }, 5000);
}

import { dateiname } from "../core/dateiname.js";
import { LetzteAenderungen } from "../components/WasIstNeu.jsx";
import { useState, useEffect, useMemo } from "react";
import { Link } from "react-router-dom";
import { askConfirm, askPrompt, showAlert } from "../core/dialog.jsx";
import { istAdmin, istBetreiber } from "../core/admin.js";
import { useLanguage, LANGUAGES } from "../i18n/index.jsx";
import { sparsamAn, setzeSparsam } from "../core/sparsam.js";
import { beamerWahl, setzeBeamerWahl } from "../core/beamer.js";
import BonusRegel, { profilBonus } from "../components/BonusRegel.jsx";
import { sichern as ansichtSichern } from "../core/ansichten.js";
import { beobachteMelderKnopf, melderKnopfAus, setzeMelderKnopf } from "../core/melderKnopf.js";
import { btnPrimary, btnSecondary, selectStyle, COLORS as C, pageForm, pageTitle, panelStyle, Toggle, InfoDot, linkBtn,
  sectionLabel, Tabs, th as thBasis, td as tdBasis, iconBtn, inputStyle as inputBasis, Icon, ICONS, CONTROL_R, chipStyle } from "../components/Icons.jsx";
import Speicherleiste, { useEntwurf } from "../components/Speichern.jsx";
import { alsJson } from "../core/melden.js";
import { raeumeBrowser } from "../core/abmelden.js";
import { useModules } from "../core/modules.js";
import BugAdmin from "../components/BugAdmin.jsx";

const API = "/api";

// Abschnittskarte des Profils. Abgeleitet statt siebenmal von Hand gebaut: das
// Profil war die einzige Seite mit Radius 16 an einem Panel.
const abschnitt = { ...panelStyle, padding: 24, marginBottom: 24 };

const Spinner = ({ size = 14 }) => (
  <>
    <style>{`@keyframes profspin{to{transform:rotate(360deg)}}`}</style>
    <Icon d={ICONS.spinner} size={size} color="currentColor" style={{ animation: "profspin 0.8s linear infinite", flexShrink: 0 }} />
  </>
);

// Der Info-Punkt kommt aus Icons.jsx (`InfoDot`) — er stand hier und in der
// Quiz-Auswertung je einmal, beide mit einem 14-px-Tippziel.

// Eine Einstellungszeile: links, wofuer sie steht, rechts der Wert. Vorher war
// jede Zeile ein Aufklapper mit Pfeil und Info-Punkt — vier Ueberschriften
// untereinander, hinter denen jeweils EIN kleines Feld lag. Wer sein Schuljahr
// nachsehen wollte, musste es erst aufklappen. `block` stellt den Wert unter
// die Beschriftung; das brauchen die beiden breiten Zeilen (Notenschluessel,
// Schuljahr), die sonst die Karte sprengen.
const Zeile = ({ label, hint, block = false, erste = false, children }) => (
  <div style={{
    display: "flex", gap: 12, flexWrap: "wrap",
    flexDirection: block ? "column" : "row",
    alignItems: block ? "stretch" : "center",
    padding: erste ? "0 0 12px" : "12px 0",
    borderTop: erste ? "none" : "1px solid var(--border)",
  }}>
    <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 14,
      fontWeight: 600, color: "var(--text)", flex: block ? "none" : 1, minWidth: 120 }}>
      {label}{hint && <InfoDot text={hint} />}
    </span>
    {children}
  </div>
);

// Ein Abschnitt der Profilseite: Überschrift zum Aufklappen, Inhalt darunter.
// Aufklappbar sind die ABSCHNITTE, nicht die einzelnen Felder — vorher war
// jede Einstellung ein eigener Aufklapper, vier Überschriften mit Pfeil und
// Info-Punkt untereinander, hinter jeder ein kleines Feld. Der Zustand liegt im
// localStorage: wer sein Schuljahr jede Woche anfasst, findet es offen vor.
const Abschnitt = ({ id, titel, zu = true, kopf = null, children }) => {
  const [offen, setOffen] = useState(() => {
    try {
      const v = localStorage.getItem(`nuvora_profil_${id}`);
      return v === null ? !zu : v === "1";
    } catch { return !zu; }
  });
  // Die Sprungleiste oben klappt den Abschnitt auf und scrollt hin.
  useEffect(() => {
    const h = (e) => {
      if (e.detail !== id) return;
      setOffen(true);
      try { localStorage.setItem(`nuvora_profil_${id}`, "1"); } catch { /* egal */ }
      setTimeout(() => document.getElementById(`profil-${id}`)?.scrollIntoView({ block: "start", behavior: "smooth" }), 30);
    };
    window.addEventListener("nuvora:profil-oeffne", h);
    return () => window.removeEventListener("nuvora:profil-oeffne", h);
  }, [id]);
  const um = () => setOffen((v) => {
    try { localStorage.setItem(`nuvora_profil_${id}`, v ? "0" : "1"); } catch { /* egal */ }
    return !v;
  });
  return (
    <div id={`profil-${id}`} style={{ ...abschnitt, scrollMarginTop: 72 }}>
      <button type="button" onClick={um}
        // Polster statt `padding: 0`: der Kopf war 20 px hoch und damit ein
        // Tippziel unter der Fingerbreite, obwohl die ganze Karte darunter
        // klickbar aussieht. Der negative Rand haelt die Optik, wie sie war.
        style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", background: "none",
          border: "none", cursor: "pointer", padding: "6px 0", margin: "-6px 0", textAlign: "left" }}>
        <Icon d={offen ? ICONS.chevronUp : ICONS.chevronDown} size={15} />
        <span style={{ fontSize: 16, fontWeight: 600, color: "var(--text)", flex: 1 }}>{titel}</span>
        {/* Was auch zugeklappt sichtbar bleiben muss (die eigene Adresse). */}
        {!offen && kopf}
      </button>
      {offen && <div style={{ marginTop: 16 }}>{children}</div>}
    </div>
  );
};

// Papierkorb aus der einen Icon-Quelle statt als eigenes SVG.
const TrashIcon = ({ size = 16 }) => <Icon d={ICONS.trash} size={size} color={C.danger} />;

export default function Profile({ user, onLogout, onUserUpdate }) {
  // Alle abschaltbaren Teile der EINGESCHALTETEN Module — an einer Stelle.
  const { modules, setOption } = useModules();
  const modulTeile = modules.filter((m) => m.active && (m.optionen || []).length > 0);
  // Die Schalter der Modul-Teile schreiben erst auf Knopfdruck (Speichern-
  // Regel). Grundlage ist ein Objekt aus einem Schluessel — stabil ueber
  // `useMemo`, sonst uebernimmt `useEntwurf` sich endlos selbst.
  const teileSchluessel = JSON.stringify(modulTeile.map((m) => [m.key, m.optionen.map((o) => [o.key, (m.optionen_an || {})[o.key] !== false])]));
  const teileBasis = useMemo(() => {
    const aus = {};
    for (const [mk, os] of JSON.parse(teileSchluessel)) for (const [ok, an] of os) aus[`${mk}|${ok}`] = an;
    return aus;
  }, [teileSchluessel]);
  const [teileMsg, setTeileMsg] = useState("");
  const teile = useEntwurf(teileBasis, async (w) => {
    setTeileMsg("");
    try {
      for (const [k, an] of Object.entries(w)) {
        if (teileBasis[k] === an) continue;
        const [mk, ok] = k.split("|");
        await setOption(mk, ok, an);
      }
    } catch {
      setTeileMsg(t("profile.saveError"));
      return false;
    }
  });
  const { t, lang, setLang } = useLanguage();
  const [neuOffen, setNeuOffen] = useState(false);
  const [sparsam, setSparsam] = useState(sparsamAn());
  const [beamer, setBeamer] = useState(() => beamerWahl());
  const [melderKnopf, setMelderKnopf] = useState(() => !melderKnopfAus());
  useEffect(() => beobachteMelderKnopf(() => setMelderKnopf(!melderKnopfAus())), []);
  const [oldPw, setOldPw] = useState("");
  const [newPw, setNewPw] = useState("");
  const [msg, setMsg] = useState("");
  // Bestehende Werte unveraendert mitsenden — kein UI mehr dafuer, aber Backend braucht sie im Payload
  const name = user.name || "";
  const salutation = user.salutation || "Hr.";
  const [profileMsg, setProfileMsg] = useState("");
  const DEFAULT_SCALE = { 1: 87, 2: 73, 3: 59, 4: 45, 5: 20, 6: 0 };
  // Anzeigename, Notenschlüssel und Tendenz sind EIN Entwurf: sie hängen an
  // demselben PUT und gehen gemeinsam hinaus.
  const [profilBasis, setProfilBasis] = useState({
    gradeScale: user.grade_scale || DEFAULT_SCALE,
    gradeTendency: user.grade_tendency !== false,   // Voreinstellung: mit Tendenz (2+)
    // Vorauswahl in der Anwesenheit: "da" (anwesend) oder "fehlt" (abwesend).
    // Wer mit „abwesend" beginnt, hakt die Anwesenden ab — dann uebergeht der
    // Server auch den Uebertrag aus der Vorstunde.
    anwDefault: user.anwesenheit_default === "fehlt" ? "fehlt" : "da",
    // Schuljahr. Am Konto und nicht an der Klasse: es ist fuer alle Klassen
    // dieser Lehrkraft dasselbe — je Klasse waere es dieselbe Angabe
    // fuenfzehnmal, und beim ersten Abweichen wuesste niemand, welche stimmt.
    hj1: user.hj1_start || "", hj2: user.hj2_start || "", ende: user.jahr_ende || "",
    // Vorgabe fuer den E/G-Bonus neuer Auswertungen (am Konto, siehe core/ansichten.js).
    bonus: profilBonus(),
  });
  const profil = useEntwurf(profilBasis, (w) => saveProfile(w));
  const { gradeScale, gradeTendency, anwDefault } = profil.wert;
  // Der Name, unter dem Beiträge im Marktplatz stehen. Ein eigener kleiner
  // Entwurf mit eigener Leiste im Konto-Abschnitt: dort hat jede Angabe ihren
  // eigenen Knopf. Vorher schrieb das Feld beim Verlassen still — genau das
  // „hat es jetzt gespeichert?", das die Speichern-Regel abschafft.
  const [marktStand, setMarktStand] = useState(() => ({ name: user.marketplace_name || "" }));
  const [marktMsg, setMarktMsg] = useState("");
  const markt = useEntwurf(marktStand, async (w) => {
    setMarktMsg("");
    const wert = (w.name || "").trim();
    const res = await fetch(`${API}/auth/profile`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name, salutation, marketplace_name: wert }),
    }).catch(() => null);
    if (!res || !res.ok) { setMarktMsg(t("profile.saveError")); return false; }
    const data = await res.json();
    setMarktStand({ name: wert });
    const updated = { ...user, ...data };
    localStorage.setItem("user", JSON.stringify(updated));
    onUserUpdate?.(updated);
  });
  const [showPw, setShowPw] = useState(false);
  // Die ladbaren Apps kommen vom Server (er holt sie beim Release-Anbieter) —
  // aus dem Browser waere der Aufruf durch die CSP geblockt.
  const [apps, setApps] = useState(null);
  // Die Desktop-Huelle kann eine neue Fassung selbst ueber die alte legen
  // (apps/desktop/main.js). Ohne Huelle bleibt es beim Laden ueber den Link.
  const [appLaeuft, setAppLaeuft] = useState(null);   // 0..100
  const huelle = typeof window !== "undefined" ? window.nuvora : null;
  const appInstallierbar = (key) => {
    if (!huelle || !huelle.updateInstall) return false;
    const passt = { mac_arm: "darwin", mac_intel: "darwin", windows: "win32", linux: "linux" };
    return passt[key] === huelle.platform;
  };
  const appInstallieren = async (p) => {
    setAppLaeuft(0);
    const aus = await huelle.updateInstall(p.datei.url, setAppLaeuft);
    if (!aus || !aus.ok) { setAppLaeuft(null); showAlert((aus && aus.error) || t("appupdate.fehler")); }
    else if (aus.manuell) setAppLaeuft(null);
  };
  useEffect(() => {
    fetch("/api/apps").then((r) => (r.ok ? r.json() : null)).then(setApps).catch(() => {});
  }, []);
  const [adminUsers, setAdminUsers] = useState([]);
  const [adminMsg, setAdminMsg] = useState("");
  const [setup, setSetup] = useState(null);
  // Die installierte Version kommt aus VERSION ("4.1.0"), die neueste als
  // GitHub-Tag ("v4.1.0"). Ein "v" davorzuschreiben ergab deshalb einmal
  // "v4.1.0" und einmal "vv4.1.0". Angezeigt wird die nackte Nummer — das "v"
  // gehoert zum Tag, nicht zur Version.
  const nummer = (s) => String(s || "").replace(/^v/i, "");
  const [versionInfo, setVersionInfo] = useState(null);
  const [versionLoading, setVersionLoading] = useState(true);
  const [adminUsersLoading, setAdminUsersLoading] = useState(true);
  const [newEmail, setNewEmail] = useState("");
  const [emailPw, setEmailPw] = useState("");
  const [emailMsg, setEmailMsg] = useState("");
  const [showEmailForm, setShowEmailForm] = useState(false);
  const [pendingEmail, setPendingEmail] = useState(user.pending_email || "");

  const token = localStorage.getItem("token");
  const isAdmin = istAdmin(user);

  useEffect(() => {
    if (!isAdmin) return;
    fetch(`${API}/auth/admin/users`).then(r => r.ok ? r.json() : []).then(setAdminUsers).finally(() => setAdminUsersLoading(false));
    fetch(`${API}/version`).then(r => r.ok ? r.json() : null).then(setVersionInfo).catch(() => {}).finally(() => setVersionLoading(false));
    fetch(`${API}/admin/setup`).then(r => r.ok ? r.json() : null).then(setSetup).catch(() => {});
  }, [isAdmin]);

  // Update-Kanal und Sprache sind die zwei begründeten Ausnahmen von „ohne
  // Speichern-Knopf geht nichts": beide sind ein UMSCHALTER, kein Formular.
  // Was sie tun, sieht man sofort (die Oberfläche wechselt die Sprache, die
  // Versionsanzeige den Kanal) — ein „Speichern" daneben hieße, dieselbe
  // Entscheidung zweimal zu treffen, und die Speicherleiste stand hier
  // dauerhaft neben einem Reiter, der längst umgeschaltet aussah. Es geht dabei
  // nichts verloren: es gibt keinen zweiten Wert, der zum ersten passen muss.
  const [kanalBusy, setKanalBusy] = useState(false);
  const kanalWechseln = async (ch) => {
    if (kanalBusy || ch === versionInfo?.channel) return;
    setKanalBusy(true); setVersionLoading(true);
    // Sofort umschalten, damit der Reiter der Antwort nicht hinterherhinkt;
    // was der Server meldet, gilt gleich darauf.
    setVersionInfo((v) => (v ? { ...v, channel: ch } : v));
    await fetch(`${API}/version/channel`, alsJson("PUT", { channel: ch })).catch(() => {});
    const d = await fetch(`${API}/version`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (d) setVersionInfo(d);
    setVersionLoading(false); setKanalBusy(false);
  };

  const saveProfile = async (w) => {
    setProfileMsg("");
    const res = await fetch(`${API}/auth/profile`, {
      method: "PUT",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ name, salutation, grade_scale: w.gradeScale, grade_tendency: w.gradeTendency,
                             anwesenheit_default: w.anwDefault,
                             hj1_start: w.hj1 || "", hj2_start: w.hj2 || "", jahr_ende: w.ende || "" }),
    });
    if (res.ok) {
      const data = await res.json();
      await ansichtSichern("bonus_regel", { max_stufen: w.bonus.maxStufen, mindest_nenner: w.bonus.mindestNenner, falsch_zehrt: w.bonus.falschZehrt });
      setProfileMsg(t("profile.saved"));
      setProfilBasis(w);
      const updated = { ...user, ...data };
      localStorage.setItem("user", JSON.stringify(updated));
      onUserUpdate?.(updated);
    } else {
      setProfileMsg(t("profile.saveError"));
      return false;   // Entwurf bleibt offen
    }
  };

  const changePw = async (e) => {
    e.preventDefault();
    setMsg("");
    const res = await fetch(`${API}/auth/change-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ old_password: oldPw, new_password: newPw }),
    });
    if (res.ok) {
      const data = await res.json();
      if (data.token) localStorage.setItem("token", data.token);
      // Passwortmanager (Chrome/Edge) das neue Passwort anbieten. Safari kennt
      // die API nicht — dort haengt das Speichern am echten Formular-Submit,
      // deshalb die Felder nicht sofort leeren (das wuergt den Dialog ab),
      // sondern erst nach kurzer Verzoegerung.
      try {
        if (window.PasswordCredential && user?.email) {
          await navigator.credentials.store(
            new window.PasswordCredential({ id: user.email, password: newPw })
          );
        }
      } catch { /* egal, best effort */ }
      setMsg(t("profile.pwChanged"));
      setTimeout(() => { setOldPw(""); setNewPw(""); }, 1500);
    } else {
      const data = await res.json();
      setMsg(data.detail || t("login.genericError"));
    }
  };

  const changeEmail = async (e) => {
    e.preventDefault();
    setEmailMsg("");
    const res = await fetch(`${API}/auth/change-email`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify({ new_email: newEmail, password: emailPw }),
    });
    const data = await res.json().catch(() => ({}));
    if (res.ok) {
      // Bei res.ok ist die Bestaetigungsmail garantiert verschickt — der Server
      // aendert die Adresse sonst gar nicht erst (503 statt ok).
      setPendingEmail(data.pending_email || newEmail);
      setEmailMsg(t("profile.linkSent"));
      setEmailPw("");
      setShowEmailForm(false);
    } else {
      setEmailMsg(data.detail || t("login.genericError"));
    }
  };

  return (
    <div style={{ ...pageForm }}>
      <h1 style={pageTitle}>{t("nav.profile")}</h1>
      {neuOffen && <LetzteAenderungen onClose={() => setNeuOffen(false)} />}

      {/* Sprungleiste: die Abschnitte sind zugeklappt, und wer etwas sucht, soll
          nicht vier Pfeile durchprobieren. */}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        {[["konto", t("profile.account")], ["unterricht", t("profile.settings")], ...(modulTeile.length ? [["modulteile", t("profile.modulTeile")]] : []),
          ["sofort", t("profile.sofort")], ["apps", t("profile.apps")]].map(([id, l]) => (
          <button key={id} type="button" onClick={() => window.dispatchEvent(new CustomEvent("nuvora:profil-oeffne", { detail: id }))}
            style={{ ...chipStyle, cursor: "pointer", border: "1px solid var(--border2)", background: "var(--card)", fontSize: 13 }}>{l}</button>
        ))}
      </div>

      {/* Selten gebraucht — stand frueher in der Hauptnavigation neben Kurse und Themen. */}
      <div style={{ display: "flex", gap: 16, flexWrap: "wrap", marginBottom: 16, fontSize: 14 }}>
        <Link to="/papierkorb" style={{ color: "var(--accent)" }}>{t("nav.trash")}</Link>
        {istBetreiber(user) && <Link to="/backup" style={{ color: "var(--accent)" }}>{t("nav.backup")}</Link>}
      </div>

      {/* Drei Karten, und jede hat GENAU EINE Art zu speichern: das Konto
          (jede Aenderung ihr eigenes Formular mit eigenem Knopf), der
          Unterricht (ein Entwurf, eine Speicherleiste) und ganz unten die
          Umschalter, die sofort wirken. Vorher lagen Sofort-Umschalter und
          Entwurfsfelder in derselben Karte — man sah einer Zeile nicht an, ob
          sie schon gespeichert war. */}
      <Abschnitt id="konto" titel={t("profile.account")} zu={false}
        kopf={<span style={{ fontSize: 13, color: "var(--text3)", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{user.email}</span>}>
        <div style={{ fontSize: 13, color: "var(--text3)" }}>{t("profile.email")}</div>
        <div style={{ fontSize: 16, fontWeight: 600, color: "var(--text)", marginBottom: 4 }}>{user.email}</div>
        {pendingEmail && (
          <div style={{ fontSize: 12, color: C.warning, marginBottom: 8 }}>
            {t("profile.pending", { email: pendingEmail })}
          </div>
        )}
        {!showEmailForm ? (
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap" }}>
            <button type="button" onClick={() => { setShowEmailForm(true); setEmailMsg(""); }} style={linkBtnKlein}>{t("profile.changeEmail")}</button>
            <button type="button" onClick={() => setShowPw((o) => !o)} style={linkBtnKlein}>{t("profile.changePw")}</button>
          </div>
        ) : (
          <form onSubmit={changeEmail}>
            <input type="email" name="new-email" autoComplete="email" aria-label={t("profile.newEmail")} placeholder={t("profile.newEmail")} value={newEmail} onChange={(e) => setNewEmail(e.target.value)} style={feldStyle} required />
            <input type="password" name="current-password" autoComplete="current-password" aria-label={t("profile.currentPw")} placeholder={t("profile.currentPw")} value={emailPw} onChange={(e) => setEmailPw(e.target.value)} style={feldStyle} required />
            <p style={{ fontSize: 12, color: "var(--text3)", margin: "0 0 10px" }}>
              {t("profile.emailInfo")}
            </p>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="submit" style={btnPrimary}>{t("profile.sendLink")}</button>
              <button type="button" onClick={() => setShowEmailForm(false)} style={btnSecondary}>{t("common.cancel")}</button>
            </div>
          </form>
        )}
        {emailMsg && <div style={{ fontSize: 13, color: emailMsg === t("profile.linkSent") ? C.success : C.danger, marginTop: 8 }}>{emailMsg}</div>}

        {showPw && (
          <form onSubmit={changePw} autoComplete="on" style={{ marginTop: 16, borderTop: "1px solid var(--border)", paddingTop: 16 }}>
            <input type="hidden" name="username" autoComplete="username" value={user?.email || ""} />
            <input type="password" name="current-password" autoComplete="current-password" placeholder={t("profile.oldPw")} value={oldPw} onChange={(e) => setOldPw(e.target.value)}
              style={feldStyle} required />
            <input type="password" name="new-password" autoComplete="new-password" placeholder={t("profile.newPw")} value={newPw} onChange={(e) => setNewPw(e.target.value)}
              style={feldStyle} required />
            {msg && <div style={{ fontSize: 13, color: msg === t("profile.pwChanged") ? C.success : C.danger, marginBottom: 8 }}>{msg}</div>}
            <div style={{ display: "flex", gap: 8 }}>
              <button type="submit" style={btnPrimary}>{t("profile.change")}</button>
              <button type="button" onClick={() => setShowPw(false)} style={btnSecondary}>{t("common.cancel")}</button>
            </div>
          </form>
        )}

        <Zeile label={t("profile.username")} hint={t("profile.usernameHint")}>
          <input placeholder={t("profile.usernamePlaceholder")} value={markt.wert.name}
            aria-label={t("profile.username")}
            onChange={(e) => markt.setz({ name: e.target.value })}
            onKeyDown={(e) => { if (e.key === "Enter" && markt.geaendert) markt.speichern(); }}
            style={{ ...feldStyle, marginBottom: 0, width: 220 }} />
        </Zeile>
        {marktMsg && <div style={{ fontSize: 13, color: C.danger, marginTop: 8 }}>{marktMsg}</div>}
        <Speicherleiste entwurf={markt} style={{ marginTop: 12 }} />
      </Abschnitt>

      {/* Bewusst kein <form>: die Knöpfe der Speicherleiste wären darin
          Submit-Knöpfe, und „Abbrechen" schickte das Formular ab. */}
      <Abschnitt id="unterricht" titel={t("profile.settings")} zu={false}>

        {/* Schuljahr zuerst: die Achse, auf der jede Planung liegt. */}
        <Zeile label={t("profile.schuljahr")} hint={t("profile.schuljahrHint")} block erste>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {[["hj1", t("profile.hj1")], ["hj2", t("profile.hj2")], ["ende", t("profile.jahrEnde")]].map(([feld, label]) => (
              <label key={feld} style={{ display: "flex", flexDirection: "column", gap: 3, fontSize: 12, color: "var(--text2)" }}>
                <span>{label}</span>
                <input type="date" value={profil.wert[feld] || ""} onChange={(e) => profil.setz({ [feld]: e.target.value })}
                  style={{ ...feldStyle, width: 170, marginBottom: 0 }} />
              </label>
            ))}
          </div>
        </Zeile>

        <style>{".nice-num::-webkit-inner-spin-button,.nice-num::-webkit-outer-spin-button{-webkit-appearance:none;margin:0}.nice-num{-moz-appearance:textfield;appearance:textfield}"}</style>
        <Zeile label={t("profile.gradeScale")} hint={t("profile.gradeScaleHint")} block>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {[1, 2, 3, 4, 5].map((g) => (
              <div key={g} style={{ display: "flex", alignItems: "center", gap: 4, padding: "4px 8px", background: "var(--card)", borderRadius: CONTROL_R }}>
                <span style={{ fontSize: 13, fontWeight: 700, color: "var(--text)" }}>{g}</span>
                <span style={{ fontSize: 11, color: "var(--text3)" }}>{t("profile.from")}</span>
                <input className="nice-num"
                  type="number" min="0" max="100" step="1"
                  value={gradeScale[g]}
                  onChange={(e) => profil.setz({ gradeScale: { ...gradeScale, [g]: Math.max(0, Math.min(100, Number(e.target.value))) } })}
                  style={{ ...inputBasis, width: 52, padding: "4px 8px", fontSize: 13, textAlign: "center" }}
                />
                <span style={{ fontSize: 11, color: "var(--text3)" }}>%</span>
              </div>
            ))}
          </div>
        </Zeile>

        <Zeile label={t("profile.gradeTendency")} hint={t("profile.gradeTendencyHint")}>
          <Tabs value={gradeTendency ? "an" : "aus"} onChange={(v) => profil.setz({ gradeTendency: v === "an" })}
            options={[["an", t("profile.gradeTendencyOn")], ["aus", t("profile.gradeTendencyOff")]]} />
        </Zeile>

        {/* Gehoert zu CardVote (Wertung eines Quiz mit E/G) — ohne das Modul ein Schalter fuer nichts. */}
        {modules.some((m) => m.key === "cardvote" && m.active) && (
          <Zeile label={`CardVote: ${t("profile.bonusRegel")}`} hint={t("profile.bonusRegelHint")} block>
            <BonusRegel wert={profil.wert.bonus} onChange={(b) => profil.setz({ bonus: b })} t={t} />
          </Zeile>
        )}

        <Zeile label={t("profile.anwDefault")} hint={t("profile.anwDefaultHint")}>
          <Tabs value={anwDefault} onChange={(v) => profil.setz({ anwDefault: v })}
            options={[["da", t("profile.anwDefaultDa")], ["fehlt", t("profile.anwDefaultFehlt")]]} />
        </Zeile>

        {profileMsg && <div style={{ fontSize: 13, color: profileMsg === t("profile.saved") ? C.success : C.danger, marginTop: 12 }}>{profileMsg}</div>}
        {/* Ohne `immer`: die Leiste erscheint erst, wenn wirklich etwas offen
            ist. Dauerhaft sichtbar stand dort ein Speichern-Knopf, der nichts
            zu speichern hatte. */}
        <Speicherleiste entwurf={profil} style={{ marginTop: 16 }} />
      </Abschnitt>

      {/* Die abschaltbaren Teile ALLER eingeschalteten Module — an einer
          Stelle, und nur hier (siehe CLAUDE.md, Modulregister). Gespeichert
          wird mit der Leiste darunter. Ein Modul erscheint erst, wenn es
          eingeschaltet ist: Schalter fuer etwas, das es nicht gibt, sind
          Rauschen. */}
      {modulTeile.length > 0 && (
        <Abschnitt id="modulteile" titel={t("profile.modulTeile")}>
          {modulTeile.map((m, i) => (
            <Zeile key={m.key} label={m.name} erste={i === 0}>
              {/* Die Schalter aller Module stehen in EINER Spalte: der
                  Kasten nimmt den Rest der Zeile (flex 1), sonst richtet
                  sich seine Breite nach dem laengsten Wort und jedes Modul
                  faengt an einer anderen Stelle an. */}
              <div style={{ flex: 1, display: "grid", gap: 8, justifyItems: "start" }}>
                {m.optionen.map((o) => (
                  <Toggle key={o.key} checked={teile.wert[`${m.key}|${o.key}`] !== false}
                    onChange={(v) => teile.setz({ [`${m.key}|${o.key}`]: v })} label={o.name} />
                ))}
              </div>
            </Zeile>
          ))}
          {teileMsg && <div style={{ fontSize: 13, color: C.danger, marginTop: 8 }}>{teileMsg}</div>}
          <Speicherleiste entwurf={teile} style={{ marginTop: 16 }} />
        </Abschnitt>
      )}

      {/* Was sofort wirkt, steht zusammen und ohne Speicherleiste: die Sprache
          wechselt die Oberflaeche im selben Augenblick, das Tutorial startet.
          Beides sind die begruendeten Ausnahmen von „ohne Speichern-Knopf geht
          nichts" (siehe CLAUDE.md) — in einer eigenen Karte sieht man, dass
          hier eine andere Regel gilt als eine Karte weiter oben. */}
      <Abschnitt id="sofort" titel={t("profile.sofort")} zu={false}>
        {/* Datensparen wirkt sofort und hat keinen zweiten Wert daneben — wie
            Sprache und Update-Kanal eine der begründeten Ausnahmen von der
            Speichern-Regel. Der Hinweis bleibt stehen: dass danach offline
            weniger da ist, sieht man dem Schalter nicht an. */}
        <Zeile label={t("nav.language")} erste>
          <select value={lang} onChange={(e) => setLang(e.target.value)} style={{ ...selectStyle, minWidth: 160 }}>
            {Object.entries(LANGUAGES).map(([code, label]) => (
              <option key={code} value={code}>{label}</option>
            ))}
          </select>
        </Zeile>
        <Zeile label={t("profile.sparsam")} hint={t("profile.sparsamHint")}>
          <Toggle checked={sparsam} onChange={(v) => { setSparsam(v); setzeSparsam(v); }} label="" />
        </Zeile>
        {/* Derselbe Fall: ein Umschalter ohne zweiten Wert, Einstellung des
            Geräts (am Beamer aus, am eigenen Rechner an). */}
        {/* Gerätewahl wie der Melde-Knopf: wirkt sofort, kein zweiter Wert. */}
        <Zeile label={t("profile.beamer")} hint={t("profile.beamerHint")}>
          <select value={beamer} onChange={(e) => { setBeamer(e.target.value); setzeBeamerWahl(e.target.value); }} style={{ ...selectStyle, minWidth: 160 }}>
            <option value="auto">{t("profile.beamerAuto")}</option>
            <option value="an">{t("profile.beamerAn")}</option>
            <option value="aus">{t("profile.beamerAus")}</option>
          </select>
        </Zeile>
        <Zeile label={t("profile.melderKnopf")}>
          <Toggle checked={melderKnopf} onChange={(v) => { setMelderKnopf(v); setzeMelderKnopf(v); }} label="" />
        </Zeile>
      </Abschnitt>

      {/* App laden: derselbe Nuvora-Server, nur in einem eigenen Fenster. Es
          steht hier und nicht in der Fusszeile, weil es zur eigenen
          Arbeitsumgebung gehoert wie die Sprache. Nur Plattformen mit einer
          Datei stehen in der Liste. */}
      <Abschnitt id="apps" titel={t("profile.apps")}>
        {/* Zwei verschiedene Dinge, deshalb zwei Knöpfe: die Tutorial-SEITE zum
            Nachlesen und der Neustart der eingeblendeten Führung. Der Weg zur
            Seite hing bisher in der Fußzeile — dort sucht ihn niemand, und
            neben dem Neustart steht er bei der Frage, zu der er gehört. */}
        <Zeile label={t("profile.letzteAenderungen")} erste>
          <button type="button" onClick={() => setNeuOffen(true)} style={btnSecondary}>{t("profile.letzteAenderungenOeffnen")}</button>
        </Zeile>
        <Zeile label={t("profile.tutorialTitle")}>
          <Link to="/tutorial" style={{ ...btnSecondary, display: "inline-block", textDecoration: "none", marginRight: 8 }}>
            {t("profile.tutorialOpen")}
          </Link>
          <button type="button" onClick={() => {
            try { localStorage.removeItem(`nuvora_onboarded_${user?.id ?? "x"}`); } catch { /* egal */ }
            window.location.href = "/";
          }} style={btnSecondary}>{t("profile.tutorialRestart")}</button>
        </Zeile>
        {/* Der Server schickt nur noch Plattformen, fuer die es eine Datei
            gibt — „In Vorbereitung" stand vorher als Zeile ohne Handgriff da. */}
        {(apps?.plattformen || []).map((p, i) => (
          <Zeile key={p.key} label={p.label} erste={false}
            hint={`${p.datei.name} · ${Math.round((p.datei.size || 0) / 1048576)} MB`}>
            <div style={{ display: "flex", flexDirection: "column", gap: 4 }}>
              {/* In der Desktop-Huelle wird die Fassung DRUEBERGELEGT statt
                  verlinkt — derselbe Weg wie im Update-Hinweis oben. Nur fuer
                  die eigene Plattform: eine Windows-Datei nuetzt einem Mac
                  nichts, und die Huelle wuerde sie ohnehin abweisen. */}
              {appInstallierbar(p.key) ? (
                <button type="button" onClick={() => appInstallieren(p)} disabled={appLaeuft != null}
                  style={{ ...btnSecondary, opacity: appLaeuft != null ? 0.6 : 1 }}>
                  {appLaeuft != null ? `${appLaeuft} %` : t("appupdate.jetzt")}
                </button>
              ) : (
                <a href={p.datei.url} style={{ ...btnSecondary, display: "inline-block", textDecoration: "none" }}>
                  {t("profile.appsLaden")}
                </a>
              )}
            </div>
          </Zeile>
        ))}
        {apps && !(apps.plattformen || []).length && <p style={{ fontSize: 13, color: "var(--text3)", margin: "8px 0 0" }}>{t("profile.appsKeine")}</p>}
      </Abschnitt>

      {isAdmin && (
        <div style={{ marginTop: 24, marginBottom: 24 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 16 }}>
            <span style={sectionLabel}>
              {t("profile.admin")}
            </span>
            <div style={{ height: 1, flex: 1, background: "var(--border2)" }} />
          </div>

          {/* Fehlermeldungen: an/aus und alle ansehen. Sie liegen in der
              Datenbank, nicht im Postfach — deshalb gehoert die Verwaltung
              hierher und nicht in eine Mail-Regel. */}
          <div style={{ ...abschnitt, marginBottom: 16 }}>
            <div style={{ fontSize: 16, fontWeight: 600, color: "var(--text)", marginBottom: 12 }}>{t("bugadmin.titel")}</div>
            <BugAdmin />
          </div>

          {setup && !(setup.smtp && setup.site_json && setup.admin_email && setup.contact_deliverable) && (
            <div style={{ ...abschnitt, marginBottom: 16 }}>
              <div style={{ fontSize: 16, fontWeight: 600, color: "var(--text)", marginBottom: 12 }}>{t("profile.setup")}</div>
              {[["smtp", t("profile.setupSmtp")], ["site_json", t("profile.setupSite")], ["admin_email", t("profile.setupAdminMail")], ["contact_deliverable", t("profile.setupContact")]].map(([k, label]) => (
                <div key={k} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, padding: "4px 0", color: "var(--text)" }}>
                  <span style={{ display: "inline-flex", flexShrink: 0 }}>
                    <Icon d={setup[k] ? ICONS.checkCircle : ICONS.close} size={16}
                      color={setup[k] ? C.success : "var(--text3)"} />
                  </span>
                  <span style={{ color: setup[k] ? "var(--text)" : C.warning }}>{label}</span>
                </div>
              ))}
              {!setup.smtp && <p style={{ fontSize: 12, color: "var(--text3)", marginTop: 8 }}>{t("profile.setupSmtpHint")}</p>}
              {setup.smtp && !setup.contact_deliverable && <p style={{ fontSize: 12, color: "var(--text3)", marginTop: 8 }}>{t("profile.setupContactHint")}</p>}
              {setup.contact_fallback && <p style={{ fontSize: 12, color: C.warning, marginTop: 8, display: "flex", alignItems: "center", gap: 8 }}>
                <Icon d={ICONS.warn} size={13} color={C.warning} />{t("profile.setupContactFallback")}</p>}
              {setup.contact_to && <p style={{ fontSize: 12, color: "var(--text3)", marginTop: 4 }}>{t("profile.setupContactTo", { to: setup.contact_to })}</p>}
            </div>
          )}

          <div style={{ ...abschnitt, marginBottom: 16 }}>
            <div style={{ fontSize: 16, fontWeight: 600, color: "var(--text)", marginBottom: 12 }}>{t("profile.version")}</div>
            {versionLoading ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--text3)" }}>
                <Spinner /> {t("profile.checking")}
              </div>
            ) : versionInfo ? (
              <div style={{ display: "flex", gap: 24, flexWrap: "wrap", alignItems: "flex-start" }}>
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <span style={{ fontSize: 14, color: "var(--text)" }}>{t("profile.installed")} <strong>{nummer(versionInfo.current)}</strong></span>
                    {!versionInfo.update_available && (
                      <Icon d={ICONS.checkCircle} size={16} color={C.success} />
                    )}
                  </div>
                  {versionInfo.update_available && (
                    <div style={{ marginTop: 12, padding: 12, background: "var(--bg2)", border: "1px solid var(--border2)", borderRadius: CONTROL_R, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                      <Icon d={ICONS.download} size={18} color="var(--text)" />
                      <span style={{ fontSize: 14, fontWeight: 600, color: "var(--text)" }}>{t("profile.updateAvailable")} {nummer(versionInfo.latest)}</span>
                      <a href={versionInfo.repo_url} target="_blank" rel="noopener noreferrer" style={{ fontSize: 13, fontWeight: 600, color: "var(--accent)" }}>{t("profile.toGithub")}</a>
                    </div>
                  )}
                </div>
                {versionInfo.channels && (
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <span style={{ fontSize: 13, color: "var(--text3)" }}>{t("profile.channel")}</span>
                    <Tabs value={versionInfo.channel} onChange={kanalWechseln}
                      options={versionInfo.channels.map((ch) => [ch, t(`profile.channel.${ch}`)])} />
                    <InfoDot text={t(`profile.channelHint.${versionInfo.channel}`)} />
                  </div>
                )}
              </div>
            ) : (
              <div style={{ fontSize: 12, color: "var(--text3)" }}>{t("profile.versionFail")}</div>
            )}
          </div>

          <div style={{ ...abschnitt, marginBottom: 0 }}>
            <div style={{ fontSize: 16, fontWeight: 600, color: "var(--text)", marginBottom: 12 }}>{t("profile.accounts")}</div>
            {adminUsersLoading ? (
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--text3)" }}>
                <Spinner /> {t("profile.accountsLoading")}
              </div>
            ) : adminUsers.length === 0 ? (
              <div style={{ fontSize: 13, color: "var(--text3)" }}>{t("profile.noAccounts")}</div>
            ) : (
              <>
                {adminMsg && <div style={{ fontSize: 13, color: adminMsg.includes("Fehler") ? C.danger : C.success, marginBottom: 10 }}>{adminMsg}</div>}
                <div style={{ overflowX: "auto", WebkitOverflowScrolling: "touch" }}>
                {/* Zwei Spalten, kein `minWidth`: die E-Mail nimmt den Platz,
                    rechts stehen Kennzeichen und Handgriffe. Die Wortspalten
                    „Rolle" und „Status" sind weggefallen — sie brachen auf dem
                    Handy mitten im Wort um und sagten in fast jeder Zeile
                    dasselbe. */}
                <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 14 }}>
                  <thead>
                    <tr>
                      <th style={thStyle}>{t("profile.email")}</th>
                      <th style={thStyle}></th>
                    </tr>
                  </thead>
                  <tbody>
                    {adminUsers.map(u => (
                      <tr key={u.id}>
                        <td style={tdStyle}>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                            {/* Nur zwei Dinge sind eine Abweichung vom Normalfall,
                                und beide tragen ihr Wort im `title`: die
                                Administration (Person) und ein Konto, das seine
                                E-Mail noch nicht bestätigt hat (Uhr) — das kann
                                sich nie anmelden. */}
                            {/* Der Titel sitzt am span, nicht am svg: ein
                                title-Attribut am SVG zeigt nicht jeder Browser. */}
                            {u.admin && <span title={t("profile.roleAdmin")} style={{ display: "inline-flex" }}>
                              <Icon d={ICONS.user} size={15} color={C.info} /></span>}
                            {!u.email_verified && <span title={t("profile.unverified")} style={{ display: "inline-flex" }}>
                              <Icon d={ICONS.clock} size={15} color={C.warning} /></span>}
                            {u.email}
                          </span>
                        </td>
                        <td style={{ ...tdStyle, textAlign: "right", whiteSpace: "nowrap" }}>
                          {/* Ernennen und zurücknehmen. Nicht am ersten Konto
                              (ohne es käme niemand mehr an die Verwaltung) und
                              nicht am eigenen — wer sich selbst herabstuft,
                              steht danach vor einer Seite, die er nicht mehr
                              öffnen darf. */}
                          {!u.fest && u.id !== user.id && (
                            <button
                              className="icon-btn"
                              title={u.admin ? t("profile.roleRevoke") : t("profile.roleGrant")}
                              aria-label={u.admin ? t("profile.roleRevoke") : t("profile.roleGrant")}
                              onClick={async () => {
                                // Wie beim Loeschen: die Administration bestaetigt
                                // sich mit dem EIGENEN Passwort — eine offene
                                // Sitzung allein ernennt niemanden.
                                const pw = await askPrompt(t("profile.deleteUserPassword"), { typ: "password" });
                                if (!pw) return;
                                const res = await fetch(`${API}/auth/admin/users/${u.id}/admin`,
                                  alsJson("PUT", { admin: !u.admin, password: pw }));
                                if (res.ok) setAdminUsers(adminUsers.map((x) => (x.id === u.id ? { ...x, admin: !u.admin } : x)));
                                else {
                                  const d = await res.json().catch(() => null);
                                  setAdminMsg(d?.detail || t("common.error"));
                                }
                              }}
                              style={{ ...iconBtn, border: "1px solid var(--border2)", borderRadius: CONTROL_R, marginRight: 8 }}
                            ><Icon d={u.admin ? ICONS.userMinus : ICONS.userPlus} size={15} /></button>
                          )}
                          {u.id !== 1 && u.id !== user.id && (
                            <button
                              title={t("profile.deleteUser")}
                              aria-label={t("profile.deleteUser")}
                              onClick={async () => {
                                if (!await askConfirm(t("profile.deleteUserConfirm", { email: u.email }))) return;
                                // Das EIGENE Passwort — nicht das des Kontos: die
                                // Administration bestaetigt sich, nicht das Opfer.
                                // Eine uebernommene Sitzung (offener Rechner im
                                // Lehrerzimmer) reicht damit nicht mehr aus.
                                const pw = await askPrompt(t("profile.deleteUserPassword"), { typ: "password" });
                                if (!pw) return;
                                const res = await fetch(`${API}/auth/admin/users/${u.id}/delete`, alsJson("POST", { password: pw }));
                                if (res.ok) {
                                  setAdminUsers(adminUsers.filter(x => x.id !== u.id));
                                  setAdminMsg(t("profile.deleted", { email: u.email }));
                                } else {
                                  const d = await res.json().catch(() => null);
                                  setAdminMsg(d?.detail || t("common.error"));
                                }
                              }}
                              style={{ ...iconBtn, border: "1px solid var(--border2)", borderRadius: CONTROL_R }}
                            ><TrashIcon size={15} /></button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                </div>
              </>
            )}
          </div>
        </div>
      )}

      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button onClick={async () => {
          const res = await fetch(`${API}/me/export`, { headers: { Authorization: `Bearer ${token}` } }).catch(() => null);
          if (!res || !res.ok) { showAlert(t("profile.exportError")); return; }
          const blob = await res.blob();
          const a = document.createElement("a");
          a.href = URL.createObjectURL(blob);
          a.download = dateiname(`nuvora-export-${new Date().toISOString().slice(0, 10)}.json`);
          a.click();
          URL.revokeObjectURL(a.href);
        }} style={btnSecondary}>{t("profile.exportData")}</button>
        <button onClick={onLogout} style={{ ...btnPrimary, background: C.danger }}>{t("profile.logout")}</button>
        <button onClick={async () => {
          const pw = await askPrompt(t("profile.deletePwPrompt"), { typ: "password" });
          if (!pw) return;
          if (!await askConfirm(t("profile.deleteConfirm"))) return;
          const res = await fetch(`${API}/auth/delete-account`, {
            method: "POST",
            headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
            body: JSON.stringify({ password: pw }),
          });
          if (res.ok) {
            // Das Konto ist weg — dann darf im Browser erst recht nichts
            // liegen bleiben.
            await raeumeBrowser();
            location.reload();
          } else {
            const data = await res.json();
            showAlert(data.detail || t("login.genericError"));
          }
        // Polster wie bei den uebrigen Textknoepfen: ohne es war „Konto
        // löschen" 16 px hoch und stand neben dem 34 px hohen „Abmelden".
        }} style={{ display: "flex", alignItems: "center", gap: 8, background: "none", border: "none", color: C.danger, fontSize: 13, cursor: "pointer", padding: "10px 0", margin: "-10px 0" }}>
          <TrashIcon size={14} /> {t("profile.deleteUser")}
        </button>
      </div>
    </div>
  );
}

// Abgeleitet, nicht neu gebaut: hiess frueher `inputStyle` und ueberschattete
// damit den gleichnamigen Stil aus Icons.jsx — beim Lesen war nicht zu sehen,
// welcher gilt. Formularseiten duerfen abweichen (volle Breite, Abstand nach
// unten), aber die Grundform kommt aus der einen Quelle.
const feldStyle = {
  ...inputBasis,
  display: "block", width: "100%", marginBottom: 10, maxWidth: 340,
};



// `linkBtn` aus Icons.jsx, eine Stufe kleiner (13 statt 14). Abgeleitet und
// anders benannt: die lokale Fassung hiess frueher genauso und ueberschattete
// den Baustein.
const linkBtnKlein = { ...linkBtn, fontSize: 13, fontWeight: 500 };

// Kopf und Zelle müssen dieselbe Ausrichtung haben: `th`/`td` aus Icons.jsx
// stehen beide auf "center", der Kopf hier auf "left" — dadurch sah die
// E-Mail-Spalte eingerückt aus, während die Überschrift links stand.
const thStyle = { ...thBasis,
  textAlign: "left", padding: "6px 8px", borderBottom: "1px solid var(--border2)",
  color: "var(--text3)", fontSize: 12, fontWeight: 600,
};

const tdStyle = { ...tdBasis,
  textAlign: "left", padding: "8px 8px", borderBottom: "1px solid var(--border)",
  color: "var(--text)", overflowWrap: "anywhere",
};

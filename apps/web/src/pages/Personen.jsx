import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import {
  pageApp, pageTitle, cardStyle, panelStyle, badge, Icon, ICONS,
  COLORS as C, sectionLabel, toolbarInput, toolbarIconBtn, AddButton,
} from "../components/Icons.jsx";
import Werkzeugleiste, { MehrMenu } from "../components/Werkzeugleiste.jsx";
import SuchSelect from "../components/SuchSelect.jsx";
import Portrait from "../components/Portrait.jsx";
import SchuelerAngaben from "../components/SchuelerAngaben.jsx";
import PersonFoerderLinks from "../components/PersonFoerderLinks.jsx";
import BildZuschnitt from "../components/BildZuschnitt.jsx";
import { oeffentlicheBasis } from "../core/basis.js";
import { dateiWaehlen, btnSecondary, btnSmall, iconBtn, Modal } from "../components/Icons.jsx";
import NamenFelder from "../components/NamenFelder.jsx";
import { anzeigeName, nameAusEingabe } from "../core/namen.js";
import { useLanguage } from "../i18n";
import { askConfirm, showAlert } from "../core/dialog.jsx";

// Ein Kind, nicht eine Zeile in einer Liste.
//
// Der Grund für diese Seite steht im Datenmodell: bis zur Personen-Ebene war
// dieselbe Anna in „7.5 LZ" und „7.5 Mathematik" zweimal vorhanden, und die
// Frage „wie steht sie insgesamt da?" ließ sich nur beantworten, indem man
// Namen verglich. Hier steht jedes Kind einmal — und darunter, was in seinen
// Kursen zusammenkommt.
//
// Gerechnet wird nichts eigenes: der Themenstand kommt vom Server, der ihn aus
// derselben Quelle holt wie die Schülerseite. Zwei Rechnungen wären zwei
// Wahrheiten.
// Note 1..6 in eine Farbe — dieselbe Dreiteilung wie ueberall (gut/mittel/schwach).
const noteFarbe = (n) => (n <= 2.5 ? C.success : n <= 4.4 ? C.warning : C.danger);

// Woraus eine Kursnote entsteht — und wie sie dorthin gekommen ist.
//
// Beides ist GEHOLT, nicht gerechnet: die Oberkategorien kommen aus derselben
// Zusammenfassung wie das Notenbuch (`_summarize`), der Verlauf aus
// `app/notenverlauf.py`. Zwei Rechnungen waeren zwei Wahrheiten.
//
// Der Verlauf haengt am Kurs, nicht am Halbjahr — die Erhebungen tragen ihr
// Datum, und eine zweite Grenze daneben waere eine Aussage, die die Quelle
// gar nicht macht.
function NotenDetail({ teil, hj, t }) {
  const zus = (teil.zusammensetzung || {})[hj] || [];
  const verlauf = teil.verlauf || [];
  return (
    <div style={{ ...panelStyle, padding: 12, marginBottom: 8 }}>
      <div style={{ ...sectionLabel, margin: "0 0 6px" }}>{t("personen.zusammensetzung")}</div>
      {zus.length === 0 ? (
        <p style={{ fontSize: 13, color: "var(--text3)", margin: 0 }}>{t("personen.keineTeilnoten")}</p>
      ) : (
        <div style={{ display: "grid", gap: 4 }}>
          {zus.map((s, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <span style={{ flex: 1, minWidth: 0 }}>{s.name}</span>
              <span style={{ fontSize: 12, color: "var(--text3)" }}>{Math.round(s.gewicht)} %</span>
              {s.note == null ? (
                <span style={{ fontSize: 12, color: "var(--text3)" }}>—</span>
              ) : (
                <span style={badge(noteFarbe(s.note))}>{String(Math.round(s.note * 10) / 10).replace(".", ",")}</span>
              )}
            </div>
          ))}
        </div>
      )}

      <div style={{ ...sectionLabel, margin: "12px 0 6px" }}>{t("personen.verlauf")}</div>
      {verlauf.length === 0 ? (
        <p style={{ fontSize: 13, color: "var(--text3)", margin: 0 }}>{t("personen.keinVerlauf")}</p>
      ) : (
        <div style={{ display: "grid", gap: 4 }}>
          {verlauf.map((v, i) => (
            <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
              <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                {v.name}
              </span>
              <span style={{ fontSize: 12, color: "var(--text3)" }}>
                {v.date ? new Date(v.date).toLocaleDateString() : ""}
              </span>
              <span style={{ fontSize: 12, color: "var(--text3)" }}>{Math.round(v.pct)} %</span>
              {v.note != null && (
                <span style={badge(noteFarbe(v.note))}>{String(v.note).replace(".", ",")}</span>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

export default function Personen() {
  const { t } = useLanguage();
  const [liste, setListe] = useState([]);
  const [suche, setSuche] = useState("");
  // Aus der Auswertung kommt man mit ?person=<id> direkt zu einem Kind — der
  // Sprung soll dort landen, wo die Antwort steht, nicht in der Liste.
  const [params] = useSearchParams();
  const [offen, setOffen] = useState(null);
  const [stand, setStand] = useState(null);
  // Welche Kursnote ist aufgeklappt? Eine zur Zeit — zwei offene Kaesten
  // untereinander beantworten dieselbe Frage zweimal.
  const [noteOffen, setNoteOffen] = useState(null);

  useEffect(() => {
    fetch("/api/personen").then((r) => (r.ok ? r.json() : [])).then((d) => {
      const liste = Array.isArray(d) ? d : [];
      setListe(liste);
      const ziel = Number(params.get("person"));
      const p = ziel && liste.find((x) => x.id === ziel);
      if (p) {
        // Aus einem Link: oeffnen (nie zuklappen) und ins Bild holen — in einer
        // langen Liste stand die Person sonst aufgeklappt, aber ausser Sicht.
        zeigen(p, true);
        setTimeout(() => document.getElementById(`person-${p.id}`)?.scrollIntoView({ block: "start" }), 50);
      }
    }).catch(() => {});
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const zeigen = async (p, nurOeffnen = false) => {
    if (offen === p.id && !nurOeffnen) { setOffen(null); return; }
    setOffen(p.id);
    setStand(null);
    const d = await fetch(`/api/personen/${p.id}/auswertung`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    setStand(d);
  };

  // Foto und Name gehoeren der PERSON (nicht ihrer Zeile in einer Liste) —
  // deshalb gehen sie an /api/personen, und der Name wandert von dort auf alle
  // Listenzeilen.
  const [nameEdit, setNameEdit] = useState(null);   // { id, wert }
  // Zaehler, der die Portraits nach einem Foto-Wechsel neu laden laesst (der
  // Browser haelt sonst das alte Bild unter derselben Adresse fest). Er wurde
  // hochgezaehlt, aber nirgends gelesen — das Bild blieb also stehen. Jetzt
  // haengt er als `key` am Portrait: ein neuer Schluessel heisst neues Element,
  // und damit wird das Bild neu geholt.
  const [fotoVer, setFotoVer] = useState(0);
  const [qr, setQr] = useState(null);               // { token, name }
  const [kurse, setKurse] = useState([]);
  const [neuName, setNeuName] = useState("");
  useEffect(() => { fetch("/api/kurse").then((r) => (r.ok ? r.json() : [])).then((d) => setKurse(Array.isArray(d) ? d : [])).catch(() => {}); }, []);

  // Ein Kind anlegen, ohne zuerst einen Kurs auszusuchen: wer mitten im
  // Halbjahr zuzieht, sitzt noch in keiner Liste. Die Zugehörigkeiten kommen
  // danach, im Detail.
  const personAnlegen = async () => {
    // „Nachname, Vorname" und aus Excel kopierte Spalten werden erkannt (core/namen.js).
    const name = nameAusEingabe(neuName);
    if (!name) return;
    const r = await fetch("/api/personen", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
    }).catch(() => null);
    if (!r || !r.ok) return;
    setNeuName("");
    const d = await fetch("/api/personen").then((x) => (x.ok ? x.json() : [])).catch(() => []);
    setListe(Array.isArray(d) ? d : []);
  };

  const inKurs = async (personId, kursId) => {
    await fetch(`/api/personen/${personId}/kurse/${kursId}`, { method: "POST" }).catch(() => {});
    nachladen(personId);
  };
  const [basis, setBasis] = useState("");
  useEffect(() => { oeffentlicheBasis().then(setBasis).catch(() => {}); }, []);

  const nachladen = async (id) => {
    const d = await fetch(`/api/personen/${id}/auswertung`).then((r) => (r.ok ? r.json() : null)).catch(() => null);
    if (d) setStand(d);
    fetch("/api/personen").then((r) => (r.ok ? r.json() : [])).then((d2) => setListe(Array.isArray(d2) ? d2 : []));
  };

  // Eine Person loeschen — der Server laesst das nur zu, solange sie in keinem
  // Kurs mehr steht (entschieden am 14.09.2026: der bequeme Knopf haette Noten,
  // Karten und Anwesenheit aus jedem Kurs mitgenommen, und zwar leise). Seine
  // Absage nennt die Kurse; sie wird hier wortwoertlich gezeigt, statt sie in
  // ein allgemeines „ging nicht" zu uebersetzen.
  const personLoeschen = async (p) => {
    if (!(await askConfirm(t("personen.loeschenFrage", { name: p.name })))) return;
    const r = await fetch(`/api/personen/${p.id}`, { method: "DELETE" }).catch(() => null);
    if (r && r.status === 409) {
      const d = await r.json().catch(() => null);
      await showAlert(d?.detail || t("common.error"));
      return;
    }
    if (!r || !r.ok) { await showAlert(t("common.error")); return; }
    setOffen(null);
    setStand(null);
    fetch("/api/personen").then((x) => (x.ok ? x.json() : [])).then((d) => setListe(Array.isArray(d) ? d : []));
  };

  const nameSpeichern = async () => {
    if (!nameEdit || !nameEdit.wert.trim()) { setNameEdit(null); return; }
    await fetch(`/api/personen/${nameEdit.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: nameEdit.wert.trim() }),
    }).catch(() => {});
    setNameEdit(null);
    nachladen(nameEdit.id);
  };

  // Erst zuschneiden, dann hochladen — dieselbe Maske wie im Kurs
  // (components/BildZuschnitt.jsx). Ohne sie landete ein Handyfoto im
  // Hochformat in einem quadratischen Rahmen, und vom Kind war der Pullover zu
  // sehen.
  const [zuschnitt, setZuschnitt] = useState(null);   // { personId, datei }
  const fotoSetzen = (id) => dateiWaehlen((datei) => setZuschnitt({ personId: id, datei }), "image/*");

  // Und das BESTEHENDE Foto noch einmal zuschneiden, ohne es neu zu suchen:
  // beim ersten Mal sitzt der Ausschnitt selten, und wer dafuer das Bild vom
  // Handy noch einmal heraussuchen muss, laesst es. Geholt wird das
  // gespeicherte Bild und als Datei in dieselbe Maske gegeben.
  const fotoZuschneiden = async (id) => {
    const r = await fetch(`/api/personen/${id}/photo`).catch(() => null);
    if (!r || !r.ok) return;
    const blob = await r.blob();
    setZuschnitt({ personId: id, datei: new File([blob], "foto.jpg", { type: blob.type || "image/jpeg" }) });
  };

  const fotoHochladen = async (id, quadrat) => {
    const daten = new FormData();
    daten.append("file", quadrat);
    await fetch(`/api/personen/${id}/photo`, { method: "POST", body: daten }).catch(() => {});
    setFotoVer((v) => v + 1);
    nachladen(id);
  };

  const fotoWeg = async (id) => {
    await fetch(`/api/personen/${id}/photo`, { method: "DELETE" }).catch(() => {});
    setFotoVer((v) => v + 1);
    nachladen(id);
  };

  const gefiltert = liste.filter((p) => !suche.trim()
    || p.name.toLowerCase().includes(suche.trim().toLowerCase())
    || (p.kurse || []).some((k) => k.toLowerCase().includes(suche.trim().toLowerCase())));

  return (
    <div style={pageApp}>
      <h1 style={pageTitle}>{t("personen.titel")}</h1>
      {/* Links die Suche (was gerade gezeigt wird), daneben der eine
          haeufige Handgriff: ein Kind anlegen. */}
      <Werkzeugleiste style={{ marginBottom: 16 }}
        links={<input data-tour="personen-suche" value={suche} onChange={(e) => setSuche(e.target.value)} placeholder={t("personen.suche")}
          aria-label={t("personen.suche")} style={{ ...toolbarInput, flex: "1 1 200px", minWidth: 0, maxWidth: 320 }} />}>
        <input data-tour="personen-neu" value={neuName} onChange={(e) => setNeuName(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter") personAnlegen(); }}
          placeholder={t("personen.neuName")} aria-label={t("personen.neuName")}
          style={{ ...toolbarInput, flex: "1 1 160px", minWidth: 0, maxWidth: 240 }} />
        <AddButton onClick={personAnlegen} disabled={!neuName.trim()} title={t("personen.neu")}
          style={{ opacity: neuName.trim() ? 1 : 0.5 }} />
      </Werkzeugleiste>

      {liste.length === 0 && <p style={{ fontSize: 14, color: "var(--text3)" }}>{t("personen.leer")}</p>}

      {gefiltert.map((p) => (
        <div key={p.id} id={`person-${p.id}`} style={{ ...cardStyle, padding: 12, marginBottom: 8, scrollMarginTop: 72 }}>
          {/* Name UND Bild öffnen dasselbe: die Person. Ein eigener Knopf
              „Auswertung" daneben war ein dritter Weg zum selben Ort — und die
              Zeile stand voller Angaben (Kurs, E/G), die man beim Suchen nicht
              liest, auf dem Handy aber umbricht. */}
          <button data-tour="personen-kind" onClick={() => zeigen(p)}
            style={{ display: "flex", alignItems: "center", gap: 12, width: "100%",
              border: "none", background: "none", padding: 0, cursor: "pointer", textAlign: "left" }}>
            <Portrait key={`${p.id}-${fotoVer}`} student={{ id: p.id, name: p.name, has_photo: p.has_photo }} size={34} form="eckig" quelle="person" />
            <span style={{ fontWeight: 600, flex: 1, minWidth: 0, color: "var(--text)" }}>{anzeigeName(p.name)}</span>
            <span style={{ color: "var(--text3)", display: "inline-flex",
              transform: offen === p.id ? "rotate(90deg)" : "none", transition: "transform .15s" }}>
              <Icon d={ICONS.open} size={14} />
            </span>
          </button>

          {offen === p.id && (
            <div style={{ ...panelStyle, padding: 12, marginTop: 12 }}>
              {!stand && <p style={{ fontSize: 13, color: "var(--text3)", margin: 0 }}>{t("common.loading")}</p>}
              {stand && (
                <>
                  {/* Die Angaben zur Person stehen HIER — beim Namen, nicht in
                      jeder Zeile der Liste. */}
                  <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
                    {/* Kein E/G-Abzeichen über den Kursnamen: das Niveau gilt je
                        Kurs, und über einer Liste aus vier Kursen behauptet ein
                        einzelnes „G" etwas, das so nicht stimmt. */}
                    <span style={{ fontSize: 12, color: "var(--text3)", flex: 1, minWidth: 0 }}>{(p.kurse || []).join(" · ")}</span>
                    {/* Bild und Name gehören der Person — hier sind sie
                        änderbar, statt dass man dafür in eine Liste geht, in
                        der dasselbe Kind noch einmal steht. */}
                    <button onClick={() => fotoSetzen(p.id)} className="icon-btn" style={toolbarIconBtn}
                      title={t("personen.fotoSetzen")} aria-label={t("personen.fotoSetzen")}>
                      <Icon d={ICONS.camera} size={16} />
                    </button>
                    <button onClick={() => setNameEdit({ id: p.id, wert: p.name })} className="icon-btn" style={toolbarIconBtn}
                      title={t("personen.nameAendern")} aria-label={t("personen.nameAendern")}>
                      <Icon d={ICONS.edit} size={16} />
                    </button>
                    {/* Seltenes und Gefaehrliches im Menue — Loeschen sortiert
                        sich dort selbst nach unten. */}
                    <MehrMenu eintraege={[
                      p.has_photo && { key: "zuschnitt", label: t("personen.fotoZuschnitt"), icon: ICONS.fit, onClick: () => fotoZuschneiden(p.id) },
                      p.has_photo && { key: "fotoweg", label: t("personen.fotoWeg"), icon: ICONS.image, onClick: () => fotoWeg(p.id) },
                      { key: "loeschen", label: t("personen.loeschen"), icon: ICONS.trash, gefahr: true, onClick: () => personLoeschen(p) },
                    ].filter(Boolean)} />
                  </div>
                  {nameEdit && nameEdit.id === p.id && (
                    <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                      <NamenFelder wert={nameEdit.wert} autoFocus onChange={(v) => setNameEdit({ ...nameEdit, wert: v })} onEnter={nameSpeichern} />
                      <button onClick={nameSpeichern} style={{ ...btnSecondary, ...btnSmall }}>{t("common.save")}</button>
                      {/* Abbrechen sichtbar, nicht nur auf Escape: eine Zeile,
                          aus der man nur mit einer Taste herauskommt, ist auf
                          dem Tablet eine Sackgasse. */}
                      <button onClick={() => setNameEdit(null)} className="icon-btn" style={iconBtn}
                        title={t("common.abort")} aria-label={t("common.abort")}>
                        <Icon d={ICONS.close} size={16} />
                      </button>
                    </div>
                  )}

                  {/* Förderbedarf, Niveau, Notiz — dieselbe Maske wie überall
                      (components/SchuelerAngaben.jsx). Sie schreibt auf ALLE
                      Zeilen der Person; die Kurs-Maßnahmen bleiben am Kurs und
                      werden deshalb hier nicht angeboten. */}
                  {(stand.teile || [])[0] && (
                    <div style={{ marginBottom: 12 }}>
                      <div style={{ ...sectionLabel, margin: "0 0 6px" }}>{t("personen.angaben")}</div>
                      {/* Niveau, Förderschwerpunkte und Notiz gehören der Person
                          und stehen deshalb einmal oben — ohne `kursId`, damit
                          die NACHTEILSAUSGLEICHE hier gar nicht erst auftauchen:
                          die hängen am Kurs (mehr Zeit in Mathe heißt nicht
                          dasselbe wie in Sport) und werden dort gepflegt. */}
                      <SchuelerAngaben studentId={stand.teile[0].student_id} ohneNiveau t={t} />
                    </div>
                  )}
                  <PersonFoerderLinks personId={p.id} />
                  {/* In welchen Kurs gehört das Kind? Hier, beim Kind — der
                      andere Weg (im Kurs suchen) bleibt: beides führt zur
                      selben Zugehörigkeit. */}
                  {kurse.length > 0 && (
                    <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 12, flexWrap: "wrap" }}>
                      <span style={{ fontSize: 13, color: "var(--text3)" }}>{t("personen.inKurs")}</span>
                      <SuchSelect value="" onChange={(v) => { if (v) inKurs(p.id, Number(v)); }}
                        leerLabel={t("personen.kursWaehlen")} style={{ minWidth: 0, maxWidth: 280 }}
                        optionen={kurse.filter((k) => !(stand.teile || []).some((teil) => teil.kurs === k.name))
                          .map((k) => ({ wert: String(k.id), label: k.name }))} />
                    </div>
                  )}
                  {(stand.teile || []).length === 0 && (
                    <p style={{ fontSize: 13, color: "var(--text3)", margin: 0 }}>{t("personen.nochNichts")}</p>
                  )}
                  {(stand.teile || []).map((teil) => (
                    /* Schlüssel aus Zeile UND Kurs: dieselbe Zeile steht in
                       mehreren Kursen (Kurs aus einem anderen entwickelt), und
                       die Zeilennummer allein wäre dann zweimal derselbe Key. */
                    <div key={`${teil.student_id}-${teil.kurs_id || teil.class_id}`} style={{ marginBottom: 12 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", margin: "0 0 6px" }}>
                        <span style={{ ...sectionLabel, margin: 0 }}>{teil.kurs || "—"}</span>
                        {/* Die Noten dieses Kurses, beide Halbjahre — geholt
                            aus derselben Rechnung wie das Notenbuch. Ein
                            früheres Halbjahr steht damit neben dem laufenden:
                            das ist der Verlauf, nach dem man ein Kind ansieht. */}
                        {["1", "2"].map((hj) => {
                          const wert = (teil.noten || {})[hj];
                          if (wert == null) return null;
                          const schluessel = `${teil.student_id}-${teil.kurs_id || teil.class_id}-${hj}`;
                          const auf = noteOffen === schluessel;
                          return (
                            <button key={hj} onClick={() => setNoteOffen(auf ? null : schluessel)}
                              style={{ ...badge(C.info), border: "none", cursor: "pointer", fontFamily: "inherit" }}
                              title={`${t(`noten.term${hj}`)} — ${t("personen.notenDetail")}`} aria-expanded={auf}>
                              {hj}. HJ: {String(wert).replace(".", ",")}
                            </button>
                          );
                        })}
                        {/* Fehlzeiten und Verspätungen dieses Kurses. Sie
                            gehören neben die Noten: „drei Verspätungen" erklärt
                            oft mehr als die Zahl daneben. */}
                        {teil.anwesenheit && (
                          <>
                            {teil.anwesenheit.fehlt > 0 && (
                              <span style={badge(C.danger)} title={t("anwesenheit.fehlt")}>{teil.anwesenheit.fehlt}× {t("anwesenheit.fehltShort")}</span>
                            )}
                            {teil.anwesenheit.spaet > 0 && (
                              <span style={badge(C.warning)} title={t("anwesenheit.spaet")}>{teil.anwesenheit.spaet}× {t("anwesenheit.spaetShort")}</span>
                            )}
                            {teil.anwesenheit.entsch > 0 && (
                              <span style={badge(C.info)} title={t("anwesenheit.entsch")}>{teil.anwesenheit.entsch}× {t("anwesenheit.entschShort")}</span>
                            )}
                          </>
                        )}
                        <span style={{ flex: 1 }} />
                        {/* Der ausgeteilte Zugang: derselbe QR, den das Kind im
                            Ordner hat — hier zum Nachdrucken, ohne den Umweg
                            über die Klassenliste. */}
                        {teil.token && (
                          <button onClick={() => setQr({ token: teil.token, name: p.name })}
                            style={{ ...btnSecondary, ...btnSmall }}>{t("personen.qr")}</button>
                        )}
                      </div>
                      {/* Aufgeklappte Kursnote: woraus sie entsteht und wie
                          sie sich entwickelt hat. */}
                      {["1", "2"].map((hj) => (
                        noteOffen === `${teil.student_id}-${teil.kurs_id || teil.class_id}-${hj}`
                          ? <NotenDetail key={hj} teil={teil} hj={hj} t={t} />
                          : null
                      ))}
                      {(teil.themen || []).length === 0 ? (
                        <p style={{ fontSize: 13, color: "var(--text3)", margin: 0 }}>{t("personen.keineThemen")}</p>
                      ) : (
                        <div style={{ display: "grid", gap: 4 }}>
                          {(teil.themen || []).slice(0, 8).map((th, i) => (
                            <div key={i} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                              <span style={{ flex: 1, minWidth: 0 }}>{th.thema || th.name || "—"}</span>
                              {th.pct == null ? (
                                <span style={{ fontSize: 12, color: "var(--text3)" }}>{t("personen.zuWenig")}</span>
                              ) : (
                                <span style={{ ...badge(th.pct >= 75 ? C.success : th.pct >= 50 ? C.warning : C.danger) }}>
                                  {Math.round(th.pct)} %
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </>
              )}
            </div>
          )}
        </div>
      ))}

      {zuschnitt && (
        <BildZuschnitt datei={zuschnitt.datei}
          onAbbruch={() => setZuschnitt(null)}
          onFertig={(quadrat) => { const pid = zuschnitt.personId; setZuschnitt(null); fotoHochladen(pid, quadrat); }} />
      )}

      {/* QR groß: der Zettel für den Ordner. Die Adresse kommt aus SITE_URL
          (core/basis.js) — `location.origin` wäre im Schulnetz die LAN-Adresse
          und außerhalb tot. */}
      {qr && (
        <Modal onClose={() => setQr(null)} width={360} label={qr.name}>
          <h3 style={{ fontSize: 16, fontWeight: 700, marginBottom: 12 }}>{qr.name}</h3>
          <img src={`/api/karten/qr/${qr.token}.png${basis ? `?base=${encodeURIComponent(basis)}` : ""}`}
            alt={qr.name} style={{ width: "100%", maxWidth: 260, display: "block", margin: "0 auto" }} />
          <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
            <span style={{ flex: 1 }} />
            <button onClick={() => setQr(null)} style={btnSecondary}>{t("common.close")}</button>
          </div>
        </Modal>
      )}
    </div>
  );
}

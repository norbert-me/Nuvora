import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  AddButton, Icon, ICONS, COLORS as C, CONTROL_R, badge, btnPrimary, btnSecondary, btnSmall,
  dateiWaehlen, iconBtn, inputStyle, NiveauToggle, sectionLabel, toolbarIconBtn,
} from "./Icons.jsx";
import Portrait from "./Portrait.jsx";
import SchuelerAngaben from "./SchuelerAngaben.jsx";
import BildZuschnitt from "./BildZuschnitt.jsx";
import { askConfirm } from "../core/dialog.jsx";
import NamenFelder from "./NamenFelder.jsx";
import { anzeigeName, nameAusEingabe, teileName } from "../core/namen.js";
import { sende } from "../core/melden.js";
import { alsJson } from "../core/melden.js";
import { useLanguage } from "../i18n";

// Die Kinder eines Kurses — dort gepflegt, wo man mit ihnen arbeitet.
//
// Bis hierher gab es dafür nur die Klassenmaske: eine zweite Liste neben dem
// Kurs, in dem der Unterricht stattfindet. Der Kurs wird die Bedienebene
// (Umbau vom 06.09.2026); die Klasse bleibt vorerst der Träger im Hintergrund,
// weil `students.class_id` an Noten, Karten und Scans hängt.
//
// Sortiert wird per Ziehen, und zwar `position` — NICHT die Kartennummer: die
// steht auf einer gedruckten Karte und wird von jedem Scan referenziert.
export default function KursKinder({ kursId, niveauAktiv = false, t: tProp }) {
  const { t } = useLanguage();
  const text = tProp || t;
  const [liste, setListe] = useState([]);
  const [neu, setNeu] = useState("");
  const [offen, setOffen] = useState(null);
  const navigate = useNavigate();
  const [zieht, setZieht] = useState(null);
  const [ueber, setUeber] = useState(null);
  const [zuschnitt, setZuschnitt] = useState(null);   // { personId, datei }
  const [importOffen, setImportOffen] = useState(false);
  const [importText, setImportText] = useState("");

  const laden = () => fetch(`/api/kurse/${kursId}/kinder`)
    .then((r) => (r.ok ? r.json() : [])).then((d) => setListe(Array.isArray(d) ? d : [])).catch(() => {});
  useEffect(() => { laden(); /* eslint-disable-next-line */ }, [kursId]);

  // E/G stand im Dialog des Kindes; seit der Name zur Person fuehrt, ging es im Kurs nirgends mehr.
  const niveauSetzen = async (kind, niveau) => {
    setListe((l) => l.map((x) => (x.student_id === kind.student_id ? { ...x, niveau } : x)));
    const ok = await sende(`/api/classes/students/${kind.student_id}`, alsJson("PATCH", { niveau }), text("classes.editStudent"));
    if (!ok) laden();
  };

  const anlegen = async () => {
    const name = neu.trim();
    if (!name || !teileName(name).vorname) return;
    const r = await fetch(`/api/kurse/${kursId}/kinder`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name }),
    }).catch(() => null);
    if (r && r.ok) { setNeu(""); laden(); }
  };

  // Das Foto gehört der Person — nicht der Zeile, in der sie gerade steht;
  // deshalb geht es an /api/personen. Umbenannt wird hier nicht mehr: der Name
  // gehört ebenfalls der Person und wird unter „Personen" gepflegt.
  const fotoWaehlen = (kind) => {
    if (!kind.person_id) return;
    dateiWaehlen((datei) => setZuschnitt({ personId: kind.person_id, datei }), "image/*");
  };

  const fotoHochladen = async (personId, quadrat) => {
    const daten = new FormData();
    daten.append("file", quadrat);
    await fetch(`/api/personen/${personId}/photo`, { method: "POST", body: daten }).catch(() => {});
    laden();
  };

  const importieren = async () => {
    if (!importText.trim()) return;
    const r = await fetch(`/api/kurse/${kursId}/kinder/import`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      // Jede Zeile auf die gespeicherte Form bringen: „Nachname, Vorname" und aus Excel kopierte Spalten
      // (Vorname <Tab> … <Tab> Nachname) werden erkannt; ein Nachname aus zwei Woertern bleibt zusammen.
      body: JSON.stringify({ text: importText.split(/\r?\n/).map(nameAusEingabe).filter(Boolean).join("\n") }),
    }).catch(() => null);
    if (r && r.ok) { setImportText(""); setImportOffen(false); laden(); }
  };

  const entfernen = async (kind) => {
    if (!(await askConfirm(text("kurse.kindWeg", { name: kind.name })))) return;
    const r = await fetch(`/api/kurse/${kursId}/kinder/${kind.student_id}`, { method: "DELETE" }).catch(() => null);
    // 409 heißt: das Kind kommt über seine Klasse — der Hinweis des Servers ist
    // die Antwort, nicht ein stilles Nichtstun.
    if (r && r.status === 409) { const d = await r.json().catch(() => null); await askConfirm(d?.detail || text("common.error")); }
    laden();
  };

  const reihenfolge = () => {
    const ids = liste.map((_, i) => i);
    if (zieht == null || ueber == null || zieht === ueber) return ids;
    ids.splice(ueber, 0, ids.splice(ids.indexOf(zieht), 1)[0]);
    return ids;
  };

  const ablegen = async () => {
    const neueFolge = reihenfolge().map((i) => liste[i]);
    setZieht(null); setUeber(null);
    if (neueFolge.every((k, i) => k.student_id === liste[i].student_id)) return;
    setListe(neueFolge);
    await fetch(`/api/kurse/${kursId}/kinder/reihenfolge`, {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ student_ids: neueFolge.map((k) => k.student_id) }),
    }).catch(() => {});
    laden();
  };

  return (
    <div>
      <div style={{ ...sectionLabel, margin: "0 0 8px" }}>{text("kurse.kinder", { n: liste.length })}</div>

      <div style={{ display: "flex", gap: 8, marginBottom: 12, flexWrap: "wrap" }}>
        <NamenFelder wert={neu} onChange={setNeu} onEnter={anlegen} />
        <AddButton onClick={anlegen} title={text("kurse.kindNeu")} />
        <button onClick={() => setImportOffen((v) => !v)} className="icon-btn" aria-pressed={importOffen}
          title={text("kurse.kindListe")} aria-label={text("kurse.kindListe")}
          style={{ ...toolbarIconBtn, color: importOffen ? "var(--accent)" : "var(--text2)" }}>
          <Icon d={ICONS.import} size={16} />
        </button>
      </div>

      {/* Namensliste einfügen: der Alltag beim Anlegen eines Kurses. Eine Zeile
          je Kind, Doppelte werden übersprungen statt verdoppelt. */}
      {importOffen && (
        <div style={{ marginBottom: 12 }}>
          <textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={5}
            placeholder={text("kurse.kindListePlatzhalter")}
            style={{ ...inputStyle, width: "100%", resize: "vertical", lineHeight: 1.5 }} />
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 6 }}>
            <button onClick={() => { setImportOffen(false); setImportText(""); }} style={{ ...btnSecondary, ...btnSmall }}>{text("common.abort")}</button>
            <button onClick={importieren} style={{ ...btnPrimary, ...btnSmall }}>{text("kurse.kindListeAn")}</button>
          </div>
        </div>
      )}

      {liste.length === 0 && <p style={{ fontSize: 13, color: "var(--text3)" }}>{text("kurse.kinderLeer")}</p>}

      {reihenfolge().map((idx, platz) => {
        const k = liste[idx];
        return (
          <div key={k.student_id}>
          <div
            onDragOver={(e) => { e.preventDefault(); if (zieht != null) setUeber(platz); }}
            onDrop={ablegen}
            style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 8px", marginBottom: 4,
              border: "1px solid var(--border)", borderRadius: CONTROL_R,
              background: zieht === platz ? "var(--bg2)" : "transparent" }}>
            <span draggable onDragStart={() => setZieht(platz)} onDragEnd={() => { setZieht(null); setUeber(null); }}
              className="drag-handle" title={text("classes.reorderHint")}
              style={{ color: "var(--text3)", cursor: "grab", display: "inline-flex", flexShrink: 0 }}>
              <Icon d={ICONS.grip} size={15} />
            </span>
            {/* Die Nummer ist der PLATZ; die Kartennummer steht daneben nur,
                wo sie gebraucht wird (Abstimmkarte). */}
            <span style={{ width: 26, textAlign: "right", fontSize: 13, color: "var(--text3)" }}>{platz + 1}.</span>
            <Portrait student={{ id: k.person_id || k.student_id, name: k.name, has_photo: k.has_photo }}
              size={28} form="eckig" quelle={k.person_id ? "person" : "schueler"} />
            {/* Der Name oeffnet die Angaben des Kindes — das ist die Frage,
                die man an einen Namen in einer Kursliste stellt („was gilt bei
                dem?"), und dort stehen Niveau, Foerderschwerpunkt und der
                Nachteilsausgleich FUER DIESEN KURS beieinander. Umbenannt wird
                mit dem Stift daneben: das ist der seltenere Handgriff, und als
                Klick auf den Namen verdeckte er den haeufigen. */}
            <button onClick={() => (k.person_id ? navigate(`/personen?person=${k.person_id}`) : setOffen(offen === k.student_id ? null : k.student_id))}
              title={text("kurse.kindAngaben")}
              style={{ flex: 1, minWidth: 0, fontSize: 14, textAlign: "left", border: "none", background: "none", cursor: "pointer", color: "var(--text)",
                // Wie linkBtn: Polster fuer die Trefferflaeche, negativer Rand
                // nimmt es optisch zurueck.
                padding: "7px 0", margin: "-7px 0", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
              {anzeigeName(k.name)}
            </button>
            {/* LRS und LE verändern die Benotung (LE: keine Noten) — deshalb als
                Kürzel in der Liste, sonst nur im Dialog des Kindes. Links vom
                Niveau; das Niveau steht in fester Breite rechtsbündig, damit
                E/G untereinander eine Spalte bilden. */}
            {(k.sonder || []).map((x) => <span key={x} style={badge(C.warning)} title={x === "LE" ? text("kurse.leHint") : text("kurse.lrsHint")}>{x}</span>)}
            {/* Nur DASS etwas vereinbart ist; was genau, steht im Dialog des
                Kindes. Bei LRS entfällt es: der Nachteilsausgleich steckt darin,
                zwei Kürzel für dasselbe wären doppelt. */}
            {k.foerder && <span style={badge(C.warning)} title={text("kurse.foerderHint")}>{text("kurse.foerder")}</span>}
            {k.nta && !(k.sonder || []).includes("LRS") && <span style={badge(C.warning)} title={text("kurse.ntaHint")}>{text("kurse.nta")}</span>}
            {niveauAktiv ? (
              <span style={{ display: "inline-flex", flexShrink: 0 }}>
                <NiveauToggle wert={k.niveau || ""} mitFoerder onChange={(v) => niveauSetzen(k, v)} size={24} title={text("noten.course")} />
              </span>
            ) : (
              <span style={{ width: 28, display: "inline-flex", justifyContent: "flex-end", flexShrink: 0 }}>
                {k.niveau && <span style={badge(k.niveau === "E" ? C.info : k.niveau === "F" ? C.warning : C.success)}>{k.niveau}</span>}
              </span>
            )}
            {/* Umbenennen stand hier und ist entfernt: der Name gehoert der
                PERSON und wandert beim Aendern auf alle Kurse mit — im Kurs
                sah er wie eine Angabe DIESES Kurses aus. Gepflegt wird er
                unter „Personen" (Weg dorthin im Dialog des Kindes). */}
            <button onClick={() => fotoWaehlen(k)} className="icon-btn" style={{ ...iconBtn, padding: 4, minWidth: 32, minHeight: 32, flexShrink: 0 }}
              title={text("kurse.kindFoto")} aria-label={text("kurse.kindFoto")}>
              <Icon d={ICONS.camera} size={15} />
            </button>
            <button onClick={() => entfernen(k)} className="icon-btn" style={{ ...iconBtn, padding: 4, minWidth: 32, minHeight: 32, flexShrink: 0 }}
              title={text("common.delete")} aria-label={text("common.delete")}>
              <Icon d={ICONS.trash} size={15} color={C.danger} />
            </button>
            </div>
            {/* Die Angaben stehen UNTER ihrer Zeile, nicht am Listenende: bei
                dreissig Kindern stand die geoeffnete Maske sonst weit weg von
                dem Namen, auf den geklickt wurde. */}
            {offen === k.student_id && (
              <div style={{ margin: "0 0 8px 34px", paddingLeft: 12, borderLeft: "2px solid var(--border2)" }}>
                <SchuelerAngaben studentId={k.student_id} kursId={kursId} personEbene={false} personId={k.person_id} t={text} />
              </div>
            )}
          </div>
        );
      })}

      {zuschnitt && (
        <BildZuschnitt datei={zuschnitt.datei}
          onAbbruch={() => setZuschnitt(null)}
          onFertig={(quadrat) => { const pid = zuschnitt.personId; setZuschnitt(null); fotoHochladen(pid, quadrat); }} />
      )}


    </div>
  );
}

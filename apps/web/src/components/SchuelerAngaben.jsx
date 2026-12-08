// Was zu EINER Person gehört — an einem Ort, von überall erreichbar.
//
// Vorher lag es auseinander: E/G stand im Kurs, der Förderschwerpunkt in der
// Klasse, die Fördermaßnahmen wieder im Kurs. Wer im Notenbuch auf einen Namen
// klickte, sah davon nichts (der Roster lieferte nur Name und Nummer) und
// konnte erst recht nichts ändern — für „Zeitzuschlag eintragen" musste man das
// Notenbuch verlassen, in die Kursverwaltung wechseln und zurückkommen.
//
// Diese Komponente holt die Person einzeln (`GET /api/classes/students/{id}`,
// bewusst nicht in jeder Liste: Art-9-Angaben von dreißig Kindern braucht eine
// Notentabelle nicht) und schreibt in zwei Richtungen:
//   * Person  → PATCH /api/classes/students/{id}  (Niveau, Förderschwerpunkte,
//     Notiz, Klassenleitung) — wirkt auf alle Fach-Klassen-Zeilen der Person.
//   * Kurs    → PUT /api/kurse/{id}/massnahmen    (Nachteilsausgleiche) — die
//     wirken fachbezogen und bleiben deshalb am Kurs. Ohne gewählten Kurs wird
//     der Block ausgeblendet statt an die falsche Ebene geschrieben.
//
// Gespeichert wird auf Knopfdruck (Speicherleiste), wie überall sonst.
import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { FOERDER, MASSNAHMEN } from "../core/foerderung.js";
import { alsJson, hol, sende } from "../core/melden.js";
import Speicherleiste, { useEntwurf } from "./Speichern.jsx";
import { COLORS as C, ICONS, Icon, NiveauToggle, btnSecondary, btnSmall, chipStyle, iconBtn, inputStyle, sectionLabel, selectStyle, toolbarInput } from "./Icons.jsx";

// Abschnittsueberschrift aus dem Kern (sectionLabel), nur mit Abstand.
const titel = { ...sectionLabel, margin: "14px 0 6px" };

/**
 * `nurLesen`: dieselbe Quelle, nur zum ANSEHEN.
 *
 * Aus dem Notenbuch heraus wird nichts gepflegt — dort sitzt die Lehrkraft an
 * den Noten und will wissen, was es zu dem Kind gibt. Und was es NICHT gibt,
 * gehoert dann auch nicht auf den Bildschirm: leere Abschnitte fallen ganz weg,
 * statt als leere Ueberschrift Platz zu kosten. Gepflegt wird im Kurs und auf
 * der Personenseite.
 */
export default function SchuelerAngaben({ studentId, kursId = null, ohneNiveau = false, nurLesen = false,
                                          // Gehoeren die PERSONEN-Angaben hierher?
                                          //
                                          // Foerderschwerpunkte, Klassenleitung und Notiz gelten dem Kind
                                          // ueberall gleich — im Kurs bearbeitet standen sie an einer Stelle,
                                          // an der man sie fuer kursbezogen halten musste, und dasselbe Feld
                                          // lag in jedem Kurs des Kindes noch einmal. Gepflegt werden sie
                                          // unter „Personen"; im Kurs bleibt, was dem KURS gehoert (E/G und
                                          // der Nachteilsausgleich) — plus ein Weg dorthin.
                                          personEbene = true,
                                          // Nur fuer den Weg zur Personenseite gebraucht; die Kursliste
                                          // kennt sie ohnehin (`KindOut.person_id`), also wird sie
                                          // hereingereicht statt die Schueler-Antwort zu erweitern.
                                          personId = null, t }) {
  const [person, setPerson] = useState(null);
  const [basis, setBasis] = useState(null);
  const entwurfRef = useRef(null);
  const e = useEntwurf(basis || { niveau: "", foerder: [], notizen: "", klassenlehrer: "", massnahmen: [] }, async (w) => {
    // Nur GESETZTE Felder gehen mit (siehe CLAUDE.md): ohne die Personen-Ebene
    // darf dieser Dialog die Foerderschwerpunkte nicht mitschreiben — er zeigt
    // sie ja nicht einmal.
    const rumpf = personEbene
      ? { niveau: w.niveau, foerder: w.foerder, notizen: w.notizen, klassenlehrer: w.klassenlehrer }
      : { niveau: w.niveau };
    const ok = await sende(`/api/classes/students/${studentId}`, alsJson("PATCH", rumpf), t("classes.editStudent"));
    if (!ok) return false;
    // Maßnahmen gehen an den Kurs — nur wenn es einen gibt und sie sich geändert haben.
    if (kursId && JSON.stringify(w.massnahmen) !== JSON.stringify(basis?.massnahmen || [])) {
      const ok2 = await sende(`/api/kurse/${kursId}/massnahmen`,
        alsJson("PUT", { name: person?.name || "", massnahmen: w.massnahmen }), t("kurse.editMeasures"));
      if (!ok2) return false;
    }
    setBasis(w);
  });
  entwurfRef.current = e;

  // Fuehrt dieser Kurs ueberhaupt E und G? Steht der Schalter am Kurs auf aus,
  // sagt „kein Niveau gesetzt" nichts ueber das Kind, sondern nur, dass es die
  // Unterscheidung hier nicht gibt — die Zeile faellt dann weg.
  const [niveauImKurs, setNiveauImKurs] = useState(true);
  useEffect(() => {
    if (!kursId) { setNiveauImKurs(true); return; }
    hol("/api/kurse", []).then((d) => {
      const k = (Array.isArray(d) ? d : []).find((x) => x.id === Number(kursId));
      setNiveauImKurs(k ? !!k.niveau_aktiv : true);
    });
  }, [kursId]);

  useEffect(() => {
    if (!studentId) return;
    hol(`/api/classes/students/${studentId}`, null).then((d) => {
      if (!d) return;
      setPerson(d);
      const eigene = (d.massnahmen || []).filter((m) => !kursId || m.kurs_id == null || m.kurs_id === kursId);
      const stand = { niveau: d.niveau || "", foerder: d.foerder || [], notizen: d.notizen || "",
                      klassenlehrer: d.klassenlehrer || "", massnahmen: eigene };
      setBasis(stand);
      entwurfRef.current?.setz(stand);
    });
  }, [studentId, kursId]); // eslint-disable-line

  if (!person || !basis) return null;
  const w = e.wert;

  if (nurLesen) {
    const zeilen = [
      !ohneNiveau && niveauImKurs && w.niveau
        && [t("noten.course"), w.niveau === "E" ? t("noten.courseE") : w.niveau === "F" ? t("noten.courseF") : t("noten.courseG")],
      (w.foerder || []).length > 0 && [t("classes.supportNeeds"), w.foerder.join(", ")],
      kursId && (w.massnahmen || []).length > 0
        && [t("classes.measures"), w.massnahmen.map((m) => [m.art, m.detail].filter(Boolean).join(": ")).join(" · ")],
      (w.klassenlehrer || "").trim() && [t("classes.classTeacher"), w.klassenlehrer],
      (w.notizen || "").trim() && [t("classes.notes"), w.notizen],
    ].filter(Boolean);
    if (!zeilen.length) return null;
    return (
      <div style={{ marginBottom: 16 }}>
        {zeilen.map(([k, v]) => (
          <div key={k} style={{ display: "flex", gap: 8, padding: "6px 0", borderBottom: "1px solid var(--border)", fontSize: 14 }}>
            <span style={{ color: "var(--text3)", minWidth: 120, flexShrink: 0 }}>{k}</span>
            <span style={{ fontWeight: 500, whiteSpace: "pre-wrap", minWidth: 0 }}>{v}</span>
          </div>
        ))}
      </div>
    );
  }
  const toggleFoerder = (wert) => e.setz((v) => ({
    foerder: (v.foerder || []).includes(wert) ? v.foerder.filter((f) => f !== wert) : [...(v.foerder || []), wert],
  }));
  const setM = (i, feld, val) => e.setz((v) => ({ massnahmen: v.massnahmen.map((m, j) => (j === i ? { ...m, [feld]: val } : m)) }));

  return (
    <div style={{ marginBottom: 16 }}>
      {/* E/G gilt je KURS (in Mathe E, in Deutsch G) — auf der Personenseite,
          die alle Kurse eines Kindes nebeneinander zeigt, wäre ein einzelnes „G"
          eine Aussage, die so nicht stimmt. Dort wird die Zeile deshalb
          ausgelassen (`ohneNiveau`); gepflegt wird sie im Kurs. Und in einem
          Kurs OHNE E/G-Einteilung faellt sie ebenfalls weg. */}
      {!ohneNiveau && niveauImKurs && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginTop: 4 }}>
          <NiveauToggle wert={w.niveau} mitFoerder onChange={(v) => e.setz({ niveau: v })} size={26} title={t("noten.course")} />
          <span style={{ fontSize: 13, color: "var(--text2)" }}>
            {w.niveau === "E" ? t("noten.courseE") : w.niveau === "G" ? t("noten.courseG") : w.niveau === "F" ? t("noten.courseF") : t("noten.courseNone")}
          </span>
        </div>
      )}

      {personEbene && (<>
      <div style={titel}>{t("classes.supportNeeds")}</div>
      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
        {FOERDER.map(([wert, erklaerung]) => {
          const on = (w.foerder || []).includes(wert);
          return (
            <label key={wert} title={erklaerung}
              style={{ ...chipStyle, display: "inline-flex", alignItems: "center", gap: 6, padding: "3px 10px", fontSize: 13,
                minHeight: 32, boxSizing: "border-box", cursor: "pointer", userSelect: "none",
                border: on ? "1px solid var(--accent)" : "1px solid var(--border2)",
                background: on ? "var(--accent-bg)" : "var(--bg)", color: on ? "var(--accent)" : "var(--text2)" }}>
              <input type="checkbox" checked={on} onChange={() => toggleFoerder(wert)} style={{ margin: 0, cursor: "pointer" }} />
              {wert}
            </label>
          );
        })}
      </div>
      </>)}

      {/* Ohne Personen-Ebene steht hier nur, DASS etwas vorliegt — samt Weg
          dorthin. Ein Kurs-Dialog ohne jeden Hinweis liesse die Frage offen,
          wo die Schwerpunkte geblieben sind. */}
      {!personEbene && (
        <div style={{ marginTop: 10, fontSize: 13, color: "var(--text2)", display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          {(w.foerder || []).length > 0 && (
            <span><span style={{ color: "var(--text3)" }}>{t("classes.supportNeeds")}:</span> {w.foerder.join(", ")}</span>
          )}
          {personId && (
            <Link to={`/personen?person=${personId}`} style={{ color: "var(--accent)", textDecoration: "none", fontWeight: 600 }}>
              {t("kurse.zurPerson")} ↗
            </Link>
          )}
        </div>
      )}

      {/* Nachteilsausgleiche wirken fachbezogen — ohne gewählten Kurs gäbe es
          keine Ebene, an die sie gehören. */}
      {kursId ? (<>
        <div style={titel}>{t("classes.measures")}</div>
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
          {(w.massnahmen || []).map((m, i) => (
            <div key={i} style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
              <select value={m.art} onChange={(ev) => setM(i, "art", ev.target.value)}
                title={(MASSNAHMEN.find(([x]) => x === m.art) || [])[1] || ""} style={{ ...selectStyle, minWidth: 160 }}>
                {MASSNAHMEN.map(([wert]) => <option key={wert} value={wert}>{wert}</option>)}
              </select>
              <input value={m.detail || ""} onChange={(ev) => setM(i, "detail", ev.target.value)}
                placeholder={t("classes.measureDetail")} maxLength={300} style={{ ...toolbarInput, flex: "1 1 120px" }} />
              <label style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, color: "var(--text2)", cursor: "pointer" }}
                title={t("classes.measureExamHint")}>
                <input type="checkbox" checked={!!m.arbeit} onChange={(ev) => setM(i, "arbeit", ev.target.checked)} style={{ margin: 0 }} />
                {t("classes.measureExam")}
              </label>
              <button onClick={() => e.setz((v) => ({ massnahmen: v.massnahmen.filter((_, j) => j !== i) }))}
                className="icon-btn" style={{ ...iconBtn, minWidth: 32, minHeight: 32 }} title={t("common.delete")} aria-label={t("common.delete")}>
                <Icon d={ICONS.trash} size={14} color={C.danger} />
              </button>
            </div>
          ))}
          <button onClick={() => e.setz((v) => ({ massnahmen: [...v.massnahmen, { art: MASSNAHMEN[0][0], detail: "", arbeit: true }] }))}
            style={{ ...btnSecondary, ...btnSmall, alignSelf: "flex-start" }}>
            {t("classes.measureAdd")}
          </button>
        </div>
      </>) : null}

      {personEbene && (<>
      {/* Die Klassenleitung gehoert zur PERSON, nicht zu einer ihrer Zeilen:
          wer die 7a fuehrt, ist in Mathe dieselbe wie in Deutsch. Gepflegt
          wurde sie bisher nur in der Klassenmaske — und die ist auf dem Weg
          hinaus (der Kurs wird die Bedienebene), womit das Feld an keiner
          Stelle mehr zu erreichen war. */}
      <div style={titel}>{t("classes.classTeacher")}</div>
      <input value={w.klassenlehrer || ""} onChange={(ev) => e.setz({ klassenlehrer: ev.target.value })}
        placeholder={t("classes.classTeacherPlaceholder")} maxLength={120}
        style={{ ...inputStyle, width: "100%", maxWidth: "100%", fontSize: 13 }} />

      <div style={titel}>{t("classes.notes")}</div>
      <textarea value={w.notizen || ""} onChange={(ev) => e.setz({ notizen: ev.target.value })}
        rows={2} maxLength={2000} placeholder={t("classes.notesPlaceholder")}
        style={{ ...inputStyle, width: "100%", maxWidth: "100%", fontSize: 13, resize: "vertical", overflowX: "hidden", overflowWrap: "anywhere", whiteSpace: "pre-wrap" }} />
      </>)}

      {/* Unten am Bildschirm, nicht mitten in der Liste: diese Maske klappt in
          einer Liste aus dreissig Namen auf, und der Knopf lag sonst irgendwo
          dazwischen. */}
      <Speicherleiste entwurf={e} style={{ marginTop: 8 }} klein immerUnten />
    </div>
  );
}

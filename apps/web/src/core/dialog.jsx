// Gestylte, theme-bewusste Dialoge statt der nativen window.confirm/alert/prompt.
// Promise-basiert und modul-frei aufrufbar (kein Hook nötig):
//   if (await askConfirm("Wirklich löschen?")) …
//   await showAlert("Gespeichert.");
//   const txt = await askPrompt("Kurze Beschreibung:");
// <DialogHost/> wird einmal in der Shell gemountet.
import { useState, useEffect, useId } from "react";
import { Modal, Icon, ICONS, btnPrimary, btnSecondary, iconBtn, inputStyle, COLORS as C } from "../components/Icons.jsx";

let _push = null;               // vom Host registriert
const _queue = [];              // bevor der Host bereit ist
let _lfd = 0;                   // laufende Nummer je Anfrage (React-key)

function request(req) {
  return new Promise((resolve) => {
    const item = { ...req, resolve, id: ++_lfd };
    if (_push) _push(item); else _queue.push(item);
  });
}

export function askConfirm(message, opts = {}) {
  return request({ kind: "confirm", message, ok: opts.ok, cancel: opts.cancel, danger: opts.danger });
}
export function showAlert(message, opts = {}) {
  return request({ kind: "alert", message, ok: opts.ok });
}
// `typ: "password"` blendet die Eingabe aus. Ein Passwort, das man abtippt,
// waehrend der Beamer laeuft, steht sonst in Schriftgroesse 16 an der Wand —
// und genau dort wird es abgefragt (Konto loeschen, fremdes Konto tilgen).
export function askPrompt(message, opts = {}) {
  return request({ kind: "prompt", message, placeholder: opts.placeholder || "", initial: opts.initial || "",
                   typ: opts.typ || "text", ok: opts.ok, cancel: opts.cancel });
}

// Mehr als ja/nein: eine Frage mit mehreren Antworten ("nur dieser Termin" /
// "die ganze Serie"). Als askConfirm gebaut waere die zweite Antwort der
// Abbrechen-Knopf gewesen — und dann bedeutete Escape "die ganze Serie
// aendern", was niemand erwartet. `optionen` ist [{key, label, danger}]; die
// erste ist der Hauptknopf. Rueckgabe: der gewaehlte key oder null (Abbruch).
export function askChoice(message, optionen, opts = {}) {
  return request({ kind: "choice", message, optionen, cancel: opts.cancel });
}

export function DialogHost() {
  // Eins nach dem anderen — aber die wartenden kommen in eine Schlange. Vorher
  // wurde eine zweite Nachfrage stillschweigend weggeworfen; ihr Promise blieb
  // fuer immer offen und der Aufrufer hing (z.B. zwei Loeschungen kurz
  // hintereinander: die zweite Aktion passierte nie).
  const [cur, setCur] = useState(null);
  const [wartend, setWartend] = useState([]);
  const [val, setVal] = useState("");
  const titelId = useId();

  useEffect(() => {
    _push = (item) => setCur((c) => { if (c) { setWartend((w) => [...w, item]); return c; } return item; });
    while (_queue.length) _push(_queue.shift());
    return () => { _push = null; };
  }, []);

  useEffect(() => { if (cur) setVal(cur.initial || ""); }, [cur]);

  if (!cur) return null;
  const schliessen = (result) => {
    cur.resolve(result);
    setCur(wartend[0] || null);
    setWartend((w) => w.slice(1));
  };
  const bestaetigen = () => schliessen(cur.kind === "prompt" ? val : true);
  const abbrechen = () => schliessen(cur.kind === "prompt" ? null : false);
  const okLabel = cur.ok || (cur.kind === "alert" ? "OK" : "OK");

  // Ueber die gemeinsame Modal-Komponente: role="dialog", Fokus-Fang,
  // Fokus-Rueckgabe, Escape und Scroll-Sperre gibt es damit hier genauso wie in
  // den Seiten-Dialogen. Wichtig fuer den verschachtelten Fall (Nachfrage ueber
  // einem offenen Modal): der Modal-Stapel macht die Nachfrage zum obersten
  // Dialog — vorher fing das darunterliegende Modal Tab und Escape ab, die
  // Nachfrage war per Tastatur nicht zu beantworten und Escape schloss das
  // falsche Fenster. zIndex bleibt ueber allem, weil der Host vor den Routen
  // gerendert wird und sonst unter einem Seiten-Modal laege.
  // key: jede Nachfrage ist ein eigener Dialog (Fokus neu setzen und zurueckgeben).
  return (
    <Modal key={cur.id} onClose={abbrechen} width={380} labelledby={titelId} overlayStyle={{ zIndex: 3000 }}>
      {/* Bei einer gefährlichen Frage steht der Mülleimer daneben: die Frage
          kommt oft aus einem Klick, der selbst kein Symbol trägt (ein
          Tabellenkopf etwa), und dann sagt erst das Bild, worum es geht. */}
      <div style={{ display: "flex", gap: 10, alignItems: "flex-start", marginBottom: cur.kind === "prompt" ? 12 : 16 }}>
        {cur.danger && <Icon d={ICONS.trash} size={20} color={C.danger} />}
        <div id={titelId} style={{ fontSize: 16, lineHeight: 1.5, whiteSpace: "pre-wrap", flex: 1 }}>{cur.message}</div>
        {/* Auswahl: Abbrechen ist das Kreuz oben rechts (Wunsch des Nutzers) — ein dritter
            breiter Knopf unter den Antworten sah aus wie eine weitere Antwort. */}
        {cur.kind === "choice" && (
          <button onClick={() => schliessen(null)} className="icon-btn" aria-label={cur.cancel || "Abbrechen"} title={cur.cancel || "Abbrechen"}
            style={{ ...iconBtn, padding: 6, marginTop: -4, marginRight: -6 }}>
            <Icon d={ICONS.close} size={18} />
          </button>
        )}
      </div>
      {cur.kind === "prompt" && (
        <input autoFocus value={val} onChange={(e) => setVal(e.target.value)} placeholder={cur.placeholder}
          type={cur.typ === "password" ? "password" : "text"}
          autoComplete={cur.typ === "password" ? "current-password" : undefined}
          onKeyDown={(e) => { if (e.key === "Enter") bestaetigen(); }}
          style={{ ...inputStyle, width: "100%", marginBottom: 16 }} />
      )}
      {cur.kind === "choice" ? (
        // Untereinander statt nebeneinander: die Antworten sind ganze Saetze
        // ("Nur diesen Termin"), und drei davon in einer Zeile brechen im
        // schmalen Fenster mitten im Wort um.
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          {(cur.optionen || []).map((o, i) => (
            <button key={o.key} autoFocus={i === 0} onClick={() => schliessen(o.key)}
              style={{ ...(i === 0 ? btnPrimary : btnSecondary), width: "100%",
                ...(o.danger ? { background: C.danger, color: C.aufAkzent, border: "none" } : null) }}>{o.label}</button>
          ))}
        </div>
      ) : (
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        {cur.kind !== "alert" && (
          <button onClick={abbrechen} style={btnSecondary}>{cur.cancel || "Abbrechen"}</button>
        )}
        <button autoFocus={cur.kind !== "prompt"} onClick={bestaetigen}
          style={{ ...btnPrimary, ...(cur.danger ? { background: C.danger, color: C.aufAkzent } : null) }}>{okLabel}</button>
      </div>
      )}
    </Modal>
  );
}

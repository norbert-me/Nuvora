import { dateiname } from "../core/dateiname.js";
import { useEffect, useState } from "react";
import {
  Modal, DialogKopf, Toggle, btnSecondary, btnSmall, cardStyle, COLORS as C,
  Icon, ICONS, iconBtn, linkBtn, sectionLabel,
} from "./Icons.jsx";
import { askConfirm } from "../core/dialog.jsx";
import AuthImage from "./AuthImage.jsx";
import { useLanguage } from "../i18n";

// Fehlermeldungen für die Administration.
//
// Sie gingen früher per Mail: weg, sobald das Postfach aufgeräumt wurde, nicht
// durchsuchbar, und ohne funktionierendes SMTP schlicht verloren. Jetzt liegen
// sie in der Datenbank — hier sieht man alle, löscht einzeln und schaltet den
// Melde-Knopf im Ganzen ab.
//
// Weil das geht, braucht es keine Mengenbremse mehr: was zu viel ist,
// entscheidet der Betreiber, nicht ein Zähler, der eine echte Meldung im
// ungeeignetsten Moment abweist.
export default function BugAdmin() {
  const { t } = useLanguage();
  const [an, setAn] = useState(true);
  const [sus, setSus] = useState(false);
  const [offen, setOffen] = useState(false);
  const [liste, setListe] = useState(null);
  const [gross, setGross] = useState(null);   // aufgeklappte Meldung

  useEffect(() => {
    fetch("/api/bugreport/status").then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (d) { setAn(!!d.an); setSus(!!d.sus); } }).catch(() => {});
  }, []);

  const schreiben = (teil) => fetch("/api/admin/bugreport", {
    method: "PUT", headers: { "Content-Type": "application/json" },
    body: JSON.stringify(teil),
  }).catch(() => {});
  const schalten = (v) => { setAn(v); schreiben({ an: v }); };
  const schaltenSus = (v) => { setSus(v); schreiben({ sus: v }); };

  const SEITE = 10;   // so viele auf einmal — der Rest kommt auf Knopfdruck
  const [mehrDa, setMehrDa] = useState(false);

  const holen = async (ab) => {
    const d = await fetch(`/api/admin/bugreports?limit=${SEITE}&offset=${ab}`)
      .then((r) => (r.ok ? r.json() : [])).catch(() => []);
    const arr = Array.isArray(d) ? d : [];
    setMehrDa(arr.length === SEITE);
    return arr;
  };

  const laden = async () => {
    setOffen(true);
    setListe(null);
    setListe(await holen(0));
  };

  const mehrLaden = async () => {
    const weiter = await holen((liste || []).length);
    setListe((l) => [...(l || []), ...weiter]);
  };

  // Der Anhang kommt als Download (der Server liefert ihn nie „inline" — Typ
  // und Inhalt bestimmt der Melder). Ein <a href> schickte zudem den Token
  // nicht mit; geholt wird deshalb per fetch, gespeichert ueber einen Blob.
  // Mehrere Anhaenge je Meldung; der Altbestand (ein Anhang an der Meldung
  // selbst) kommt mit der id "alt" und hat seine eigene Adresse.
  const anhangUrl = (r, a) => (a.id === "alt" ? `/api/admin/bugreports/${r.id}/anhang` : `/api/admin/bugreports/${r.id}/anhaenge/${a.id}`);
  const anhaengeVon = (r) => (Array.isArray(r.anhaenge) ? r.anhaenge
    : (r.anhang_name ? [{ id: "alt", name: r.anhang_name, typ: r.anhang_typ || "" }] : []));
  const anhangLaden = async (r, an) => {
    const res = await fetch(anhangUrl(r, an)).catch(() => null);
    if (!res || !res.ok) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await res.blob());
    a.download = dateiname(an.name || "anhang");
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const loeschen = async (r) => {
    if (!(await askConfirm(t("bugadmin.loeschenFrage")))) return;
    await fetch(`/api/admin/bugreports/${r.id}`, { method: "DELETE" }).catch(() => {});
    setListe((l) => (l || []).filter((x) => x.id !== r.id));
  };

  return (
    <>
      <div style={{ display: "flex", alignItems: "center", gap: 12, flexWrap: "wrap" }}>
        <Toggle checked={an} onChange={schalten} label={t("bugadmin.schalter")} />
        {an && <Toggle checked={sus} onChange={schaltenSus} label={t("bugadmin.schalterSus")} />}
        <button onClick={laden} style={{ ...btnSecondary, ...btnSmall, marginLeft: "auto" }}>
          {t("bugadmin.alle")}
        </button>
      </div>

      {offen && (
        <Modal onClose={() => setOffen(false)} width={640} label={t("bugadmin.titel")}>
          <DialogKopf titel={t("bugadmin.titel")} onClose={() => setOffen(false)} schliessenLabel={t("common.close")} />
          {!liste && <p style={{ fontSize: 13, color: "var(--text3)" }}>{t("common.loading")}</p>}
          {liste && liste.length === 0 && <p style={{ fontSize: 13, color: "var(--text3)" }}>{t("bugadmin.leer")}</p>}
          {(liste || []).map((r) => (
            <div key={r.id} style={{ ...cardStyle, padding: 10, marginBottom: 8 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                <span style={{ fontSize: 12, color: "var(--text3)" }}>
                  {r.created_at ? new Date(r.created_at).toLocaleString() : ""}
                </span>
                {/* Von wem — die Rückfrage geht sonst ins Leere. */}
                <span style={{ fontSize: 13, fontWeight: 600, flex: 1 }}>{r.email || t("bugadmin.ohneKonto")}</span>
                {/* Kein Anhang-Symbol mehr in der Kopfzeile: das Bild steht
                    seit dem Einbetten darunter, und ein Zeichen daneben sagt
                    dasselbe ein zweites Mal. */}
                <button onClick={() => setGross(gross === r.id ? null : r.id)} style={{ ...btnSecondary, ...btnSmall }}>
                  {gross === r.id ? t("bugadmin.zu") : t("bugadmin.mehr")}
                </button>
                <button onClick={() => loeschen(r)} className="icon-btn" style={{ ...iconBtn, padding: 4 }}
                  title={t("common.delete")} aria-label={t("common.delete")}>
                  <Icon d={ICONS.trash} size={15} color={C.danger} />
                </button>
              </div>
              <p style={{ fontSize: 13, margin: "6px 0 0", whiteSpace: "pre-wrap", overflowWrap: "anywhere" }}>{r.message}</p>
              {/* Ein Bild wird als Bild gezeigt, nicht als Dateiname: ein
                  Bildschirmfoto beantwortet die Meldung oft allein. Klick macht
                  es gross (AuthImage — der Endpunkt braucht den Token). */}
              {anhaengeVon(r).some((a) => /^image\//.test(a.typ || "")) && (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                  {anhaengeVon(r).filter((a) => /^image\//.test(a.typ || "")).map((a) => (
                    <AuthImage key={a.id} src={anhangUrl(r, a)} alt={a.name}
                      style={{ maxHeight: 120, maxWidth: "100%", objectFit: "contain",
                               borderRadius: cardStyle.borderRadius, border: "1px solid var(--border2)" }} />
                  ))}
                </div>
              )}
              {gross === r.id && (
                <div style={{ marginTop: 8, fontSize: 12, color: "var(--text2)" }}>
                  <div style={{ ...sectionLabel, margin: "0 0 4px" }}>{r.seite} · {r.fassung}</div>
                  <div style={{ color: "var(--text3)", overflowWrap: "anywhere" }}>{r.browser}</div>
                  {anhaengeVon(r).map((a) => (
                    <button key={a.id} type="button" onClick={() => anhangLaden(r, a)}
                      style={{ ...linkBtn, display: "inline-block", marginTop: 6, marginRight: 12 }}>
                      {a.name}
                    </button>
                  ))}
                  {(r.umgebung || r.log) && (
                    <pre style={{ maxHeight: 220, overflow: "auto", fontSize: 11, lineHeight: 1.5,
                      whiteSpace: "pre-wrap", marginTop: 6 }}>
                      {[r.umgebung, r.log].filter(Boolean).join("\n\n")}
                    </pre>
                  )}
                </div>
              )}
            </div>
          ))}
          {/* Der Rest kommt auf Knopfdruck: fuenfhundert Meldungen samt Bildern
              sind im Schulnetz ein langer Balken, bevor die erste lesbar ist. */}
          {liste && mehrDa && (
            <button onClick={mehrLaden} style={{ ...btnSecondary, ...btnSmall, width: "100%", marginTop: 4 }}>
              {t("bugadmin.mehrLaden")}
            </button>
          )}
        </Modal>
      )}
    </>
  );
}

// Widget-Brett der Startseite: drei Spalten, jedes Widget laesst sich frei hinsetzen (Wunsch des Nutzers,
// 25.12.2026). Gespeichert wird die Aufteilung (`spalten`); schmale Schirme zeigen sie als eine oder zwei
// Spalten. Bearbeiten: ziehen (Maus) oder die Pfeile (Finger, Tastatur).
import { useEffect, useState } from "react";
import { Icon, ICONS, CONTROL_R, cardStyle, iconBtn } from "./Icons.jsx";
import { normalisiere, verschiebe, verteile } from "../core/widgetspalten.js";
import { WidgetPlatz } from "./Widgets.jsx";

const anzahlFuer = (breite) => (breite < 700 ? 1 : breite < 1100 ? 2 : 3);
function useSpaltenzahl() {
  const [n, setN] = useState(() => anzahlFuer(window.innerWidth));
  useEffect(() => {
    const h = () => setN(anzahlFuer(window.innerWidth));
    window.addEventListener("resize", h);
    return () => window.removeEventListener("resize", h);
  }, []);
  return n;
}

const raster = (n) => ({ display: "grid", gap: "0 16px", gridTemplateColumns: `repeat(${n}, minmax(0, 1fr))`, alignItems: "start" });

export default function WidgetBrett({ spalten, gewaehlt, sichtbar, zeichne, name, edit, onChange, t }) {
  const n = useSpaltenzahl();
  const [zieht, setZieht] = useState(null);
  const [ziel, setZiel] = useState(null);   // { spalte, vor }
  const voll = normalisiere(spalten, gewaehlt);
  const vorschau = zieht && ziel ? verschiebe(voll, zieht, ziel.spalte, ziel.vor) : voll;
  const gezeigt = vorschau.map((s) => s.filter(sichtbar));

  if (!edit) {
    return (
      <div style={raster(n)}>
        {verteile(gezeigt, n).map((s, i) => (
          <div key={i} style={{ minWidth: 0 }}>
            {s.map((k) => <WidgetPlatz key={k} id={k}><div className="widget-abstand">{zeichne(k)}</div></WidgetPlatz>)}
          </div>
        ))}
      </div>
    );
  }

  const ende = () => { setZieht(null); setZiel(null); };
  const ablegen = (e) => { e.preventDefault(); if (zieht && ziel) onChange(vorschau); ende(); };
  // Nachbarn aus der SICHTBAREN Liste: ausgeblendete (Modul aus) liegen mit in der Spalte, und ein
  // Tausch mit ihnen saehe aus wie ein toter Knopf.
  const schritt = (k, dx, dy) => {
    const s = gezeigt.findIndex((x) => x.includes(k));
    const i = gezeigt[s].indexOf(k);
    if (dx) onChange(verschiebe(voll, k, s + dx, gezeigt[s + dx][i] ?? null));
    else onChange(verschiebe(voll, k, s, dy < 0 ? gezeigt[s][i - 1] : gezeigt[s][i + 2] ?? null));
  };
  const pfeil = (k, label, d, dx, dy, aus) => (
    <button type="button" className="icon-btn" style={{ ...iconBtn, padding: 4, opacity: aus ? 0.3 : 1 }} disabled={aus}
      title={label} aria-label={`${name(k)}: ${label}`} onClick={() => schritt(k, dx, dy)}>
      <Icon d={d} size={15} />
    </button>
  );
  return (
    <div style={{ ...raster(3), gap: "0 8px", overflowX: "auto", marginBottom: 16 }}>
      {gezeigt.map((s, spalte) => (
        <div key={spalte} data-spalte={spalte} onDrop={ablegen}
          onDragOver={(e) => { e.preventDefault(); if (zieht && e.target === e.currentTarget) setZiel({ spalte, vor: null }); }}
          style={{ minWidth: 0, minHeight: 120, padding: 4, border: "1px dashed var(--border2)", borderRadius: CONTROL_R, alignSelf: "stretch" }}>
          {s.map((k, i) => (
            <div key={k} draggable onDragStart={(e) => { e.dataTransfer.effectAllowed = "move"; setZieht(k); }} onDragEnd={ende}
              onDragOver={(e) => {
                e.preventDefault();
                if (!zieht || zieht === k) return;
                const r = e.currentTarget.getBoundingClientRect();
                const vor = e.clientY < r.top + r.height / 2 ? k : s[i + 1] ?? null;
                if (vor !== zieht && (ziel?.spalte !== spalte || ziel?.vor !== vor)) setZiel({ spalte, vor });
              }}
              style={{ ...cardStyle, padding: 8, marginBottom: 8, cursor: "grab", opacity: zieht === k ? 0.4 : 1 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 14, fontWeight: 600, minWidth: 0 }}>
                <span style={{ color: "var(--text3)", display: "inline-flex" }}><Icon d={ICONS.grip} size={15} /></span>
                <span style={{ flex: 1, minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{name(k)}</span>
              </div>
              <div style={{ display: "flex", justifyContent: "flex-end", flexWrap: "wrap" }}>
                {pfeil(k, t("home.nachLinks"), ["M12 5l-5 5 5 5"], -1, 0, spalte === 0)}
                {pfeil(k, t("home.nachOben"), ICONS.chevronUp, 0, -1, i === 0)}
                {pfeil(k, t("home.nachUnten"), ICONS.chevronDown, 0, 1, i === s.length - 1)}
                {pfeil(k, t("home.nachRechts"), ["M8 5l5 5-5 5"], 1, 0, spalte === 2)}
              </div>
            </div>
          ))}
        </div>
      ))}
    </div>
  );
}

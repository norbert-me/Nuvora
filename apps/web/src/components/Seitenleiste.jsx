// Seitenleiste: alle Bereiche immer sichtbar — „wo bin ich, wohin kann ich?".
//
// Die obere Leiste zeigt nur die Reiter des Bereichs, in dem man steht; der Weg in ein anderes Modul
// fuehrte ueber Logo und Suche, und das findet, wer es schon weiss. Ab 1024 px steht die Leiste links,
// darunter liegt dieselbe Liste im Menue (`Bereiche` in Nav).
import { useEffect, useState } from "react";
import { NavLink, useLocation } from "react-router-dom";
import { Icon, MODULE_ICONS, CONTROL_R } from "./Icons.jsx";
import { useModules } from "../core/modules.js";

const KERN = [
  { to: "/", key: "nav.start", d: ["M3 9l7-6 7 6", "M5 8v9h10V8"] },
  { to: "/kurse", key: "kurse.title", d: ["M3 5h6v12H3z", "M11 5h6v12h-6z"] },
  { to: "/personen", key: "personen.titel", d: ["M10 4a3 3 0 100 6 3 3 0 000-6z", "M4 17c0-3.3 2.7-5 6-5s6 1.7 6 5"] },
  { to: "/topics", key: "nav.topics", d: ["M3 3h7l7 7-7 7-7-7z", "M7 7h.01"] },
];
const EINSTELLEN = { to: "/modules", key: "leiste.module", d: ["M3 3h6v6H3z", "M11 3h6v6h-6z", "M3 11h6v6H3z", "M14 11v6", "M11 14h6"] };

function Zeile({ to, d, text, aktiv, extern, onClick }) {
  const inhalt = (<><Icon d={d} size={18} color="currentColor" /><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{text}</span></>);
  const p = { title: text, className: `leiste-zeile${aktiv ? " aktiv" : ""}`, style: { borderRadius: CONTROL_R }, onClick, "aria-current": aktiv ? "page" : undefined };
  return extern ? <a href={to} {...p}>{inhalt}</a> : <NavLink to={to} {...p}>{inhalt}</NavLink>;
}

export function Bereiche({ t, onClick }) {
  const { pathname } = useLocation();
  const { active } = useModules();
  const hier = (to) => (to === "/" ? pathname === "/" : pathname === to || pathname.startsWith(`${to}/`));
  const name = (m) => (t(`mod.${m.key}.name`) !== `mod.${m.key}.name` ? t(`mod.${m.key}.name`) : m.name);
  return (
    <>
      {KERN.map((k) => <Zeile key={k.to} to={k.to} d={k.d} text={t(k.key)} aktiv={hier(k.to)} onClick={onClick} />)}
      {active.length > 0 && <div className="leiste-kopf">{t("leiste.kopf")}</div>}
      {active.map((m) => <Zeile key={m.key} to={m.path} d={MODULE_ICONS[m.key] || EINSTELLEN.d} text={name(m)} aktiv={hier(m.path.split("?")[0])} extern={m.external} onClick={onClick} />)}
      <Zeile to={EINSTELLEN.to} d={EINSTELLEN.d} text={t(EINSTELLEN.key)} aktiv={hier(EINSTELLEN.to)} onClick={onClick} />
    </>
  );
}

export default function Seitenleiste({ t }) {
  // Schmal = nur Symbole (der Name steht als Tooltip). Eine Ansicht dieses Geraets, kein Inhalt.
  const [schmal, setSchmal] = useState(() => {
    try { return localStorage.getItem("leiste_schmal") === "1"; } catch { return false; }
  });
  useEffect(() => {
    document.documentElement.classList.toggle("leiste-schmal", schmal);
    try { localStorage.setItem("leiste_schmal", schmal ? "1" : "0"); } catch { /* nur Ansicht */ }
  }, [schmal]);
  const knopf = t(schmal ? "leiste.ausklappen" : "leiste.einklappen");
  return (
    <aside className="seitenleiste" data-tour="seite" aria-label={t("leiste.kopf")}>
      <div className="leiste-oben">
        <NavLink to="/" className="leiste-marke" title="Nuvora"><span className="leiste-logo" style={{ borderRadius: CONTROL_R }}>N</span><span>Nuvora</span></NavLink>
        <button type="button" className="leiste-pfeil" style={{ borderRadius: CONTROL_R }} onClick={() => setSchmal((v) => !v)}
          title={knopf} aria-label={knopf} aria-expanded={!schmal}>
          <Icon d={schmal ? ["M8 5l5 5-5 5"] : ["M12 5l-5 5 5 5"]} size={16} color="currentColor" />
        </button>
      </div>
      <Bereiche t={t} />
    </aside>
  );
}

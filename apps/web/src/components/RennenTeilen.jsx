// KI-Rennen austeilen: ein offener Link (/rennen-frei), der ohne Konto und ohne
// Modul funktioniert — die Seite rechnet ganz im Browser, es gibt nichts, was der
// Server zuteilen oder sperren muesste. Zwei Fassungen: mit Tutorial (Vorgabe)
// und eine, die es ueberspringt — fuer die zweite Stunde, wenn alle es kennen.
import { useEffect, useState } from "react";
import { CONTROL_R, Icon, ICONS, Modal, btnSecondary, btnSmall, toolbarBtn } from "./Icons.jsx";
import QrKnopf from "./QrKnopf.jsx";
import { oeffentlicheBasis } from "../core/basis.js";

export default function RennenTeilen({ t }) {
  const [offen, setOffen] = useState(false);
  const [basis, setBasis] = useState(window.location.origin);
  const [kopiert, setKopiert] = useState("");
  useEffect(() => { if (offen) oeffentlicheBasis().then(setBasis); }, [offen]);
  const links = [
    ["mit", `${basis}/rennen-frei`],
    ["ohne", `${basis}/rennen-frei?erklaerung=aus`],
  ];
  const kopieren = (k, url) => {
    navigator.clipboard?.writeText(url);
    setKopiert(k);
    setTimeout(() => setKopiert(""), 2000);
  };
  return (
    <>
      <button onClick={() => setOffen(true)} style={toolbarBtn} title={t("rennen.teilen")} aria-label={t("rennen.teilen")}>
        <Icon d={ICONS.share} size={15} />
      </button>
      {offen && (
        <Modal onClose={() => setOffen(false)} title={t("rennen.teilen")} width={520}>
          <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
            {links.map(([k, url]) => (
              <div key={k}>
                <div style={{ fontSize: 13, fontWeight: 700, marginBottom: 6 }}>{t(`rennen.teilen.${k}`)}</div>
                <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                  <code style={{ fontSize: 12, background: "var(--bg)", padding: "4px 8px", borderRadius: CONTROL_R, overflowWrap: "anywhere", flex: 1, minWidth: 0 }}>{url}</code>
                  <button onClick={() => kopieren(k, url)} style={{ ...btnSecondary, ...btnSmall }}>
                    {kopiert === k ? t("pap.linkKopiert") : t("pap.kopieren")}
                  </button>
                  <QrKnopf url={url} titel={t(`rennen.teilen.${k}`)} />
                </div>
              </div>
            ))}
          </div>
          <div style={{ display: "flex", justifyContent: "flex-end", marginTop: 16 }}>
            <button onClick={() => setOffen(false)} style={btnSecondary}>{t("common.close")}</button>
          </div>
        </Modal>
      )}
    </>
  );
}

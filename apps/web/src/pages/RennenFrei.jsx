import { useSearchParams } from "react-router-dom";
import { pageTitle } from "../components/Icons.jsx";
import Rennen from "./Rennen.jsx";
import RechtsFuss from "../components/RechtsFuss.jsx";
import { useLanguage } from "../i18n";

// KI-Rennen ohne Login — wie /pap-frei und /waage-frei. Die Seite rechnet ganz im
// Browser, gespeichert wird nur dort (die gelernte KI). Ein Link, der erst zum
// Login fuehrt, waere fuer die Kinder eine Sackgasse; deshalb gilt er auch dann,
// wenn das Modul im Konto der Lehrkraft aus ist — es gibt nichts zu schuetzen.
// ?erklaerung=aus ueberspringt das Tutorial.
export default function RennenFrei() {
  const { t } = useLanguage();
  const [params] = useSearchParams();
  return (
    <div style={{ padding: 16 }}>
      <h1 style={pageTitle}>{t("rennen.titel")}</h1>
      <Rennen frei ohneErklaerung={params.get("erklaerung") === "aus"} />
      <RechtsFuss />
    </div>
  );
}

import { describe, it, expect } from "vitest";
import { HOCHHAUS_ITEM, fachVonKurs, bereicheFuer, vorschlaege, FAECHER, leeresZiel, ausEinschaetzung, einKey, aussagen, FORMULIERUNGEN } from "./foerdervorlagen.js";

describe("Vorlagen", () => {
  it("Mathematik und Informatik haben Bereiche mit Bausteinen, ein freies Fach keine", () => {
    expect(FAECHER).toEqual(["Mathematik", "Informatik"]);
    for (const f of FAECHER) {
      const b = bereicheFuer("fach", f);
      expect(b.length).toBeGreaterThan(4);
      expect(b.every((x) => x.bereich && x.bausteine.length > 0)).toBe(true);
    }
    expect(bereicheFuer("fach", "Latein")).toEqual([]);
    expect(bereicheFuer("fach", " Mathematik ").length).toBeGreaterThan(0);
  });
  it("der allgemeine Plan hat die sechs Entwicklungsbereiche mit Aspekten", () => {
    const b = bereicheFuer("allgemein", "egal");
    expect(b.map((x) => x.bereich)).toEqual(["Soziales Bedingungsfeld", "Körperliche und motorische Fähigkeiten", "Kognitive Fähigkeiten",
      "Sprachliche und kommunikative Fähigkeiten", "Lern- und Arbeitsverhalten", "Emotionale und soziale Fähigkeiten"]);
    expect(b.every((x) => x.aspekte.length >= 3)).toBe(true);
    expect(b.find((x) => x.bereich === "Lern- und Arbeitsverhalten").aspekte).toContain("Konzentration");
  });
  it("ein neues Ziel ist leer bis auf Bereich und Ziel", () => {
    expect(leeresZiel("a", "b")).toMatchObject({ bereich: "a", ziel: "b", ausgangslage: "", erreicht: "" });
  });
});

describe("vorschlaege", () => {
  const teil = {
    themen: [
      { thema: "Brüche", pct: 38.4 }, { thema: "Terme", pct: 82 }, { thema: "Geometrie", pct: null },
      { name: "Prozent", pct: 49.9 }, { thema: "Gleichungen", pct: 60 },
    ],
    noten: { 1: 2.3, 2: null },
  };
  it("Lücken unter 50 % (schwächste zuerst), Stärken ab 75 %, ohne Aussage bleibt draußen", () => {
    const v = vorschlaege(teil);
    expect(v.luecken.map((x) => x.bereich)).toEqual(["Brüche", "Prozent"]);
    expect(v.luecken[0].ausgangslage).toBe("Stand im Thema „Brüche“: 38 %");
    expect(v.staerken).toEqual([{ text: "Terme", pct: 82 }]);
  });
  it("Noten als Sätze, fehlende Halbjahre fallen weg", () => {
    expect(vorschlaege(teil).noten).toEqual(["Note 1. Halbjahr: 2,3"]);
  });
  it("ohne Daten kommt nichts, aber auch kein Fehler", () => {
    expect(vorschlaege(undefined)).toEqual({ staerken: [], luecken: [], noten: [] });
  });
});

describe("Einschätzung", () => {
  const mathe = bereicheFuer("fach", "Mathematik");
  it("Fachplan: sichere Aussagen werden Stärken, je Thema EIN Ziel für die erste unsichere (abgestuft)", () => {
    const b = mathe.find((x) => x.bereich.startsWith("N2"));
    const r = { [einKey(b.bereich, b.bausteine[0])]: 2, [einKey(b.bereich, b.bausteine[1])]: 0, [einKey(b.bereich, b.bausteine[2])]: 0 };
    const e = ausEinschaetzung("fach", mathe, r);
    expect(e.staerken).toEqual([b.bausteine[0]]);
    expect(e.ziele).toHaveLength(1);
    expect(e.ziele[0].bereich).toBe(b.bereich);
    expect(e.ziele[0].ziel).toContain(b.bausteine[1]);
    expect(e.ziele[0].ziel).toContain("mindestens 4 von 5");
    expect(e.ziele[0].zeitraum).toBe("bis zum nächsten Elterngespräch");
    expect(e.ziele[0].ausgangslage).toContain(`Danach: ${b.bausteine[2]}`);
  });
  it("Dyskalkulie-Grundlagen stehen vor den Verstehensgrundlagen, und NRW hat die vier Inhaltsfelder je Stufe", () => {
    expect(mathe[0].gruppe).toContain("Grundlagen");
    for (const g of ["NRW · Ende Klasse 6", "NRW · Ende Klasse 8", "NRW · Ende Klasse 10"]) {
      expect(mathe.filter((b) => b.gruppe === g).map((b) => b.bereich.split(" · ")[1])).toEqual(["Arithmetik/Algebra", "Funktionen", "Geometrie", "Stochastik"]);
    }
    expect(mathe.filter((b) => b.gruppe === "NRW · Prozessbezogene Kompetenzen").map((b) => b.bereich)).toEqual(["Operieren", "Modellieren", "Problemlösen", "Argumentieren", "Kommunizieren"]);
  });
  it("Informatik: vier Kompetenzbereiche und sechs Inhaltsfelder aus dem NRW-Lehrplan", () => {
    const inf = bereicheFuer("fach", "Informatik");
    expect(inf.filter((b) => b.gruppe === "NRW · Prozessbezogene Kompetenzen")).toHaveLength(4);
    expect(inf.filter((b) => b.gruppe === "NRW · Inhaltsfelder").map((b) => b.bereich)).toEqual([
      "Information und Daten", "Algorithmen", "Automaten und formale Sprachen", "Künstliche Intelligenz und maschinelles Lernen", "Informatiksysteme", "Informatik, Mensch und Gesellschaft"]);
    expect(inf.every((b) => b.gruppe && b.bausteine.length)).toBe(true);
  });
  it("teils (1) ergibt weder Stärke noch Ziel", () => {
    const b = mathe[0];
    expect(ausEinschaetzung("fach", mathe, { [einKey(b.bereich, b.bausteine[0])]: 1 })).toEqual({ staerken: [], ziele: [] });
  });
  it("Mathematik ist nach Inhaltsbereichen gegliedert, die Reihenfolge ist die Abstufung", () => {
    const gruppen = [...new Set(mathe.map((b) => b.gruppe))];
    expect(gruppen).toEqual(["Zahlverständnis und Rechnen: Grundlagen (Vorstufe)", "Natürliche Zahlen (Klasse 3–5)", "Brüche, Prozente, Dezimalzahlen (ab Klasse 6)",
      "Sachrechnen (Klasse 4–7)", "Weiterführend (nicht aus dem Material)", "NRW · Prozessbezogene Kompetenzen", "NRW · Ende Klasse 6", "NRW · Ende Klasse 8", "NRW · Ende Klasse 10"]);
    expect(mathe.find((b) => b.gruppe.startsWith("Natürliche")).bereich.startsWith("N1")).toBe(true);
    expect(mathe.filter((b) => b.gruppe.startsWith("Natürliche")).map((b) => b.bereich.slice(0, 2))).toEqual(["N1", "N2", "N3", "N4", "N5", "N6", "N7", "N8"]);
  });
  it("allgemein: höchstens zwei Bereiche, die mit den meisten Auffälligkeiten", () => {
    const al = bereicheFuer("allgemein");
    const r = {};
    for (const a of aussagen("allgemein", al[4]).slice(0, 3)) r[einKey(al[4].bereich, a)] = 0;
    for (const a of aussagen("allgemein", al[2]).slice(0, 2)) r[einKey(al[2].bereich, a)] = 0;
    r[einKey(al[5].bereich, al[5].aspekte[0])] = 0;
    r[einKey(al[3].bereich, al[3].aspekte[0])] = 2;
    const e = ausEinschaetzung("allgemein", al, r);
    expect(e.ziele).toHaveLength(1);
    expect(e.ziele[0].bereich).toBe(`${al[4].bereich} · ${al[2].bereich}`);
    expect(e.ziele[0].ausgangslage).toContain("Lern- und Arbeitsverhalten:");
    expect(e.ziele[0].ausgangslage).not.toContain("Emotionale");
    expect(e.staerken).toEqual([`${al[3].bereich}: ${al[3].aspekte[0]}`]);
  });
  it("ohne Einschätzung kommt nichts", () => {
    expect(ausEinschaetzung("fach", mathe, {})).toEqual({ staerken: [], ziele: [] });
    expect(ausEinschaetzung("allgemein", bereicheFuer("allgemein"), undefined)).toEqual({ staerken: [], ziele: [] });
  });
  it("es gibt Formulierungshilfen für die wichtigen Felder", () => {
    for (const k of ["staerken", "massnahme", "ziel", "ausgangslage", "ergebnis", "absprache_lehrkraft", "absprache_kind", "ausserschulisch", "beobachtung", "zeitraum"]) {
      expect(FORMULIERUNGEN[k].length).toBeGreaterThan(2);
    }
  });
});

describe("Hochhaus-Test", () => {
  it("die eingeschätzte Aussage steht wörtlich in den Dyskalkulie-Grundlagen", () => {
    const b = bereicheFuer("fach", "Mathematik").find((x) => x.bereich === HOCHHAUS_ITEM.bereich);
    expect(b.bausteine).toContain(HOCHHAUS_ITEM.aussage);
  });
});

describe("fachVonKurs", () => {
  it("der Kurs nennt sein Fach, die Vorlage folgt", () => {
    expect(["Mathe", "Mathematik", " mathe ", "Mathe LK"].map(fachVonKurs)).toEqual(Array(4).fill("Mathematik"));
    expect(["Informatik", "Info", "informatik"].map(fachVonKurs)).toEqual(Array(3).fill("Informatik"));
    expect(["Deutsch", "", null, undefined, "Geschichte"].map(fachVonKurs)).toEqual(Array(5).fill(null));
  });
});

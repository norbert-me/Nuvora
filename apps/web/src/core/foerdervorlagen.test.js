import { describe, it, expect } from "vitest";
import { bereicheFuer, vorschlaege, FAECHER, leeresZiel } from "./foerdervorlagen.js";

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
  it("der allgemeine Plan hat soziale Kompetenzen und Arbeitsverhalten", () => {
    expect(bereicheFuer("allgemein", "egal").map((b) => b.bereich)).toEqual(["Soziale Kompetenzen", "Arbeitsverhalten"]);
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

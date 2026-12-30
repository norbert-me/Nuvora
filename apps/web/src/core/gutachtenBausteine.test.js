import { describe, expect, it } from "vitest";
import { BEREICHE, STUFEN, bild, satz, setze, stufeIm } from "./gutachtenBausteine.js";

const punkte = BEREICHE.flatMap((b) => b.bausteine);
const [planung] = BEREICHE[0].bausteine;
const gesamt = BEREICHE.at(-1).bausteine[0];
const leer = () => [{ titel: "a", text: "" }, { titel: "b", text: "Eigener Satz." }];

describe("Textbausteine", () => {
  it("jeder Punkt hat je Stufe einen eigenen Satz ohne Pronomen", () => {
    for (const p of punkte) {
      expect(p.saetze).toHaveLength(STUFEN.length);
      expect(new Set(p.saetze).size).toBe(STUFEN.length);
      for (const s of p.saetze) {
        expect(s).toContain("{name}");
        expect(s).not.toMatch(/\b(sie|er|ihre?[mnrs]?|seine?[mnrs]?)\b/i);
      }
    }
  });

  it("ersetzt die Stufe, nimmt sie beim zweiten Klick weg und laesst Eigenes stehen", () => {
    let a = setze(leer(), 1, planung, 2, "Frau Muster");
    expect(a[1].text).toBe(`Eigener Satz. ${satz(planung.saetze[1], "Frau Muster")}`);
    a = setze(a, 0, planung, 4, "Frau Muster");
    expect(a[0].text).toBe("");
    expect(stufeIm(a[1].text, planung, "Frau Muster")).toBe(4);
    a = setze(a, 1, planung, 4, "Frau Muster");
    expect(a[1].text).toBe("Eigener Satz.");
  });

  it("meldet ein Gesamturteil, das nicht zu den Punkten passt", () => {
    const a = setze(leer(), 0, planung, 4, "Kim");
    expect(bild(setze(a, 1, gesamt, 1, "Kim"), "Kim").passt).toBe(false);
    expect(bild(setze(a, 1, gesamt, 4, "Kim"), "Kim").passt).toBe(true);
  });
});

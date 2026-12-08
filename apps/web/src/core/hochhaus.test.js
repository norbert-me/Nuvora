import { describe, it, expect } from "vitest";
import { ziehe, etageAus, hoeheVon, auswerten } from "./hochhaus.js";

describe("Hochhaus", () => {
  it("oben ist 100, unten ist 1, und es geht in beide Richtungen", () => {
    expect(etageAus(0, 400)).toBe(100);
    expect(etageAus(400, 400)).toBe(1);
    expect(etageAus(200, 400)).toBe(51);
    expect(etageAus(-50, 400)).toBe(100);
    expect(etageAus(900, 400)).toBe(1);
    for (const e of [1, 25, 50, 55, 100]) expect(etageAus(hoeheVon(e, 400), 400)).toBe(e);
  });
  it("sechs verschiedene Zahlen: eine kleine, eine mittlere, eine große", () => {
    for (let i = 0; i < 30; i++) {
      const z = ziehe();
      expect(z).toHaveLength(6);
      expect(new Set(z).size).toBe(6);
      expect(z.some((x) => x <= 20)).toBe(true);
      expect(z.some((x) => x >= 40 && x <= 60)).toBe(true);
      expect(z.some((x) => x >= 75)).toBe(true);
    }
  });
  it("genaues Setzen ist sicher", () => {
    const e = auswerten([{ zahl: 50, gesetzt: 52 }, { zahl: 55, gesetzt: 53 }, { zahl: 10, gesetzt: 12 }]);
    expect(e.stufe).toBe(2);
    expect(e.hinweise).toEqual([]);
  });
  it("kleine Zahlen zu hoch gesetzt (gestauchter Zahlenstrahl) fällt auf", () => {
    const e = auswerten([{ zahl: 5, gesetzt: 25 }, { zahl: 12, gesetzt: 35 }, { zahl: 50, gesetzt: 58 }, { zahl: 80, gesetzt: 84 }, { zahl: 20, gesetzt: 40 }, { zahl: 33, gesetzt: 45 }]);
    expect(e.klein).toBeGreaterThanOrEqual(12);
    expect(e.hinweise).toContain("kleineZuHoch");
    expect(e.stufe).toBe(1);
  });
  it("große Abweichung ist unsicher, alles zu tief ebenso auffällig", () => {
    const e = auswerten([{ zahl: 80, gesetzt: 40 }, { zahl: 90, gesetzt: 50 }, { zahl: 55, gesetzt: 30 }]);
    expect(e.stufe).toBe(0);
    expect(e.hinweise).toEqual(expect.arrayContaining(["zuTief", "grosseZuTief"]));
  });
  it("ohne Antworten kommt nichts Auffälliges", () => {
    expect(auswerten([]).hinweise).toEqual([]);
  });
});

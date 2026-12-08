import { describe, it, expect } from "vitest";
import { AUFGABEN, BLOECKE, aufgabenFuer, auswerten, bruchLesen, pruefe, zahlLesen } from "./standortcheck.js";
import { bereicheFuer, einKey } from "./foerdervorlagen.js";

describe("Standortcheck", () => {
  it("jede Aufgabe prüft eine Teilkompetenz, die in der Mathe-Vorlage wörtlich steht", () => {
    const vorlage = new Set(bereicheFuer("fach", "Mathematik").flatMap((b) => b.bausteine.map((s) => einKey(b.bereich, s))));
    for (const a of AUFGABEN) expect(vorlage.has(einKey(a.bereich, a.aussage)), `${a.id}: ${a.bereich} | ${a.aussage}`).toBe(true);
  });
  it("drei kurze Blöcke, jede Aufgabe gehört zu einem, die Nummern sind eindeutig", () => {
    expect(BLOECKE.map((b) => b.key)).toEqual(["zahlen", "brueche", "dezimal"]);
    for (const b of BLOECKE) { const n = aufgabenFuer(b.key).length; expect(n).toBeGreaterThan(5); expect(n).toBeLessThanOrEqual(12); }
    expect(new Set(AUFGABEN.map((a) => a.id)).size).toBe(AUFGABEN.length);
    expect(aufgabenFuer("zahlen").length + aufgabenFuer("brueche").length + aufgabenFuer("dezimal").length).toBe(AUFGABEN.length);
  });
  it("Zahlen lesen: Komma, Punkt, Tausenderlücke, Minus", () => {
    expect(zahlLesen("13,65")).toBe(13.65);
    expect(zahlLesen(" 1 185 ")).toBe(1185);
    expect(zahlLesen("1 185")).toBe(1185);
    expect(zahlLesen("−4")).toBe(-4);
    expect(zahlLesen("abc")).toBeNull();
    expect(zahlLesen("")).toBeNull();
    expect(zahlLesen("1,2,3")).toBeNull();
  });
  it("Brüche lesen", () => {
    expect(bruchLesen("21 / 35")).toEqual({ z: 21, n: 35 });
    expect(bruchLesen("3:4")).toEqual({ z: 3, n: 4 });
    expect(bruchLesen("3/0")).toBeNull();
    expect(bruchLesen("0,75")).toBeNull();
  });
  it("prüfen: jede Art, mit richtigen und falschen Antworten", () => {
    const a = (id) => AUFGABEN.find((x) => x.id === id);
    expect(pruefe(a(1), "2086")).toBe(true);
    expect(pruefe(a(1), "2 086")).toBe(true);
    expect(pruefe(a(1), "2068")).toBe(false);
    expect(pruefe(a(3), 56)).toBe(true);          // Zahlenstrahl: ungefähr
    expect(pruefe(a(3), 70)).toBe(false);
    expect(pruefe(a(4), 1)).toBe(true);
    expect(pruefe(a(4), 0)).toBe(false);
    const erweitern = AUFGABEN.find((x) => x.loesung === "21/35");
    expect(pruefe(erweitern, "21/35")).toBe(true);
    expect(pruefe(erweitern, "3/5")).toBe(false);   // gleich groß, aber nicht erweitert
    const summe = AUFGABEN.find((x) => x.loesung === "5/6");
    expect(pruefe(summe, "10/12")).toBe(true);      // Wert zählt
    expect(pruefe(AUFGABEN.find((x) => x.loesung === 13.65), "13,65")).toBe(true);
    expect(pruefe(a(1), "")).toBe(false);
    expect(pruefe(a(1), undefined)).toBe(false);
  });
  it("auswerten: richtig = sicher, falsch oder leer = noch nicht sicher", () => {
    const aufg = aufgabenFuer("zahlen").slice(0, 2);
    const e = auswerten(aufg, { [aufg[0].id]: "2086", [aufg[1].id]: "99" });
    expect(e.richtig).toBe(1);
    expect(e.gesamt).toBe(2);
    expect(Object.values(e.ratings).sort()).toEqual([0, 2]);
    expect(e.ratings[einKey(aufg[0].bereich, aufg[0].aussage)]).toBe(2);
    expect(auswerten(aufg, {}).richtig).toBe(0);
  });
});

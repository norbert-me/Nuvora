import { describe, it, expect } from "vitest";
import { AUFGABEN, BLOECKE, aufgabenFuer, auswerten, bruchLesen, pruefe, quelleFuer, schnellAufgaben, stufeVon, zahlLesen } from "./standortcheck.js";
import { bereicheFuer, einKey } from "./foerdervorlagen.js";

describe("Standortcheck", () => {
  it("jede Aufgabe prüft eine Teilkompetenz, die in der Mathe-Vorlage wörtlich steht", () => {
    const vorlage = new Set(bereicheFuer("fach", "Mathematik").flatMap((b) => b.bausteine.map((s) => einKey(b.bereich, s))));
    for (const a of AUFGABEN) expect(vorlage.has(einKey(a.bereich, a.aussage)), `${a.id}: ${a.bereich} | ${a.aussage}`).toBe(true);
  });
  it("drei kurze Blöcke, jede Aufgabe gehört zu einem, die Nummern sind eindeutig", () => {
    expect(BLOECKE.map((b) => b.key)).toEqual(["zahlen", "brueche", "dezimal", "sek1"]);
    for (const b of BLOECKE) { const n = aufgabenFuer(b.key).length; expect(n).toBeGreaterThan(5); expect(n).toBeLessThanOrEqual(15); }
    expect(new Set(AUFGABEN.map((a) => a.id)).size).toBe(AUFGABEN.length);
    expect(BLOECKE.reduce((s, b) => s + aufgabenFuer(b.key).length, 0)).toBe(AUFGABEN.length);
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

describe("Sek I (LISUM, Niveaustufen E–G)", () => {
  const sek = aufgabenFuer("sek1");
  it("jede Aufgabe trägt ihre Niveaustufe, E vor F vor G", () => {
    expect(sek.every((a) => ["E", "F", "G"].includes(a.niveau))).toBe(true);
    const reihenfolge = sek.map((a) => a.niveau).join("");
    expect(reihenfolge).toBe([...reihenfolge].sort().join(""));
  });
  it("Zahlenreihen: Semikolon, Leerzeichen, Komma als Dezimalzeichen", () => {
    const r = sek.find((a) => a.typ === "reihe");
    expect(pruefe(r, "−6; −5; −0,5; 0,4; 5; 6")).toBe(true);
    expect(pruefe(r, "-6 -5 -0,5 0,4 5 6")).toBe(true);
    expect(pruefe(r, "−5; −6; −0,5; 0,4; 5; 6")).toBe(false);
    expect(pruefe(r, "−6; −5; −0,5; 0,4; 5")).toBe(false);
    expect(pruefe(r, "")).toBe(false);
  });
  it("Rechenwerte stimmen nach", () => {
    expect(2400 * 0.8 ** 3).toBeCloseTo(1228.8);
    expect(3.375 ** (1 / 3)).toBeCloseTo(1.5);
    expect((-2) ** 5).toBe(-32);
    expect(15 - 15 * 0.1).toBe(13.5);
    expect(300 - 300 * 0.7).toBeCloseTo(90);
    expect(Math.sqrt(16)).toBe(4);
  });
  it("mehrere Aufgaben je Teilkompetenz: sicher nur, wenn alle richtig sind, und die Stufen werden gezählt", () => {
    const e = auswerten(sek, Object.fromEntries(sek.map((a) => [a.id, a.typ === "zahl" ? String(a.loesung) : a.typ === "reihe" ? a.loesung.join(";") : a.loesung])));
    expect(e.richtig).toBe(sek.length);
    expect(Object.values(e.ratings).every((x) => x === 2)).toBe(true);
    const eins = sek.filter((a) => a.aussage === "Vorzeichenregeln herleiten und anwenden");
    expect(eins).toHaveLength(2);
    const halb = auswerten(sek, { [eins[0].id]: "4", [eins[1].id]: "7" });
    expect(Object.entries(halb.ratings).find(([k]) => k.endsWith("Vorzeichenregeln herleiten und anwenden"))[1]).toBe(0);
    expect(halb.niveaus.E.n).toBe(sek.filter((a) => a.niveau === "E").length);
    expect(halb.niveaus.E.r).toBe(1);
  });
  it("die Namensnennung stimmt zum Block", () => {
    expect(quelleFuer("sek1")).toContain("LISUM");
    expect(quelleFuer("sek1")).toContain("CC BY-SA 4.0");
    expect(quelleFuer("zahlen")).toContain("Mathe sicher können");
  });
});

describe("Klassenstufe und Schnellstart", () => {
  it("stufeVon liest die niedrigere Zahl", () => {
    expect(stufeVon("7")).toBe(7); expect(stufeVon("7/8")).toBe(7); expect(stufeVon("")).toBeNull(); expect(stufeVon("AG")).toBeNull();
  });
  it("irrationale Zahlen erscheinen erst ab Klasse 10, ohne Stufe alles", () => {
    const irr = (s) => aufgabenFuer("sek1", s).some((a) => a.frage.startsWith("Welche dieser Zahlen ist irrational"));
    expect(irr(6)).toBe(false); expect(irr(9)).toBe(false); expect(irr(10)).toBe(true); expect(irr(null)).toBe(true);
  });
  it("Schnellstart bleibt kurz, trägt eindeutige Nummern und folgt der Stufe", () => {
    for (const s of [null, 5, 6, 8, 10]) {
      const l = schnellAufgaben(s);
      expect(l.length).toBeGreaterThan(5); expect(l.length).toBeLessThanOrEqual(15);
      expect(new Set(l.map((a) => a.id)).size).toBe(l.length);
      expect(l.every((a) => !s || !a.ab || a.ab <= s)).toBe(true);
    }
    expect(schnellAufgaben(5).some((a) => a.block === "sek1")).toBe(false);
  });
});

describe("Schnellstart deckt breit ab", () => {
  it("je Teilkompetenz höchstens eine Aufgabe und nicht nur die ersten Themen", () => {
    const l = schnellAufgaben(7);
    const k = l.map((a) => `${a.bereich}|${a.aussage}`);
    expect(new Set(k).size).toBe(k.length);
    const zahlen = l.filter((a) => a.block === "zahlen").map((a) => a.bereich.split(" ·")[0]);
    expect(new Set(zahlen).size).toBeGreaterThan(2);
  });
});

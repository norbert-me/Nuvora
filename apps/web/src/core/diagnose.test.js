import { describe, it, expect } from "vitest";
import { stufeAusPct, themenErgebnis } from "./diagnose.js";

describe("Diagnose aus Ergebnissen", () => {
  it("drei Stufen: ab 75 sicher, ab 50 teils, darunter nicht", () => {
    expect([100, 75, 74.9, 50, 49.9, 0].map(stufeAusPct)).toEqual([2, 2, 1, 1, 0, 0]);
  });
  it("gewichtet nach Punkten, nur gewählte Themen mit genug Grundlage", () => {
    const themen = [
      { topic_id: 1, genug: true, pct: 100, punkte: 2, max: 2 },
      { topic_id: 2, genug: true, pct: 25, punkte: 2, max: 8 },
      { topic_id: 3, genug: true, pct: 0, punkte: 0, max: 10 },        // nicht gewählt
      { topic_id: 4, genug: false, pct: null, punkte: 1, max: 3 },     // zu dünn
    ];
    const r = themenErgebnis(themen, [1, 2, 4]);
    expect(r.n).toBe(2);
    expect(r.pct).toBe(40);
    expect(stufeAusPct(r.pct)).toBe(0);
  });
  it("ohne Grundlage kommt null, nicht 0 %", () => {
    expect(themenErgebnis([], [1])).toBeNull();
    expect(themenErgebnis([{ topic_id: 1, genug: false, pct: null, punkte: 0, max: 1 }], [1])).toBeNull();
    expect(themenErgebnis([{ topic_id: 9, genug: true, pct: 80, punkte: 4, max: 5 }], [1])).toBeNull();
    expect(themenErgebnis([{ topic_id: 1, genug: true, pct: 80, punkte: 4, max: 5 }], [])).toBeNull();
  });
});

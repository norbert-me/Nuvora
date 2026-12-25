import { describe, expect, it } from "vitest";
import { normalisiere, verschiebe, verteile } from "./widgetspalten.js";

describe("Widget-Spalten", () => {
  it("behaelt die Aufteilung, wirft Abgewaehltes weg und haengt Neues an die kuerzeste Spalte", () => {
    expect(normalisiere([["a", "x"], ["b", "a"], []], ["a", "b", "c"])).toEqual([["a"], ["b"], ["c"]]);
    expect(normalisiere(undefined, ["a", "b", "c", "d"])).toEqual([["a", "d"], ["b"], ["c"]]);
  });
  it("verschiebt an die gewuenschte Stelle und laesst Unsinn stehen", () => {
    const s = [["a", "b"], ["c"], []];
    expect(verschiebe(s, "c", 0, "b")).toEqual([["a", "c", "b"], [], []]);
    expect(verschiebe(s, "a", 2, null)).toEqual([["b"], ["c"], ["a"]]);
    expect(verschiebe(s, "a", 3, null)).toBe(s);
  });
  it("verliert beim Zusammenlegen nichts", () => {
    const s = [["a"], ["b"], ["c", "d"]];
    expect(verteile(s, 1)).toEqual([["a", "b", "c", "d"]]);
    expect(verteile(s, 2).flat().sort()).toEqual(["a", "b", "c", "d"]);
  });
});

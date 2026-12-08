import { describe, expect, it } from "vitest";
import { aktuellePlaene, foerderTermine } from "./faellig.js";

const plan = (id, pruefung, fach = "Mathematik") => ({ id, person_id: 1, art: "fach", fach, pruefung, person_name: "A" });

describe("Fälligkeiten", () => {
  it("nimmt je Kind und Fach nur die jüngste Fassung", () => {
    expect(aktuellePlaene([plan(2, ""), plan(1, "2026-01-01"), plan(3, "2027-01-01", "Informatik")]).map((p) => p.id)).toEqual([2, 3]);
    expect(foerderTermine([plan(1, "2026-01-01"), plan(2, "")], [])).toEqual([]);
  });
  it("sortiert Pläne und Verfahren nach Datum", () => {
    const t = foerderTermine([plan(1, "2027-05-01")], [
      { id: 7, status: "gewaehrt", pruefung: "2027-02-01", person_name: "B" },
      { id: 8, status: "beendet", pruefung: "2027-02-01", person_name: "C" },
    ]);
    expect(t.map((x) => x.id)).toEqual(["nta-7", "fp-1"]);
  });
});

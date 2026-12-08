import { describe, it, expect } from "vitest";
import { plusMonate, beobachtungsFrist, faelligkeiten, KEIN_NTA, FORMEN, STATUS, ANLAESSE } from "./ntaKatalog.js";

describe("NTA-Katalog", () => {
  it("drei Monate nach dem Auftrag, am Monatsende gekappt", () => {
    expect(beobachtungsFrist("2026-10-05")).toBe("2027-01-05");
    expect(plusMonate("2026-11-30", 3)).toBe("2027-02-28");
    expect(plusMonate("2026-01-31", 1)).toBe("2026-02-28");
    expect(plusMonate("2026-11-15", 3)).toBe("2027-02-15");
    expect(plusMonate("", 3)).toBe("");
    expect(plusMonate("kaputt", 3)).toBe("");
  });
  it("Dyskalkulie und ADS/ADHS sind kein Anlass für einen NTA", () => {
    expect(KEIN_NTA).toEqual(["dyskalkulie", "adhs"]);
    expect(KEIN_NTA.every((k) => ANLAESSE.includes(k))).toBe(true);
  });
  it("vier Formen, sieben Stände", () => {
    expect(Object.keys(FORMEN)).toEqual(["zeitlich", "technisch", "raeumlich", "personell"]);
    expect(STATUS).toHaveLength(7);
  });
  it("fällig: abgelaufene Beobachtungsfrist, überfällige Prüfung, abgelaufene Geltung", () => {
    expect(faelligkeiten({ status: "beobachtung", auftrag_datum: "2026-06-01" }, "2026-12-08")).toEqual([{ art: "frist", datum: "2026-09-01" }]);
    expect(faelligkeiten({ status: "beobachtung", auftrag_datum: "2026-10-01" }, "2026-12-08")).toEqual([]);
    expect(faelligkeiten({ status: "gewaehrt", pruefung: "2026-11-01", bis: "2027-07-31" }, "2026-12-08")).toEqual([{ art: "pruefung", datum: "2026-11-01" }]);
    expect(faelligkeiten({ status: "gewaehrt", bis: "2026-07-31" }, "2026-12-08")).toEqual([{ art: "abgelaufen", datum: "2026-07-31" }]);
    expect(faelligkeiten({ status: "beendet", pruefung: "2020-01-01", bis: "2020-02-02" }, "2026-12-08")).toEqual([]);
  });
});

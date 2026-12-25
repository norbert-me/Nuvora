import { describe, expect, it } from "vitest";
import { luecken, stand } from "./abb.js";

describe("ABB-Lueckenpruefung", () => {
  it("zaehlt freie Tage mit beiden Enden und nennt die erste Luecke", () => {
    expect(luecken("2025-11-01", "2027-02-01", [])).toEqual({ tage: 458, erste: ["2025-11-01", "2027-02-01"] });
    expect(luecken("2026-01-01", "2026-01-31", [{ von: "2026-01-11", bis: "2026-01-20" }, { von: "2025-12-01", bis: "2026-01-05" }]))
      .toEqual({ tage: 16, erste: ["2026-01-06", "2026-01-10"] });
    expect(luecken("2026-01-01", "2026-01-31", [{ von: "2026-01-01", bis: "2026-01-31" }])).toEqual({ tage: 0, erste: null });
    expect(luecken("", "2026-01-31", [])).toBeNull();
  });
  it("faellig ist nur, was vorbei und unvollstaendig ist", () => {
    expect(stand({ bis: "2026-01-01", digital: true, papier: true }, "2026-02-01")).toBe("fertig");
    expect(stand({ bis: "2026-01-01", digital: true }, "2026-02-01")).toBe("faellig");
    expect(stand({ bis: "2026-03-01" }, "2026-02-01")).toBe("");
  });
});

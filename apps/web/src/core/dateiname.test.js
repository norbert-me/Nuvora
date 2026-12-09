import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { dateiname } from "./dateiname.js";

describe("dateiname", () => {
  it("nur der Punkt vor der Endung bleibt", () => {
    expect(dateiname("noten-7.5_LZ-hj1.zip")).toBe("noten-7_5_LZ-hj1.zip");
    expect(dateiname("Sitzplan_7.5.json")).toBe("Sitzplan_7_5.json");
    expect(dateiname("a.b.c.pdf")).toBe("a_b_c.pdf");
    expect(dateiname("ohne Endung")).toBe("ohne Endung");
    expect(dateiname("")).toBe("datei");
  });
});

// Wächter: jede neue Download-Stelle geht durch dateiname().
const dateien = (d) => readdirSync(d).flatMap((n) => {
  const p = join(d, n);
  return statSync(p).isDirectory() ? dateien(p) : /\.jsx?$/.test(n) && !/\.test\./.test(n) ? [p] : [];
});
it("jeder .download = … nutzt dateiname()", () => {
  const schlecht = dateien("src").flatMap((f) => readFileSync(f, "utf8").split("\n")
    .map((z, i) => [f, i + 1, z]).filter(([, , z]) => /\.download\s*=/.test(z) && !/dateiname\(/.test(z)).map(([f, i]) => `${f}:${i}`));
  expect(schlecht).toEqual([]);
});

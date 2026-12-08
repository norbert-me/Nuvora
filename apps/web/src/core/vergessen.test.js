import { expect, it } from "vitest";
import { VERGESSEN, vergessenZahl } from "./vergessen.js";

it("zählt nur die festen Texte", () => {
  const e = [{ note: VERGESSEN[0] }, { note: `${VERGESSEN[0]} ` }, { note: "hat geholfen" }];
  expect(vergessenZahl(e)).toEqual([[VERGESSEN[0], 2]]);
  expect(vergessenZahl([])).toEqual([]);
});

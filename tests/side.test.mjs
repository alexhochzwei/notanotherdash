import { test } from "node:test";
import assert from "node:assert/strict";
import { dayCompare } from "../custom_components/notanotherdash/frontend/lib/energycalc.js";
import { sideSections } from "../custom_components/notanotherdash/frontend/lib/model.js";

const at = (d, h, m) => new Date(2026, 11, d, h, m || 0).getTime();
const fill = (from, to, change) => {
  const out = [];
  for (let t = from; t < to; t += 300000) out.push({ start: t, change: change });
  return out;
};

test("Vergleich mit gestern endet zur Uhrzeit des letzten Werts von heute", () => {
  const rows = fill(at(23, 0), at(24, 0), 2).concat(fill(at(24, 0), at(24, 10, 30), 1));
  const c = dayCompare(rows, at(24, 10, 34));
  assert.equal(c.today, 126);
  assert.equal(c.yesterday, 252);
  assert.equal(c.until, at(24, 10, 30));
});

test("Ohne vollständigen Vortag kein Vergleich, ohne Werte von heute nichts", () => {
  const rows = fill(at(23, 8), at(24, 0), 2).concat(fill(at(24, 0), at(24, 10), 1));
  assert.equal(dayCompare(rows, at(24, 10, 2)).yesterday, null);
  assert.deepEqual(dayCompare(fill(at(23, 0), at(24, 0), 2), at(24, 0, 2)), { today: null, yesterday: null, until: null });
  assert.equal(dayCompare(undefined, at(24, 10)).today, null);
});

test("Kurz vor Mitternacht zählt der ganze Vortag", () => {
  const c = dayCompare(fill(at(23, 0), at(25, 0), 1), at(24, 23, 59));
  assert.equal(c.yesterday, 288);
  assert.equal(c.today, 288);
});

test("Infoleiste: Standard, eigene Reihenfolge, Unbekanntes und Doppeltes", () => {
  assert.deepEqual(sideSections({}).map((s) => s.key + s.on), ["wastetrue", "departurestrue", "energytrue"]);
  const s = sideSections({ side_order: ["energy", "alt", "energy", "waste"], side_hidden: ["waste"] });
  assert.deepEqual(s.map((x) => x.key + x.on), ["energytrue", "wastefalse", "departurestrue"]);
});

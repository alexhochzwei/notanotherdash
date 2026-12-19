import { test } from "node:test";
import assert from "node:assert/strict";
import { dayMap, sumDayMaps, slots, series, compare, forecast, baseload, baseNow, wattsToYearKwh } from "../custom_components/notanotherdash/frontend/lib/elcalc.js";
import { localMidnight } from "../custom_components/notanotherdash/frontend/lib/util.js";

const NOW = new Date(2026, 11, 19, 12, 0).getTime();
const days = (n, f) => Array.from({ length: n }, (_, i) => ({ start: localMidnight(NOW, -(n - 1 - i)), change: f(i) }));

test("Zeitfenster: Woche je Tag mit Vorwoche, Jahr je Monat mit Vorjahr", () => {
  const w = slots("7", NOW);
  assert.equal(w.slots.length, 7);
  assert.equal(w.slots[6].start, localMidnight(NOW));
  assert.equal(w.prev[6].start, localMidnight(NOW, -7));
  const y = slots("365", NOW);
  assert.equal(y.slots.length, 12);
  assert.equal(new Date(y.slots[11].start).getMonth(), 11);
  assert.equal(new Date(y.prev[11].start).getFullYear(), 2025);
});

test("Reihe, Rest und Vergleich", () => {
  const total = dayMap(days(20, () => 10));
  const meas = sumDayMaps([days(20, () => 4), days(20, () => 2)]);
  const sl = slots("7", NOW);
  const rows = series(total, meas, sl, localMidnight(NOW), 6);
  assert.equal(rows[6].value, 10);
  assert.equal(rows[0].measured, 6);
  assert.equal(rows[0].rest, 4);
  assert.equal(rows[0].prev, 10);
  const c = compare(rows);
  assert.equal(c.total, 70);
  assert.equal(c.change, 0);
  assert.equal(c.matched, 6);
});

test("Hochrechnung Monat und Jahr", () => {
  const m = dayMap(days(60, () => 10));
  const f = forecast(m, NOW, 5);
  // 18 volle Tage im Dezember à 10 + heute (max(5, 10×0,5)) + Rest (12,5 Tage × 10)
  assert.ok(Math.abs(f.month - (180 + 5 + 125)) < 0.5, "Monat " + f.month);
  assert.ok(Math.abs(f.year - 3650) < 1);
  assert.equal(f.yearMeasured, false);
});

test("Grundlast je Nacht", () => {
  const rows = [];
  for (let d = 3; d >= 1; d--)
    for (let h = 0; h < 24; h++) rows.push({ start: localMidnight(NOW, -d) + h * 3600000, change: h >= 1 && h < 5 ? 0.12 + h * 0.001 : 0.5 });
  const n = baseload(rows);
  assert.equal(n.length, 3);
  assert.ok(Math.abs(n[0].w - 123) < 1);
  assert.ok(Math.abs(baseNow(n, 7) - 123) < 1);
  assert.ok(Math.abs(wattsToYearKwh(100) - 876) < 1e-9);
});

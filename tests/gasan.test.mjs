import { test } from "node:test";
import assert from "node:assert/strict";
import { tempMap, slotWeather, heatIndex, rowIndex } from "../custom_components/notanotherdash/frontend/lib/gasan.js";
import { slots } from "../custom_components/notanotherdash/frontend/lib/elcalc.js";
import { localMidnight } from "../custom_components/notanotherdash/frontend/lib/util.js";

const NOW = new Date(2026, 11, 19, 12, 0).getTime();

test("Heizgradtage je Fenster und witterungsbereinigter Vergleich", () => {
  const rows = Array.from({ length: 20 }, (_, i) => ({ start: localMidnight(NOW, -i), mean: i < 7 ? 5 : 10 }));
  const t = tempMap(rows);
  const sl = slots("7", NOW);
  const w = slotWeather(t, sl.slots[0], 15);
  assert.equal(w.hdd, 10);
  assert.equal(slotWeather(t, sl.prev[0], 15).hdd, 5);
  // Doppelt so kalt, doppelt so viel Gas: bereinigt keine Änderung.
  const r = sl.slots.map((s, i) => ({ value: 20, prev: 10, n: 1, pn: 1, today: i === 6, w: slotWeather(t, s, 15), pw: slotWeather(t, sl.prev[i], 15) }));
  const p = heatIndex(r, 0);
  assert.ok(Math.abs(p.change) < 1e-9);
  assert.equal(p.cur, 2);
  // Mit 2 m³ Grundlast: (20−2)/10 = 1,8 gegen (10−2)/5 = 1,6 → +12,5 %.
  const q = heatIndex(r, 2);
  assert.ok(Math.abs(q.cur - 1.8) < 1e-9);
  assert.ok(Math.abs(q.change - 0.125) < 1e-9);
  assert.equal(rowIndex(20, 1, { hdd: 2 }, 2, 3), null);
  assert.ok(Math.abs(rowIndex(20, 1, { hdd: 10 }, 2, 3) - 1.8) < 1e-9);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { tempMap, slotWeather, perHdd } from "../custom_components/notanotherdash/frontend/lib/gasan.js";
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
  const r = sl.slots.map((s, i) => ({ value: 20, prev: 10, today: i === 6, w: slotWeather(t, s, 15), pw: slotWeather(t, sl.prev[i], 15) }));
  const p = perHdd(r);
  assert.ok(Math.abs(p.change) < 1e-9);
  assert.equal(p.cur, 2);
});

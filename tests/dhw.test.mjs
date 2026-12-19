import { test } from "node:test";
import assert from "node:assert/strict";
import { toPts, settle, loadWindows, lossModel, drawEvents, balance, litersAt40, slopePerHour } from "../custom_components/notanotherdash/frontend/lib/dhwcalc.js";

const MIN = 60000;
const T0 = Date.UTC(2026, 11, 20, 0, 0);
const VOL = 200;
const UA = 1.5; // W/K
const ROOM = 18;

// Synthetischer Tag: Abkühlen mit UA, Ladung 05:00–05:30 (+10 K), Zapfung 07:00 (−4 K in 10 min).
function day() {
  const tank = [];
  const load = [];
  let v = 50;
  for (let m = 0; m < 24 * 60; m += 5) {
    const t = T0 + m * MIN;
    const loadOn = m >= 300 && m < 330;
    if (loadOn) v += 10 / 6;
    else v -= ((UA * (v - ROOM)) / (VOL * 1.163)) * (5 / 60);
    if (m === 420 || m === 425) v -= 2;
    tank.push({ start: t, mean: v });
    load.push({ start: t, mean: loadOn ? 65 : 30 });
  }
  return { tank: toPts(tank), load: toPts(load) };
}

test("Ladefenster werden erkannt und bewertet", () => {
  const d = day();
  const w = loadWindows(d.tank, d.load, VOL);
  assert.equal(w.length, 1);
  assert.equal(w[0].start, T0 + 300 * MIN);
  assert.ok(Math.abs(w[0].rise - 10) < 0.3, "Anstieg " + w[0].rise);
  assert.ok(Math.abs(w[0].kwh - 10 * 0.2326) < 0.1);
});

test("Verlustwert wird aus ruhigen Abschnitten gelernt", () => {
  const d = day();
  const w = loadWindows(d.tank, d.load, VOL);
  const room = toPts([{ start: T0, mean: ROOM }]);
  const m = lossModel(d.tank, room, w, VOL);
  assert.ok(m, "Modell");
  assert.ok(Math.abs(m.ua - UA) < 0.1, "UA " + m.ua);
});

test("Zapfung erkannt, Bilanz schließt", () => {
  const d = day();
  const w = loadWindows(d.tank, d.load, VOL);
  const room = toPts([{ start: T0, mean: ROOM }]);
  const ev = drawEvents(d.tank, room, w, UA, VOL);
  assert.equal(ev.length, 1);
  assert.ok(Math.abs(ev[0].drop - 4) < 0.2, "Abfall " + ev[0].drop);
  const b = balance(d.tank, room, w, UA, VOL, T0, T0 + 86400000);
  assert.ok(Math.abs(b.draw - 4 * 0.2326) < 0.15, "Entnahme " + b.draw);
  assert.ok(b.loss > 0.8 && b.loss < 1.4, "Verlust " + b.loss);
});

test("Hilfsfunktionen", () => {
  assert.equal(settle(toPts([{ start: 0, mean: 20 }, { start: 30 * MIN, mean: 30 }, { start: 61 * MIN, mean: 40 }])).length, 1);
  assert.ok(Math.abs(litersAt40(1.163 * 30 / 1000 * 100) - 100) < 1e-6);
  assert.ok(Math.abs(slopePerHour([{ t: 0, v: 10 }, { t: 3600000, v: 9 }]) + 1) < 1e-9);
  assert.equal(lossModel([], [], [], VOL), null);
});

test("Zapfung kurz nach der Ladung wird erkannt", () => {
  const tank = [];
  const load = [];
  let v = 40;
  for (let m = 0; m < 6 * 60; m += 5) {
    const on = m >= 60 && m < 90;
    if (on) v += 1.5;
    if (m === 120) v -= 4;
    tank.push({ start: T0 + m * MIN, mean: v });
    load.push({ start: T0 + m * MIN, mean: on ? 60 : 30 });
  }
  const t = toPts(tank);
  const w = loadWindows(t, toPts(load), VOL);
  const ev = drawEvents(t, [], w, 1.5, VOL);
  assert.equal(ev.length, 1);
  assert.equal(ev[0].start, T0 + 115 * MIN);
});

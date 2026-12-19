import { test } from "node:test";
import assert from "node:assert/strict";
import {
  runsFromHistory,
  runPower,
  numRows,
  dailyFromHourMax,
  markDhw,
  allocateGas,
  condensing,
  histogram,
  pauses,
  energyFactor,
  hoursFactor,
  thirdsTop,
  median
} from "../custom_components/notanotherdash/frontend/lib/burnercalc.js";

const MIN = 60000;
const t0 = new Date(2026, 11, 1, 0, 0).getTime();
const at = (m) => t0 + m * MIN;
const lu = (m) => at(m) / 1000;

test("Läufe aus dem Verlauf, offener Lauf endet jetzt", () => {
  const rows = [
    { s: "on", lu: lu(-5) },
    { s: "off", lu: lu(10) },
    { s: "on", lu: lu(20) },
    { s: "off", lu: lu(33) },
    { s: "on", lu: lu(50) }
  ];
  const runs = runsFromHistory(rows, at(0), at(60));
  assert.deepEqual(
    runs.map((r) => [(r.start - t0) / MIN, (r.end - t0) / MIN, r.open]),
    [[0, 10, false], [20, 33, false], [50, 60, true]]
  );
  assert.deepEqual(pauses(runs.filter((r) => !r.open)), [10]);
});

test("Leistung je Lauf aus den Zählerschritten, ohne Nachlauf", () => {
  // 0,01 m³ alle 30 s = 1,2 m³/h; mit 10 kWh/m³ = 12 kW. Sensor bleibt 75 s länger an.
  const gas = [{ s: "100.00", lu: lu(-30) }];
  for (let i = 1; i <= 24; i++) gas.push({ s: (100 + i * 0.01).toFixed(2), lu: lu(i * 0.5) });
  const run = { start: at(0.5), end: at(12 + 1.25), open: false };
  const r = runPower(run, numRows(gas), 10);
  assert.ok(Math.abs(r.gas - 0.24) < 1e-9);
  assert.ok(Math.abs(r.kw - 12) < 1e-6);
  // Ohne Umrechnung keine Leistung, ohne Schritte kein Gas.
  assert.equal(runPower(run, numRows(gas), null).kw, null);
  assert.equal(runPower({ start: at(100), end: at(110) }, numRows(gas), 10).gas, null);
});

test("Tageswerte der Helfer ohne Übertrag aus dem Vortag", () => {
  const h = 3600000;
  const day = t0;
  const stats = [
    { start: day, max: 67 }, // erste Stunde: noch Endstand des Vortags
    { start: day + h, max: 3 },
    { start: day + 12 * h, max: 30 },
    { start: day + 23 * h, max: 55 }
  ];
  const d = dailyFromHourMax(stats);
  assert.equal(d[day].value, 55);
  assert.equal(d[day].hours, 3);
});

test("Warmwasser: Ladeleitung steigt um mindestens 10 K", () => {
  const stats = [];
  for (let m = 0; m < 120; m += 5) stats.push({ start: at(m), mean: m >= 60 && m < 85 ? 58 : 25 });
  const runs = [
    { start: at(20), end: at(33) },
    { start: at(62), end: at(84) }
  ];
  assert.deepEqual(markDhw(runs, stats).map((r) => r.dhw), [false, true]);
  assert.deepEqual(markDhw(runs, []).map((r) => r.dhw), [null, null]);
});

test("Gas aus 5-Minuten-Werten auf die Läufe verteilt", () => {
  const runs = [
    { start: at(0), end: at(5) },
    { start: at(7), end: at(10) }
  ];
  const stats = [{ start: at(0), change: 0.1 }, { start: at(5), change: 0.06 }];
  const a = allocateGas(runs, stats);
  assert.ok(Math.abs(a[0].gas5 - 0.1) < 1e-9);
  assert.ok(Math.abs(a[1].gas5 - 0.06) < 1e-9);
});

test("Brennwertnutzung nach Brennzeit gewichtet", () => {
  const runs = [{ start: at(0), end: at(10) }];
  const stats = [{ start: at(0), mean: 50 }, { start: at(5), mean: 60 }, { start: at(10), mean: 30 }];
  const c = condensing(runs, stats, 55);
  assert.equal(c.share, 0.5);
  assert.equal(c.mean, 55);
  assert.equal(condensing([], stats, 55), null);
});

test("Klassen, Umrechnungen und Achse", () => {
  assert.deepEqual(histogram([3, 12, 14, 16, 40], [10, 15, 30]).map((x) => [x.label, x.n]), [["< 10 min", 1], ["10–15 min", 2], ["15–30 min", 1], ["> 30 min", 1]]);
  assert.equal(energyFactor("10.4", "m³"), 10.4);
  assert.equal(energyFactor(null, "kWh"), 1);
  assert.equal(energyFactor("", "m³"), null);
  assert.equal(hoursFactor("min"), 1 / 60);
  assert.equal(thirdsTop(34.4), 36);
  assert.equal(thirdsTop(20.7), 24);
  assert.equal(median([3, 1, 2]), 2);
});

test("markDhw: Leitung kälter als Speicher zählt nicht als Warmwasser", async () => {
  const { markDhw } = await import("../custom_components/notanotherdash/frontend/lib/burnercalc.js");
  const t0 = Date.UTC(2026, 11, 19, 6, 0);
  const M = 60000;
  const runs = [{ start: t0 + 10 * M, end: t0 + 25 * M }];
  const line = [0, 5, 10, 15, 20, 25, 30].map((m, i) => ({ start: t0 + m * M, mean: i < 2 ? 30 : 44 }));
  assert.equal(markDhw(runs, line)[0].dhw, true);
  const tank = [{ start: t0, mean: 47 }];
  assert.equal(markDhw(runs, line, tank)[0].dhw, false);
  const cold = [{ start: t0, mean: 35 }];
  assert.equal(markDhw(runs, line, cold)[0].dhw, true);
});

import { test } from "node:test";
import assert from "node:assert/strict";
import { pairRows, summary, daily, heatingCurve, curveAt, burnerSplit, belowDew, tempAxis, spreadHint } from "../custom_components/notanotherdash/frontend/lib/circuitcalc.js";

const H = 3600000;
const T0 = new Date(2026, 11, 10).getTime();

test("Vor- und Rücklauf zusammenführen, nur gemeinsame Zeiten", () => {
  const p = pairRows(
    [{ start: T0, mean: 40 }, { start: T0 + H, mean: 42 }, { start: T0 + 2 * H, mean: null }],
    [{ start: new Date(T0).toISOString(), mean: 35 }, { start: T0 + 2 * H, mean: 30 }]
  );
  assert.deepEqual(p, [{ t: T0, flow: 40, ret: 35, spread: 5 }]);
});

test("Mittel nur über Betrieb (Spreizung ab 0,5 K)", () => {
  const s = summary([
    { t: 0, flow: 40, ret: 34, spread: 6 },
    { t: 1, flow: 30, ret: 29.9, spread: 0.1 },
    { t: 2, flow: 44, ret: 36, spread: 8 }
  ]);
  assert.equal(s.spread, 7);
  assert.equal(s.flow, 42);
  assert.equal(s.n, 2);
  assert.equal(Math.round(s.share * 100), 67);
  assert.equal(summary([{ t: 0, flow: 30, ret: 30, spread: 0 }]), null);
});

test("Tageswerte ab 2 Stunden Betrieb", () => {
  const rows = [0, 1, 2].map((i) => ({ t: T0 + i * H, flow: 40, ret: 35, spread: 5 })).concat([{ t: T0 + 25 * H, flow: 40, ret: 30, spread: 10 }]);
  const d = daily(rows);
  assert.equal(d.length, 1);
  assert.equal(d[0].start, T0);
  assert.equal(d[0].hours, 3);
});

test("Heizkurve: Gerade aus Vorlauf und Außentemperatur", () => {
  const pairs = [];
  const out = [];
  for (let i = 0; i < 20; i++) {
    const o = -5 + i;
    pairs.push({ t: T0 + i * H, flow: 40 - 0.8 * o, ret: 33 - 0.8 * o, spread: 7 });
    out.push({ start: T0 + i * H, mean: o });
  }
  const c = heatingCurve(pairs, out);
  assert.ok(Math.abs(c.at0 - 40) < 1e-9);
  assert.ok(Math.abs(c.slope - 0.8) < 1e-9);
  assert.ok(Math.abs(curveAt(c, -10) - 48) < 1e-9);
  assert.equal(c.n, 20);
  assert.equal(heatingCurve(pairs.slice(0, 5), out), null);
});

test("Brennerbezug: Intervalle zur Hälfte gebrannt zählen als an", () => {
  const S = 300000;
  const pairs = [0, 1, 2, 3].map((i) => ({ t: i * S, flow: i < 2 ? 50 : 40, ret: 38, spread: i < 2 ? 12 : 2 }));
  const r = burnerSplit(pairs, [{ start: 0, end: 2 * S - 60000 }], S);
  assert.equal(r.on.flow, 50);
  assert.equal(r.off.flow, 40);
  assert.equal(burnerSplit(pairs, [], S), null);
});

test("Rücklauf unter Taupunkt, Achse, Hinweise", () => {
  assert.equal(belowDew([{ ret: 50, spread: 5 }, { ret: 58, spread: 5 }, { ret: 40, spread: 0 }], 55), 0.5);
  assert.deepEqual(tempAxis(31.2, 52.7), { lo: 30, hi: 55, step: 5, n: 5 });
  assert.deepEqual(tempAxis(-8, 30), { lo: -10, hi: 30, step: 10, n: 4 });
  assert.deepEqual(tempAxis(0, 3), { lo: 0, hi: 10, step: 5, n: 2 });
  assert.ok(spreadHint(2).indexOf("kleine") > 0);
  assert.equal(spreadHint(7), "");
});

import { heatWeight, circuitLabel } from "../custom_components/notanotherdash/frontend/lib/circuitcalc.js";

test("Wärmegewicht: Spreizung über Stunden mit Betrieb, ab Startzeit", () => {
  const p = [
    { t: 0, spread: 5 },
    { t: 3600000, spread: 0.2 },
    { t: 7200000, spread: 3 },
    { t: 10800000, spread: -1 }
  ];
  assert.equal(heatWeight(p, 0), 8);
  assert.equal(heatWeight(p, 3600000), 3);
  assert.equal(heatWeight([], 0), 0);
  assert.equal(circuitLabel("floor", "A"), "Fußbodenheizung");
  assert.equal(circuitLabel("radiator", "B"), "Heizkörper");
  assert.equal(circuitLabel("", "Heizkreis A"), "Heizkreis A");
});

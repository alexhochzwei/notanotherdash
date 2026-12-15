// Rechenlogik für den Tab „Heizkreise“ in der Gas-Analyse, ohne DOM (testbar in Node).
// Grundlage: Vor- und Rücklauffühler je Heizkreis (Statistik des Recorders, 5 Minuten bzw. Stunde),
// optional die Außentemperatur (Stundenstatistik) und die Brennerläufe.

import { localMidnight, statStart } from "./util.js";

/** Ab dieser Spreizung (K) gilt ein Intervall als „Kreis in Betrieb“; darunter steht die Pumpe meist. */
export const ACTIVE_K = 0.5;

function ok(v) {
  return v != null && isFinite(v);
}

/** Vor- und Rücklauf nach Zeit zusammenführen: [{t, flow, ret, spread}], aufsteigend. */
export function pairRows(flowStats, retStats) {
  const ret = {};
  (retStats || []).forEach((r) => {
    if (ok(r.mean)) ret[statStart(r)] = r.mean;
  });
  return (flowStats || [])
    .filter((r) => ok(r.mean) && ok(ret[statStart(r)]))
    .map((r) => {
      const t = statStart(r);
      return { t: t, flow: r.mean, ret: ret[t], spread: r.mean - ret[t] };
    })
    .sort((a, b) => a.t - b.t);
}

export function active(p) {
  return p.spread >= ACTIVE_K;
}

/** Mittelwerte über die Intervalle mit Betrieb: {flow, ret, spread, n, share} oder null. */
export function summary(pairs) {
  const all = pairs || [];
  const on = all.filter(active);
  if (!on.length) return null;
  const m = (k) => on.reduce((a, p) => a + p[k], 0) / on.length;
  return { flow: m("flow"), ret: m("ret"), spread: m("spread"), n: on.length, share: on.length / all.length };
}

/** Tageswerte (Betrieb) aus Stundenzeilen: [{start, flow, ret, spread, hours}] für Tage mit mindestens 2 h Betrieb. */
export function daily(pairs) {
  const by = {};
  (pairs || []).filter(active).forEach((p) => {
    const d = localMidnight(p.t);
    (by[d] = by[d] || []).push(p);
  });
  return Object.keys(by)
    .map(Number)
    .sort((a, b) => a - b)
    .filter((d) => by[d].length >= 2)
    .map((d) => Object.assign({ start: d, hours: by[d].length }, summary(by[d])));
}

/**
 * Tatsächliche Heizkurve: Stundenmittel Vorlauf (Betrieb) gegen Außentemperatur, Ausgleichsgerade.
 * Ergebnis: {at0, slope, r2, n, pts:[{out, flow}], min, max} oder null (unter 12 Stunden oder zu wenig Spanne).
 * slope ist die Zunahme des Vorlaufs je Kelvin kälter (positiv bei einer normalen Heizkurve).
 */
export function heatingCurve(pairs, outStats) {
  const out = {};
  (outStats || []).forEach((r) => {
    if (ok(r.mean)) out[statStart(r)] = r.mean;
  });
  const pts = (pairs || []).filter((p) => active(p) && ok(out[p.t])).map((p) => ({ out: out[p.t], flow: p.flow }));
  if (pts.length < 12) return null;
  const n = pts.length;
  const mx = pts.reduce((a, p) => a + p.out, 0) / n;
  const my = pts.reduce((a, p) => a + p.flow, 0) / n;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  pts.forEach((p) => {
    sxy += (p.out - mx) * (p.flow - my);
    sxx += (p.out - mx) * (p.out - mx);
    syy += (p.flow - my) * (p.flow - my);
  });
  const min = Math.min.apply(null, pts.map((p) => p.out));
  const max = Math.max.apply(null, pts.map((p) => p.out));
  if (sxx < 1e-9 || max - min < 3) return null;
  const b = sxy / sxx;
  return { at0: my - b * mx, slope: -b, r2: syy > 0 ? (sxy * sxy) / (sxx * syy) : 0, n: n, pts: pts, min: min, max: max };
}

/** Vorlauf der Heizkurve bei einer Außentemperatur. */
export function curveAt(curve, t) {
  return curve ? curve.at0 - curve.slope * t : null;
}

/**
 * Bezug zum Brenner (5-Minuten-Zeilen): Mittel während der Läufe (Intervall mindestens zur Hälfte
 * gebrannt) und in den Pausen, nur Intervalle mit Betrieb. {on:{flow,ret,spread,n}, off:{…}} oder null.
 */
export function burnerSplit(pairs, runs, stepMs) {
  const step = stepMs || 300000;
  if (!runs || !runs.length) return null;
  const on = [];
  const off = [];
  (pairs || []).filter(active).forEach((p) => {
    const burn = runs.reduce((a, r) => a + Math.max(0, Math.min(r.end, p.t + step) - Math.max(r.start, p.t)), 0);
    (burn >= step / 2 ? on : off).push(p);
  });
  const a = summary(on);
  const b = summary(off);
  if (!a || !b) return null;
  return { on: a, off: b };
}

/** Anteil der Betriebszeit mit Rücklauf unter dem Taupunkt. */
export function belowDew(pairs, dew) {
  const on = (pairs || []).filter(active);
  if (!on.length) return null;
  return on.filter((p) => p.ret < dew).length / on.length;
}

/** Temperaturachse in geraden Schritten (5 K, ab 30 K Spanne 10 K): {lo, hi, step, n}. */
export function tempAxis(min, max) {
  if (!ok(min) || !ok(max)) return { lo: 0, hi: 50, step: 10, n: 5 };
  const step = max - min > 30 ? 10 : 5;
  let lo = Math.floor(min / step) * step;
  let hi = Math.ceil(max / step) * step;
  if (hi - lo < 2 * step) hi = lo + 2 * step;
  return { lo: lo, hi: hi, step: step, n: Math.round((hi - lo) / step) };
}

/** Kurzer Hinweis zur Spreizung im Betrieb (K), oder "". */
export function spreadHint(spread) {
  if (!ok(spread)) return "";
  if (spread < 3)
    return "Sehr kleine Spreizung: viel Wasser für wenig Wärme. Eine kleinere Pumpenstufe oder ein hydraulischer Abgleich senkt den Rücklauf und hilft der Brennwertnutzung.";
  if (spread > 15) return "Große Spreizung: wenig Durchfluss. Prüfen, ob alle Räume des Kreises warm genug werden.";
  return "";
}

/**
 * Wärmegewicht eines Heizkreises ab fromMs: Summe der Spreizung (K) über die Stunden mit Betrieb, in K·h.
 * Ohne Durchflussmessung ein Maß für die abgegebene Wärme, wenn beide Kreise ähnlich viel Wasser umwälzen.
 */
export function heatWeight(pairs, fromMs) {
  return (pairs || []).filter((p) => p.t >= fromMs && p.spread >= ACTIVE_K).reduce((a, p) => a + p.spread, 0);
}

/** Bezeichnung eines Heizkreises nach seiner Art aus den Einstellungen. */
export function circuitLabel(kind, fallback) {
  return kind === "floor" ? "Fußbodenheizung" : kind === "radiator" ? "Heizkörper" : fallback;
}

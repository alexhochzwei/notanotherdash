// Rechenlogik für die Brenner-Analyse, ohne DOM (testbar in Node).
// Grundlage: ein binary_sensor „Brenner an“ (Rohdaten des Recorders), optional Tageshelfer für Starts
// und Laufzeit (Langzeitstatistik), der Gaszähler und optionale Temperaturfühler (5-Minuten-Statistik).

import { localMidnight, statStart as startMs } from "./util.js";
import { LOAD_K } from "./energycalc.js";

export { localMidnight };

const MIN = 60000;
const HOUR = 3600000;

/** Taupunkt des Abgases bei Erdgas: darunter kondensiert der Kessel (Standard, wenn nichts eingestellt ist). */
export const CONDENSING_DEFAULT = 55;
/** Warmwasser: die Speicherladeleitung wird während des Laufs um mindestens so viel wärmer. */
export const DHW_RISE_K = 10;

/** Zeitpunkt einer Zeile aus history/history_during_period (minimal_response: lu in Sekunden). */
export function rowTime(row) {
  if (row.lu != null) return row.lu * 1000;
  if (row.last_updated) return Date.parse(row.last_updated);
  if (row.last_changed) return Date.parse(row.last_changed);
  return null;
}

function rowState(row) {
  return row.s != null ? row.s : row.state;
}

/**
 * Brennerläufe aus dem Verlauf des binary_sensor: [{start, end, open}].
 * Zeilen vor `from` zählen ab `from`; ein laufender Brenner endet bei `now` (open = true).
 */
export function runsFromHistory(rows, from, now) {
  const runs = [];
  let cur = null;
  (rows || [])
    .map((r) => ({ t: rowTime(r), on: rowState(r) === "on" }))
    .filter((r) => r.t != null)
    .sort((a, b) => a.t - b.t)
    .forEach((r) => {
      const t = Math.max(r.t, from);
      if (r.on && cur == null) cur = t;
      else if (!r.on && cur != null) {
        if (t > cur) runs.push({ start: cur, end: t, open: false });
        cur = null;
      }
    });
  if (cur != null && now > cur) runs.push({ start: cur, end: now, open: true });
  return runs;
}

/** Numerische Zeilen eines Sensors aus dem Verlauf: [{t, v}], aufsteigend. */
export function numRows(rows) {
  return (rows || [])
    .map((r) => ({ t: rowTime(r), v: parseFloat(rowState(r)) }))
    .filter((r) => r.t != null && isFinite(r.v))
    .sort((a, b) => a.t - b.t);
}

/**
 * Gas und Leistung je Lauf aus den Rohwerten des Zählers.
 * Leistung = Verbrauch zwischen erstem und letztem Zählerschritt im Lauf geteilt durch deren Abstand;
 * so verfälscht die Nachlaufzeit des „Brenner an“-Sensors den Wert nicht. Braucht mindestens 3 Schritte.
 * factor: kWh je Zählereinheit. Ergebnis: Lauf mit gas (Einheit des Zählers) und kw (oder null).
 */
export function runPower(run, gas, factor) {
  let before = null;
  const inside = [];
  for (let i = 0; i < gas.length; i++) {
    const p = gas[i];
    if (p.t < run.start - 2000) before = p;
    else if (p.t <= run.end) inside.push(p);
    else break;
  }
  const out = Object.assign({}, run, { gas: null, kw: null });
  if (!inside.length) return out;
  const last = inside[inside.length - 1];
  const base = before ? before.v : inside[0].v;
  out.gas = Math.max(0, last.v - base);
  // Schritte = Wertänderungen; gleiche Werte hintereinander (Neusenden) zählen nicht.
  const steps = inside.filter((p, i) => (i === 0 ? !before || p.v !== before.v : p.v !== inside[i - 1].v));
  if (steps.length >= 3 && factor > 0) {
    const a = steps[0];
    const b = steps[steps.length - 1];
    const h = (b.t - a.t) / HOUR;
    if (h > 0 && b.v > a.v) out.kw = ((b.v - a.v) * factor) / h;
  }
  return out;
}

/**
 * Tageswerte aus Stundenstatistik (max) eines Helfers, der um Mitternacht auf 0 springt.
 * Die erste Stunde des Tages enthält noch den Endstand des Vortags und wird daher übergangen.
 * Ergebnis: { [Mitternacht ms]: { value, hours } }
 */
export function dailyFromHourMax(stats) {
  const out = {};
  (stats || []).forEach((r) => {
    if (r.max == null || !isFinite(r.max)) return;
    const s = startMs(r);
    const day = localMidnight(s);
    if (s - day < HOUR) return;
    const d = out[day] || (out[day] = { value: 0, hours: 0 });
    d.value = Math.max(d.value, r.max);
    d.hours++;
  });
  return out;
}

/** Laufzeit-Einheit des Helfers in Stunden umrechnen. */
export function hoursFactor(unit) {
  if (unit === "min") return 1 / 60;
  if (unit === "s") return 1 / 3600;
  if (unit === "d") return 24;
  return 1;
}

/** kWh je Zählereinheit: eingestellt, sonst aus der Einheit (kWh, Wh, MWh). */
export function energyFactor(setting, unit) {
  const f = parseFloat(setting);
  if (f > 0) return f;
  if (unit === "kWh") return 1;
  if (unit === "Wh") return 0.001;
  if (unit === "MWh") return 1000;
  return null;
}

/** Zeitanteil eines Laufs innerhalb [a, b). */
function overlap(run, a, b) {
  return Math.max(0, Math.min(run.end, b) - Math.max(run.start, a));
}

/**
 * Warmwasser erkennen: die Speicherladeleitung (5-Minuten-Mittel) steigt während des Laufs
 * (bis 5 min danach) um mindestens DHW_RISE_K gegenüber dem Wert vor dem Lauf.
 * Mit Speichertemperatur muss die Leitung außerdem um LOAD_K wärmer sein als der Speicher:
 * eine kältere Leitung kann nicht laden, sie würde den Speicher entladen.
 */
export function markDhw(runs, tempStats, tankStats) {
  const tank = (tankStats || []).filter((r) => r.mean != null && isFinite(r.mean)).map((r) => ({ s: startMs(r), v: r.mean })).sort((a, b) => a.s - b.s);
  const rows = (tempStats || []).filter((r) => r.mean != null && isFinite(r.mean)).map((r) => ({ s: startMs(r), v: r.mean })).sort((a, b) => a.s - b.s);
  if (!rows.length) return runs.map((r) => Object.assign({}, r, { dhw: null }));
  const step = 5 * MIN;
  return runs.map((run) => {
    let base = null;
    let peak = null;
    let peakAt = null;
    rows.forEach((p) => {
      if (p.s + step <= run.start) base = p.v;
      else if (p.s < run.end + step && (peak == null || p.v > peak)) {
        peak = p.v;
        peakAt = p.s;
      }
    });
    let dhw = base != null && peak != null ? peak - base >= DHW_RISE_K : null;
    if (dhw && tank.length) {
      let tv = null;
      tank.forEach((p) => {
        if (p.s <= peakAt) tv = p.v;
      });
      if (tv != null && peak < tv + LOAD_K) dhw = false;
    }
    return Object.assign({}, run, { dhw: dhw });
  });
}

/**
 * Gas je Lauf aus 5-Minuten-Statistik (change): der Verbrauch eines Intervalls wird auf die Läufe
 * verteilt, die darin brennen (nach Laufzeit im Intervall).
 */
export function allocateGas(runs, gasStats) {
  const out = runs.map((r) => Object.assign({}, r, { gas5: 0 }));
  const step = 5 * MIN;
  (gasStats || []).forEach((g) => {
    if (g.change == null || !(g.change > 0)) return;
    const a = startMs(g);
    const b = a + step;
    const parts = out.map((r) => overlap(r, a, b));
    const sum = parts.reduce((x, y) => x + y, 0);
    if (sum <= 0) return;
    parts.forEach((p, i) => {
      if (p > 0) out[i].gas5 += (g.change * p) / sum;
    });
  });
  return out;
}

/**
 * Kesselrücklauf während der Läufe (5-Minuten-Mittel): Anteil der Brennzeit unter dem Taupunkt
 * und mittlere Rücklauftemperatur, gewichtet nach Brennzeit.
 */
export function condensing(runs, tempStats, dewPoint) {
  const step = 5 * MIN;
  let total = 0;
  let below = 0;
  let sum = 0;
  (tempStats || []).forEach((p) => {
    if (p.mean == null || !isFinite(p.mean)) return;
    const a = startMs(p);
    const on = runs.reduce((x, r) => x + overlap(r, a, a + step), 0);
    if (on <= 0) return;
    total += on;
    sum += on * p.mean;
    if (p.mean < dewPoint) below += on;
  });
  if (total <= 0) return null;
  return { share: below / total, mean: sum / total };
}

/** Häufigkeiten von Lauf- oder Pausenlängen (Minuten) in Klassen [{label, n}]. */
export function histogram(minutes, edges) {
  const out = [];
  for (let i = 0; i <= edges.length; i++) {
    const lo = i ? edges[i - 1] : null;
    const hi = i < edges.length ? edges[i] : null;
    const label = lo == null ? "< " + hi + " min" : hi == null ? "> " + lo + " min" : lo + "–" + hi + " min";
    out.push({ label: label, n: 0 });
  }
  minutes.forEach((m) => {
    let i = 0;
    while (i < edges.length && m >= edges[i]) i++;
    out[i].n++;
  });
  return out;
}

/** Pausen zwischen abgeschlossenen Läufen (Minuten). */
export function pauses(runs) {
  const out = [];
  for (let i = 1; i < runs.length; i++) out.push((runs[i].start - runs[i - 1].end) / MIN);
  return out;
}

export function median(list) {
  const v = list.filter((x) => x != null && isFinite(x)).sort((a, b) => a - b);
  if (!v.length) return null;
  const m = Math.floor(v.length / 2);
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

export function mean(list) {
  const v = list.filter((x) => x != null && isFinite(x));
  return v.length ? v.reduce((a, b) => a + b, 0) / v.length : null;
}

/** Oberes Achsenende in Dritteln (z. B. 34,4 → 36). */
export function thirdsTop(v) {
  if (!(v > 0)) return 3;
  const p = Math.pow(10, Math.floor(Math.log10(v / 3)));
  const steps = [1, 1.2, 1.5, 2, 2.5, 3, 4, 5, 6, 8, 10];
  for (let i = 0; i < steps.length; i++) if (steps[i] * p * 3 >= v) return steps[i] * p * 3;
  return 30 * p;
}

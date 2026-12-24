// Rechenlogik fürs Energie-Panel, ohne DOM (testbar in Node).
// Gas-Prognose über Heizgradtage: Verbrauch pro Tag = Grundlast + k × max(0, Basis − Tagesmittel außen).

import { localMidnight, statStart as startMs } from "./util.js";

export const HDD_BASE = 15;

export function hdd(mean, base) {
  return Math.max(0, (base == null ? HDD_BASE : base) - mean);
}

function dayKey(ms) {
  const d = new Date(ms);
  return d.getFullYear() + "-" + (d.getMonth() + 1) + "-" + d.getDate();
}

/**
 * Tageszeilen aus Recorder-Statistiken (period "day").
 * gas: [{start, change}], temp: [{start, mean}] → [{start, key, gas, temp, hdd}]
 */
export function dailyRows(gasStats, tempStats, base) {
  const temps = {};
  (tempStats || []).forEach((r) => {
    if (r.mean != null && isFinite(r.mean)) temps[dayKey(startMs(r))] = r.mean;
  });
  return (gasStats || [])
    .filter((r) => r.change != null && isFinite(r.change))
    .map((r) => {
      const s = startMs(r);
      const key = dayKey(s);
      const t = key in temps ? temps[key] : null;
      return { start: s, key: key, gas: Math.max(0, r.change), temp: t, hdd: t == null ? null : hdd(t, base) };
    })
    .sort((a, b) => a.start - b.start);
}

/**
 * Lineare Regression gas ~ a + b·hdd (gewichtete kleinste Quadrate, Gewicht r.w, Standard 1).
 * Braucht mindestens 5 Tage mit Streuung.
 */
export function regression(rows) {
  const pts = rows.filter((r) => r.hdd != null && r.gas != null);
  if (pts.length < 5) return null;
  const n = pts.length;
  const wt = (r) => (r.w == null ? 1 : r.w);
  const W = pts.reduce((a, r) => a + wt(r), 0);
  if (!(W > 0)) return null;
  const mx = pts.reduce((a, r) => a + wt(r) * r.hdd, 0) / W;
  const my = pts.reduce((a, r) => a + wt(r) * r.gas, 0) / W;
  let sxy = 0;
  let sxx = 0;
  let syy = 0;
  pts.forEach((r) => {
    const w = wt(r);
    sxy += w * (r.hdd - mx) * (r.gas - my);
    sxx += w * (r.hdd - mx) * (r.hdd - mx);
    syy += w * (r.gas - my) * (r.gas - my);
  });
  if (sxx < 1e-9) return null;
  const slope = sxy / sxx;
  const base = my - slope * mx;
  const r2 = syy > 0 ? (sxy * sxy) / (sxx * syy) : 0;
  return { base: base, slope: slope, r2: r2, n: n };
}

/**
 * Robuste Regression: Tage ohne Verbrauch fliegen raus, dann einmal fitten,
 * Ausreißer (Residuum > 2,5 σ) entfernen und neu fitten.
 */
export function robustRegression(rows) {
  const pts = rows.filter((r) => r.hdd != null && r.gas != null && r.gas > 0);
  const first = regression(pts);
  if (!first) return null;
  const res = pts.map((r) => r.gas - (first.base + first.slope * r.hdd));
  const wt = (r) => (r.w == null ? 1 : r.w);
  const W = pts.reduce((a, r) => a + wt(r), 0);
  const sd = Math.sqrt(pts.reduce((a, r, i) => a + wt(r) * res[i] * res[i], 0) / W);
  if (!(sd > 0)) return Object.assign(first, { excluded: rows.length - pts.length });
  const kept = pts.filter((r, i) => Math.abs(res[i]) <= 2.5 * sd);
  const second = regression(kept) || first;
  return Object.assign(second, { excluded: rows.length - (second === first ? pts.length : kept.length) });
}

/**
 * Modell anpassen. Mit fester Heizgrenze wie gehabt; ohne (auto) wird die Heizgrenze
 * zwischen 12 und 18 °C in 0,5er-Schritten so gewählt, dass R² am größten ist.
 * Ergebnis: { model (mit baseT), rows } – rows mit hdd zur gewählten Heizgrenze.
 */
export function fitModel(gasStats, tempStats, base, before, halfLifeDays, since) {
  // Gewichtung: Tage verlieren mit dem Alter an Gewicht (Halbwertszeit), damit das Modell
  // Änderungen an Heizung/Regelung folgt. Ohne Halbwertszeit zählen alle Tage gleich.
  const ref = before != null ? before : Date.now();
  const weigh = (rows) => {
    if (!halfLifeDays) return rows;
    rows.forEach((r) => {
      r.w = Math.pow(0.5, Math.max(0, (ref - r.start) / 86400000) / halfLifeDays);
    });
    return rows;
  };
  const cands = base ? [base] : [];
  if (!base) for (let b = 12; b <= 18.001; b += 0.5) cands.push(Math.round(b * 10) / 10);
  // Heizgrenze nach R² der einfachen Regression wählen (Ausreißerfilter würde den Vergleich verzerren),
  // das Modell selbst dann robust anpassen.
  let best = null;
  cands.forEach((b) => {
    const rows = weigh(dailyRows(gasStats, tempStats, b));
    const past = rows.filter((r) => (before == null || r.start < before) && (since == null || r.start >= since));
    const m = regression(past.filter((r) => r.gas > 0));
    if (m && (!best || m.r2 > best.r2 + 1e-9)) best = { r2: m.r2, b: b, rows: rows, past: past };
  });
  if (best) {
    const m = robustRegression(best.past);
    if (m) best = { model: Object.assign(m, { baseT: best.b }), rows: best.rows };
    else best = null;
  }
  if (best) return best;
  const fallback = base || HDD_BASE;
  return { model: null, rows: weigh(dailyRows(gasStats, tempStats, fallback)), baseT: fallback };
}

/** Tagesmittel zweier Temperatur-Statistiken zusammenführen: `primary` wo vorhanden, sonst `fallback`. */
export function mergeTemps(primary, fallback) {
  const out = {};
  (fallback || []).forEach((r) => {
    if (r.mean != null && isFinite(r.mean)) out[dayKey(startMs(r))] = r;
  });
  (primary || []).forEach((r) => {
    if (r.mean != null && isFinite(r.mean)) out[dayKey(startMs(r))] = r;
  });
  return Object.keys(out)
    .map((k) => out[k])
    .sort((a, b) => startMs(a) - startMs(b));
}

/**
 * Tagesprognose aus Modell und bisherigem Verlauf mischen.
 * done: Anteil des typischen Tagesverbrauchs, der bis jetzt üblicherweise schon angefallen ist (0…1).
 * Hochrechnung = bisher / done; Gewicht der Hochrechnung wächst mit done.
 */
export function blendToday(modelExp, actual, done) {
  if (actual == null || !isFinite(actual)) return modelExp;
  const p = Math.max(0, Math.min(1, done || 0));
  if (modelExp == null) return p > 0.15 ? actual / p : null;
  if (p < 0.05) return Math.max(modelExp, actual);
  const runRate = actual / p;
  return Math.max(actual, (1 - p) * modelExp + p * runRate);
}

export function expected(model, hddValue) {
  if (!model || hddValue == null) return null;
  return Math.max(0, model.base + model.slope * hddValue);
}

/** Prognose aus Tagesvorhersagen (temperature/templow): Summe der erwarteten Tage. */
export function forecastSum(model, forecast, days, base) {
  if (!model || !Array.isArray(forecast)) return null;
  const list = forecast.slice(0, days || 7).filter((f) => f && f.temperature != null);
  if (!list.length) return null;
  let sum = 0;
  list.forEach((f) => {
    const mean = f.templow != null ? (f.temperature + f.templow) / 2 : f.temperature;
    sum += expected(model, hdd(mean, base));
  });
  return { sum: sum, days: list.length, mean: list.reduce((a, f) => a + (f.templow != null ? (f.temperature + f.templow) / 2 : f.temperature), 0) / list.length };
}

/** Monatssumme (ab dem 1.) und erwartete Monatssumme für die Tage mit Temperatur. */
export function monthTotals(rows, model, now, since) {
  const d = new Date(now);
  // Abweichung nur über Tage, für die das Modell gilt (ab Stichtag).
  const first = Math.max(new Date(d.getFullYear(), d.getMonth(), 1).getTime(), since || 0);
  const monthStart = new Date(d.getFullYear(), d.getMonth(), 1).getTime();
  const todayStart = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const actual = rows.filter((r) => r.start >= monthStart).reduce((a, r) => a + r.gas, 0);
  const inMonth = rows.filter((r) => r.start >= first);
  // Abweichung nur über volle Tage (heute ist noch nicht vorbei), frühestens ab 3 Tagen.
  const withT = inMonth.filter((r) => r.hdd != null && r.start < todayStart);
  const exp = model && withT.length ? withT.reduce((a, r) => a + expected(model, r.hdd), 0) : null;
  const actT = withT.reduce((a, r) => a + r.gas, 0);
  return { actual: actual, expected: exp, deviation: exp && withT.length >= 3 ? actT / exp - 1 : null, days: inMonth.length };
}

/** Summe der Stundenwerte (period "hour", change). */
export function sumChange(stats) {
  return (stats || []).reduce((a, r) => a + (r.change != null && isFinite(r.change) ? Math.max(0, r.change) : 0), 0);
}

/**
 * Verbrauch heute und gestern bis zur gleichen Uhrzeit, aus 5-Minuten-Werten (period "5minute", change).
 * Verglichen wird bis zum letzten vorhandenen Wert von heute. yesterday ist null, wenn der Anfang von
 * gestern fehlt (z. B. kurze Aufbewahrung im Recorder); today ist null, solange es heute keinen Wert gibt.
 */
export function dayCompare(rows, now) {
  const STEP = 5 * 60000;
  const t0 = localMidnight(now);
  const y0 = localMidnight(now, -1);
  const list = (rows || []).filter((r) => r.change != null && isFinite(r.change));
  const today = list.filter((r) => startMs(r) >= t0);
  if (!today.length) return { today: null, yesterday: null, until: null };
  const until = Math.max.apply(null, today.map(startMs)) + STEP;
  // Gleiche Uhrzeit gestern, auch an Tagen mit Zeitumstellung.
  const c = new Date(until);
  const cut = until >= localMidnight(now, 1) ? t0 : new Date(new Date(y0).setHours(c.getHours(), c.getMinutes(), 0, 0)).getTime();
  const yRows = list.filter((r) => startMs(r) >= y0 && startMs(r) < t0);
  const complete = yRows.length && Math.min.apply(null, yRows.map(startMs)) - y0 < 3600000;
  return { today: sumChange(today), yesterday: complete ? sumChange(yRows.filter((r) => startMs(r) < cut)) : null, until: until };
}

/**
 * Verbrauch seit dem letzten Statistik-Eintrag aus dem Live-Zählerstand (kWh). Die Langzeitstatistik
 * enthält nur abgeschlossene Stunden; ohne diesen Rest stünde „heute“ bis zu einer Stunde zurück
 * und kurz nach Mitternacht auf 0. rows: Statistik-Zeilen mit state (kWh), live: Zustand, unit: dessen Einheit.
 */
export function liveTail(rows, live, unit) {
  const f = unit === "Wh" ? 0.001 : unit === "MWh" ? 1000 : unit === "kWh" ? 1 : null;
  const v = parseFloat(live);
  if (f == null || !isFinite(v) || !rows || !rows.length) return 0;
  const t = (r) => (typeof r.start === "number" ? r.start : Date.parse(r.start));
  const last = rows.reduce((a, r) => (r.state != null && isFinite(r.state) && (!a || t(r) > t(a)) ? r : a), null);
  if (!last) return 0;
  const now = v * f;
  const d = now - last.state;
  if (d >= 0) return d;
  // Zähler zurückgesetzt (Gerät neu): alles seit dem Zurücksetzen zählt; kleine Rückläufer sind Rundung.
  return now < last.state * 0.5 ? now : 0;
}

export function niceMax(v) {
  if (!(v > 0)) return 1;
  const p = Math.pow(10, Math.floor(Math.log10(v)));
  const steps = [1, 2, 2.5, 5, 10];
  for (let i = 0; i < steps.length; i++) if (steps[i] * p >= v) return steps[i] * p;
  return 10 * p;
}

/**
 * Achse für den Gasverbrauch pro Tag: Obergrenze = höchster Wert, aufgerundet auf gerade Schritte
 * (bis 4 → 1er, bis 10 → 2er, bis 40 → 5er, darüber 10er). Ergebnis: {max, step, n}.
 */
export function gasAxis(top) {
  const v = top > 0 && isFinite(top) ? top : 1;
  const step = v <= 4 ? 1 : v <= 10 ? 2 : v <= 40 ? 5 : 10;
  const n = Math.max(2, Math.ceil(v / step - 1e-9));
  return { max: n * step, step: step, n: n };
}

/** Säulen mit oben abgerundeten Ecken als ein Pfad. */
export function barPath(x, y, w, baseY) {
  const h = baseY - y;
  if (h <= 0.5) return "";
  const r = Math.min(4, h / 2, w / 2);
  return (
    "M" + x.toFixed(1) + " " + baseY + " V" + (y + r).toFixed(1) +
    " Q" + x.toFixed(1) + " " + y.toFixed(1) + " " + (x + r).toFixed(1) + " " + y.toFixed(1) +
    " H" + (x + w - r).toFixed(1) +
    " Q" + (x + w).toFixed(1) + " " + y.toFixed(1) + " " + (x + w).toFixed(1) + " " + (y + r).toFixed(1) +
    " V" + baseY + " Z "
  );
}

// ---------- Stundenwerte und Tagesprognose ----------

const HOUR = 3600000;

/** Stundenwerte (change) nach Startzeit. */
export function hourMap(stats) {
  const m = {};
  (stats || []).forEach((r) => {
    if (r.change != null && isFinite(r.change)) m[startMs(r)] = Math.max(0, r.change);
  });
  return m;
}

/** Mittlerer Verbrauch je Uhrzeit (0–23) aus Stundenwerten vor `before`. */
export function hourProfile(stats, before) {
  const sum = new Array(24).fill(0);
  const cnt = new Array(24).fill(0);
  (stats || []).forEach((r) => {
    const s = startMs(r);
    if (s >= before || r.change == null || !isFinite(r.change)) return;
    const h = new Date(s).getHours();
    sum[h] += Math.max(0, r.change);
    cnt[h]++;
  });
  return sum.map((v, h) => (cnt[h] ? v / cnt[h] : 0));
}

/**
 * Prognose für die restlichen Stunden des Tages.
 * Verteilt `restTotal` (falls angegeben) nach dem Tagesprofil, sonst gilt das Profil selbst.
 * Ergebnis: { [startMs]: Wert } für alle Stunden ab der aktuellen bis Mitternacht.
 */
export function restOfDay(profile, now, restTotal) {
  const out = {};
  const hourStart = Math.floor(now / HOUR) * HOUR;
  const end = localMidnight(now, 1);
  const hours = [];
  for (let t = hourStart; t < end; t += HOUR) hours.push(t);
  const weights = hours.map((t) => profile[new Date(t).getHours()] || 0);
  const wsum = weights.reduce((a, b) => a + b, 0);
  hours.forEach((t, i) => {
    let v = weights[i];
    if (restTotal != null) v = wsum > 0 ? (restTotal * weights[i]) / wsum : restTotal / hours.length;
    out[t] = Math.max(0, v);
  });
  return out;
}

/** Aufteilung mit Rest: parts [{name, value}] gegen Gesamtwert, sortiert, kleine Posten zu „Sonstige“. */
export function breakdown(total, parts, restName, maxItems) {
  const clean = parts.filter((p) => p.value != null && isFinite(p.value) && p.value > 0).sort((a, b) => b.value - a.value);
  const sum = clean.reduce((a, p) => a + p.value, 0);
  let items = clean.slice();
  const limit = maxItems || 6;
  if (items.length > limit) {
    const extra = items.slice(limit - 1).reduce((a, p) => a + p.value, 0);
    items = items.slice(0, limit - 1).concat([{ name: "Weitere Geräte", value: extra }]);
  }
  const rest = total != null && isFinite(total) ? Math.max(0, total - sum) : null;
  if (rest != null && rest > Math.max(sum, total) * 0.005) items.push({ name: restName, value: rest, rest: true });
  const all = rest != null ? Math.max(total, sum) : sum;
  return items.map((p) => Object.assign({}, p, { share: all > 0 ? p.value / all : 0 }));
}

/** Spezifische Wärme von Wasser: 1,163 Wh je Liter und Kelvin. */
export const WATER_WH_PER_L_K = 1.163;
/** Speicherladung: Ladeleitung mindestens so viel wärmer als der Speicher. */
export const LOAD_K = 5;

/**
 * Wärme, die in den Speicher ging (kWh): Summe der Temperaturanstiege des Speichers × Volumen × 1,163 Wh/(l·K).
 * Nachgeladene Wärme ersetzt Zapfung und Verluste, deshalb zählt jeder Anstieg.
 * rows: Speichertemperatur [{start, mean}], fromMs: ab wann, minRise: kleinere Anstiege sind Rauschen (K).
 * loadRows (optional): Speicherladeleitung; dann zählt ein Anstieg nur, wenn die Leitung um LOAD_K wärmer ist.
 */
export function tankHeatKwh(rows, volumeL, fromMs, minRise, loadRows) {
  const t = (r) => (typeof r.start === "number" ? r.start : Date.parse(r.start));
  const pts = (rows || []).filter((r) => r.mean != null && isFinite(r.mean)).map((r) => ({ t: t(r), v: r.mean })).sort((a, b) => a.t - b.t);
  const load = {};
  (loadRows || []).forEach((r) => {
    if (r.mean != null && isFinite(r.mean)) load[t(r)] = r.mean;
  });
  const gate = loadRows && loadRows.length;
  let k = 0;
  for (let i = 1; i < pts.length; i++) {
    if (pts[i].t < fromMs) continue;
    const d = pts[i].v - pts[i - 1].v;
    if (d < (minRise || 0) || d <= 0) continue;
    if (gate) {
      const l = load[pts[i].t] != null ? load[pts[i].t] : load[pts[i - 1].t];
      if (l == null || l < pts[i - 1].v + LOAD_K) continue;
    }
    k += d;
  }
  return (k * (volumeL || 0) * WATER_WH_PER_L_K) / 1000;
}

/**
 * Gas aufteilen in Speicher und Heizkreise: Speicherwärme zurück in Gas (÷ Wirkungsgrad ÷ kWh je Einheit),
 * der Rest des Gases ging an die Heizkreise.
 */
export function tankGasSplit(totalGas, tankKwh, efficiency, kwhPerUnit) {
  if (totalGas == null || !isFinite(totalGas) || !(efficiency > 0) || !(kwhPerUnit > 0)) return null;
  const tankGas = Math.min(totalGas, Math.max(0, tankKwh || 0) / efficiency / kwhPerUnit);
  return { tank: tankGas, heating: Math.max(0, totalGas - tankGas) };
}

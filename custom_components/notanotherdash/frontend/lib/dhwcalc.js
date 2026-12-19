// Rechenlogik für den Tab „Warmwasser“: Ladefenster, Wärmeverlust und Tagesbilanz des Speichers,
// ohne DOM (testbar in Node). Eingaben sind 5-Minuten-Mittel aus der HA-Statistik.

import { WATER_WH_PER_L_K, LOAD_K } from "./energycalc.js";

const MIN = 60000;
const HOUR = 3600000;
/** Nach dem Anbringen des Fühlers braucht er Zeit, bis er die Speichertemperatur zeigt. */
export const SETTLE_MS = 60 * MIN;
/** Nach einer Ladung schichtet sich der Speicher um; diese Zeit zählt nicht fürs Abkühlen. */
const AFTER_LOAD_MS = 60 * MIN;
/** Fällt der Speicher in 5 Minuten um mehr als das, wurde gezapft. */
export const DRAW_STEP_K = 0.4;
/** Ruhige Abschnitte brauchen mindestens so viel Zeit, damit die Steigung belastbar ist. */
const QUIET_MIN_MS = 2 * HOUR;
/** Übliche Raumtemperatur am Speicher, wenn kein Raumfühler eingetragen ist. */
export const ROOM_DEFAULT = 18;

function ok(v) {
  return v != null && isFinite(v);
}

function startMs(r) {
  return typeof r.start === "number" ? r.start : Date.parse(r.start);
}

/** Statistikzeilen [{start, mean}] → sortierte Punkte [{t, v}]. */
export function toPts(rows) {
  return (rows || [])
    .filter((r) => ok(r.mean))
    .map((r) => ({ t: startMs(r), v: r.mean }))
    .sort((a, b) => a.t - b.t);
}

/** Erste Stunde nach dem ersten Wert weglassen (Fühler nimmt erst die Temperatur an). */
export function settle(pts) {
  if (!pts.length) return pts;
  const from = pts[0].t + SETTLE_MS;
  return pts.filter((p) => p.t >= from);
}

/** Wärmekapazität des Speichers in kWh je Kelvin. */
export function capacity(volumeL) {
  return ((volumeL || 0) * WATER_WH_PER_L_K) / 1000;
}

function valueAt(pts, t) {
  let v = null;
  for (let i = 0; i < pts.length && pts[i].t <= t; i++) v = pts[i].v;
  return v;
}

/**
 * Ladefenster: Zeiten, in denen die Ladeleitung um LOAD_K wärmer ist als der Speicher.
 * Je Fenster Anstieg des Speichers (vorher bis Höchstwert kurz danach) und Wärme in kWh.
 */
export function loadWindows(tank, load, volumeL) {
  const cap = capacity(volumeL);
  const wins = [];
  let cur = null;
  load.forEach((p) => {
    const tv = valueAt(tank, p.t);
    const on = ok(tv) && p.v >= tv + LOAD_K;
    if (on) {
      if (cur && p.t - cur.end <= 10 * MIN) cur.end = p.t + 5 * MIN;
      else {
        if (cur) wins.push(cur);
        cur = { start: p.t, end: p.t + 5 * MIN };
      }
    }
  });
  if (cur) wins.push(cur);
  return wins
    .map((w) => {
      const before = valueAt(tank, w.start - 1);
      let peak = null;
      tank.forEach((p) => {
        if (p.t >= w.start && p.t <= w.end + 15 * MIN) peak = peak == null ? p.v : Math.max(peak, p.v);
      });
      const rise = ok(before) && ok(peak) ? Math.max(0, peak - before) : null;
      return { start: w.start, end: w.end, before: before, peak: peak, rise: rise, kwh: rise != null ? rise * cap : null };
    })
    .filter((w) => w.rise != null);
}

function busy(t, windows, after) {
  return windows.some((w) => t >= w.start - 5 * MIN && t < w.end + (after != null ? after : AFTER_LOAD_MS));
}

/** Abschnitte ohne Ladung und ohne Zapfung, mindestens zwei Stunden lang. */
export function quietSegments(tank, windows) {
  const segs = [];
  let cur = [];
  const close = () => {
    if (cur.length > 2 && cur[cur.length - 1].t - cur[0].t >= QUIET_MIN_MS) segs.push(cur);
    cur = [];
  };
  tank.forEach((p) => {
    if (busy(p.t, windows)) return close();
    const prev = cur[cur.length - 1];
    if (prev && (p.t - prev.t > 15 * MIN || prev.v - p.v > DRAW_STEP_K)) close();
    cur.push(p);
  });
  close();
  return segs;
}

/** Steigung (K/h) per kleinster Quadrate. */
export function slopePerHour(pts) {
  const n = pts.length;
  if (n < 2) return null;
  const t0 = pts[0].t;
  let sx = 0;
  let sy = 0;
  let sxx = 0;
  let sxy = 0;
  pts.forEach((p) => {
    const x = (p.t - t0) / HOUR;
    sx += x;
    sy += p.v;
    sxx += x * x;
    sxy += x * p.v;
  });
  const den = n * sxx - sx * sx;
  return den > 0 ? (n * sxy - sx * sy) / den : null;
}

/**
 * Wärmeverlust aus ruhigen Abschnitten: Abkühlrate × Wärmekapazität = Verlustleistung,
 * geteilt durch den Abstand zur Raumtemperatur = Verlustwert in W/K (gewichteter Median).
 */
export function lossModel(tank, room, windows, volumeL) {
  const capWh = (volumeL || 0) * WATER_WH_PER_L_K;
  const items = [];
  quietSegments(tank, windows).forEach((seg) => {
    const k = slopePerHour(seg);
    if (k == null || k >= 0 || k < -1.5) return;
    const tm = seg.reduce((a, p) => a + p.v, 0) / seg.length;
    const rs = room && room.length ? room.filter((p) => p.t >= seg[0].t && p.t <= seg[seg.length - 1].t) : [];
    const rm = rs.length ? rs.reduce((a, p) => a + p.v, 0) / rs.length : ROOM_DEFAULT;
    const dT = tm - rm;
    if (dT < 3) return;
    items.push({ ua: (-k * capWh) / dT, hours: (seg[seg.length - 1].t - seg[0].t) / HOUR, rate: k, from: seg[0].t, to: seg[seg.length - 1].t });
  });
  if (!items.length) return null;
  const sorted = items.slice().sort((a, b) => a.ua - b.ua);
  const total = sorted.reduce((a, x) => a + x.hours, 0);
  let acc = 0;
  let ua = sorted[sorted.length - 1].ua;
  for (let i = 0; i < sorted.length; i++) {
    acc += sorted[i].hours;
    if (acc >= total / 2) {
      ua = sorted[i].ua;
      break;
    }
  }
  return { ua: ua, hours: total, segments: items };
}

/** Verlust (kWh) im Zeitraum: Verlustwert × Abstand zur Raumtemperatur über die Zeit. */
export function lossKwh(tank, room, ua, from, to) {
  if (!ok(ua)) return null;
  let wh = 0;
  for (let i = 1; i < tank.length; i++) {
    const a = tank[i - 1];
    const b = tank[i];
    if (b.t <= from || a.t >= to || b.t - a.t > 30 * MIN) continue;
    const t0 = Math.max(a.t, from);
    const t1 = Math.min(b.t, to);
    const r = room && room.length ? valueAt(room, t0) : null;
    wh += ua * ((a.v + b.v) / 2 - (ok(r) ? r : ROOM_DEFAULT)) * ((t1 - t0) / HOUR);
  }
  return Math.max(0, wh / 1000);
}

/**
 * Zapfungen: Stufen, in denen der Speicher außerhalb von Ladungen schneller fällt als durchs Abkühlen.
 * Ergibt Zeitpunkte und eine untere Schätzung der Wärme (der Fühler sieht die Schichtung nur auf einer Höhe).
 */
export function drawEvents(tank, room, windows, ua, volumeL) {
  const cap = capacity(volumeL);
  const capWh = cap * 1000;
  const evs = [];
  let cur = null;
  for (let i = 1; i < tank.length; i++) {
    const a = tank[i - 1];
    const b = tank[i];
    // Zapfen direkt nach der Ladung (Duschen am Morgen) zählt; nur das Ladefenster selbst ist gesperrt.
    if (b.t - a.t > 15 * MIN || busy(b.t, windows, 15 * MIN)) {
      cur = null;
      continue;
    }
    const r = room && room.length ? valueAt(room, a.t) : null;
    const cool = ok(ua) ? ((ua * (a.v - (ok(r) ? r : ROOM_DEFAULT))) / capWh) * ((b.t - a.t) / HOUR) : 0;
    const extra = a.v - b.v - cool;
    if (extra >= DRAW_STEP_K - 0.1) {
      if (cur && a.t - cur.end <= 10 * MIN) {
        cur.end = b.t;
        cur.drop += extra;
      } else {
        cur = { start: a.t, end: b.t, drop: extra };
        evs.push(cur);
      }
    } else cur = null;
  }
  return evs.map((e) => Object.assign(e, { kwh: e.drop * cap }));
}

/**
 * Bilanz eines Zeitraums: Ladung = Entnahme + Verlust + Änderung des Speicherinhalts.
 * Daraus die Entnahme; ohne Verlustwert bleibt sie offen.
 */
export function balance(tank, room, windows, ua, volumeL, from, to) {
  const cap = capacity(volumeL);
  const inside = tank.filter((p) => p.t >= from && p.t <= to);
  if (inside.length < 2) return null;
  const load = windows.filter((w) => w.start >= from && w.start < to).reduce((a, w) => a + (w.kwh || 0), 0);
  const stored = (inside[inside.length - 1].v - inside[0].v) * cap;
  const loss = lossKwh(tank, room, ua, inside[0].t, inside[inside.length - 1].t);
  const draw = loss != null ? Math.max(0, load - loss - stored) : null;
  return { load: load, loss: loss, stored: stored, draw: draw, loads: windows.filter((w) => w.start >= from && w.start < to).length, from: inside[0].t, to: inside[inside.length - 1].t };
}

/** Warmwasser bei 40 °C aus 10 °C kaltem Wasser (Liter) für eine Wärmemenge (kWh). */
export function litersAt40(kwh) {
  return ok(kwh) ? (kwh * 1000) / (WATER_WH_PER_L_K * 30) : null;
}

// Rechenlogik für „Strom – Analyse“: Zeiträume, Vergleich mit der Vorperiode, Hochrechnung,
// Grundlast und ungemessener Rest. Ohne DOM (testbar in Node).

import { localMidnight, statStart as startMs } from "./util.js";

const HOUR = 3600000;
const DAY = 86400000;

export const RANGES = [
  ["7", "Woche", "Vorwoche"],
  ["30", "Monat", "Vormonat"],
  ["90", "Quartal", "Vorquartal"],
  ["365", "Jahr", "Vorjahr"]
];

function ok(v) {
  return v != null && isFinite(v);
}

/** Statistikzeilen mit change → Map Tagesbeginn → kWh. */
export function dayMap(rows) {
  const m = new Map();
  (rows || []).forEach((r) => {
    if (!ok(r.change)) return;
    const t = localMidnight(startMs(r));
    m.set(t, (m.get(t) || 0) + Math.max(0, r.change));
  });
  return m;
}

/** Summe mehrerer Tageszeilen-Listen (z. B. aller Messsteckdosen) je Tag. */
export function sumDayMaps(list) {
  const m = new Map();
  (list || []).forEach((rows) => dayMap(rows).forEach((v, t) => m.set(t, (m.get(t) || 0) + v)));
  return m;
}

function monthStart(ms, add) {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth() + (add || 0), 1).getTime();
}

/**
 * Zeitfenster eines Zeitraums: 7/30/90 Tage je Tag, 365 je Monat (12 Monate inkl. laufendem).
 * Jedes Fenster: {start, end, days: [Tagesbeginne]}; dazu die Fenster der Vorperiode in gleicher Reihenfolge.
 */
export function slots(range, now) {
  const r = String(range);
  const out = [];
  const prev = [];
  if (r === "365") {
    for (let k = -11; k <= 0; k++) {
      const a = monthStart(now, k);
      const b = monthStart(now, k + 1);
      out.push(win(a, b));
      prev.push(win(monthStart(now, k - 12), monthStart(now, k - 11)));
    }
    return { slots: out, prev: prev, monthly: true };
  }
  const n = parseInt(r, 10) || 30;
  for (let k = n - 1; k >= 0; k--) {
    const a = localMidnight(now, -k);
    out.push(win(a, localMidnight(now, -k + 1)));
    prev.push(win(localMidnight(now, -k - n), localMidnight(now, -k - n + 1)));
  }
  return { slots: out, prev: prev, monthly: false };
}

function win(a, b) {
  const days = [];
  for (let t = a; t < b; t = localMidnight(t, 1)) days.push(t);
  return { start: a, end: b, days: days };
}

/** Summe eines Fensters aus einer Tages-Map; null, wenn kein Tag Werte hat. */
export function slotSum(map, slot) {
  let s = 0;
  let any = false;
  slot.days.forEach((t) => {
    if (map.has(t)) {
      s += map.get(t);
      any = true;
    }
  });
  return any ? s : null;
}

/** Werte je Fenster: gesamt, gemessen (Steckdosen), Rest, Vorperiode. */
export function series(total, measured, sl, todayStart, todayValue) {
  const t = new Map(total);
  if (ok(todayValue)) t.set(todayStart, Math.max(t.get(todayStart) || 0, todayValue));
  return sl.slots.map((s, i) => {
    const v = slotSum(t, s);
    const m = measured ? slotSum(measured, s) : null;
    const meas = v != null && m != null ? Math.min(v, m) : null;
    return {
      start: s.start,
      end: s.end,
      value: v,
      measured: meas,
      rest: v != null && meas != null ? Math.max(0, v - meas) : null,
      prev: slotSum(total, sl.prev[i]),
      today: todayStart >= s.start && todayStart < s.end
    };
  });
}

/** Summen eines Zeitraums und der Vorperiode (nur Fenster, für die beide Werte haben, als fairer Vergleich). */
export function compare(rows) {
  const cur = rows.reduce((a, r) => a + (r.value || 0), 0);
  const both = rows.filter((r) => r.value != null && r.prev != null && !r.today);
  const a = both.reduce((x, r) => x + r.value, 0);
  const b = both.reduce((x, r) => x + r.prev, 0);
  return { total: cur, prevTotal: rows.some((r) => r.prev != null) ? rows.reduce((x, r) => x + (r.prev || 0), 0) : null, change: b > 0 ? a / b - 1 : null, matched: both.length };
}

/** Durchschnitt je Tag über die letzten n vollen Tage (ohne heute). */
export function avgDaily(map, now, n) {
  let s = 0;
  let k = 0;
  for (let i = 1; i <= n; i++) {
    const t = localMidnight(now, -i);
    if (map.has(t)) {
      s += map.get(t);
      k++;
    }
  }
  return k ? { avg: s / k, days: k } : null;
}

/**
 * Hochrechnung: laufender Monat = bisher + Ø der letzten 14 Tage × verbleibende Tage (inkl. Rest von heute);
 * Jahr = Summe der letzten 365 Tage, wenn mind. 300 Tage Werte haben, sonst Ø der letzten 30 Tage × 365.
 */
export function forecast(map, now, todayValue) {
  const today = localMidnight(now);
  const a14 = avgDaily(map, now, 14);
  const mStart = monthStart(now);
  const mEnd = monthStart(now, 1);
  let mtd = 0;
  for (let t = mStart; t < today; t = localMidnight(t, 1)) mtd += map.get(t) || 0;
  const tv = ok(todayValue) ? todayValue : map.get(today) || 0;
  const dayFrac = (now - today) / DAY;
  const daysLeft = Math.round((mEnd - today) / DAY) - 1 + (1 - dayFrac);
  const month = a14 ? mtd + Math.max(tv, a14.avg * dayFrac) + a14.avg * daysLeft : null;
  let ysum = 0;
  let ydays = 0;
  for (let i = 1; i <= 365; i++) {
    const t = localMidnight(now, -i);
    if (map.has(t)) {
      ysum += map.get(t);
      ydays++;
    }
  }
  const a30 = avgDaily(map, now, 30);
  const year = ydays >= 300 ? (ysum / ydays) * 365 : a30 ? a30.avg * 365 : null;
  return { month: month, monthStart: mStart, year: year, yearMeasured: ydays >= 300, basisDays: ydays >= 300 ? ydays : a30 ? a30.days : 0 };
}

/**
 * Grundlast je Nacht: Median der Stundenverbräuche 01–05 Uhr → mittlere Leistung in W.
 * Das ist, was dauerhaft läuft (Standby, Server, Kühlschrank im Mittel).
 */
export function baseload(hourRows) {
  const nights = new Map();
  (hourRows || []).forEach((r) => {
    if (!ok(r.change)) return;
    const s = startMs(r);
    const h = new Date(s).getHours();
    if (h < 1 || h >= 5) return;
    const k = localMidnight(s);
    if (!nights.has(k)) nights.set(k, []);
    nights.get(k).push(Math.max(0, r.change) * 1000);
  });
  const out = [];
  nights.forEach((v, k) => {
    if (v.length < 3) return;
    const s = v.slice().sort((a, b) => a - b);
    out.push({ day: k, w: s[Math.floor(s.length / 2)] });
  });
  return out.sort((a, b) => a.day - b.day);
}

/** Mittel der Grundlast über die letzten n Nächte. */
export function baseNow(nights, n) {
  const last = nights.slice(-n);
  if (!last.length) return null;
  const s = last.map((x) => x.w).sort((a, b) => a - b);
  return s[Math.floor(s.length / 2)];
}

/** Grundlast → kWh je Jahr. */
export function wattsToYearKwh(w) {
  return ok(w) ? (w * 8760) / 1000 : null;
}

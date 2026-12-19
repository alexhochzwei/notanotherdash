// Tab „Verlauf“ in „Gas – Analyse“: Zeitraum umschaltbar (Woche, Monat, Quartal, Jahr), Balken zum Antippen
// mit Vorperiode als Vergleichslinie, Vergleich witterungsbereinigt (je Heizgradtag) und Hochrechnung.
// Daten aus der HA-Statistik, beim Öffnen geladen; keine eigene Speicherung.

import { esc, localMidnight } from "./util.js";
import { fmtNum, fmtEuro } from "./model.js";
import { niceMax, barPath, hdd } from "./energycalc.js";
import { RANGES, dayMap, slots, series, compare, forecast } from "./elcalc.js";

const DAY = 86400000;
const STALE_MS = 10 * 60000;
const C = { gas: "#e0683a", prev: "rgba(245,238,233,.55)", temp: "#a9c6ff" };
const WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const MON = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

function ok(v) {
  return v != null && isFinite(v);
}

function pct(v) {
  return ok(v) ? (v > 0 ? "+" : v < 0 ? "−" : "±") + fmtNum(Math.abs(v * 100), 0) + " %" : "";
}

/** Tagesmittel der Außentemperatur → Map Tagesbeginn → °C. */
export function tempMap(rows) {
  const m = new Map();
  (rows || []).forEach((r) => {
    if (!ok(r.mean)) return;
    m.set(localMidnight(typeof r.start === "number" ? r.start : Date.parse(r.start)), r.mean);
  });
  return m;
}

/** Heizgradtage je Fenster (Summe über die Tage mit Temperatur) und mittlere Temperatur. */
export function slotWeather(temps, slot, base) {
  let h = 0;
  let t = 0;
  let n = 0;
  slot.days.forEach((d) => {
    if (!temps.has(d)) return;
    h += hdd(temps.get(d), base);
    t += temps.get(d);
    n++;
  });
  return n ? { hdd: h, temp: t / n } : null;
}

/** Tage eines Fensters, für die es einen Gaswert gibt. */
export function dataDays(map, slot) {
  return slot.days.filter((t) => map.has(t)).length;
}

/**
 * Heizgradindex: Heizgas je Heizgradtag = (Gas − Grundlast × Tage) / Heizgradtage.
 * Die Grundlast (Warmwasser, Speicherverluste) hängt nicht vom Wetter ab und wird vorher abgezogen.
 * Jetzt gegen Vorperiode, nur über Fenster, die in beiden Zeiträumen Gas und Temperatur haben.
 */
export function heatIndex(rows, baseLoad) {
  const b = baseLoad > 0 ? baseLoad : 0;
  let g = 0;
  let h = 0;
  let pg = 0;
  let ph = 0;
  rows.forEach((r) => {
    if (r.today || r.value == null || r.prev == null || !r.w || !r.pw) return;
    g += r.value - b * (r.n || 1);
    h += r.w.hdd;
    pg += r.prev - b * (r.pn || 1);
    ph += r.pw.hdd;
  });
  const cur = h > 1 ? Math.max(0, g) / h : null;
  const prev = ph > 1 ? Math.max(0, pg) / ph : null;
  return { cur: cur, prev: prev, change: cur != null && prev != null && prev > 0 ? cur / prev - 1 : null, hdd: h, prevHdd: ph };
}

/** Index eines einzelnen Fensters; an milden Tagen (unter minHdd) zu unruhig, dann null. */
export function rowIndex(value, n, w, baseLoad, minHdd) {
  if (value == null || !w || w.hdd < minHdd) return null;
  return Math.max(0, value - (baseLoad > 0 ? baseLoad : 0) * n) / w.hdd;
}

export class GasAnalysis {
  constructor(view) {
    this.view = view;
    this.range = "30";
    this.sel = null;
    this.data = null;
    this.loading = false;
  }

  async ensure(force) {
    if (this.loading) return;
    if (!force && this.data && Date.now() - this.data.at < STALE_MS) return;
    const st = this.view.host.settings();
    if (!st.gas_entity) return;
    this.loading = true;
    const now = Date.now();
    const temp = st.outdoor_temp_entity || st.energy_temp_entity;
    let r;
    try {
      r = await Promise.all([
        this.view.stats([st.gas_entity], "day", localMidnight(now, -800), now, ["change"]),
        temp ? this.view.stats([temp], "day", localMidnight(now, -800), now, ["mean"]) : {}
      ]);
    } finally {
      this.loading = false;
    }
    this.data = { at: now, total: dayMap(r[0][st.gas_entity]), temps: temp ? tempMap(r[1][temp]) : new Map() };
    this.view.render();
  }

  label(r, monthly, short) {
    const d = new Date(r.start);
    if (monthly) return MON[d.getMonth()] + (short ? "" : " " + d.getFullYear());
    return short ? WD[d.getDay()] + " " + d.getDate() + "." : d.toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short" });
  }

  /** ctx: {now, price, unit, gasToday, base (Heizgrenze), factor (kWh je Einheit)} */
  render(ctx) {
    if (!this.data) return '<div class="ehint small">Gasdaten werden geladen …</div>';
    const d = this.data;
    const now = ctx.now;
    const unit = ctx.unit;
    const price = ctx.price;
    const sl = slots(this.range, now);
    const rows = series(d.total, null, sl, localMidnight(now), ctx.gasToday).map((r, i) =>
      Object.assign(r, {
        w: slotWeather(d.temps, sl.slots[i], ctx.base),
        pw: slotWeather(d.temps, sl.prev[i], ctx.base),
        n: dataDays(d.total, sl.slots[i]),
        pn: dataDays(d.total, sl.prev[i])
      })
    );
    const cmp = compare(rows);
    const ph = heatIndex(rows, ctx.baseLoad);
    this.baseLoad = ctx.baseLoad;
    const fc = forecast(d.total, now, ctx.gasToday);
    const rg = RANGES.filter((x) => x[0] === this.range)[0];
    const amt = (v) => (ok(v) ? fmtNum(v, v < 10 ? 2 : v < 100 ? 1 : 0) + " " + esc(unit) : "–");
    const eur = (v) => (price > 0 && ok(v) ? " · " + fmtEuro(v * price) : "");
    const line = (k, v) => "<div><span>" + k + "</span><span>" + v + "</span></div>";
    const tone = (c) => (c > 0.03 ? "hot" : c < -0.03 ? "cool" : "");
    const hddSum = rows.reduce((a, r) => a + (r.w ? r.w.hdd : 0), 0);
    const days = rows.filter((r) => r.value != null);
    const nDays = sl.monthly ? days.reduce((a, r) => a + Math.round((Math.min(r.end, now) - r.start) / DAY), 0) : days.length;

    const seg =
      '<div class="seg" style="margin-left:auto">' +
      RANGES.map((t) => '<button class="' + (this.range === t[0] ? "on" : "") + '" data-gasrange="' + t[0] + '">' + t[1] + "</button>").join("") +
      "</div>";

    const cmpHtml =
      '<div class="ctitle">Vergleich & Prognose</div><div class="estats" style="margin-top:10px">' +
      line("Dieser Zeitraum", amt(cmp.total) + eur(cmp.total)) +
      line(rg[2], cmp.prevTotal != null ? amt(cmp.prevTotal) + (ok(cmp.change) ? ' · <b class="' + tone(cmp.change) + '">' + pct(cmp.change) + "</b>" : "") : "keine Werte") +
      line("Heizgradindex", ok(ph.cur) ? fmtNum(ph.cur, 3) + " " + esc(unit) + "/HGT" + (ok(ph.change) ? ' · <b class="' + tone(ph.change) + '">' + pct(ph.change) + "</b>" : "") : "–") +
      line(rg[2], ok(ph.prev) ? fmtNum(ph.prev, 3) + " " + esc(unit) + "/HGT" : "–") +
      line("Ø je Tag", nDays ? amt(cmp.total / nDays) + eur(cmp.total / nDays) : "–") +
      line("Heizgradtage", fmtNum(hddSum, 0) + (ph.prevHdd > 0 ? " · " + rg[2] + " " + fmtNum(rows.reduce((a, r) => a + (r.pw ? r.pw.hdd : 0), 0), 0) : "")) +
      '<div class="bsep"></div>' +
      line("Hochrechnung " + MON[new Date(fc.monthStart).getMonth()], amt(fc.month) + eur(fc.month)) +
      line("Hochrechnung Jahr", amt(fc.year) + eur(fc.year)) +
      "</div>" +
      '<div class="cap expl" style="margin-top:10px">Heizgradindex = (Gas − Grundlast × Tage) ÷ Heizgradtage: Heizgas je Heizgradtag (Heizgrenze ' + fmtNum(ctx.base, 1) +
      " °C), ohne Warmwasser und Speicherverluste" + (ctx.baseLoad > 0 ? " (Grundlast " + fmtNum(ctx.baseLoad, 2) + " " + esc(unit) + "/Tag aus dem Modell)" : " (Grundlast noch unbekannt, nichts abgezogen)") +
      ". Sinkt er gegen die Vorperiode, heizt das Haus sparsamer – unabhängig vom Wetter. Monat: bisher + Ø der letzten 14 Tage für den Rest. Jahr: " +
      (fc.yearMeasured ? "letzte 365 Tage." : "Ø der letzten " + fc.basisDays + " Tage × 365, bis ein Jahr Daten da ist (im Winter zu hoch).") +
      (price > 0 ? " Kosten ohne Grundpreis." : "") +
      "</div>";

    return (
      '<div class="erow one"><div class="card echart">' + this.chart(rows, sl.monthly, rg, price, unit, ctx.factor, seg) + "</div></div>" +
      '<div class="erow one"><div class="card">' + cmpHtml + "</div></div>"
    );
  }

  chart(rows, monthly, rg, price, unit, factor, seg) {
    const W = 600;
    const H = 150;
    const n = rows.length;
    const slot = W / n;
    const bw = Math.max(2, Math.min(slot * 0.7, slot - 2));
    const max = niceMax(Math.max.apply(null, rows.map((r) => Math.max(r.value || 0, r.prev || 0)).concat([0.01])) / 4) * 4;
    const y = (v) => H - 1 - (v / max) * (H - 8);
    const sel = this.sel != null && this.sel < n ? this.sel : null;
    let solid = "";
    let dim = "";
    let prev = "";
    let hits = "";
    rows.forEach((r, i) => {
      const x = i * slot + (slot - bw) / 2;
      if (r.value != null) {
        const p = barPath(x, y(r.value), bw, H - 1);
        if (sel != null && sel !== i) dim += p;
        else solid += p;
      }
      if (r.prev != null) prev += "M" + (i * slot + 1).toFixed(1) + " " + y(r.prev).toFixed(1) + "H" + ((i + 1) * slot - 1).toFixed(1) + " ";
      hits += '<rect data-gasbar="' + i + '" x="' + (i * slot).toFixed(1) + '" y="0" width="' + slot.toFixed(1) + '" height="' + H + '" fill="transparent"/>';
    });
    const every = n <= 12 ? 1 : n <= 31 ? 7 : 14;
    const ticks = rows
      .map((r, i) => (i % every === (n - 1) % every || i === n - 1 ? '<span style="position:absolute;left:' + (((i + 0.5) / n) * 100).toFixed(2) + '%;transform:translateX(-50%)">' + (r.today ? (monthly ? MON[new Date(r.start).getMonth()] : "heute") : this.label(r, monthly, true)) + "</span>" : ""))
      .join("");
    const r = sel != null ? rows[sel] : rows[n - 1];
    r.idx = r.today ? null : rowIndex(r.value, r.n, r.w, this.baseLoad, monthly ? 10 : 3);
    const amt = (v) => (ok(v) ? fmtNum(v, v < 10 ? 2 : v < 100 ? 1 : 0) + " " + esc(unit) : "–");
    const info =
      '<div class="einfo">' +
      "<b>" + esc(r.today && !monthly ? "Heute" : this.label(r, monthly, false)) + "</b> · " + amt(r.value) +
      (factor && ok(r.value) ? ' · <span class="cap">' + fmtNum(r.value * factor, 0) + " kWh</span>" : "") +
      (price > 0 && ok(r.value) ? " · " + fmtEuro(r.value * price) : "") +
      (r.w ? ' · <span class="cap">Ø ' + fmtNum(r.w.temp, 1) + " °C · " + fmtNum(r.w.hdd, monthly ? 0 : 1) + " HGT</span>" : "") +
      (ok(r.idx) ? ' · <span class="cap">Index ' + fmtNum(r.idx, 3) + "</span>" : "") +
      (r.prev != null ? ' · <span class="cap">' + rg[2] + " " + amt(r.prev) + (r.pw ? " bei Ø " + fmtNum(r.pw.temp, 1) + " °C" : "") + "</span>" : "") +
      "</div>";
    return (
      '<div class="chead"><div class="ctitle">Gas je ' + (monthly ? "Monat" : "Tag") + "</div>" + seg + "</div>" +
      '<div class="leg" style="margin-top:8px"><span><i class="tln" style="border-color:' + C.gas + '"></i>Verbrauch</span><span><i class="dash" style="border-color:' + C.prev + '"></i>' + rg[2] + "</span></div>" +
      '<div class="plot" style="margin-top:10px"><div class="yax s" style="height:' + H + 'px"><span>' + fmtNum(max, 0) + "</span><span>" + fmtNum(max / 2, max < 4 ? 1 : 0) + "</span><span>0</span></div>" +
      '<div class="pwrap" style="height:' + H + 'px"><svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="Gas je ' + (monthly ? "Monat" : "Tag") + ' mit Vorperiode">' +
      '<path d="M0 ' + (H - 0.5) + " H" + W + '" stroke="rgba(245,238,233,.25)" vector-effect="non-scaling-stroke"/>' +
      (dim ? '<path d="' + dim + '" fill="' + C.gas + '" fill-opacity=".3"/>' : "") +
      (solid ? '<path d="' + solid + '" fill="' + C.gas + '"/>' : "") +
      (prev ? '<path d="' + prev + '" stroke="' + C.prev + '" stroke-width="2" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>' : "") +
      hits +
      "</svg></div></div>" +
      '<div class="xax" style="position:relative;height:16px">' + ticks + "</div>" +
      info
    );
  }

  bind(el) {
    Array.prototype.forEach.call(el.querySelectorAll("[data-gasrange]"), (b) => {
      b.onclick = () => {
        this.range = b.getAttribute("data-gasrange");
        this.sel = null;
        this.view.render();
      };
    });
    Array.prototype.forEach.call(el.querySelectorAll("[data-gasbar]"), (b) => {
      b.addEventListener("pointerdown", () => {
        const i = parseInt(b.getAttribute("data-gasbar"), 10);
        this.sel = this.sel === i ? null : i;
        this.view.render();
      });
    });
  }
}


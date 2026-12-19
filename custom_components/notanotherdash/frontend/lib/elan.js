// „Strom – Analyse“: Zeitraum umschaltbar (Woche, Monat, Quartal, Jahr), Balken zum Antippen mit
// Vorperiode als Vergleichslinie, gemessener Anteil und ungemessener Rest gestapelt, Vergleich & Prognose,
// Grundlast. Daten aus der HA-Statistik, beim Öffnen geladen; keine eigene Speicherung.

import { esc, localMidnight, pad } from "./util.js";
import { fmtNum, fmtEuro } from "./model.js";
import { niceMax, barPath } from "./energycalc.js";
import { RANGES, dayMap, sumDayMaps, slots, series, compare, forecast, baseload, baseNow, wattsToYearKwh } from "./elcalc.js";

const DAY = 86400000;
const STALE_MS = 10 * 60000;
const C = { el: "#2f9e7e", rest: "rgba(245,238,233,.24)", prev: "rgba(245,238,233,.55)", base: "#a9c6ff" };
const WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];
const MON = ["Jan", "Feb", "Mär", "Apr", "Mai", "Jun", "Jul", "Aug", "Sep", "Okt", "Nov", "Dez"];

function ok(v) {
  return v != null && isFinite(v);
}

function kwh(v) {
  return ok(v) ? fmtNum(v, v < 10 ? 2 : v < 100 ? 1 : 0) + " kWh" : "–";
}

function pct(v) {
  return ok(v) ? (v > 0 ? "+" : v < 0 ? "−" : "±") + fmtNum(Math.abs(v * 100), 0) + " %" : "";
}

export class ElAnalysis {
  constructor(view) {
    this.view = view;
    this.range = "30";
    this.sel = null;
    this.data = null;
    this.loading = false;
  }

  get hass() {
    return this.view.hass;
  }

  /** Messsteckdosen ohne Doppelzählung: Unterzähler, die laut Energie-Einstellungen in einem anderen enthalten sind, fallen weg. */
  roots(plugs) {
    const prefs = this.view.host.energyPrefs ? this.view.host.energyPrefs() : null;
    const dc = (prefs && prefs.device_consumption) || [];
    const nested = dc.filter((d) => d.included_in_stat).map((d) => d.stat_consumption);
    return plugs.filter((id) => nested.indexOf(id) < 0);
  }

  async ensure(force) {
    if (this.loading) return;
    if (!force && this.data && Date.now() - this.data.at < STALE_MS) return;
    const st = this.view.host.settings();
    if (!st.electricity_entity) return;
    this.loading = true;
    const now = Date.now();
    const meters = this.view.meters();
    const roots = this.roots(meters.plugs);
    const kwhU = { energy: "kWh" };
    let r;
    try {
      r = await Promise.all([
        this.view.stats([st.electricity_entity], "day", localMidnight(now, -800), now, ["change"], kwhU),
        this.view.stats(roots, "day", localMidnight(now, -800), now, ["change"], kwhU),
        this.view.stats([st.electricity_entity], "hour", localMidnight(now, -91), now, ["change"], kwhU)
      ]);
    } finally {
      this.loading = false;
    }
    this.data = {
      at: now,
      total: dayMap(r[0][st.electricity_entity]),
      measured: roots.length ? sumDayMaps(roots.map((id) => r[1][id] || [])) : null,
      nights: baseload(r[2][st.electricity_entity]),
      roots: roots.length
    };
    this.view.render();
  }

  tabs() {
    return (
      '<div class="etabs" role="tablist">' +
      RANGES.map((t) => '<button role="tab" aria-selected="' + (this.range === t[0]) + '" class="etab' + (this.range === t[0] ? " on" : "") + '" data-elrange="' + t[0] + '">' + t[1] + "</button>").join("") +
      "</div>"
    );
  }

  label(r, monthly, short) {
    const d = new Date(r.start);
    if (monthly) return MON[d.getMonth()] + (short ? "" : " " + d.getFullYear());
    return short ? WD[d.getDay()] + " " + d.getDate() + "." : d.toLocaleDateString("de-DE", { weekday: "short", day: "numeric", month: "short" });
  }

  /** ctx: {now, price, elToday, partsToday} */
  render(ctx) {
    if (!this.data) return '<div class="ehint small">Stromdaten werden geladen …</div>';
    const now = ctx.now;
    const price = ctx.price;
    const d = this.data;
    const sl = slots(this.range, now);
    const rows = series(d.total, d.measured, sl, localMidnight(now), ctx.elToday);
    const cmp = compare(rows);
    const fc = forecast(d.total, now, ctx.elToday);
    const rg = RANGES.filter((x) => x[0] === this.range)[0];
    const eur = (v) => (price > 0 && ok(v) ? " · " + fmtEuro(v * price) : "");
    const line = (k, v) => "<div><span>" + k + "</span><span>" + v + "</span></div>";

    // Vergleich & Prognose
    const days = rows.filter((r) => r.value != null);
    const nDays = sl.monthly ? days.reduce((a, r) => a + Math.round((Math.min(r.end, now) - r.start) / DAY), 0) : days.length;
    let cmpHtml =
      '<div class="ctitle">Vergleich & Prognose</div><div class="estats" style="margin-top:10px">' +
      line("Dieser Zeitraum", kwh(cmp.total) + eur(cmp.total)) +
      line(rg[2], cmp.prevTotal != null ? kwh(cmp.prevTotal) + (ok(cmp.change) ? ' · <b class="' + (cmp.change > 0.03 ? "hot" : cmp.change < -0.03 ? "cool" : "") + '">' + pct(cmp.change) + "</b>" : "") : "keine Werte") +
      line("Ø je Tag", nDays ? kwh(cmp.total / nDays) + eur(cmp.total / nDays) : "–") +
      '<div class="bsep"></div>' +
      line("Hochrechnung " + MON[new Date(fc.monthStart).getMonth()], kwh(fc.month) + eur(fc.month)) +
      line("Hochrechnung Jahr", kwh(fc.year) + eur(fc.year)) +
      "</div>" +
      '<div class="cap expl" style="margin-top:10px">Vergleich nur über Tage, die in beiden Zeiträumen Werte haben. Monat: bisher + Ø der letzten 14 Tage für den Rest. Jahr: ' +
      (fc.yearMeasured ? "letzte 365 Tage (" + fc.basisDays + " Tage mit Werten)." : "Ø der letzten " + fc.basisDays + " Tage × 365, bis ein Jahr Daten da ist.") +
      "</div>";

    // Grundlast
    const bNow = baseNow(d.nights, 7);
    const bOld = d.nights.length >= 35 ? baseNow(d.nights.slice(0, -28), 7) : null;
    const bYear = wattsToYearKwh(bNow);
    let baseHtml = '<div class="ctitle">Grundlast</div>';
    if (bNow == null) baseHtml += '<div class="cap" style="margin-top:10px">Noch keine Nächte mit Stundenwerten.</div>';
    else
      baseHtml +=
        '<div class="ebig" style="margin-top:8px"><b style="color:' + C.base + '">' + fmtNum(bNow, 0) + "</b> W" +
        (bOld != null ? ' <span class="cap">vor 4 Wochen ' + fmtNum(bOld, 0) + " W</span>" : "") + "</div>" +
        '<div class="cap">≈ ' + kwh(bYear) + " im Jahr" + eur(bYear) + (bYear && cmp.total && fc.year ? " · " + fmtNum((bYear / fc.year) * 100, 0) + " % vom Jahresverbrauch" : "") + "</div>" +
        this.spark(d.nights.slice(-90)) +
        '<div class="cap expl" style="margin-top:8px">Grundlast = mittlerer Verbrauch nachts zwischen 1 und 5 Uhr (Median je Nacht, angezeigt: Median der letzten 7 Nächte). Das läuft dauerhaft: Standby, Server, Router, Kühlgeräte.</div>';

    // Nach Gerät: heute und gewählter Zeitraum (mit Rest)
    const restShare = cmp.total > 0 && d.measured ? rows.reduce((a, r) => a + (r.rest || 0), 0) / cmp.total : null;
    const restKwh = d.measured ? rows.reduce((a, r) => a + (r.rest || 0), 0) : null;
    return (
      '<div class="erow one"><div class="card echart">' + this.chart(rows, sl.monthly, rg, price) + "</div></div>" +
      '<div class="erow half"><div class="card">' + cmpHtml + '</div><div class="card">' + baseHtml + "</div></div>" +
      '<div class="erow half"><div class="card"><div class="ctitle">Nach Gerät · heute</div>' + this.view.partsList(ctx.partsToday, "kWh") + "</div>" +
      '<div class="card"><div class="ctitle">Ungemessener Rest · ' + rg[1] + "</div>" +
      (d.measured
        ? '<div class="estats" style="margin-top:10px">' +
          line("Ohne Messsteckdose", kwh(restKwh) + eur(restKwh)) +
          line("Anteil am Verbrauch", ok(restShare) ? fmtNum(restShare * 100, 0) + " %" : "–") +
          line("Einzeln gemessen", kwh(cmp.total - restKwh) + " · " + d.roots + (d.roots === 1 ? " Zähler" : " Zähler")) +
          "</div>" +
          '<div class="cap expl" style="margin-top:10px">Rest = Stromzähler − Summe der Messsteckdosen (ohne Unterzähler, die in einem anderen enthalten sind). Im Diagramm oben der hellere Teil der Balken.</div>'
        : '<div class="cap" style="margin-top:10px">Keine Messsteckdosen mit Energiezähler gefunden.</div>') +
      "</div></div>"
    );
  }

  /** Balken je Tag bzw. Monat: gemessen (kräftig) + Rest (hell), Vorperiode als Linie, Antippen zeigt Werte. */
  chart(rows, monthly, rg, price) {
    const W = 600;
    const H = 150;
    const n = rows.length;
    const slot = W / n;
    const bw = Math.max(2, Math.min(slot * 0.7, slot - 2));
    const max = niceMax(Math.max.apply(null, rows.map((r) => Math.max(r.value || 0, r.prev || 0)).concat([0.01])) / 4) * 4;
    const y = (v) => H - 1 - (v / max) * (H - 8);
    const sel = this.sel != null && this.sel < n ? this.sel : null;
    let solid = "";
    let light = "";
    let dim = "";
    let prev = "";
    let hits = "";
    rows.forEach((r, i) => {
      const x = i * slot + (slot - bw) / 2;
      if (r.value != null) {
        const meas = r.measured != null ? r.measured : r.value;
        // Unterer Teil eckig, wenn der Rest darauf sitzt; abgerundet ist nur die Oberkante des ganzen Balkens.
        const p = r.rest ? "M" + x.toFixed(1) + " " + y(meas).toFixed(1) + "h" + bw.toFixed(1) + "V" + (H - 1) + "H" + x.toFixed(1) + "Z" : barPath(x, y(meas), bw, H - 1);
        const q = r.rest ? barPath(x, y(r.value), bw, y(meas)) : "";
        if (sel != null && sel !== i) dim += p + q;
        else {
          solid += p;
          light += q;
        }
      }
      if (r.prev != null) prev += "M" + (i * slot + 1).toFixed(1) + " " + y(r.prev).toFixed(1) + "H" + ((i + 1) * slot - 1).toFixed(1) + " ";
      hits += '<rect data-elbar="' + i + '" x="' + (i * slot).toFixed(1) + '" y="0" width="' + slot.toFixed(1) + '" height="' + H + '" fill="transparent"/>';
    });
    // Beschriftung unten: wenige Marken je nach Zeitraum.
    const every = n <= 7 ? 1 : n <= 12 ? 1 : n <= 31 ? 7 : 14;
    const ticks = rows
      .map((r, i) => (i % every === (n - 1) % every || i === n - 1 ? '<span style="position:absolute;left:' + (((i + 0.5) / n) * 100).toFixed(2) + '%;transform:translateX(-50%)">' + (r.today ? (monthly ? MON[new Date(r.start).getMonth()] : "heute") : this.label(r, monthly, true)) + "</span>" : ""))
      .join("");
    const r = sel != null ? rows[sel] : rows[n - 1];
    const info =
      '<div class="einfo">' +
      "<b>" + esc(r.today && !monthly ? "Heute" : this.label(r, monthly, false)) + "</b> · " + kwh(r.value) + (price > 0 && ok(r.value) ? " · " + fmtEuro(r.value * price) : "") +
      (r.rest != null && r.value ? ' · <span class="cap">' + fmtNum((r.rest / r.value) * 100, 0) + " % ungemessen</span>" : "") +
      (r.prev != null ? ' · <span class="cap">' + rg[2] + " " + kwh(r.prev) + (r.value != null && r.prev > 0 && !r.today ? " (" + pct(r.value / r.prev - 1) + ")" : "") + "</span>" : "") +
      "</div>";
    return (
      '<div class="chead"><div class="ctitle">Strom je ' + (monthly ? "Monat" : "Tag") + '</div><div class="leg">' +
      '<span><i class="tln" style="border-color:' + C.el + '"></i>gemessen</span>' +
      '<span><i class="tln" style="border-color:' + C.rest + '"></i>Rest</span>' +
      '<span><i class="dash" style="border-color:' + C.prev + '"></i>' + rg[2] + "</span></div></div>" +
      '<div class="plot" style="margin-top:10px"><div class="yax s" style="height:' + H + 'px"><span>' + fmtNum(max, 0) + "</span><span>" + fmtNum(max / 2, max < 4 ? 1 : 0) + "</span><span>0</span></div>" +
      '<div class="pwrap" style="height:' + H + 'px"><svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="Strom je ' + (monthly ? "Monat" : "Tag") + ' mit Vorperiode">' +
      '<path d="M0 ' + (H - 0.5) + " H" + W + '" stroke="rgba(245,238,233,.25)" vector-effect="non-scaling-stroke"/>' +
      (dim ? '<path d="' + dim + '" fill="' + C.el + '" fill-opacity=".3"/>' : "") +
      (light ? '<path d="' + light + '" fill="' + C.rest + '"/>' : "") +
      (solid ? '<path d="' + solid + '" fill="' + C.el + '"/>' : "") +
      (prev ? '<path d="' + prev + '" stroke="' + C.prev + '" stroke-width="2" stroke-dasharray="4 3" vector-effect="non-scaling-stroke"/>' : "") +
      hits +
      "</svg></div></div>" +
      '<div class="xax" style="position:relative;height:16px">' + ticks + "</div>" +
      info
    );
  }

  /** Grundlast der letzten Nächte als kleine Linie. */
  spark(nights) {
    if (nights.length < 2) return "";
    const W = 300;
    const H = 46;
    const vals = nights.map((x) => x.w);
    const lo = Math.min.apply(null, vals);
    const hi = Math.max.apply(null, vals);
    const span = Math.max(1, hi - lo);
    const x = (i) => (i / (nights.length - 1)) * W;
    const y = (v) => H - 3 - ((v - lo) / span) * (H - 6);
    const p = nights.map((n, i) => (i ? "L" : "M") + x(i).toFixed(1) + " " + y(n.w).toFixed(1)).join(" ");
    const first = new Date(nights[0].day);
    return (
      '<div class="pwrap" style="height:' + H + 'px;margin-top:10px"><svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="Grundlast je Nacht">' +
      '<path d="' + p + '" fill="none" stroke="' + C.base + '" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg></div>' +
      '<div class="xax"><span>' + first.getDate() + "." + pad(first.getMonth() + 1) + ".</span><span>" + fmtNum(lo, 0) + "–" + fmtNum(hi, 0) + " W</span><span>letzte Nacht</span></div>"
    );
  }

  bind(el) {
    Array.prototype.forEach.call(el.querySelectorAll("[data-elrange]"), (b) => {
      b.onclick = () => {
        this.range = b.getAttribute("data-elrange");
        this.sel = null;
        this.view.render();
      };
    });
    Array.prototype.forEach.call(el.querySelectorAll("[data-elbar]"), (b) => {
      b.addEventListener("pointerdown", () => {
        const i = parseInt(b.getAttribute("data-elbar"), 10);
        this.sel = this.sel === i ? null : i;
        this.view.render();
      });
    });
  }
}

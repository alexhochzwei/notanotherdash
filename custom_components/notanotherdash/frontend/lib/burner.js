// Brenner-Analyse: Tab „Brenner“ in „Gas – Analyse“.
// Daten aus der HA-Instanz: Verlauf des binary_sensor „Brenner an“ (Recorder, ca. 10 Tage),
// Tageshelfer für Starts und Laufzeit (Langzeitstatistik), Gaszähler und optionale Fühler
// für Kesselrücklauf und Speicherladeleitung (5-Minuten-Statistik). Keine eigene Speicherung.

import { esc, pad, localMidnight } from "./util.js";
import { fmtNum } from "./model.js";
import { niceMax, barPath, expected } from "./energycalc.js";
import {
  CONDENSING_DEFAULT,
  runsFromHistory,
  numRows,
  runPower,
  dailyFromHourMax,
  hoursFactor,
  energyFactor,
  markDhw,
  allocateGas,
  condensing,
  histogram,
  pauses,
  median,
  mean,
  thirdsTop
} from "./burnercalc.js";
import { schemaSvg } from "./schema.js";
import { CIRCUITS } from "./circuits.js";

const MIN = 60000;
const HOUR = 3600000;
const RAW_DAYS = 7; // Läufe, Längen, Effizienz: letzte 7 Tage aus den Rohdaten
const STALE_MS = 5 * MIN;
const C = { heat: "#e0683a", dhw: "#c9a6ff", starts: "#f2a65a", need: "#ff8f5c", pause: "#a9c6ff" };

function dayLabel(ms) {
  return new Date(ms).toLocaleDateString("de-DE", { day: "numeric", month: "short" });
}

function num(v) {
  const f = parseFloat(v);
  return isFinite(f) ? f : null;
}

export class BurnerTab {
  constructor(view) {
    // view: EnergyView (hass, host.settings(), stats())
    this.view = view;
    this.data = null;
    this.loading = false;
  }

  get hass() {
    return this.view.hass;
  }

  settings() {
    return this.view.host.settings();
  }

  /** Eingerichtet, sobald der „Brenner an“-Sensor gewählt ist. */
  enabled() {
    return !!this.settings().burner_entity;
  }

  async history(ids, start, end) {
    if (!ids.length) return {};
    try {
      return (
        (await this.hass.callWS({
          type: "history/history_during_period",
          start_time: new Date(start).toISOString(),
          end_time: new Date(end).toISOString(),
          entity_ids: ids,
          minimal_response: true,
          no_attributes: true,
          significant_changes_only: false
        })) || {}
      );
    } catch (e) {
      return {};
    }
  }

  /** Neu laden, wenn nötig (beim Öffnen des Tabs und mit der Aktualisierung des Panels). */
  async ensure(force) {
    if (!this.enabled() || this.loading) return;
    if (!force && this.data && Date.now() - this.data.at < STALE_MS) return;
    await this.load();
  }

  async load() {
    const st = this.settings();
    this.loading = true;
    const now = Date.now();
    const today = localMidnight(now);
    const fromRaw = localMidnight(now, -RAW_DAYS);
    const fromChart = localMidnight(now, -this.view.chartDays);
    const helpers = [st.burner_starts_entity, st.burner_runtime_entity].filter(Boolean);
    const temps = [st.boiler_return_entity, st.dhw_flow_entity, st.dhw_tank_entity].filter(Boolean);
    const gas = st.gas_entity;
    const r = await Promise.all([
      this.history([st.burner_entity], fromRaw, now),
      gas ? this.history([gas], today, now) : {},
      this.view.stats(helpers, "hour", fromChart, now, ["max"]),
      gas && st.dhw_flow_entity ? this.view.stats([gas], "5minute", fromRaw, now, ["change"]) : {},
      this.view.stats(temps, "5minute", fromRaw, now, ["mean"])
    ]);
    this.loading = false;
    this.data = {
      at: now,
      burner: r[0][st.burner_entity] || [],
      gasRaw: gas ? r[1][gas] || [] : [],
      starts: st.burner_starts_entity ? r[2][st.burner_starts_entity] || [] : [],
      runtime: st.burner_runtime_entity ? r[2][st.burner_runtime_entity] || [] : [],
      gas5: gas ? r[3][gas] || [] : [],
      ret: st.boiler_return_entity ? r[4][st.boiler_return_entity] || [] : [],
      dhw: st.dhw_flow_entity ? r[4][st.dhw_flow_entity] || [] : [],
      tank: st.dhw_tank_entity ? r[4][st.dhw_tank_entity] || [] : []
    };
    this.view.render();
  }

  /**
   * ctx: { rows (Tageszeilen mit start, gas, hdd), model, unit (Gaseinheit), gasToday, now }
   */
  render(ctx) {
    const st = this.settings();
    if (!this.data) return '<div class="ehint small">Brennerdaten werden geladen …</div>';
    const d = this.data;
    const states = this.hass.states;
    const now = ctx.now;
    const today = localMidnight(now);
    const fromRaw = localMidnight(now, -RAW_DAYS);
    const elapsedH = Math.max(0.05, (now - today) / HOUR);
    const unit = ctx.unit;
    const factor = energyFactor(st.gas_kwh_per_unit, unit);
    const minKw = num(st.burner_min_kw);
    const maxKw = num(st.burner_max_kw);
    const dew = num(st.condensing_temp) || CONDENSING_DEFAULT;

    // Läufe der letzten 7 Tage und heute, mit Warmwasser-Erkennung.
    let runs = runsFromHistory(d.burner, fromRaw, now);
    if (st.dhw_flow_entity) runs = markDhw(runs, d.dhw, d.tank);
    const gasPts = numRows(d.gasRaw);
    const todayRuns = runs.filter((r) => r.end > today).map((r) => runPower(r, gasPts, factor));
    const closed = runs.filter((r) => !r.open);
    const closedToday = closed.filter((r) => r.start >= today);

    // Tageswerte: Helfer (Stundenmaximum ohne erste Stunde), sonst aus den Rohdaten.
    const hf = hoursFactor(st.burner_runtime_entity && states[st.burner_runtime_entity] ? states[st.burner_runtime_entity].attributes.unit_of_measurement : "h");
    const hStarts = dailyFromHourMax(d.starts);
    const hRun = dailyFromHourMax(d.runtime);
    const gasDay = {};
    (ctx.rows || []).forEach((x) => (gasDay[x.start] = x));
    const days = [];
    for (let i = this.view.chartDays; i >= 1; i--) {
      const day = localMidnight(now, -i);
      let starts = null;
      let hours = null;
      if (st.burner_starts_entity) starts = hStarts[day] && hStarts[day].hours >= 20 ? hStarts[day].value : null;
      else if (day >= fromRaw) starts = closed.filter((r) => r.start >= day && r.start < localMidnight(day, 1)).length;
      if (st.burner_runtime_entity) hours = hRun[day] && hRun[day].hours >= 20 ? hRun[day].value * hf : null;
      else if (day >= fromRaw) hours = runs.reduce((a, r) => a + Math.max(0, Math.min(r.end, localMidnight(day, 1)) - Math.max(r.start, day)), 0) / HOUR;
      const g = gasDay[day] ? gasDay[day].gas : null;
      if (starts == null || hours == null) continue;
      days.push(this.dayRow(day, starts, hours, g, 24, factor, gasDay[day]));
    }
    const liveStarts = st.burner_starts_entity && states[st.burner_starts_entity] ? num(states[st.burner_starts_entity].state) : null;
    const liveHours = st.burner_runtime_entity && states[st.burner_runtime_entity] ? num(states[st.burner_runtime_entity].state) : null;
    const tStarts = liveStarts != null ? liveStarts : runs.filter((r) => r.start >= today).length;
    const tHours = liveHours != null ? liveHours * hf : todayRuns.reduce((a, r) => a + (r.end - Math.max(r.start, today)), 0) / HOUR;
    const tRow = this.dayRow(today, tStarts, tHours, ctx.gasToday, elapsedH, factor, null);
    tRow.today = true;
    const yest = days.length && days[days.length - 1].start === localMidnight(now, -1) ? days[days.length - 1] : null;
    const last7 = days.filter((x) => x.start >= fromRaw);

    // Kennzahlen heute.
    const runMin = closedToday.map((r) => (r.end - r.start) / MIN);
    const pauseMin = pauses(closedToday.concat(runs.filter((r) => r.open)));
    const heatRuns = todayRuns.filter((r) => r.dhw !== true && r.kw != null);
    const kwHeat = median(heatRuns.map((r) => r.kw));
    const avg = (list, k) => (list.length ? list.reduce((a, x) => a + x[k], 0) / list.length : null);
    const kpi = (cap, val, u, sub, style) =>
      '<div class="card kpi"><div class="cap">' + cap + '</div><div class="v"' + (style ? ' style="' + style + '"' : "") + ">" + val + (u ? "<small>" + esc(u) + "</small>" : "") + '</div><div class="s">' + sub + "</div></div>";
    const kpis =
      '<div class="ekpis">' +
      kpi("Starts heute", fmtNum(tStarts, 0), "", [yest ? "gestern " + fmtNum(yest.starts, 0) : "", last7.length ? "Ø " + last7.length + " Tage " + fmtNum(avg(last7, "starts"), 0) : ""].filter(Boolean).join(" · ") || "&nbsp;") +
      kpi("Ø Laufzeit", runMin.length ? fmtNum(mean(runMin), 1) : "–", "min", pauseMin.length ? "Ø Pause " + fmtNum(mean(pauseMin), 1) + " min" : "&nbsp;") +
      kpi("Laufanteil", fmtNum(tRow.share * 100, 0), "%", "seit 0 Uhr" + (yest ? " · gestern " + fmtNum(yest.share * 100, 0) + " %" : "")) +
      kpi(st.dhw_flow_entity ? "Leistung beim Heizen" : "Leistung beim Brennen", kwHeat != null ? fmtNum(kwHeat, 1) : "–", "kW", minKw != null && maxKw != null ? "Bereich " + fmtNum(minKw, 1) + "–" + fmtNum(maxKw, 1) + " kW" : factor ? "Median der Läufe heute" : "kWh je " + esc(unit) + " fehlt") +
      kpi("Wärmebedarf Ø", tRow.need != null ? fmtNum(tRow.need, 1) : "–", "kW", ctx.gasToday != null ? "Gas heute " + fmtNum(ctx.gasToday, 2) + " " + esc(unit) : "&nbsp;", "color:var(--heat)") +
      "</div>";

    // Hinweis: Bedarf unter Mindestleistung.
    let hint = "";
    if (minKw != null && tRow.need != null && tRow.need < minKw && runMin.length >= 3)
      hint =
        "Der Bedarf (Ø " + fmtNum(tRow.need, 1) + " kW) liegt unter der Mindestleistung des Brenners (" + fmtNum(minKw, 1) +
        " kW). Er läuft deshalb in Mindestlast und taktet: " + fmtNum(tStarts, 0) + " Läufe à ca. " + fmtNum(median(runMin), 0) + " min.";

    return (
      '<div class="erow one eschema"><div class="card">' + this.schema(st, now) + "</div></div>" +
      kpis +
      '<div class="erow one"><div class="card">' + this.timeline(todayRuns, tRow, now, minKw, maxKw, !!st.dhw_flow_entity) + (hint ? '<div class="cap" style="margin-top:10px">' + hint + "</div>" : "") + "</div></div>" +
      '<div class="erow"><div class="card">' + this.cycleChart(days, tRow) + "</div>" +
      '<div class="card">' + this.lengths(closed.filter((r) => r.start >= fromRaw), runs) + "</div></div>" +
      '<div class="erow"><div class="card">' + this.powerChart(days, tRow, minKw, factor, unit) + "</div>" +
      '<div class="card">' + this.efficiency(last7, ctx, runs, dew, factor) + "</div></div>"
    );
  }

  /** Anlagenschema: Kessel, Brenner und die Heizkreise mit Live-Werten. */
  schema(st, now) {
    const states = this.hass.states;
    const live = (id) => (id && states[id] ? num(states[id].state) : null);
    const b = states[st.burner_entity];
    const burner = b && (b.state === "on" || b.state === "off") ? b.state === "on" : null;
    const changed = b ? Date.parse(b.last_changed) : NaN;
    const circuits = CIRCUITS.filter((c) => st[c.flow] || st[c.ret]).map((c) => ({ name: c.name, color: c.color, flow: live(st[c.flow]), ret: live(st[c.ret]) }));
    return (
      '<div class="chead"><div class="ctitle">Anlage jetzt</div></div>' +
      schemaSvg({
        burner: burner,
        burnerMs: burner != null && isFinite(changed) ? now - changed : null,
        outdoor: live(st.outdoor_temp_entity || st.energy_temp_entity),
        boilerFlow: st.boiler_flow_entity ? live(st.boiler_flow_entity) : undefined,
        circuits: circuits,
        dhw: st.dhw_flow_entity ? { load: live(st.dhw_flow_entity), tank: st.dhw_tank_entity ? live(st.dhw_tank_entity) : undefined } : null
      })
    );
  }

  dayRow(start, starts, hours, gas, spanH, factor, row) {
    return {
      start: start,
      starts: starts,
      hours: hours,
      gas: gas,
      hdd: row ? row.hdd : null,
      share: spanH > 0 ? Math.min(1, hours / spanH) : 0,
      need: gas != null && factor ? (gas * factor) / spanH : null,
      kw: gas != null && factor && hours > 0.2 ? (gas * factor) / hours : null
    };
  }

  legend(items) {
    return '<div class="leg">' + items.join("") + "</div>";
  }

  /** Zeitstrahl heute: Läufe als Balken in Höhe ihrer Leistung, Modulationsbereich, Ø Bedarf, jetzt. */
  timeline(runs, tRow, now, minKw, maxKw, dhwOn) {
    const W = 1440;
    const H = 170;
    const day0 = localMidnight(now);
    const kws = runs.map((r) => r.kw).filter((v) => v != null);
    const top = thirdsTop(Math.max.apply(null, kws.concat([maxKw || 0, minKw || 0, tRow.need || 0, 1])));
    const y = (v) => H - 1 - (v / top) * (H - 8);
    const x = (t) => Math.max(0, Math.min(W, (t - day0) / MIN));
    const fallback = minKw != null ? minKw : top / 3;
    let heat = "";
    let dhw = "";
    runs.forEach((r) => {
      const x0 = x(r.start);
      const x1 = Math.max(x0 + 1, x(r.end));
      const p = "M" + x0.toFixed(1) + " " + y(r.kw != null ? r.kw : fallback).toFixed(1) + "H" + x1.toFixed(1) + "V" + (H - 1) + "H" + x0.toFixed(1) + "Z ";
      if (r.dhw === true) dhw += p;
      else heat += p;
    });
    const nx = x(now);
    const band = minKw != null ? '<path d="M0 ' + y(maxKw != null ? maxKw : top).toFixed(1) + "H" + W + "V" + y(minKw).toFixed(1) + 'H0Z" fill="rgba(245,238,233,.05)"/><path d="M0 ' + y(minKw).toFixed(1) + "H" + W + '" stroke="rgba(245,238,233,.3)" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>' : "";
    const need = tRow.need != null ? '<path d="M0 ' + y(tRow.need).toFixed(1) + "H" + nx.toFixed(1) + '" stroke="#f5eee9" stroke-opacity=".8" stroke-width="2" stroke-dasharray="5 5" vector-effect="non-scaling-stroke"/>' : "";
    const sw = (c) => '<i class="sw2" style="background:' + c + '"></i>';
    const leg = [
      "<span>" + sw(C.heat) + (dhwOn ? "Heizen" : "Lauf") + "</span>",
      dhwOn ? "<span>" + sw(C.dhw) + "Warmwasser</span>" : "",
      tRow.need != null ? '<span><i class="dash"></i>Ø Bedarf</span>' : "",
      minKw != null ? "<span>" + sw("rgba(245,238,233,.12)") + "Modulation " + fmtNum(minKw, 1) + (maxKw != null ? "–" + fmtNum(maxKw, 1) : "+") + " kW</span>" : ""
    ];
    const t = new Date(now);
    const hhmm = pad(t.getHours()) + ":" + pad(t.getMinutes());
    return (
      '<div class="chead"><div class="ctitle">Brenner heute</div>' + this.legend(leg) + "</div>" +
      '<div class="plot" style="margin-top:10px"><div class="yax" style="height:' + H + 'px"><span>' + fmtNum(top, 0) + "</span><span>" + fmtNum((top * 2) / 3, 0) + "</span><span>" + fmtNum(top / 3, 0) + "</span><span>0</span></div>" +
      '<div class="pwrap" style="height:' + H + 'px"><svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="Brennerläufe heute mit Leistung je Lauf">' +
      band +
      '<path d="M0 ' + (H - 0.5) + "H" + W + '" stroke="rgba(245,238,233,.25)" vector-effect="non-scaling-stroke"/>' +
      (heat ? '<path d="' + heat + '" fill="' + C.heat + '"/>' : "") +
      (dhw ? '<path d="' + dhw + '" fill="' + C.dhw + '"/>' : "") +
      need +
      '<path d="M' + nx.toFixed(1) + " 0V" + H + '" stroke="#f5eee9" stroke-opacity=".5" vector-effect="non-scaling-stroke"/>' +
      '<path d="M' + nx.toFixed(1) + " 0H" + W + "V" + (H - 1) + "H" + nx.toFixed(1) + 'Z" fill="rgba(0,0,0,.18)"/>' +
      "</svg>" +
      '<div class="tnow" style="left:' + ((nx / W) * 100).toFixed(1) + '%">jetzt ' + hhmm + "</div></div></div>" +
      '<div class="xax">' + [0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => "<span>" + h + "</span>").join("") + "</div>" +
      (kws.length ? "" : '<div class="cap" style="margin-top:6px">Leistung je Lauf braucht einen Gaszähler mit Rohwerten je Impuls und die Umrechnung kWh je Einheit.</div>')
    );
  }

  /** Starts je Tag (Säulen) und Laufanteil (Linie, rechte Achse). */
  cycleChart(days, tRow) {
    const list = days.concat([tRow]);
    const W = 600;
    const H = 150;
    const n = list.length;
    const slot = W / Math.max(1, n);
    const bw = Math.max(2, slot - Math.min(10, slot * 0.25));
    const top = 4 * niceMax(Math.max.apply(null, list.map((x) => x.starts).concat([4])) / 4);
    const y = (v) => H - 1 - (v / top) * (H - 8);
    let bars = "";
    let tbar = "";
    let line = "";
    list.forEach((x, i) => {
      const bx = i * slot + (slot - bw) / 2;
      const p = barPath(bx, y(x.starts), bw, H - 1);
      if (x.today) tbar += p;
      else bars += p;
      line += (line ? " L" : "M") + (i * slot + slot / 2).toFixed(1) + " " + (H - 1 - x.share * (H - 8)).toFixed(1);
    });
    const grid = [0.25, 0.5, 0.75].map((f) => "M0 " + (H - 1 - f * (H - 8)).toFixed(1) + " H" + W).join(" ");
    return (
      '<div class="chead"><div class="ctitle">Takten je Tag</div>' +
      this.legend(['<span><i class="sw2" style="background:' + C.starts + '"></i>Starts</span>', '<span><i class="tln" style="border-color:rgba(245,238,233,.85)"></i>Laufanteil</span>']) +
      "</div>" +
      '<div class="plot" style="margin-top:10px"><div class="yax" style="height:' + H + 'px"><span>' + fmtNum(top, 0) + "</span><span>" + fmtNum(top * 0.75, 0) + "</span><span>" + fmtNum(top / 2, 0) + "</span><span>" + fmtNum(top / 4, 0) + "</span><span>0</span></div>" +
      '<div class="pwrap" style="height:' + H + 'px"><svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="Brennerstarts und Laufanteil je Tag">' +
      '<path d="' + grid + '" stroke="rgba(245,238,233,.08)" vector-effect="non-scaling-stroke"/>' +
      '<path d="M0 ' + (H - 0.5) + "H" + W + '" stroke="rgba(245,238,233,.25)" vector-effect="non-scaling-stroke"/>' +
      (bars ? '<path d="' + bars + '" fill="' + C.starts + '"/>' : "") +
      (tbar ? '<path d="' + tbar + '" fill="' + C.starts + '" fill-opacity=".35"/>' : "") +
      '<path d="' + line + '" fill="none" stroke="#f5eee9" stroke-opacity=".85" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
      "</svg></div>" +
      '<div class="yax r" style="height:' + H + 'px"><span>100 %</span><span>75</span><span>50</span><span>25</span><span>0</span></div></div>' +
      this.dayAxis(list, true)
    );
  }

  dayAxis(list, right) {
    const mid = list[Math.floor((list.length - 1) / 2)];
    return (
      '<div class="xax' + (right ? " tr" : "") + '"' + (right ? ' style="padding-right:42px"' : "") + "><span>" + (list.length > 1 ? dayLabel(list[0].start) : "") + "</span><span>" +
      (list.length > 2 ? dayLabel(mid.start) : "") + "</span><span>heute</span></div>"
    );
  }

  /** Verteilung der Lauf- und Pausenlängen (7 Tage). */
  lengths(closed, all) {
    const runMin = closed.map((r) => (r.end - r.start) / MIN);
    // Pausen nur zwischen Läufen, die beide vollständig im Zeitraum liegen.
    const pz = pauses(closed);
    const hl = histogram(runMin, [10, 15, 30]);
    const hp = histogram(pz, [5, 10, 20]);
    const rows = (h, c) => {
      const max = Math.max.apply(null, h.map((x) => x.n).concat([1]));
      const sum = h.reduce((a, x) => a + x.n, 0) || 1;
      return h
        .map(
          (x) =>
            '<div class="epart"><span class="nm">' + esc(x.label) + '</span><span class="bar"><i style="width:' + Math.max(x.n ? 1 : 0, (x.n / max) * 100).toFixed(1) + "%;background:" + c + '"></i></span>' +
            '<span class="val">' + x.n + '</span><span class="pct">' + Math.round((x.n / sum) * 100) + " %</span></div>"
        )
        .join("");
    };
    return (
      '<div class="ctitle">Lauf- und Pausenlängen</div>' +
      '<div class="cap" style="margin-top:2px">letzte ' + RAW_DAYS + " Tage · " + closed.length + " Läufe</div>" +
      '<div class="cap bsub">Laufzeit</div><div class="eparts">' + rows(hl, C.heat) + "</div>" +
      '<div class="cap bsub">Pause</div><div class="eparts">' + rows(hp, C.pause) + "</div>"
    );
  }

  /** Leistung beim Brennen (Gas je Laufstunde) und mittlerer Bedarf je Tag, Modulationsbereich hinterlegt. */
  powerChart(days, tRow, minKw, factor, unit) {
    const head = '<div class="chead"><div class="ctitle">Leistung und Bedarf je Tag</div>';
    if (!factor) return head + '</div><div class="cap" style="margin-top:10px">Für Leistung in kW fehlt die Umrechnung kWh je ' + esc(unit) + " (Einstellungen → Energie).</div>";
    const list = days.concat([tRow]);
    const W = 600;
    const H = 150;
    const slot = W / Math.max(1, list.length);
    const bw = Math.max(2, slot - Math.min(10, slot * 0.25));
    const vals = list.map((x) => Math.max(x.kw || 0, x.need || 0));
    const top = 4 * niceMax(Math.max.apply(null, vals.concat([minKw ? minKw * 1.25 : 0, 1])) / 4);
    const y = (v) => H - 1 - (v / top) * (H - 8);
    let bars = "";
    let tbar = "";
    let line = "";
    let dots = "";
    let tdot = "";
    list.forEach((x, i) => {
      const bx = i * slot + (slot - bw) / 2;
      const cx = (i * slot + slot / 2).toFixed(1);
      if (x.need != null) {
        const p = barPath(bx, y(x.need), bw, H - 1);
        if (x.today) tbar += p;
        else bars += p;
      }
      if (x.kw != null) {
        const d = "M" + cx + " " + y(x.kw).toFixed(1) + "h0 ";
        if (x.today) tdot += d;
        else {
          dots += d;
          line += (line ? " L" : "M") + cx + " " + y(x.kw).toFixed(1);
        }
      }
    });
    const band = minKw != null ? '<path d="M0 0H' + W + "V" + y(minKw).toFixed(1) + 'H0Z" fill="rgba(245,238,233,.05)"/><path d="M0 ' + y(minKw).toFixed(1) + "H" + W + '" stroke="rgba(245,238,233,.3)" stroke-dasharray="3 4" vector-effect="non-scaling-stroke"/>' : "";
    return (
      head +
      this.legend(['<span><i class="sw2" style="background:' + C.heat + ';border-radius:50%"></i>beim Brennen</span>', '<span><i class="sw2" style="background:' + C.need + ';opacity:.45"></i>Bedarf Ø</span>']) +
      "</div>" +
      '<div class="plot" style="margin-top:10px"><div class="yax" style="height:' + H + 'px"><span>' + fmtNum(top, 0) + "</span><span>" + fmtNum(top * 0.75, 0) + "</span><span>" + fmtNum(top / 2, 0) + "</span><span>" + fmtNum(top / 4, 0) + "</span><span>0</span></div>" +
      '<div class="pwrap" style="height:' + H + 'px"><svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="Brennerleistung beim Brennen und mittlerer Bedarf je Tag">' +
      band +
      '<path d="M0 ' + (H - 0.5) + "H" + W + '" stroke="rgba(245,238,233,.25)" vector-effect="non-scaling-stroke"/>' +
      (bars ? '<path d="' + bars + '" fill="' + C.need + '" fill-opacity=".45"/>' : "") +
      (tbar ? '<path d="' + tbar + '" fill="' + C.need + '" fill-opacity=".2"/>' : "") +
      (line ? '<path d="' + line + '" fill="none" stroke="' + C.heat + '" stroke-width="2" vector-effect="non-scaling-stroke"/>' : "") +
      (dots ? '<path d="' + dots + '" stroke="' + C.heat + '" stroke-width="8" stroke-linecap="round" vector-effect="non-scaling-stroke"/>' : "") +
      (tdot ? '<path d="' + tdot + '" stroke="' + C.heat + '" stroke-opacity=".45" stroke-width="8" stroke-linecap="round" vector-effect="non-scaling-stroke"/>' : "") +
      "</svg>" +
      (minKw != null ? '<div class="tband">Modulationsbereich ab ' + fmtNum(minKw, 1) + " kW</div>" : "") +
      "</div></div>" +
      this.dayAxis(list, false)
    );
  }

  /** Effizienz der letzten 7 Tage; Brennwertnutzung und Warmwasser nur mit den passenden Fühlern. */
  efficiency(last7, ctx, runs, dew, factor) {
    const st = this.settings();
    const d = this.data;
    const unit = ctx.unit;
    const gas = last7.reduce((a, x) => a + (x.gas || 0), 0);
    const starts = last7.reduce((a, x) => a + x.starts, 0);
    const hddSum = last7.reduce((a, x) => a + (x.hdd || 0), 0);
    const base = ctx.model ? Math.max(0, expected(ctx.model, 0)) : null;
    const line = (k, v) => "<div><span>" + k + "</span><span>" + v + "</span></div>";
    const todo = (k, what) => line(k, '<span style="color:var(--ink3)">–</span>') + '<div class="cap" style="margin-top:-4px">' + what + "</div>";
    let html = "";
    if (base != null && hddSum > 0.5) html += line("Heizgas je Heizgradtag", fmtNum((gas - base * last7.length) / hddSum, 2) + " " + esc(unit));
    if (starts > 0) html += line("Gas je Brennerstart", fmtNum(gas / starts, 2) + " " + esc(unit));
    if (hddSum > 0.5) html += line("Starts je Heizgradtag", fmtNum(starts / hddSum, 1));
    html += '<div class="bsep"></div>';
    const closed = runs.filter((r) => !r.open);
    if (st.boiler_return_entity) {
      const c = condensing(closed, d.ret, dew);
      html += c ? line("Brennwertnutzung", fmtNum(c.share * 100, 0) + " %") + '<div class="cap" style="margin-top:-4px">Rücklauf unter ' + fmtNum(dew, 0) + " °C · Ø " + fmtNum(c.mean, 1) + " °C beim Brennen</div>" : todo("Brennwertnutzung", "Noch keine Werte vom Kesselrücklauf");
    } else html += todo("Brennwertnutzung", "Fühler Kesselrücklauf zuordnen");
    if (st.dhw_flow_entity) {
      const a = allocateGas(closed, d.gas5);
      const all = a.reduce((x, r) => x + r.gas5, 0);
      const ww = a.filter((r) => r.dhw === true).reduce((x, r) => x + r.gas5, 0);
      html += all > 0 ? line("Anteil Warmwasser", fmtNum((ww / all) * 100, 0) + " %") + '<div class="cap" style="margin-top:-4px">am Gas der Brennerläufe · ' + a.filter((r) => r.dhw === true).length + " Ladungen</div>" : todo("Anteil Warmwasser", "Noch keine Werte von der Speicherladeleitung");
    } else html += todo("Anteil Warmwasser", "Fühler Speicherladeleitung zuordnen");
    return '<div class="ctitle">Effizienz</div><div class="cap" style="margin-top:2px">letzte ' + last7.length + " Tage</div>" + '<div class="estats" style="margin-top:12px">' + html + "</div>";
  }
}

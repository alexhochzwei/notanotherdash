// Tab „Heizkreise“ in „Gas – Analyse“: Vor- und Rücklauf der Heizkreise A und B.
// Daten aus der HA-Instanz: Statistik der Fühler (5 Minuten für heute und 7 Tage, Stunde für 30 Tage),
// Außentemperatur (Stundenstatistik) und Verlauf „Brenner an“. Keine eigene Speicherung.

import { esc, pad, localMidnight } from "./util.js";
import { fmtNum } from "./model.js";
import { CONDENSING_DEFAULT, runsFromHistory } from "./burnercalc.js";
import { pairRows, summary, daily, heatingCurve, curveAt, burnerSplit, belowDew, tempAxis, spreadHint, ACTIVE_K } from "./circuitcalc.js";

const MIN = 60000;
const RAW_DAYS = 7;
const STALE_MS = 5 * MIN;

/** Heizkreise mit ihren Einstellungen; Farben: A orange, B grün. */
export const CIRCUITS = [
  { key: "a", name: "Heizkreis A", flow: "circuit_a_flow_entity", ret: "circuit_a_return_entity", color: "#e0683a" },
  { key: "b", name: "Heizkreis B", flow: "circuit_b_flow_entity", ret: "circuit_b_return_entity", color: "#2f9e7e" }
];

function num(v) {
  const f = parseFloat(v);
  return isFinite(f) ? f : null;
}

function dayLabel(ms) {
  return new Date(ms).toLocaleDateString("de-DE", { day: "numeric", month: "short" });
}

export class CircuitTab {
  constructor(view) {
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

  /** Kreise mit Vor- und Rücklauf. */
  circuits() {
    const st = this.settings();
    return CIRCUITS.filter((c) => st[c.flow] && st[c.ret]);
  }

  enabled() {
    return this.circuits().length > 0;
  }

  async ensure(force) {
    if (!this.enabled() || this.loading) return;
    if (!force && this.data && Date.now() - this.data.at < STALE_MS) return;
    await this.load();
  }

  async load() {
    const st = this.settings();
    this.loading = true;
    const now = Date.now();
    const fromRaw = localMidnight(now, -RAW_DAYS);
    const fromChart = localMidnight(now, -this.view.chartDays);
    const ids = [];
    this.circuits().forEach((c) => ids.push(st[c.flow], st[c.ret]));
    const outId = st.outdoor_temp_entity || st.energy_temp_entity;
    const r = await Promise.all([
      this.view.stats(ids, "5minute", fromRaw, now, ["mean"]),
      this.view.stats(outId ? ids.concat([outId]) : ids, "hour", fromChart, now, ["mean"]),
      st.burner_entity ? this.view.burner.history([st.burner_entity], fromRaw, now) : {}
    ]);
    this.loading = false;
    const d = { at: now, five: {}, hour: {}, out: outId ? r[1][outId] || [] : [], runs: [] };
    this.circuits().forEach((c) => {
      d.five[c.key] = pairRows(r[0][st[c.flow]], r[0][st[c.ret]]);
      d.hour[c.key] = pairRows(r[1][st[c.flow]], r[1][st[c.ret]]);
    });
    if (st.burner_entity) d.runs = runsFromHistory(r[2][st.burner_entity] || [], fromRaw, now);
    this.data = d;
    this.view.render();
  }

  render(ctx) {
    if (!this.data) return '<div class="ehint small">Daten der Heizkreise werden geladen …</div>';
    const st = this.settings();
    const d = this.data;
    const now = ctx.now;
    const states = this.hass.states;
    const list = this.circuits();
    const fromRaw = localMidnight(now, -RAW_DAYS);
    const dew = num(st.condensing_temp) || CONDENSING_DEFAULT;
    const live = (id) => (id && states[id] ? num(states[id].state) : null);

    const kpi = (cap, val, u, sub, color) =>
      '<div class="card kpi"><div class="cap">' + cap + '</div><div class="v"' + (color ? ' style="color:' + color + '"' : "") + ">" + val + (u ? "<small>" + esc(u) + "</small>" : "") + '</div><div class="s">' + sub + "</div></div>";
    let kpis = "";
    const info = list.map((c) => {
      const five = (d.five[c.key] || []).filter((p) => p.t >= fromRaw);
      const s7 = summary(five);
      const vl = live(st[c.flow]);
      const rl = live(st[c.ret]);
      kpis +=
        kpi(c.name + " · jetzt", vl != null && rl != null ? fmtNum(vl - rl, 1) : "–", "K", "VL " + (vl != null ? fmtNum(vl, 1) + "°" : "–") + " · RL " + (rl != null ? fmtNum(rl, 1) + "°" : "–"), c.color) +
        kpi(c.name + " · Ø 7 Tage", s7 ? fmtNum(s7.spread, 1) : "–", "K", s7 ? "VL " + fmtNum(s7.flow, 1) + "° · RL " + fmtNum(s7.ret, 1) + "°" : "noch keine Werte");
      return { c: c, five: five, s7: s7, curve: heatingCurve(d.hour[c.key], d.out), days: daily(d.hour[c.key]), split: burnerSplit(five, d.runs), dew: belowDew(five, dew) };
    });

    return (
      '<div class="ekpis">' + kpis + "</div>" +
      '<div class="erow one"><div class="card">' + this.todayChart(list, d, now) + "</div></div>" +
      '<div class="erow half"><div class="card">' + this.spreadChart(info, now) + "</div>" +
      '<div class="card escatter">' + this.curveChart(info) + "</div></div>" +
      '<div class="erow one"><div class="card">' + this.evaluation(info, dew, !!st.burner_entity) + "</div></div>"
    );
  }

  legend(items) {
    return '<div class="leg">' + items.join("") + "</div>";
  }

  legendCircuits(list) {
    return this.legend(
      list
        .map((c) => '<span><i class="tln" style="border-color:' + c.color + '"></i>' + esc(c.name) + "</span>")
        .concat(['<span><i class="dash"></i>Rücklauf</span>'])
    );
  }

  yax(ax, H, unit) {
    let s = "";
    for (let k = ax.n; k >= 0; k--) s += "<span>" + (ax.lo + k * ax.step) + (k === ax.n && unit ? unit : "") + "</span>";
    return '<div class="yax" style="height:' + H + 'px">' + s + "</div>";
  }

  /** Heute: Vorlauf (Linie) und Rücklauf (gestrichelt) je Kreis, Brennerläufe hinterlegt. */
  todayChart(list, d, now) {
    const W = 1440;
    const H = 170;
    const day0 = localMidnight(now);
    const rows = {};
    const vals = [];
    list.forEach((c) => {
      rows[c.key] = (d.five[c.key] || []).filter((p) => p.t >= day0);
      rows[c.key].forEach((p) => vals.push(p.flow, p.ret));
    });
    const head = '<div class="chead"><div class="ctitle">Vor- und Rücklauf heute</div>' + this.legendCircuits(list) + "</div>";
    if (!vals.length) return head + '<div class="cap" style="margin-top:10px">Noch keine Werte für heute. Die Fühler brauchen eine Langzeitstatistik (state_class: measurement).</div>';
    const ax = tempAxis(Math.min.apply(null, vals), Math.max.apply(null, vals));
    const y = (v) => H - 1 - ((v - ax.lo) / (ax.hi - ax.lo)) * (H - 8);
    const x = (t) => Math.max(0, Math.min(W, (t - day0) / MIN));
    const line = (pts, k) => {
      let s = "";
      let prev = null;
      pts.forEach((p) => {
        // Lücken über 20 min nicht verbinden.
        s += (prev != null && p.t - prev <= 20 * MIN ? " L" : "M") + (x(p.t) + 2.5).toFixed(1) + " " + y(p[k]).toFixed(1);
        prev = p.t;
      });
      return s;
    };
    let paths = "";
    list.forEach((c) => {
      const pts = rows[c.key];
      if (!pts.length) return;
      paths += '<path d="' + line(pts, "ret") + '" fill="none" stroke="' + c.color + '" stroke-opacity=".75" stroke-width="2" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>';
      paths += '<path d="' + line(pts, "flow") + '" fill="none" stroke="' + c.color + '" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>';
    });
    let burn = "";
    (d.runs || []).forEach((r) => {
      if (r.end <= day0) return;
      const x0 = x(Math.max(r.start, day0));
      burn += "M" + x0.toFixed(1) + " 0H" + Math.max(x0 + 1, x(r.end)).toFixed(1) + "V" + H + "H" + x0.toFixed(1) + "Z ";
    });
    const nx = x(now);
    const grid = [];
    for (let k = 1; k < ax.n; k++) grid.push("M0 " + y(ax.lo + k * ax.step).toFixed(1) + " H" + W);
    const t = new Date(now);
    return (
      head +
      '<div class="plot" style="margin-top:10px">' + this.yax(ax, H, "°") +
      '<div class="pwrap" style="height:' + H + 'px"><svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="Vor- und Rücklauftemperaturen heute">' +
      (burn ? '<path d="' + burn + '" fill="rgba(224,104,58,.13)"/>' : "") +
      '<path d="' + grid.join(" ") + '" stroke="rgba(245,238,233,.08)" vector-effect="non-scaling-stroke"/>' +
      paths +
      '<path d="M' + nx.toFixed(1) + " 0V" + H + '" stroke="#f5eee9" stroke-opacity=".5" vector-effect="non-scaling-stroke"/>' +
      "</svg>" +
      '<div class="tnow" style="left:' + ((nx / W) * 100).toFixed(1) + '%">jetzt ' + pad(t.getHours()) + ":" + pad(t.getMinutes()) + "</div></div></div>" +
      '<div class="xax">' + [0, 3, 6, 9, 12, 15, 18, 21, 24].map((h) => "<span>" + h + "</span>").join("") + "</div>" +
      (burn ? '<div class="cap expl" style="margin-top:6px">Hinterlegt: Brenner an</div>' : "")
    );
  }

  /** Spreizung je Tag (Mittel über die Stunden mit Betrieb). */
  spreadChart(info, now) {
    const W = 600;
    const H = 150;
    const days = this.view.chartDays;
    const from = localMidnight(now, -days);
    const head =
      '<div class="chead"><div class="ctitle">Spreizung je Tag</div>' +
      this.legend(info.map((i) => '<span><i class="tln" style="border-color:' + i.c.color + '"></i>' + esc(i.c.name.replace("Heizkreis ", "")) + "</span>")) +
      "</div>";
    const vals = [];
    info.forEach((i) => i.days.forEach((x) => vals.push(x.spread)));
    if (!vals.length) return head + '<div class="cap" style="margin-top:10px">Noch keine Tage mit Werten.</div>';
    const ax = tempAxis(0, Math.max.apply(null, vals));
    const y = (v) => H - 1 - ((v - ax.lo) / (ax.hi - ax.lo)) * (H - 8);
    const slot = W / (days + 1);
    const xi = (start) => (Math.round((start - from) / 86400000) + 0.5) * slot;
    let paths = "";
    info.forEach((i) => {
      let s = "";
      let dots = "";
      let prev = null;
      i.days.filter((x) => x.start >= from).forEach((x) => {
        const cx = xi(x.start).toFixed(1);
        const cy = y(x.spread).toFixed(1);
        s += (prev != null && x.start - prev <= 1.5 * 86400000 ? " L" : "M") + cx + " " + cy;
        dots += "M" + cx + " " + cy + "h0 ";
        prev = x.start;
      });
      paths +=
        '<path d="' + s + '" fill="none" stroke="' + i.c.color + '" stroke-width="2" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
        '<path d="' + dots + '" stroke="' + i.c.color + '" stroke-width="6" stroke-linecap="round" vector-effect="non-scaling-stroke"/>';
    });
    const grid = [];
    for (let k = 1; k < ax.n; k++) grid.push("M0 " + y(ax.lo + k * ax.step).toFixed(1) + " H" + W);
    return (
      head +
      '<div class="plot" style="margin-top:10px">' + this.yax(ax, H, " K") +
      '<div class="pwrap" style="height:' + H + 'px"><svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="Spreizung je Tag">' +
      '<path d="' + grid.join(" ") + '" stroke="rgba(245,238,233,.08)" vector-effect="non-scaling-stroke"/>' +
      '<path d="M0 ' + (H - 0.5) + "H" + W + '" stroke="rgba(245,238,233,.25)" vector-effect="non-scaling-stroke"/>' +
      paths +
      "</svg></div></div>" +
      '<div class="xax"><span>' + dayLabel(from) + "</span><span>" + dayLabel(localMidnight(now, -Math.round(days / 2))) + "</span><span>heute</span></div>"
    );
  }

  /** Heizkurve: Vorlauf gegen Außentemperatur (Stundenmittel), mit Ausgleichsgerade je Kreis. */
  curveChart(info) {
    const head = '<div class="ctitle">Heizkurve (gemessen)</div>';
    const curves = info.filter((i) => i.curve);
    if (!curves.length)
      return head + '<div class="cap" style="margin-top:8px">Braucht die Außentemperatur (Einstellungen → Darstellung oder Energie) und mindestens 12 Stunden Heizbetrieb bei unterschiedlichen Außentemperaturen.</div>';
    const W = 440;
    const H = 190;
    const outs = [];
    const flows = [];
    curves.forEach((i) => i.curve.pts.forEach((p) => (outs.push(p.out), flows.push(p.flow))));
    const xa = tempAxis(Math.min.apply(null, outs), Math.max.apply(null, outs));
    const ya = tempAxis(Math.min.apply(null, flows), Math.max.apply(null, flows));
    const sx = (v) => 26 + ((v - xa.lo) / (xa.hi - xa.lo)) * (W - 32);
    const sy = (v) => H - 14 - ((v - ya.lo) / (ya.hi - ya.lo)) * (H - 22);
    let svg = "";
    curves.forEach((i) => {
      let dots = "";
      i.curve.pts.forEach((p) => (dots += "M" + sx(p.out).toFixed(1) + " " + sy(p.flow).toFixed(1) + "h0 "));
      svg += '<path d="' + dots + '" stroke="' + i.c.color + '" stroke-opacity=".35" stroke-width="3.5" stroke-linecap="round"/>';
      const a = i.curve.min;
      const b = i.curve.max;
      svg += '<path d="M' + sx(a).toFixed(1) + " " + sy(curveAt(i.curve, a)).toFixed(1) + " L" + sx(b).toFixed(1) + " " + sy(curveAt(i.curve, b)).toFixed(1) + '" stroke="' + i.c.color + '" stroke-width="2.5"/>';
    });
    return (
      head +
      '<svg width="100%" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Vorlauf gegen Außentemperatur">' +
      '<path d="M26 ' + (H - 13.5) + " H" + W + '" stroke="rgba(245,238,233,.25)"/>' +
      '<text class="tk" x="0" y="' + (sy(ya.hi) + 4).toFixed(0) + '">' + ya.hi + '°</text><text class="tk" x="0" y="' + (sy(ya.lo) + 4).toFixed(0) + '">' + ya.lo + "°</text>" +
      '<text class="tk" x="26" y="' + H + '">' + xa.lo + '°</text><text class="tk" x="' + (W - 22) + '" y="' + H + '">' + xa.hi + "°</text>" +
      svg +
      "</svg>" +
      '<div class="cap" style="text-align:right">Außentemperatur · je Punkt eine Stunde mit Heizbetrieb</div>'
    );
  }

  /** Kennzahlen je Kreis über 7 bzw. 30 Tage. */
  evaluation(info, dew, hasBurner) {
    const line = (k, v) => "<div><span>" + k + "</span><span>" + v + "</span></div>";
    const dash = '<span style="color:var(--ink3)">–</span>';
    const cols = info
      .map((i) => {
        let h = '<div class="ctitle" style="color:' + i.c.color + '">' + esc(i.c.name) + "</div>";
        h += '<div class="estats" style="margin-top:10px">';
        h += line("Ø Vorlauf / Rücklauf", i.s7 ? fmtNum(i.s7.flow, 1) + "° / " + fmtNum(i.s7.ret, 1) + "°" : dash);
        h += line("Ø Spreizung", i.s7 ? fmtNum(i.s7.spread, 1) + " K" : dash);
        h += line("In Betrieb", i.s7 ? fmtNum(i.s7.share * 100, 0) + " % der Zeit" : dash);
        if (hasBurner)
          h += line("Vorlauf Brenner an / aus", i.split ? fmtNum(i.split.on.flow, 1) + "° / " + fmtNum(i.split.off.flow, 1) + "°" : dash) +
            line("Spreizung Brenner an / aus", i.split ? fmtNum(i.split.on.spread, 1) + " / " + fmtNum(i.split.off.spread, 1) + " K" : dash);
        h += line("Rücklauf unter " + fmtNum(dew, 0) + " °C", i.dew != null ? fmtNum(i.dew * 100, 0) + " %" : dash);
        h += '<div class="bsep"></div>';
        h += line("Vorlauf bei 0 °C außen", i.curve ? fmtNum(curveAt(i.curve, 0), 1) + " °C" : dash);
        h += line("Vorlauf bei −10 °C außen", i.curve ? fmtNum(curveAt(i.curve, -10), 1) + " °C" : dash);
        h += line("Steigung", i.curve ? "+" + fmtNum(i.curve.slope, 2) + " K je K kälter" : dash);
        h += line("Passgenauigkeit (R²)", i.curve ? fmtNum(i.curve.r2, 2) + " · " + i.curve.n + " h" : dash);
        h += "</div>";
        const hint = i.s7 ? spreadHint(i.s7.spread) : "";
        if (hint) h += '<div class="cap" style="margin-top:10px">' + hint + "</div>";
        return '<div class="ccol">' + h + "</div>";
      })
      .join("");
    return (
      '<div class="chead"><div class="ctitle">Auswertung</div></div>' +
      '<div class="cap" style="margin-top:2px">letzte ' + RAW_DAYS + " Tage, Heizkurve " + this.view.chartDays + " Tage · nur Zeiten mit Betrieb (Spreizung ab " + fmtNum(ACTIVE_K, 1) + " K)</div>" +
      '<div class="ccols">' + cols + "</div>"
    );
  }
}

// Tab „Warmwasser“ in „Gas – Analyse“: Speicherverlauf mit Ladefenstern und Zapfungen,
// Wärmeverlust des Speichers und Tagesbilanz (Ladung = Entnahme + Verlust + Änderung des Inhalts).
// Daten aus der HA-Instanz: 5-Minuten-Statistik von Speicher, Ladeleitung und Raumfühler. Keine eigene Speicherung.

import { esc, pad, localMidnight } from "./util.js";
import { fmtNum } from "./model.js";
import { energyFactor } from "./burnercalc.js";
import { tempAxis } from "./circuitcalc.js";
import { toPts, settle, loadWindows, lossModel, drawEvents, balance, litersAt40, ROOM_DEFAULT } from "./dhwcalc.js";

const MIN = 60000;
const HOUR = 3600000;
const DAY = 86400000;
const RAW_DAYS = 7;
const STALE_MS = 5 * MIN;
const C = { tank: "#c9a6ff", load: "#f2a65a", draw: "#6ea8ff", loss: "rgba(245,238,233,.35)" };

function num(v) {
  const f = parseFloat(v);
  return isFinite(f) ? f : null;
}

function hm(ms) {
  const d = new Date(ms);
  return pad(d.getHours()) + ":" + pad(d.getMinutes());
}

function dayLabel(ms) {
  return new Date(ms).toLocaleDateString("de-DE", { weekday: "short", day: "numeric" });
}

export class DhwTab {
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

  enabled() {
    return !!this.settings().dhw_tank_entity;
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
    const from = localMidnight(now, -RAW_DAYS);
    const ids = [st.dhw_tank_entity, st.dhw_flow_entity, st.dhw_room_entity].filter(Boolean);
    let r = {};
    try {
      r = await this.view.stats(ids, "5minute", from, now, ["mean"]);
    } finally {
      this.loading = false;
    }
    const vol = num(st.dhw_volume_l) || 200;
    const tank = settle(toPts(r[st.dhw_tank_entity]));
    const load = st.dhw_flow_entity ? toPts(r[st.dhw_flow_entity]) : [];
    const room = st.dhw_room_entity ? toPts(r[st.dhw_room_entity]) : [];
    const windows = load.length ? loadWindows(tank, load, vol) : [];
    const loss = lossModel(tank, room, windows, vol);
    const ua = loss ? loss.ua : null;
    this.data = {
      at: now,
      vol: vol,
      tank: tank,
      load: load,
      room: room,
      windows: windows,
      loss: loss,
      draws: drawEvents(tank, room, windows, ua, vol)
    };
    this.view.render();
  }

  render(ctx) {
    const st = this.settings();
    if (!this.data) return '<div class="ehint small">Speicherdaten werden geladen …</div>';
    const d = this.data;
    const now = ctx.now;
    const states = this.hass.states;
    const live = (id) => (id && states[id] ? num(states[id].state) : null);
    if (!d.tank.length)
      return '<div class="ehint small">Der Speicherfühler hat noch keine Werte in der Statistik. Die erste Stunde nach dem Anbringen zählt nicht, weil der Fühler erst die Temperatur annehmen muss.</div>';

    const ua = d.loss ? d.loss.ua : null;
    const gs = st.gas_entity && states[st.gas_entity];
    const unit = gs ? gs.attributes.unit_of_measurement || "m³" : "m³";
    const factor = energyFactor(st.gas_kwh_per_unit, unit);
    const eff = (num(st.boiler_efficiency) || 95) / 100;
    const toGas = (kwh) => (kwh != null && factor ? kwh / eff / factor : null);

    const tNow = live(st.dhw_tank_entity);
    const rNow = live(st.dhw_room_entity);
    const loading = d.windows.length && d.windows[d.windows.length - 1].end >= now - 10 * MIN;
    const lastWin = d.windows.length ? d.windows[d.windows.length - 1] : null;
    const b24 = balance(d.tank, d.room, d.windows, ua, d.vol, now - DAY, now);
    const wNow = ua != null && tNow != null ? ua * (tNow - (rNow != null ? rNow : ROOM_DEFAULT)) : null;

    const kpi = (cap, val, u, sub, color) =>
      '<div class="card kpi"><div class="cap">' + cap + '</div><div class="v"' + (color ? ' style="color:' + color + '"' : "") + ">" + val + (u ? "<small>" + esc(u) + "</small>" : "") + '</div><div class="s">' + sub + "</div></div>";
    const g24 = b24 ? toGas(b24.load) : null;
    const kpis =
      kpi("Speicher jetzt", tNow != null ? fmtNum(tNow, 1) : "–", "°C", loading ? "lädt gerade" : lastWin ? "letzte Ladung " + hm(lastWin.start) : "keine Ladung erkannt", C.tank) +
      kpi("Ladung · 24 h", b24 ? fmtNum(b24.load, 1) : "–", "kWh", b24 ? b24.loads + (b24.loads === 1 ? " Ladefenster" : " Ladefenster") + (g24 != null ? " · ≈ " + fmtNum(g24, 2) + " " + esc(unit) + " Gas" : "") : "zu wenig Werte") +
      kpi(
        "Entnahme · 24 h",
        b24 && b24.draw != null ? fmtNum(b24.draw, 1) : "–",
        "kWh",
        b24 && b24.draw != null ? "≈ " + fmtNum(litersAt40(b24.draw), 0) + " l bei 40 °C" : "braucht den Wärmeverlust",
        C.draw
      ) +
      kpi("Wärmeverlust", wNow != null ? fmtNum(wNow, 0) : "–", "W", ua != null ? fmtNum((wNow || 0) * 0.024, 2) + " kWh/Tag · " + fmtNum(ua, 2) + " W/K" : "wird gelernt (ruhige Stunden ohne Zapfung)");

    return (
      '<div class="ekpis">' + kpis + "</div>" +
      '<div class="erow one"><div class="card">' + this.chart(d, now) + "</div></div>" +
      '<div class="erow half"><div class="card">' + this.days(d, ua, now) + "</div>" +
      '<div class="card">' + this.windowList(d, now, toGas, unit) + "</div></div>" +
      '<div class="erow one"><div class="card">' + this.lossCard(d, ua, rNow) + "</div></div>"
    );
  }

  legend(items) {
    return '<div class="leg">' + items.join("") + "</div>";
  }

  yax(ax, H, unit) {
    let s = "";
    for (let k = ax.n; k >= 0; k--) s += "<span>" + (ax.lo + k * ax.step) + (k === ax.n && unit ? unit : "") + "</span>";
    return '<div class="yax" style="height:' + H + 'px">' + s + "</div>";
  }

  /** Letzte 24 Stunden: Speicher (Linie), Ladeleitung (gestrichelt), Ladefenster hinterlegt, Zapfungen als Marken. */
  chart(d, now) {
    const W = 1440;
    const H = 180;
    const from = now - DAY;
    const tank = d.tank.filter((p) => p.t >= from);
    const load = d.load.filter((p) => p.t >= from);
    const head =
      '<div class="chead"><div class="ctitle">Speicher · letzte 24 Stunden</div>' +
      this.legend([
        '<span><i class="tln" style="border-color:' + C.tank + '"></i>Speicher</span>',
        load.length ? '<span><i class="dash" style="border-color:' + C.load + '"></i>Ladeleitung</span>' : "",
        '<span><i class="tln" style="border-color:' + C.draw + ';border-top-width:6px;width:6px"></i>Zapfung</span>'
      ]) +
      "</div>";
    if (tank.length < 2) return head + '<div class="cap" style="margin-top:10px">Noch zu wenig Werte.</div>';
    const vals = tank.map((p) => p.v).concat(load.map((p) => p.v));
    const ax = tempAxis(Math.min.apply(null, vals), Math.max.apply(null, vals));
    const y = (v) => H - 1 - ((v - ax.lo) / (ax.hi - ax.lo)) * (H - 8);
    const x = (t) => Math.max(0, Math.min(W, (t - from) / MIN));
    const line = (pts) => {
      let s = "";
      let prev = null;
      pts.forEach((p) => {
        s += (prev != null && p.t - prev <= 20 * MIN ? " L" : "M") + (x(p.t) + 2.5).toFixed(1) + " " + y(p.v).toFixed(1);
        prev = p.t;
      });
      return s;
    };
    let wins = "";
    d.windows.forEach((w) => {
      if (w.end <= from) return;
      const x0 = x(Math.max(w.start, from));
      wins += "M" + x0.toFixed(1) + " 0H" + Math.max(x0 + 2, x(w.end)).toFixed(1) + "V" + H + "H" + x0.toFixed(1) + "Z ";
    });
    let draws = "";
    d.draws.forEach((e) => {
      if (e.end <= from) return;
      const x0 = x(e.start);
      draws += "M" + x0.toFixed(1) + " " + (H - 10) + "H" + Math.max(x0 + 6, x(e.end)).toFixed(1) + "V" + H + "H" + x0.toFixed(1) + "Z ";
    });
    const grid = [];
    for (let k = 1; k < ax.n; k++) grid.push("M0 " + y(ax.lo + k * ax.step).toFixed(1) + " H" + W);
    // Stundenmarken alle 3 Stunden, an vollen Stunden ausgerichtet.
    const ticks = [];
    const first = Math.ceil(from / (3 * HOUR)) * 3 * HOUR;
    for (let t = first; t <= now; t += 3 * HOUR) ticks.push(t);
    return (
      head +
      '<div class="plot" style="margin-top:10px">' + this.yax(ax, H, "°") +
      '<div class="pwrap" style="height:' + H + 'px"><svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="Speichertemperatur der letzten 24 Stunden mit Ladefenstern">' +
      (wins ? '<path d="' + wins + '" fill="rgba(242,166,90,.16)"/>' : "") +
      '<path d="' + grid.join(" ") + '" stroke="rgba(245,238,233,.08)" vector-effect="non-scaling-stroke"/>' +
      (load.length ? '<path d="' + line(load) + '" fill="none" stroke="' + C.load + '" stroke-opacity=".8" stroke-width="2" stroke-dasharray="5 4" vector-effect="non-scaling-stroke"/>' : "") +
      '<path d="' + line(tank) + '" fill="none" stroke="' + C.tank + '" stroke-width="2.5" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
      (draws ? '<path d="' + draws + '" fill="' + C.draw + '"/>' : "") +
      "</svg></div></div>" +
      '<div class="xax" style="position:relative;height:16px">' +
      ticks.map((t) => '<span style="position:absolute;left:' + ((x(t) / W) * 100).toFixed(1) + '%;transform:translateX(-50%)">' + new Date(t).getHours() + "</span>").join("") +
      "</div>" +
      '<div class="cap expl" style="margin-top:6px">Hinterlegt: Ladefenster (Ladeleitung mindestens 5 K wärmer als der Speicher). Blau: Zapfungen, erkannt am schnellen Abfall.</div>'
    );
  }

  /** Bilanz je Tag: Ladung, aufgeteilt in Entnahme und Verlust. */
  days(d, ua, now) {
    const head =
      '<div class="chead"><div class="ctitle">Bilanz je Tag</div>' +
      this.legend(['<span><i class="tln" style="border-color:' + C.draw + '"></i>Entnahme</span>', '<span><i class="tln" style="border-color:' + C.loss + '"></i>Verlust</span>']) +
      "</div>";
    const rows = [];
    for (let k = RAW_DAYS - 1; k >= 0; k--) {
      const a = localMidnight(now, -k);
      const b = Math.min(now, localMidnight(now, -k + 1));
      const bal = balance(d.tank, d.room, d.windows, ua, d.vol, a, b);
      // Nur Tage, die der Fühler weitgehend abdeckt.
      if (bal && bal.to - bal.from >= 0.9 * (b - a)) rows.push({ start: a, bal: bal, today: k === 0 });
    }
    if (!rows.length) return head + '<div class="cap" style="margin-top:10px">Die Bilanz gibt es ab dem ersten vollen Tag mit Speicherwerten.</div>';
    const H = 140;
    const max = Math.max.apply(null, rows.map((r) => Math.max(r.bal.load, (r.bal.draw || 0) + (r.bal.loss || 0))).concat([1]));
    const top = Math.ceil(max);
    const y = (v) => (v / top) * (H - 6);
    const bw = 100 / RAW_DAYS;
    let bars = "";
    rows.forEach((r, i) => {
      const x = (i + 0.2) * bw;
      const w = bw * 0.6;
      const loss = r.bal.loss || 0;
      const draw = r.bal.draw || 0;
      bars +=
        '<rect x="' + x.toFixed(2) + '" y="' + (H - y(loss)).toFixed(1) + '" width="' + w.toFixed(2) + '" height="' + y(loss).toFixed(1) + '" fill="' + C.loss + '"/>' +
        '<rect x="' + x.toFixed(2) + '" y="' + (H - y(loss) - y(draw)).toFixed(1) + '" width="' + w.toFixed(2) + '" height="' + y(draw).toFixed(1) + '" fill="' + C.draw + '"' + (r.today ? ' fill-opacity=".55"' : "") + "/>";
    });
    const line = (k, v) => "<div><span>" + k + "</span><span>" + v + "</span></div>";
    const full = rows.filter((r) => !r.today);
    const avg = (f) => (full.length ? full.reduce((a, r) => a + (f(r.bal) || 0), 0) / full.length : null);
    return (
      head +
      '<div class="plot" style="margin-top:10px"><div class="yax" style="height:' + H + 'px"><span>' + top + " kWh</span><span>" + fmtNum(top / 2, 1) + "</span><span>0</span></div>" +
      '<div class="pwrap" style="height:' + H + 'px"><svg viewBox="0 0 100 ' + H + '" preserveAspectRatio="none" role="img" aria-label="Warmwasser-Bilanz je Tag">' + bars + "</svg></div></div>" +
      '<div class="xax">' + rows.map((r) => "<span>" + (r.today ? "heute" : dayLabel(r.start)) + "</span>").join("") + "</div>" +
      (full.length
        ? '<div class="estats" style="margin-top:12px">' +
          line("Ø Ladung je Tag", fmtNum(avg((b) => b.load), 1) + " kWh") +
          line("Ø Entnahme je Tag", ua != null ? fmtNum(avg((b) => b.draw), 1) + " kWh · ≈ " + fmtNum(litersAt40(avg((b) => b.draw)), 0) + " l bei 40 °C" : "–") +
          line("Ø Verlust je Tag", ua != null ? fmtNum(avg((b) => b.loss), 1) + " kWh" : "–") +
          "</div>"
        : "")
    );
  }

  /** Ladefenster der letzten 24 Stunden. */
  windowList(d, now, toGas, unit) {
    const list = d.windows.filter((w) => w.start >= now - DAY).reverse();
    let h = '<div class="ctitle">Ladefenster · letzte 24 Stunden</div>';
    if (!list.length) return h + '<div class="cap" style="margin-top:10px">Keine Ladung erkannt.</div>';
    h += '<div class="estats" style="margin-top:10px">';
    list.slice(0, 8).forEach((w) => {
      const g = toGas(w.kwh);
      h +=
        "<div><span>" + hm(w.start) + "–" + hm(w.end) + " · " + Math.round((w.end - w.start) / MIN) + " min</span><span>+" + fmtNum(w.rise, 1) + " K · " + fmtNum(w.kwh, 2) + " kWh" +
        (g != null ? " · " + fmtNum(g, 2) + " " + esc(unit) : "") + "</span></div>";
    });
    return h + "</div>";
  }

  /** Wärmeverlust: Verlustwert, Abkühlrate und wie belastbar die Schätzung ist. */
  lossCard(d, ua, rNow) {
    const st = this.settings();
    const line = (k, v) => "<div><span>" + k + "</span><span>" + v + "</span></div>";
    let h = '<div class="ctitle">Wärmeverlust des Speichers</div>';
    if (!d.loss)
      return (
        h +
        '<div class="cap" style="margin-top:10px">Noch nicht genug ruhige Zeit. Gebraucht werden Abschnitte von mindestens 2 Stunden ohne Ladung und ohne Zapfung, meist nachts. Danach steht hier, wie viel Wärme der Speicher von selbst verliert.</div>'
      );
    const segs = d.loss.segments;
    const rate = segs.reduce((a, s) => a + s.rate * s.hours, 0) / d.loss.hours;
    return (
      h +
      '<div class="estats" style="margin-top:10px">' +
      line("Verlustwert", fmtNum(ua, 2) + " W/K") +
      line("Abkühlung ohne Zapfung", fmtNum(-rate, 2) + " K/h") +
      line("Gelernt aus", segs.length + (segs.length === 1 ? " Abschnitt" : " Abschnitten") + ", " + fmtNum(d.loss.hours, 1) + " h") +
      line("Raumtemperatur", st.dhw_room_entity ? (rNow != null ? fmtNum(rNow, 1) + " °C (gemessen)" : "–") : ROOM_DEFAULT + " °C (angenommen)") +
      "</div>" +
      '<div class="cap expl" style="margin-top:10px">Verlust = Abkühlrate × Speicherinhalt, geteilt durch den Abstand zur Raumtemperatur. Entnahme = Ladung − Verlust − Änderung des Speicherinhalts. Der Fühler misst eine Stelle des Speichers (z. B. oben im Deckel) und sieht die Schichtung nur dort; über einen ganzen Tag gleicht sich das aus, einzelne Zapfungen sind eine untere Schätzung.</div>'
    );
  }
}

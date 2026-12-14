// Raumansicht: liegt als Blatt über der Übersicht.
// Ein Tipp schaltet, Ziehen stellt ein; gesendet wird beim Loslassen.
// Während einer Geste wird nicht neu gezeichnet, damit der Finger nicht „springt“.

import { esc, pad, setHtml } from "./util.js";
import { icon } from "./icons.js";
import { liveTail } from "./energycalc.js";
import {
  roomSummary,
  fmtNum,
  lightInfo,
  coverInfo,
  coverGroup,
  coverText,
  climateModes,
  climateRange,
  snap,
  historyPoints,
  graphPaths,
  shortName,
  deviceState,
  planWindow,
  fmtMin,
  watts,
  restartOffered,
  fmtEuro,
  meterParents,
  meterDescendants,
  HVAC_LABEL,
  PRESET_LABEL
} from "./model.js";

const DRAG_START_PX = 8;
const LONG_PRESS_MS = 550;
const SWATCHES = [["Rot", 0, 85], ["Orange", 28, 90], ["Gelb", 48, 80], ["Grün", 120, 70], ["Türkis", 178, 70], ["Blau", 220, 80], ["Lila", 272, 70], ["Pink", 320, 65]];
const DIAL = { cx: 138, cy: 400, r: 330, degPerK: 7, pxPerK: 40 };
const HISTORY_HOURS = 24;
const GRAPH_H = 50; // Höhe des Temperaturverlaufs zwischen Sollwert und Drehrad (px)
const GRAPH_HALF_K = 1.5; // Temperaturachse ±1,5 K um den Sollwert, bei Bedarf erweitert
const TIMER_MIN = [15, 30, 60, 120];
const VALVE_MIN = [1, 2, 5, 10];
const PLAN_HOURS = [18, 16, 12];
const VALVE_STATUS = { normal: "Bereit", water_shortage: "Wassermangel", water_leakage: "Leck erkannt", frost: "Frostschutz", low_battery: "Batterie schwach" };

export class RoomView {
  constructor(host) {
    // host: { el, hass(), floorName(id), toast(text) }
    this.host = host;
    this.room = null;
    this.expanded = false;
    this.gesture = null;
    this.dialT = null;
    this.pendingRender = false;
    this.history = null;
    this.pendingTarget = null; // {t, until}: gesendeter Sollwert, bis HA ihn bestätigt
    this.detail = null; // zweite Ebene: {kind: "heat"} oder {kind: "light", id}
    this.sliding = false;
  }

  get hass() {
    return this.host.hass();
  }

  open(room) {
    this.room = room;
    this.expanded = false;
    this.dialT = null;
    this.pendingTarget = null;
    this.detail = null;
    this.history = null;
    this.host.el.classList.add("open");
    this.render();
    this.loadHistory();
  }

  close() {
    this.room = null;
    this.host.el.classList.remove("open");
    this.host.el.innerHTML = "";
  }

  isOpen() {
    return !!this.room;
  }

  /** Von außen aufgerufen, wenn sich Zustände des Raums geändert haben. */
  refresh(room) {
    if (!this.room) return;
    if (room) this.room = room;
    if (this.gesture || this.sliding) {
      this.pendingRender = true;
      return;
    }
    this.render();
  }

  call(domain, service, data) {
    return this.hass.callService(domain, service, data).catch(() => this.host.toast("Befehl fehlgeschlagen"));
  }

  // ---------- Daten ----------

  async loadHistory() {
    const room = this.room;
    if (!room) return;
    const id = room.tempSensor || room.climates[0];
    if (!id) return;
    const isClimate = !room.tempSensor;
    const end = new Date();
    const start = new Date(end.getTime() - HISTORY_HOURS * 3600000);
    try {
      const res = await this.hass.callWS({
        type: "history/history_during_period",
        start_time: start.toISOString(),
        end_time: end.toISOString(),
        entity_ids: [id],
        minimal_response: !isClimate,
        no_attributes: !isClimate,
        significant_changes_only: false
      });
      if (this.room !== room) return;
      this.history = { points: historyPoints(res[id], isClimate ? "current_temperature" : null), start: start.getTime(), end: end.getTime() };
      this.refresh();
    } catch (e) {
      this.history = null;
    }
  }

  // ---------- Darstellung ----------

  render() {
    this.pendingRender = false;
    const room = this.room;
    if (!room) return;
    const states = this.hass.states;
    const s = roomSummary(room, states, Date.now());
    const sub = [];
    const floor = this.host.floorName(room.floor);
    if (floor) sub.push(floor);
    if (s.temp != null) sub.push(fmtNum(s.temp, 1) + "°");
    if (s.hum != null) sub.push(Math.round(s.hum) + " %");
    if (s.presence === "Jetzt") sub.push("Anwesend");

    const scenes = room.scenes
      .filter((id) => states[id])
      .map((id) => '<button class="scene" data-scene="' + esc(id) + '">' + esc(shortName(states[id].attributes.friendly_name || id, room.name)) + "</button>")
      .join("");
    const allOff = room.lights.length ? '<button class="scene" data-alloff="1">Alles aus</button>' : "";

    const hasHeat = room.climates.length > 0;
    const right = this.lightsHtml() + this.planHtml() + this.valveHtml() + this.coversHtml();
    setHtml(this.host.el, '<div class="backdrop"></div>' +
      '<div class="sheet" role="dialog" aria-label="' + esc(room.name) + '">' +
      '<div class="shead"><div><div class="sname">' + esc(room.name) + '</div><div class="ssub">' + esc(sub.join(" · ")) + "</div></div>" +
      '<div class="scenes">' + scenes + allOff + "</div>" +
      '<button class="round" data-close="1" aria-label="Schließen">' + icon("close") + "</button></div>" +
      '<div class="sbody' + (hasHeat ? "" : " noheat") + '">' +
      (hasHeat ? this.heatHtml(s) : "") +
      '<div class="sright">' + (right || (hasHeat ? "" : '<div class="empty">Keine steuerbaren Geräte in diesem Raum.</div>')) + "</div>" +
      "</div>" +
      (this.detail ? '<div class="dback" data-dclose="1"></div><div class="detail" role="dialog">' + this.detailHtml() + "</div>" : "") +
      "</div>");
    this.bind();
  }

  heatHtml(s) {
    const room = this.room;
    const states = this.hass.states;
    const main = states[room.climates[0]];
    const range = climateRange(main);
    const p = this.pendingTarget;
    if (p && (Date.now() > p.until || range.target === p.t)) this.pendingTarget = null;
    const shown = this.pendingTarget ? this.pendingTarget.t : range.target;
    const target = this.dialT != null ? snap(this.dialT, range.step, range.min, range.max) : shown;
    const t = this.dialT != null ? this.dialT : target != null ? target : 20;
    const heating = room.climates.some((id) => states[id] && states[id].attributes.hvac_action === "heating");
    const ist = s.temp != null ? "Ist " + fmtNum(s.temp, 1) + "°" : "";
    const status = heating ? '<span class="hot">heizt</span>' : main && main.state === "off" ? "aus" : "";

    let graph = "";
    if (this.host.showGraph() && this.history) {
      const g = graphPaths(this.history.points, target, this.history.start, this.history.end, 276, GRAPH_H, GRAPH_HALF_K);
      if (g) {
        graph =
          '<div class="graph" aria-hidden="true"><svg viewBox="0 0 276 ' + GRAPH_H + '" preserveAspectRatio="none">' +
          '<path d="' + g.line + '" fill="none" stroke="#ff9a6b" stroke-opacity=".7" stroke-width="1.8" stroke-linejoin="round" vector-effect="non-scaling-stroke"/>' +
          (g.target ? '<path d="' + g.target + '" fill="none" stroke="#f5eee9" stroke-opacity=".25" stroke-width="1.2" stroke-dasharray="4 5" vector-effect="non-scaling-stroke"/>' : "") +
          '</svg><span class="axis">24 h</span></div>';
      }
    }

    const modes = climateModes(main)
      .map((m) => '<button class="mode' + (m.on ? " act" : "") + '" data-mode="' + esc(m.kind + ":" + m.value) + '">' + esc(m.label) + "</button>")
      .join("");

    return (
      '<section class="card heat" aria-label="Heizung">' +
      '<button class="more" data-more="heat" aria-label="Heizung Details">' + icon("chev") + "</button>" +
      '<div class="target"><div class="tval">' + (target != null ? fmtNum(target, 1) + "°" : "–") + '</div><div class="tist">' + [ist, status].filter(Boolean).join(" · ") + "</div></div>" +
      graph +
      '<div class="dialwrap">' +
      '<button class="dial" aria-label="Solltemperatur drehen: nach rechts kälter, nach links wärmer">' + this.dialSvg(t) + "</button>" +
      '<button class="dialend" style="left:10px" data-step="-1" aria-label="Kälter">' + icon("chevl") + "</button>" +
      '<button class="dialend" style="right:10px" data-step="1" aria-label="Wärmer">' + icon("chev") + "</button>" +
      "</div>" +
      (modes ? '<div class="modes">' + modes + "</div>" : "") +
      "</section>"
    );
  }

  dialSvg(t) {
    let minor = "";
    let major = "";
    for (let k = 5; k <= 30; k += 0.5) {
      const a = (k - t) * DIAL.degPerK; // wärmere Striche rechts, die Skala folgt dem Finger
      if (Math.abs(a) > 30) continue;
      const rad = (a * Math.PI) / 180;
      const s = Math.sin(rad);
      const c = Math.cos(rad);
      const big = k % 1 === 0;
      const r1 = DIAL.r - 2;
      const r2 = big ? DIAL.r - 26 : DIAL.r - 16;
      const seg =
        "M" + (DIAL.cx + s * r1).toFixed(1) + " " + (DIAL.cy - c * r1).toFixed(1) + " L" + (DIAL.cx + s * r2).toFixed(1) + " " + (DIAL.cy - c * r2).toFixed(1) + " ";
      if (big) major += seg;
      else minor += seg;
    }
    return (
      '<svg viewBox="0 0 276 118" aria-hidden="true">' +
      '<defs><linearGradient id="dg" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#7fa8ff" stop-opacity=".55"/><stop offset=".5" stop-color="#f5eee9" stop-opacity=".18"/><stop offset="1" stop-color="#ff8f5c" stop-opacity=".65"/></linearGradient></defs>' +
      '<path d="M -20 126.3 A 316 316 0 0 1 296 126.3" fill="none" stroke="url(#dg)" stroke-width="30"/>' +
      '<path class="ticks-minor" d="' + (minor || "M0 0") + '" stroke="#f5eee9" stroke-opacity=".38" stroke-width="1.4" stroke-linecap="round"/>' +
      '<path class="ticks-major" d="' + (major || "M0 0") + '" stroke="#f5eee9" stroke-opacity=".85" stroke-width="2.2" stroke-linecap="round"/>' +
      '<path d="M138 66 L138 98" stroke="#f5eee9" stroke-width="3" stroke-linecap="round"/>' +
      '<path d="M131 55 L145 55 L138 63 Z" fill="#f5eee9"/>' +
      "</svg>"
    );
  }

  lightsHtml() {
    const room = this.room;
    const states = this.hass.states;
    const devs = this.devicesHtml();
    if (!room.lights.length && !devs) return "";
    return (
      '<div class="lights">' +
      room.lights
        .map((id) => {
          const st = states[id];
          const li = lightInfo(st);
          const name = shortName(st ? st.attributes.friendly_name : id, room.name);
          const state = li.unavailable ? "Nicht erreichbar" : li.on ? (li.dimmable ? li.bri + " %" : "An") : "Aus";
          return (
            '<button class="lt' + (li.on ? " on" : "") + (li.dimmable ? " dim" : "") + '" data-light="' + esc(id) + '" aria-label="' + esc(name) + '">' +
            '<span class="fill" style="width:' + (li.on ? (li.dimmable ? li.bri : 100) : 0) + '%"></span>' +
            '<span class="bulb">' + icon("bulb") + "</span>" +
            '<span class="ltx"><span class="nm">' + esc(name) + '</span><span class="st">' + state + "</span></span></button>"
          );
        })
        .join("") +
      devs +
      "</div>"
    );
  }

  coversHtml() {
    const room = this.room;
    const states = this.hass.states;
    if (!room.covers.length) return "";
    const cols = [];
    const all = room.covers.map((id) => states[id]).filter(Boolean);
    if (room.covers.length > 1) cols.push(this.coverCol("all", "Alle " + room.covers.length + " Rollläden", coverGroup(all), true));
    if (room.covers.length === 1 || this.expanded) {
      room.covers.forEach((id) => {
        const st = states[id];
        cols.push(this.coverCol(id, shortName(st ? st.attributes.friendly_name : id, room.name), coverInfo(st), false));
      });
    }
    return '<div class="covers">' + cols.join("") + "</div>";
  }

  coverCol(id, name, g, group) {
    const drag = this.gesture && this.gesture.kind === "cover" && this.gesture.id === id && this.gesture.moved ? this.gesture.value : null;
    const text = drag != null ? "Ziel " + drag + " %" : coverText(g);
    return (
      '<div class="col' + (group ? " grp" : "") + '">' +
      '<button class="vz' + (g.settable ? "" : " fixed") + '" data-cover="' + esc(id) + '" aria-label="' + esc(name) + ' Position">' +
      '<span class="cover" style="height:' + (100 - g.pos) + '%"></span>' +
      (drag != null ? '<span class="ghost" style="top:calc(' + (100 - drag) + '% - 1px)"></span>' : "") +
      '<span class="nm">' + esc(name) + '</span><span class="st">' + esc(text) + "</span></button>" +
      '<div class="btnrow">' +
      '<button class="round' + (g.opening ? " stop" : "") + '" data-cmd="up" data-target="' + esc(id) + '" aria-label="' + (g.opening ? "Anhalten" : "Öffnen") + '">' + icon(g.opening ? "stopsq" : "up") + "</button>" +
      '<button class="round' + (g.closing ? " stop" : "") + '" data-cmd="down" data-target="' + esc(id) + '" aria-label="' + (g.closing ? "Anhalten" : "Schließen") + '">' + icon(g.closing ? "stopsq" : "down") + "</button>" +
      "</div></div>"
    );
  }

  coverIds(id) {
    return id === "all" ? this.room.covers.slice() : [id];
  }

  // ---------- Geräte (Schaltsteckdosen, Ventile) ----------

  devList() {
    const model = this.host.model ? this.host.model() : null;
    const all = (model && model.devices) || {};
    return (this.room.devices || []).map((id) => all[id]).filter(Boolean);
  }

  /** Hintereinander gemessene Steckdosen: übergeordnetes Gerät und alle, die daran hängen. */
  meterInfo(dev) {
    const model = this.host.model ? this.host.model() : null;
    const all = (model && model.devices) || {};
    const byKey = {};
    Object.keys(all).forEach((id) => (byKey[all[id].key] = all[id]));
    const parents = meterParents(Object.keys(byKey).map((k) => byKey[k]), this.host.energyPrefs ? this.host.energyPrefs() : null);
    return {
      parent: parents[dev.key] ? byKey[parents[dev.key]] : null,
      below: meterDescendants(dev.key, parents).map((k) => byKey[k])
    };
  }

  devCfg(dev) {
    return (this.host.devCfg && this.host.devCfg(dev.key)) || {};
  }

  timers() {
    return (this.host.timers && this.host.timers()) || {};
  }

  devState(dev) {
    const ds = deviceState(dev, this.hass.states, this.devCfg(dev), this.timers()[dev.id], Date.now());
    if (this.host.restarts && this.host.restarts().indexOf(dev.id) >= 0) {
      ds.restarting = true;
      ds.text = ds.base = "Startet neu …";
    }
    return ds;
  }

  devicesHtml() {
    const list = this.devList();
    if (!list.length) return "";
    return (
      list
        .map((d) => {
          const ds = this.devState(d);
          const name = shortName(d.name, this.room.name);
          const badge =
            ds.left != null
              ? '<span class="dbadge">' + icon("timer") + fmtMin(ds.left) + "</span>"
              : d.protected
              ? '<span class="dbadge plain" aria-label="geschützt">' + icon("lock") + "</span>"
              : "";
          return (
            '<button class="lt dev' + (ds.on ? " on" : "") + (ds.state === "standby" ? " sb" : "") + (ds.state === "unavailable" ? " na" : "") + (d.icon === "heater" ? " warm" : "") +
            '" data-dev="' + esc(d.id) + '" aria-label="' + esc(name) + '">' +
            '<span class="bulb">' + icon(d.icon) + "</span>" + badge +
            '<span class="ltx"><span class="nm">' + esc(name) + '</span><span class="st">' + esc(ds.base) + "</span></span></button>"
          );
        })
        .join("")
    );
  }

  /** Zeitplan-Karte für Geräte mit Verhalten „Mit Zeitplan“ (z. B. Pflanzenlicht). */
  planHtml() {
    return this.devList()
      .filter((d) => d.behavior === "schedule")
      .map((d) => {
        const cfg = this.devCfg(d);
        const plan = cfg.plan || null;
        const w = planWindow(plan);
        const ds = this.devState(d);
        const active = !!(plan && plan.active !== false && w);
        const now = new Date();
        const nowPct = ((now.getHours() * 60 + now.getMinutes()) / 1440) * 100;
        let bars = "";
        if (w) {
          const seg = (a, b) => '<i style="left:' + ((a / 1440) * 100).toFixed(2) + "%;width:" + (((b - a) / 1440) * 100).toFixed(2) + '%"></i>';
          bars = w.off > w.on ? seg(w.on, w.off) : seg(w.on, 1440) + seg(0, w.off);
        }
        const name = shortName(d.name, this.room.name);
        return (
          '<section class="pcard' + (active ? "" : " paused") + '" aria-label="Zeitplan ' + esc(name) + '">' +
          '<div class="pchead"><span class="pcic">' + icon(d.icon) + '</span><div><div class="lbl">Zeitplan · ' + esc(name) + '</div><div class="pcst">' +
          esc(ds.text) + (w && active ? " · " + w.onText + " – " + w.offText : "") + "</div></div>" +
          '<button class="sw' + (active ? " on" : "") + '" role="switch" aria-checked="' + active + '" aria-label="Zeitplan aktiv" data-plan-active="' + esc(d.key) + '"' + (w ? "" : " disabled") + "></button></div>" +
          '<div class="pday"><div class="pdbar">' + bars + '<b style="left:' + nowPct.toFixed(2) + '%"></b></div>' +
          '<div class="pdax"><span>0</span><span>6</span><span>12</span><span>18</span><span>24</span></div></div>' +
          '<div class="prow">' +
          PLAN_HOURS.map((h) => '<button class="mode' + (w && w.hours === h ? " act" : "") + '" data-plan-hours="' + esc(d.key) + "|" + h + '">' + h + " / " + (24 - h) + "</button>").join("") +
          '<span class="pstart"><button class="round sm" data-plan-shift="' + esc(d.key) + '|-30" aria-label="Früher einschalten">' + icon("chevl") + "</button>" +
          "<b>" + (w ? w.onText : "08:00") + "</b>" +
          '<button class="round sm" data-plan-shift="' + esc(d.key) + '|30" aria-label="Später einschalten">' + icon("chev") + "</button></span></div>" +
          (w ? "" : '<div class="cap">Noch kein Zeitplan. Wähle eine Lichtdauer; eingeschaltet wird ab der Uhrzeit rechts.</div>') +
          "</section>"
        );
      })
      .join("");
  }

  /** Bewässerungs-Karte für Ventile (Gerät mit Durchflusssensor oder valve-Entität). */
  valveHtml() {
    const states = this.hass.states;
    return this.devList()
      .filter((d) => d.valve)
      .map((d) => {
        const ds = this.devState(d);
        const val = (id, fmt) => {
          const so = id && states[id];
          if (!so || so.state === "unknown" || so.state === "unavailable" || so.state === "") return null;
          return fmt ? fmt(so) : so.state;
        };
        const rows = [];
        const status = val(d.status, (so) => VALVE_STATUS[so.state] || so.state);
        if (status) rows.push(["Status", status, d.status && states[d.status].state !== "normal"]);
        const daily = val(d.daily, (so) => fmtNum(parseFloat(so.state), 1) + " " + (so.attributes.unit_of_measurement || ""));
        if (daily) rows.push(["Heute", daily]);
        const flow = val(d.flow, (so) => fmtNum(parseFloat(so.state), 2) + " " + (so.attributes.unit_of_measurement || ""));
        if (flow) rows.push(["Durchfluss", flow]);
        const bat = val(d.battery, (so) => Math.round(parseFloat(so.state)) + " %");
        if (bat) rows.push(["Batterie", bat]);
        const name = shortName(d.name, this.room.name);
        return (
          '<section class="pcard valve' + (ds.on ? " on" : "") + '" aria-label="Bewässerung ' + esc(name) + '">' +
          '<div class="pchead"><span class="pcic">' + icon("drop") + '</span><div><div class="lbl">Bewässerung · ' + esc(name) + '</div><div class="pcst">' + esc(ds.text) + "</div></div>" +
          (ds.on ? '<button class="scene" style="margin-left:auto" data-valve-stop="' + esc(d.id) + '">Stopp</button>' : "") + "</div>" +
          '<div class="lbl">Jetzt gießen</div><div class="prow">' +
          VALVE_MIN.map((m) => '<button class="mode" data-valve-min="' + esc(d.id) + "|" + m + '">' + m + " min</button>").join("") +
          "</div>" +
          (rows.length ? '<div class="pstats">' + rows.map((r) => '<div><span>' + r[0] + '</span><span class="' + (r[2] ? "isopen" : "") + '">' + esc(r[1]) + "</span></div>").join("") + "</div>" : "") +
          "</section>"
        );
      })
      .join("");
  }

  devById(id) {
    const model = this.host.model ? this.host.model() : null;
    return model && model.devices ? model.devices[id] : null;
  }

  /** Tipp auf eine Gerätekachel, je nach Verhalten. */
  devTap(id) {
    const d = this.devById(id);
    if (!d) return;
    const ds = this.devState(d);
    if (ds.state === "unavailable") return this.host.toast(shortName(d.name, this.room.name) + " ist nicht erreichbar");
    if (d.behavior === "display") return this.openDetail({ kind: "device", id: id });
    if (d.behavior === "timer" || d.valve) return this.openDetail({ kind: "timer", id: id });
    // Gesichert: Einschalten sofort, Ausschalten nur über die Rückfrage.
    if (d.protected && ds.on) return this.openDetail({ kind: "confirm", id: id });
    this.devSwitch(d, !ds.on);
  }

  devSwitch(d, on) {
    const domain = d.id.split(".")[0];
    const svc = domain === "valve" ? (on ? "open_valve" : "close_valve") : on ? "turn_on" : "turn_off";
    const timers = this.timers();
    if (!on && timers[d.id]) this.host.cancelTimer(d.id, true);
    else this.call(domain, svc, { entity_id: d.id });
    this.host.toast(shortName(d.name, this.room.name) + (on ? " an" : " aus"));
  }

  async savePlan(key, patch) {
    const d = this.devList().filter((x) => x.key === key)[0];
    if (!d) return;
    const cfg = this.devCfg(d);
    const plan = Object.assign({ on: "08:00", hours: 16, active: true }, cfg.plan || {}, patch, { entity_id: d.id });
    await this.host.saveDevCfg(key, Object.assign({}, cfg, { plan: plan }));
    this.render();
  }

  /** Verlauf der Leistung (24 h) und kWh heute/gestern/Monat für die Detailansicht. */
  async loadDevice(d) {
    const end = new Date();
    const start = new Date(end.getTime() - HISTORY_HOURS * 3600000);
    const out = {};
    const jobs = [];
    if (d.power)
      jobs.push(
        this.hass
          .callWS({ type: "history/history_during_period", start_time: start.toISOString(), end_time: end.toISOString(), entity_ids: [d.power], minimal_response: true, no_attributes: true, significant_changes_only: false })
          .then((r) => (out.points = historyPoints(r[d.power])))
          .catch(() => null)
      );
    if (d.energy) {
      const m0 = new Date(end.getFullYear(), end.getMonth(), 1);
      const y0 = new Date(end.getFullYear(), end.getMonth(), end.getDate() - 1);
      const from = y0 < m0 ? y0 : m0;
      jobs.push(
        this.hass
          .callWS({ type: "recorder/statistics_during_period", start_time: from.toISOString(), end_time: end.toISOString(), statistic_ids: [d.energy], period: "day", types: ["change", "state"], units: { energy: "kWh" } })
          .then((r) => {
            const rows = r[d.energy] || [];
            const t0 = new Date(end.getFullYear(), end.getMonth(), end.getDate()).getTime();
            const st = (x) => (typeof x.start === "number" ? x.start : Date.parse(x.start));
            const sum = (f) => rows.filter(f).reduce((a, x) => a + (x.change || 0), 0);
            const es = this.hass.states[d.energy];
            const tail = es ? liveTail(rows.map((x) => ({ start: st(x), state: x.state })), es.state, es.attributes.unit_of_measurement) : 0;
            out.today = sum((x) => st(x) >= t0) + tail;
            out.yesterday = sum((x) => st(x) >= y0.getTime() && st(x) < t0);
            out.month = sum((x) => st(x) >= m0.getTime()) + tail;
          })
          .catch(() => null)
      );
    }
    await Promise.all(jobs);
    out.id = d.id;
    out.start = start.getTime();
    out.end = end.getTime();
    if (this.detail && this.detail.id === d.id) {
      this.devData = out;
      this.refresh();
    }
  }

  deviceDetailHtml(head) {
    const d = this.devById(this.detail.id);
    if (!d) return head("Gerät", "Nicht gefunden");
    const ds = this.devState(d);
    const states = this.hass.states;
    const data = this.devData && this.devData.id === d.id ? this.devData : null;
    const timers = this.timers();
    let html = head(shortName(d.name, this.room.name), esc(ds.text));
    if (d.behavior !== "display") {
      if (d.protected && ds.on)
        html += '<button class="dbig" data-dconfirm="' + esc(d.id) + '">' + icon("lock") + "Ausschalten …</button>";
      else
        html += '<div class="drow"><span>' + (d.valve ? "Offen" : "Ein / Aus") + '</span><button class="sw' + (ds.on ? " on" : "") + '" role="switch" aria-checked="' + ds.on + '" data-dswitch="' + esc(d.id) + '" aria-label="Ein oder aus"></button></div>';
    }
    const mi = this.meterInfo(d);
    if (mi.parent) html += '<div class="drow"><span>Hängt an</span><span class="cap">' + esc(mi.parent.name) + "</span></div>";
    if (mi.below.length) html += '<div class="drow"><span>Daran ' + (mi.below.length === 1 ? "hängt" : "hängen") + '</span><span class="cap">' + mi.below.map((x) => esc(x.name)).join(", ") + "</span></div>";
    if (restartOffered(d, this.devCfg(d)) && ds.on && !ds.restarting)
      html += '<button class="dbig" data-drestart="' + esc(d.id) + '">' + icon("refresh") + "Neu starten …</button>";
    if (timers[d.id] && ds.on)
      html += '<div class="drow"><span>Timer</span><span class="cap">noch ' + fmtMin(ds.left || 0) + '</span><button class="scene" data-dtimercancel="' + esc(d.id) + '">Abbrechen</button></div>';
    if (d.power) {
      let graph = "";
      if (data && data.points && data.points.length > 1) {
        const pts = data.points;
        const max = Math.max.apply(null, pts.map((p) => p[1]).concat([1]));
        const W = 400;
        const H = 70;
        const x = (t) => (((Math.max(data.start, t) - data.start) / (data.end - data.start)) * W).toFixed(1);
        const y = (v) => (H - 2 - (v / max) * (H - 6)).toFixed(1);
        let dpath = "M0 " + y(pts[0][1]);
        pts.forEach((p, i) => {
          dpath += " L" + x(p[0]) + " " + (i ? y(pts[i - 1][1]) : y(p[1])) + " L" + x(p[0]) + " " + y(p[1]);
        });
        dpath += " L" + W + " " + y(pts[pts.length - 1][1]);
        graph =
          '<div class="dgraph"><svg viewBox="0 0 ' + W + " " + H + '" preserveAspectRatio="none" role="img" aria-label="Leistung 24 Stunden">' +
          '<path d="' + dpath + " L" + W + " " + H + " L0 " + H + ' Z" fill="rgba(242,166,90,.16)"/>' +
          '<path d="' + dpath + '" fill="none" stroke="#f2a65a" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>' +
          '<div class="pdax"><span>−24 h</span><span>max. ' + fmtNum(max, max < 10 ? 1 : 0) + " W</span><span>jetzt</span></div></div>";
      }
      const w = watts(states[d.power]);
      html += '<div class="dlabel">Leistung</div><div class="drow"><span>Jetzt</span><span class="dval">' + (w != null ? fmtNum(w, w < 10 ? 1 : 0) + " W" : "–") + "</span></div>" + graph;
    }
    if (d.energy && data && data.today != null) {
      const price = this.host.price ? this.host.price() : null;
      const k = (v) => fmtNum(v, v < 10 ? 2 : 1) + " kWh" + (price > 0 ? "<small class=\"cap\">" + fmtEuro(v * price) + "</small>" : "");
      html +=
        '<div class="dstats"><div><span class="cap">Heute</span><b>' + k(data.today) + '</b></div><div><span class="cap">Gestern</span><b>' + k(data.yesterday) +
        '</b></div><div><span class="cap">Monat</span><b>' + k(data.month) + "</b></div></div>";
    }
    if (d.problems.length) {
      const bad = d.problems.filter((id) => states[id] && states[id].state === "on");
      html +=
        '<div class="drow"><span>Schutz</span><span class="cap ' + (bad.length ? "isopen" : "") + '">' +
        (bad.length ? bad.map((id) => esc(shortName(states[id].attributes.friendly_name || id, d.name))).join(", ") : "Alles in Ordnung") + "</span></div>";
    }
    return html;
  }

  timerDetailHtml(head) {
    const d = this.devById(this.detail.id);
    if (!d) return head("Gerät", "Nicht gefunden");
    const ds = this.devState(d);
    const mins = d.valve ? VALVE_MIN : TIMER_MIN;
    const name = shortName(d.name, this.room.name);
    return (
      head(name, esc(ds.text)) +
      '<div class="dlabel">' + (ds.on ? "Neu stellen auf" : d.valve ? "Gießen für" : "Einschalten für") + "</div>" +
      '<div class="tgrid">' + mins.map((m) => '<button class="mode" data-dtimer="' + esc(d.id) + "|" + m + '">' + fmtMin(m) + "</button>").join("") +
      (d.valve ? "" : '<button class="mode" data-dtimer="' + esc(d.id) + '|0">Dauerhaft</button>') + "</div>" +
      (ds.on ? '<button class="dbig" data-dswitchoff="' + esc(d.id) + '">' + icon("power") + (d.valve ? "Schließen" : "Ausschalten") + "</button>" : "") +
      '<button class="dlink" data-ddevice="' + esc(d.id) + '">Leistung und Verbrauch' + icon("chev") + "</button>"
    );
  }

  confirmHtml(head) {
    const d = this.devById(this.detail.id);
    if (!d) return head("Gerät", "Nicht gefunden");
    const on = this.devState(d).on;
    const name = shortName(d.name, this.room.name);
    if (this.detail.restart)
      return (
        '<div class="cicon">' + icon("refresh") + "</div>" +
        '<div class="dtitle">' + esc(name) + " neu starten?</div>" +
        '<div class="ctext">Das Gerät geht aus und nach 10 Sekunden wieder an. Hängt dieses Tablet an dem Gerät (z. B. WLAN), ist es kurz offline; eingeschaltet wird trotzdem.</div>' +
        '<div class="cbtns"><button class="scene" data-ddevice="' + esc(d.id) + '">Abbrechen</button><button class="scene go" data-drestartgo="' + esc(d.id) + '">Neu starten</button></div>'
      );
    return (
      '<div class="cicon">' + icon("power") + "</div>" +
      '<div class="dtitle">' + esc(name) + (on ? " ausschalten?" : " einschalten?") + "</div>" +
      '<div class="ctext">' +
      (on ? "Das Gerät verliert sofort den Strom. Alles, was daran hängt, geht aus." : "Das Gerät bekommt wieder Strom.") +
      (() => {
        const below = this.meterInfo(d).below;
        return on && below.length ? "<br><br><b>Daran " + (below.length === 1 ? "hängt" : "hängen") + ":</b> " + below.map((x) => esc(x.name)).join(", ") : "";
      })() +
      "</div>" +
      '<div class="cbtns"><button class="scene" data-ddevice="' + esc(d.id) + '">Abbrechen</button><button class="scene go" data-dconfirmed="' + esc(d.id) + '">' + (on ? "Ausschalten" : "Einschalten") + "</button></div>"
    );
  }

  bindDevices(q) {
    q("[data-dev]").forEach((b) => this.bindPress(b, () => this.devTap(b.getAttribute("data-dev")), () => this.openDetail({ kind: "device", id: b.getAttribute("data-dev") })));
    q("[data-plan-hours]").forEach((b) => (b.onclick = () => {
      const v = b.getAttribute("data-plan-hours").split("|");
      this.savePlan(v[0], { hours: parseInt(v[1], 10), active: true });
      this.host.toast("Zeitplan " + v[1] + " h Licht");
    }));
    q("[data-plan-shift]").forEach((b) => (b.onclick = () => {
      const v = b.getAttribute("data-plan-shift").split("|");
      const d = this.devList().filter((x) => x.key === v[0])[0];
      const w = planWindow((d && this.devCfg(d).plan) || { on: "08:00", hours: 16 });
      const on = ((w ? w.on : 480) + parseInt(v[1], 10) + 1440) % 1440;
      const hm = pad(Math.floor(on / 60)) + ":" + pad(on % 60);
      this.savePlan(v[0], { on: hm });
    }));
    q("[data-plan-active]").forEach((b) => (b.onclick = () => {
      const on = b.getAttribute("aria-checked") !== "true";
      this.savePlan(b.getAttribute("data-plan-active"), { active: on });
      this.host.toast(on ? "Zeitplan aktiv" : "Zeitplan pausiert");
    }));
    q("[data-valve-min]").forEach((b) => (b.onclick = () => {
      const v = b.getAttribute("data-valve-min").split("|");
      this.host.setTimer(v[0], parseInt(v[1], 10));
      this.host.toast("Gießen " + v[1] + " min");
    }));
    q("[data-valve-stop]").forEach((b) => (b.onclick = () => {
      const d = this.devById(b.getAttribute("data-valve-stop"));
      if (d) this.devSwitch(d, false);
    }));
  }

  bindDeviceDetail(q) {
    q("[data-dswitch]").forEach((b) => (b.onclick = () => {
      const d = this.devById(b.getAttribute("data-dswitch"));
      if (d) this.devSwitch(d, !this.devState(d).on);
    }));
    q("[data-dswitchoff]").forEach((b) => (b.onclick = () => {
      const d = this.devById(b.getAttribute("data-dswitchoff"));
      if (d && d.protected) return this.openDetail({ kind: "confirm", id: d.id });
      if (d) this.devSwitch(d, false);
      this.detail = null;
      this.render();
    }));
    q("[data-dtimercancel]").forEach((b) => (b.onclick = () => this.host.cancelTimer(b.getAttribute("data-dtimercancel"), false)));
    q("[data-dtimer]").forEach((b) => (b.onclick = () => {
      const v = b.getAttribute("data-dtimer").split("|");
      const m = parseInt(v[1], 10);
      const d = this.devById(v[0]);
      if (m > 0) {
        this.host.setTimer(v[0], m);
        this.host.toast((d ? shortName(d.name, this.room.name) : "") + " für " + fmtMin(m));
      } else if (d) {
        const timers = this.timers();
        if (timers[d.id]) this.host.cancelTimer(d.id, false);
        if (!this.devState(d).on) this.devSwitch(d, true);
        else this.host.toast(shortName(d.name, this.room.name) + " bleibt an");
      }
      this.detail = null;
      this.render();
    }));
    q("[data-ddevice]").forEach((b) => (b.onclick = () => this.openDetail({ kind: "device", id: b.getAttribute("data-ddevice") })));
    q("[data-dconfirm]").forEach((b) => (b.onclick = () => this.openDetail({ kind: "confirm", id: b.getAttribute("data-dconfirm") })));
    q("[data-drestart]").forEach((b) => (b.onclick = () => this.openDetail({ kind: "confirm", id: b.getAttribute("data-drestart"), restart: true })));
    q("[data-drestartgo]").forEach((b) => (b.onclick = () => {
      const d = this.devById(b.getAttribute("data-drestartgo"));
      this.host.restartDevice(b.getAttribute("data-drestartgo"));
      if (d) this.host.toast(shortName(d.name, this.room.name) + " startet neu");
      this.detail = null;
      this.render();
    }));
    q("[data-dconfirmed]").forEach((b) => (b.onclick = () => {
      const d = this.devById(b.getAttribute("data-dconfirmed"));
      if (d) this.devSwitch(d, !this.devState(d).on);
      this.detail = null;
      this.render();
    }));
  }

  /** Tippen und langes Drücken auf einer Kachel (ohne Ziehen). */
  bindPress(btn, tap, long) {
    let timer = null;
    let fired = false;
    let x0 = 0;
    let y0 = 0;
    btn.addEventListener("pointerdown", (e) => {
      fired = false;
      x0 = e.clientX;
      y0 = e.clientY;
      timer = setTimeout(() => {
        fired = true;
        timer = null;
        long();
      }, LONG_PRESS_MS);
    });
    btn.addEventListener("pointermove", (e) => {
      if (timer && Math.abs(e.clientX - x0) + Math.abs(e.clientY - y0) > DRAG_START_PX) {
        clearTimeout(timer);
        timer = null;
        fired = true;
      }
    });
    btn.addEventListener("pointerup", () => {
      if (timer) clearTimeout(timer);
      timer = null;
      if (!fired) tap();
    });
    btn.addEventListener("pointercancel", () => {
      if (timer) clearTimeout(timer);
      timer = null;
      fired = true;
    });
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  // ---------- Bedienung ----------

  bind() {
    const el = this.host.el;
    const q = (sel) => Array.prototype.slice.call(el.querySelectorAll(sel));
    el.querySelector(".backdrop").onclick = () => this.close();
    q("[data-close]").forEach((b) => (b.onclick = () => this.close()));
    q("[data-scene]").forEach((b) => (b.onclick = () => {
      this.call("scene", "turn_on", { entity_id: b.getAttribute("data-scene") });
      this.host.toast(b.textContent);
    }));
    q("[data-alloff]").forEach((b) => (b.onclick = () => {
      this.call("light", "turn_off", { entity_id: this.room.lights });
      this.host.toast("Alles aus");
    }));
    q("[data-more]").forEach((b) => (b.onclick = () => this.openDetail({ kind: "heat" })));
    this.bindDevices(q);
    if (this.detail) {
      this.bindDetail(q);
      this.bindDeviceDetail(q);
    }
    q("[data-mode]").forEach((b) => (b.onclick = () => {
      const v = b.getAttribute("data-mode").split(":");
      if (v[0] === "preset") this.call("climate", "set_preset_mode", { entity_id: this.room.climates, preset_mode: v[1] });
      else this.call("climate", "set_hvac_mode", { entity_id: this.room.climates, hvac_mode: v[1] });
      this.host.toast("Modus " + b.textContent);
    }));
    q("[data-step]").forEach((b) => (b.onclick = () => this.stepTarget(parseInt(b.getAttribute("data-step"), 10))));
    q("[data-cmd]").forEach((b) => (b.onclick = () => this.coverCmd(b.getAttribute("data-target"), b.getAttribute("data-cmd"), b.classList.contains("stop"))));
    q("[data-light]").forEach((b) => this.bindDrag(b, "light", b.getAttribute("data-light"), "x"));
    q("[data-cover]").forEach((b) => this.bindDrag(b, "cover", b.getAttribute("data-cover"), "y"));
    const dial = el.querySelector(".dial");
    if (dial) this.bindDial(dial);
  }

  bindDrag(btn, kind, id, axis) {
    btn.addEventListener("pointerdown", (e) => {
      try {
        btn.setPointerCapture(e.pointerId);
      } catch (err) {}
      const g = { kind: kind, id: id, axis: axis, x0: e.clientX, y0: e.clientY, rect: btn.getBoundingClientRect(), moved: false, value: null, el: btn };
      this.gesture = g;
      // Langes Drücken auf ein Licht öffnet die zweite Ebene.
      if (kind === "light")
        g.lp = setTimeout(() => {
          if (this.gesture === g && !g.moved) {
            this.gesture = null;
            this.openDetail({ kind: "light", id: id });
          }
        }, LONG_PRESS_MS);
    });
    btn.addEventListener("pointermove", (e) => {
      const g = this.gesture;
      if (!g || g.el !== btn) return;
      const delta = axis === "y" ? e.clientY - g.y0 : e.clientX - g.x0;
      if (!g.moved && Math.abs(delta) < DRAG_START_PX) return;
      clearTimeout(g.lp);
      if (kind === "light" && !btn.classList.contains("dim")) return;
      if (kind === "cover" && btn.classList.contains("fixed")) return;
      g.moved = true;
      const f = axis === "y" ? (e.clientY - g.rect.top) / g.rect.height : (e.clientX - g.rect.left) / g.rect.width;
      const pct = Math.max(0, Math.min(100, Math.round(f * 100)));
      if (kind === "light") {
        g.value = Math.max(1, pct);
        btn.classList.add("on");
        btn.querySelector(".fill").style.width = g.value + "%";
        btn.querySelector(".st").textContent = g.value + " %";
      } else {
        g.value = 100 - pct;
        btn.querySelector(".st").textContent = "Ziel " + g.value + " %";
        let ghost = btn.querySelector(".ghost");
        if (!ghost) {
          ghost = document.createElement("span");
          ghost.className = "ghost";
          btn.insertBefore(ghost, btn.querySelector(".nm"));
        }
        ghost.style.top = "calc(" + pct + "% - 1px)";
      }
    });
    const end = (cancel) => {
      const g = this.gesture;
      if (!g || g.el !== btn) return;
      clearTimeout(g.lp);
      this.gesture = null;
      if (!cancel) {
        if (kind === "light") this.lightRelease(id, g);
        else this.coverRelease(id, g);
      }
      if (this.pendingRender || g.moved || (kind === "cover" && id === "all")) this.render();
    };
    btn.addEventListener("pointerup", () => end(false));
    btn.addEventListener("pointercancel", () => end(true));
  }

  lightRelease(id, g) {
    const name = btnName(g.el);
    if (g.moved && g.value != null) {
      this.call("light", "turn_on", { entity_id: id, brightness_pct: g.value });
      this.host.toast(name + " → " + g.value + " %");
    } else {
      this.call("light", "toggle", { entity_id: id });
    }
  }

  coverRelease(id, g) {
    if (g.moved && g.value != null) {
      this.call("cover", "set_cover_position", { entity_id: this.coverIds(id), position: g.value });
      this.host.toast(btnName(g.el).replace(/ Position$/, "") + " → " + g.value + " %");
    } else if (id === "all") {
      this.expanded = !this.expanded;
    }
  }

  coverCmd(id, cmd, stopping) {
    const ids = this.coverIds(id);
    if (stopping) this.call("cover", "stop_cover", { entity_id: ids });
    else this.call("cover", cmd === "up" ? "open_cover" : "close_cover", { entity_id: ids });
  }

  stepTarget(dir) {
    const main = this.hass.states[this.room.climates[0]];
    const r = climateRange(main);
    const base = r.target != null ? r.target : 20;
    const t = snap((this.pendingTarget ? this.pendingTarget.t : base) + dir * r.step, r.step, r.min, r.max);
    this.pendingTarget = { t: t, until: Date.now() + 8000 };
    this.render();
    this.call("climate", "set_temperature", { entity_id: this.room.climates, temperature: t });
    this.host.toast("Solltemperatur " + fmtNum(t, 1) + "°");
  }

  bindDial(dial) {
    dial.addEventListener("pointerdown", (e) => {
      const main = this.hass.states[this.room.climates[0]];
      const r = climateRange(main);
      try {
        dial.setPointerCapture(e.pointerId);
      } catch (err) {}
      this.gesture = { kind: "dial", x0: e.clientX, t0: this.pendingTarget ? this.pendingTarget.t : r.target != null ? r.target : 20, range: r, el: dial, moved: false };
    });
    dial.addEventListener("pointermove", (e) => {
      const g = this.gesture;
      if (!g || g.kind !== "dial") return;
      if (!g.moved && Math.abs(e.clientX - g.x0) < 4) return;
      g.moved = true;
      // Nach rechts ziehen = kälter, nach links = wärmer.
      const raw = Math.max(g.range.min, Math.min(g.range.max, g.t0 - (e.clientX - g.x0) / DIAL.pxPerK));
      this.dialT = raw;
      // Nur Striche und Zahl aktualisieren, nicht das ganze Blatt.
      dial.innerHTML = this.dialSvg(raw);
      const tv = this.host.el.querySelector(".tval");
      if (tv) tv.textContent = fmtNum(snap(raw, g.range.step, g.range.min, g.range.max), 1) + "°";
    });
    const end = () => {
      const g = this.gesture;
      if (!g || g.kind !== "dial") return;
      this.gesture = null;
      if (g.moved && this.dialT != null) {
        const t = snap(this.dialT, g.range.step, g.range.min, g.range.max);
        if (t !== g.t0) {
          this.pendingTarget = { t: t, until: Date.now() + 8000 };
          this.call("climate", "set_temperature", { entity_id: this.room.climates, temperature: t });
          this.host.toast((this.room.climates.length > 1 ? "Alle Heizkörper: " : "Solltemperatur ") + fmtNum(t, 1) + "°");
        }
      }
      this.dialT = null;
      this.render();
    };
    dial.addEventListener("pointerup", end);
    dial.addEventListener("pointercancel", end);
  }
  // ---------- Zweite Ebene ----------

  openDetail(d) {
    this.detail = d;
    if (d.kind === "device") {
      const dev = this.devById(d.id);
      if (!this.devData || this.devData.id !== d.id) this.devData = { id: d.id };
      if (dev) this.loadDevice(dev).then(() => null);
    }
    this.render();
  }

  /** Raumsensoren (Luftfeuchte, Fenster, CO₂) als Zeilen, für die Heizungs-Detailansicht. */
  sensorsHtml(s) {
    const room = this.room;
    const states = this.hass.states;
    const sensors = [];
    if (s.hum != null) sensors.push('<div class="srow">' + icon("drop") + Math.round(s.hum) + " %</div>");
    if (room.windows.length) sensors.push('<div class="srow">' + icon("window") + (s.windowsOpen ? '<span class="isopen">offen</span>' : "zu") + "</div>");
    room.co2.forEach((id) => {
      const c = states[id];
      if (c && isFinite(parseFloat(c.state))) sensors.push('<div class="srow">' + icon("gauge") + Math.round(parseFloat(c.state)) + " ppm</div>");
    });

    return sensors.length ? '<div class="sensors">' + sensors.join("") + "</div>" : "";
  }

  detailHtml() {
    const d = this.detail;
    const states = this.hass.states;
    const head = (title, sub) =>
      '<div class="dhead"><div><div class="dtitle">' + esc(title) + '</div><div class="cap">' + sub + '</div></div><button class="round" data-dclose="1" aria-label="Zurück">' + icon("close") + "</button></div>";
    if (d.kind === "device") return this.deviceDetailHtml(head);
    if (d.kind === "timer") return this.timerDetailHtml(head);
    if (d.kind === "confirm") return this.confirmHtml(head);
    if (d.kind === "light") {
      const st = states[d.id];
      if (!st) return head("Licht", "Nicht gefunden");
      const a = st.attributes;
      const li = lightInfo(st);
      const modes = a.supported_color_modes || [];
      const ct = modes.indexOf("color_temp") >= 0;
      const color = modes.some((m) => ["hs", "xy", "rgb", "rgbw", "rgbww"].indexOf(m) >= 0);
      const minK = a.min_color_temp_kelvin || 2000;
      const maxK = a.max_color_temp_kelvin || 6500;
      const k = a.color_temp_kelvin || Math.round((minK + maxK) / 2);
      return (
        head(shortName(a.friendly_name || d.id, this.room.name), li.on ? "An" + (li.dimmable ? " · " + li.bri + " %" : "") : "Aus") +
        '<div class="drow"><span>Ein / Aus</span><button class="sw' + (li.on ? " on" : "") + '" role="switch" aria-checked="' + li.on + '" data-dtoggle="' + esc(d.id) + '" aria-label="Ein oder aus"></button></div>' +
        (li.dimmable
          ? '<div class="dslider"><div class="drow"><span>Helligkeit</span><span class="dval" data-out="bri">' + (li.on ? li.bri : 0) + ' %</span></div><input type="range" min="1" max="100" value="' + (li.on ? li.bri : 50) + '" data-dbri="' + esc(d.id) + '"></div>'
          : "") +
        (ct
          ? '<div class="dslider"><div class="drow"><span>Farbtemperatur</span><span class="dval" data-out="ct">' + k + ' K</span></div><input class="ctrange" type="range" min="' + minK + '" max="' + maxK + '" step="50" value="' + k + '" data-dct="' + esc(d.id) + '"></div>'
          : "") +
        (color
          ? '<div class="drow"><span>Farbe</span></div><div class="swatches">' +
            SWATCHES.map((c) => '<button class="swatch" style="background:hsl(' + c[1] + "," + c[2] + '%,60%)" data-hs="' + c[1] + "," + c[2] + '" aria-label="' + c[0] + '"></button>').join("") +
            "</div>"
          : "") +
        (!li.dimmable && !ct && !color ? '<div class="cap">Dieses Licht kann nur ein- und ausgeschaltet werden.</div>' : "")
      );
    }
    // Heizung: jedes Thermostat einzeln, mit allen Betriebsarten und Presets, darunter die Raumsensoren.
    return (
      head("Heizung", this.room.climates.length > 1 ? this.room.climates.length + " Thermostate" : "Alle Einstellungen") +
      this.room.climates
        .map((id) => {
          const c = states[id];
          if (!c) return "";
          const a = c.attributes;
          const r = climateRange(c);
          const hvac = (a.hvac_modes || []).map((m) => '<button class="mode' + (c.state === m ? " act" : "") + '" data-dhvac="' + esc(id) + "|" + esc(m) + '">' + esc(HVAC_LABEL[m] || m) + "</button>").join("");
          const pre = (a.preset_modes || []).map((m) => '<button class="mode' + (a.preset_mode === m ? " act" : "") + '" data-dpreset="' + esc(id) + "|" + esc(m) + '">' + esc(PRESET_LABEL[m] || m) + "</button>").join("");
          return (
            '<div class="dclimate"><div class="drow"><span class="dname">' + esc(shortName(a.friendly_name || id, this.room.name)) + "</span>" +
            '<span class="cap">Ist ' + (a.current_temperature != null ? fmtNum(a.current_temperature, 1) + "°" : "–") + (a.hvac_action === "heating" ? ' · <span class="hot">heizt</span>' : "") + "</span></div>" +
            '<div class="cset"><button class="round" data-dstep="' + esc(id) + '|-1" aria-label="Kälter">' + icon("chevl") + '</button><div class="ctarget"><span>Soll</span>' +
            (r.target != null ? fmtNum(r.target, 1) + "°" : "–") + '</div><button class="round" data-dstep="' + esc(id) + '|1" aria-label="Wärmer">' + icon("chev") + "</button></div>" +
            (hvac ? '<div class="dlabel">Betriebsart</div><div class="modes left">' + hvac + "</div>" : "") +
            (pre ? '<div class="dlabel">Preset</div><div class="modes left">' + pre + "</div>" : "") +
            "</div>"
          );
        })
        .join("") +
      this.standardsHtml() +
      this.sensorsHtml(roomSummary(this.room, states, Date.now()))
    );
  }

  /**
   * Preset-Temperaturen der Thermostate als number-Entitäten (Versatile Thermostat legt sie an,
   * z. B. number.heizung_bad_vt_preset_eco_temp). Gesucht wird am selben Gerät, sonst über den Namen.
   */
  presetNumbers(climateId) {
    const states = this.hass.states;
    const reg = (this.host.reg && this.host.reg()) || {};
    const ents = reg.entities || [];
    const own = ents.filter((e) => e.entity_id === climateId)[0];
    const re = /_preset_([a-z]+)_temp$/;
    let ids = own && own.device_id ? ents.filter((e) => e.device_id === own.device_id && e.entity_id.indexOf("number.") === 0 && !e.disabled_by).map((e) => e.entity_id) : [];
    if (!ids.length) {
      const prefix = "number." + climateId.split(".")[1] + "_preset_";
      ids = Object.keys(states).filter((k) => k.indexOf(prefix) === 0);
    }
    const out = {};
    ids.forEach((id) => {
      const m = re.exec(id);
      if (m && states[id] && isFinite(parseFloat(states[id].state))) out[m[1]] = id;
    });
    return out;
  }

  standardsHtml() {
    const states = this.hass.states;
    const order = ["comfort", "eco", "frost", "boost"];
    const pend = this.numPending || (this.numPending = {});
    const now = Date.now();
    const blocks = this.room.climates
      .map((cid) => {
        const nums = this.presetNumbers(cid);
        const keys = order.filter((k) => nums[k]).concat(Object.keys(nums).filter((k) => order.indexOf(k) < 0));
        if (!keys.length) return "";
        const active = (states[cid] && states[cid].attributes.preset_mode) || "";
        const rows = keys
          .map((k) => {
            const id = nums[k];
            const p = pend[id];
            const cur = parseFloat(states[id].state);
            if (p && (now > p.until || Math.abs(cur - p.v) < 0.01)) delete pend[id];
            const v = pend[id] ? pend[id].v : cur;
            return (
              '<div class="drow std' + (active === k ? " act" : "") + '"><span>' + esc(PRESET_LABEL[k] || k) + (active === k ? ' <span class="cap">aktiv</span>' : "") + "</span>" +
              '<span class="stdset"><button class="round sm" data-pnum="' + esc(id) + '|-1" aria-label="' + esc(PRESET_LABEL[k] || k) + ' kälter">' + icon("chevl") + "</button>" +
              "<b>" + fmtNum(v, 1) + "°</b>" +
              '<button class="round sm" data-pnum="' + esc(id) + '|1" aria-label="' + esc(PRESET_LABEL[k] || k) + ' wärmer">' + icon("chev") + "</button></span></div>"
            );
          })
          .join("");
        return (this.room.climates.length > 1 ? '<div class="cap">' + esc(shortName((states[cid] && states[cid].attributes.friendly_name) || cid, this.room.name)) + "</div>" : "") + rows;
      })
      .join("");
    return blocks ? '<div class="dlabel">Standards (Preset-Temperaturen)</div><div class="stds">' + blocks + "</div>" : "";
  }

  bindDetail(q) {
    const states = this.hass.states;
    q("[data-dclose]").forEach((b) => (b.onclick = () => {
      this.detail = null;
      this.render();
    }));
    q("[data-dtoggle]").forEach((b) => (b.onclick = () => this.call("light", "toggle", { entity_id: b.getAttribute("data-dtoggle") })));
    const slide = (input, out, fmt, send) => {
      const start = () => (this.sliding = true);
      input.addEventListener("pointerdown", start);
      input.addEventListener("touchstart", start);
      input.addEventListener("input", () => {
        const o = this.host.el.querySelector('[data-out="' + out + '"]');
        if (o) o.textContent = fmt(input.value);
      });
      input.addEventListener("change", () => {
        this.sliding = false;
        send(parseInt(input.value, 10));
        if (this.pendingRender) this.render();
      });
    };
    q("[data-dbri]").forEach((i) => slide(i, "bri", (v) => v + " %", (v) => this.call("light", "turn_on", { entity_id: i.getAttribute("data-dbri"), brightness_pct: v })));
    q("[data-dct]").forEach((i) => slide(i, "ct", (v) => v + " K", (v) => this.call("light", "turn_on", { entity_id: i.getAttribute("data-dct"), color_temp_kelvin: v })));
    q("[data-hs]").forEach((b) => (b.onclick = () => {
      const hs = b.getAttribute("data-hs").split(",").map(Number);
      this.call("light", "turn_on", { entity_id: this.detail.id, hs_color: hs });
      this.host.toast(b.getAttribute("aria-label"));
    }));
    q("[data-dhvac]").forEach((b) => (b.onclick = () => {
      const v = b.getAttribute("data-dhvac").split("|");
      this.call("climate", "set_hvac_mode", { entity_id: v[0], hvac_mode: v[1] });
    }));
    q("[data-dpreset]").forEach((b) => (b.onclick = () => {
      const v = b.getAttribute("data-dpreset").split("|");
      this.call("climate", "set_preset_mode", { entity_id: v[0], preset_mode: v[1] });
    }));
    q("[data-pnum]").forEach((b) => (b.onclick = () => {
      const v = b.getAttribute("data-pnum").split("|");
      const id = v[0];
      const so = states[id];
      if (!so) return;
      const a = so.attributes;
      const step = a.step || 0.5;
      const pend = this.numPending || (this.numPending = {});
      const base = pend[id] ? pend[id].v : parseFloat(so.state);
      const t = snap(base + parseInt(v[1], 10) * step, step, a.min != null ? a.min : 5, a.max != null ? a.max : 30);
      pend[id] = { v: t, until: Date.now() + 8000 };
      this.render();
      this.numTimer = this.numTimer || {};
      clearTimeout(this.numTimer[id]);
      // Mehrere Tipps zusammenfassen und einmal senden.
      this.numTimer[id] = setTimeout(() => {
        this.call("number", "set_value", { entity_id: id, value: t });
        this.host.toast("Standard " + fmtNum(t, 1) + "°");
      }, 700);
    }));
    q("[data-dstep]").forEach((b) => (b.onclick = () => {
      const v = b.getAttribute("data-dstep").split("|");
      const c = states[v[0]];
      const r = climateRange(c);
      const t = snap((r.target != null ? r.target : 20) + parseInt(v[1], 10) * r.step, r.step, r.min, r.max);
      this.call("climate", "set_temperature", { entity_id: v[0], temperature: t });
      this.host.toast("Soll " + fmtNum(t, 1) + "°");
    }));
  }
}

function btnName(el) {
  return (el && el.getAttribute("aria-label")) || "";
}

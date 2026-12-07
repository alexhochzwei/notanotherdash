// Not Another Dash – Übersicht (Schritt 1).
// Ein Web Component ohne Build-Schritt. Ziel ist Safari 15 (iPad Air 2):
// keine privaten Klassenfelder, kein @container, kein structuredClone.
// Aktualisiert wird gezielt: nur die Kacheln, deren Entitäten sich geändert haben.

import { CSS, TINTS, TINT_NAMES } from "./lib/styles.js";
import { esc } from "./lib/util.js";
import { icon, weatherIcon } from "./lib/icons.js";
import { RoomView } from "./lib/room.js";
import { EnergyView } from "./lib/energy.js";
import { VacuumView } from "./lib/vacuum.js";
import { ClimateView, LightView, CameraView, ScenesView } from "./lib/panels.js";
import {
  buildModel,
  roomEntities,
  roomSummary,
  totals,
  fmtNum,
  conditionText,
  wasteItems,
  departuresMulti,
  hasDepartures,
  domainOf,
  deviceState,
  fmtMin,
  shortName,
  listDevices,
  behaviorLabels,
  BEHAVIORS,
  DEVICE_ICONS,
  openWindows,
  healthIssues,
  ago
} from "./lib/model.js";

/** Ab dieser Breite abwärts stellt sich das Dashboard auf Handy-Ansicht um (gleich wie in styles.js). */
const MOBILE_MQ = "(max-width: 600px)";
const LONG_PRESS_MS = 600;
const HEALTH_EVERY_MS = 30000; // Batterien und Erreichbarkeit höchstens so oft neu prüfen
const IDLE_CHOICES = [["0", "Aus"], ["2", "2 min"], ["5", "5 min"], ["10", "10 min"]];
const REGISTRY_EVENTS = ["area_registry_updated", "floor_registry_updated", "device_registry_updated", "entity_registry_updated", "label_registry_updated"];

function local(key, value) {
  try {
    if (value === undefined) return window.localStorage.getItem("notanotherdash." + key);
    window.localStorage.setItem("notanotherdash." + key, value);
  } catch (e) {
    return null;
  }
  return value;
}

const LINE_COLORS = { SUBWAY: "#6f9ff0", TRAM: "#f2a65a", BUS: "#e0786a", REGIONAL_RAIL: "#9fd38a", SUBURBAN: "#5ec8a8", RAIL: "#c9b6f2" };

function lineColor(transport) {
  const t = String(transport || "").toUpperCase();
  for (const k in LINE_COLORS) if (t.indexOf(k) >= 0) return LINE_COLORS[k];
  return "#f2a65a";
}

/** Schwarz oder Weiß, je nachdem was auf der Hintergrundfarbe besser lesbar ist. */
function textOn(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "");
  if (!m) return "#141012";
  const n = parseInt(m[1], 16);
  const lin = (c) => {
    c /= 255;
    return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4);
  };
  const L = 0.2126 * lin((n >> 16) & 255) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  return L > 0.3 ? "#141012" : "#ffffff";
}

function oldIpad() {
  const m = /OS (\d+)_\d+(?:_\d+)? like Mac OS X/.exec(navigator.userAgent || "");
  return !!(m && parseInt(m[1], 10) < 16);
}

function loadFont() {
  if (document.getElementById("notanotherdash-font")) return;
  const link = document.createElement("link");
  link.id = "notanotherdash-font";
  link.rel = "stylesheet";
  link.href = "https://fonts.googleapis.com/css2?family=Outfit:wght@300;400;500;600&display=swap";
  document.head.appendChild(link);
}

class NotAnotherDashPanel extends HTMLElement {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._hass = null;
    this._started = false;
    this._reg = null;
    this._settings = {};
    this._model = null;
    this._watch = {}; // entity_id -> [Raum-IDs]
    this._last = {}; // entity_id -> zuletzt gesehenes Zustandsobjekt
    this._unsubs = [];
    this._forecast = null;
    this._waste = [];
    this._tab = "look";
    this._timers = {};
    this._health = { battery: [], offline: [] };
    this._healthAt = 0;
    this._info = null; // offenes Hinweisblatt: "windows" | "health"
    this._lastTouch = Date.now();
  }

  set hass(hass) {
    const first = !this._hass;
    this._raw = hass;
    this._hass = this._overlay();
    this._setOffline(hass.connected === false);
    if (first) this._start();
    else if (this._model) this._update();
  }

  /** Hinweis oben, solange die Verbindung zu Home Assistant unterbrochen ist. */
  _setOffline(off) {
    if (off === this._offline) return;
    this._offline = off;
    const root = this._q(".root");
    if (root) root.classList.toggle("isoffline", off);
  }

  // ---------- Lichter sofort anzeigen ----------
  // Nach einem Licht-Befehl zeigt das Dashboard den Zielzustand sofort an, bis HA ihn bestätigt
  // (oder nach 8 s). Sonst bliebe bis zur Rückmeldung des Geräts der alte Zustand stehen.

  _overlay() {
    const raw = this._raw;
    if (!raw) return raw;
    const opt = this._optim || (this._optim = {});
    const now = Date.now();
    const fakes = {};
    Object.keys(opt).forEach((id) => {
      const p = opt[id];
      const s = raw.states[id];
      const done = s && s.state === p.state && (p.bri == null || p.state !== "on" || Math.abs((s.attributes.brightness || 0) - p.bri) <= 3);
      if (!s || now > p.until || done) delete opt[id];
      else fakes[id] = p.fake;
    });
    const h = Object.assign({}, raw);
    if (Object.keys(fakes).length) h.states = Object.assign({}, raw.states, fakes);
    h.callService = (domain, service, data, target, notify, ret) => {
      this._optimistic(domain, service, data || {});
      return raw.callService(domain, service, data, target, notify, ret);
    };
    return h;
  }

  _optimistic(domain, service, data) {
    if (domain !== "light" || ["turn_on", "turn_off", "toggle"].indexOf(service) < 0 || !this._hass) return;
    const ids = [].concat(data.entity_id || []);
    if (!ids.length) return;
    const until = Date.now() + 8000;
    ids.forEach((id) => {
      const cur = this._hass.states[id];
      if (!cur || cur.state === "unavailable") return;
      const on = cur.state === "on";
      const state = service === "turn_off" ? "off" : service === "toggle" ? (on ? "off" : "on") : "on";
      const bri = data.brightness_pct != null ? Math.round(data.brightness_pct * 2.55) : null;
      const attrs = Object.assign({}, cur.attributes);
      if (state === "off") attrs.brightness = null;
      else if (bri != null) attrs.brightness = bri;
      this._optim[id] = { state: state, bri: bri, until: until, fake: Object.assign({}, cur, { state: state, attributes: attrs }) };
    });
    this._hass = this._overlay();
    if (this._model) this._update();
    clearTimeout(this._optimTimer);
    this._optimTimer = setTimeout(() => {
      this._hass = this._overlay();
      if (this._model) this._update();
    }, 8100);
  }

  get hass() {
    return this._hass;
  }

  set narrow(v) {}
  set route(v) {}
  set panel(v) {
    this._panelConfig = (v && v.config) || null;
  }

  connectedCallback() {
    if (this._timer) return;
    this._timer = setInterval(() => this._tick(), 10000);
    this._wasteTimer = setInterval(() => this._loadWaste(), 30 * 60000);
  }

  disconnectedCallback() {
    clearInterval(this._timer);
    clearInterval(this._wasteTimer);
    this._timer = null;
    this._unsubs.forEach((u) => Promise.resolve(u).then((f) => f && f()));
    this._unsubs = [];
    this._started = false;
    this._hass = null;
    this._raw = null;
  }

  // ---------- Laden ----------

  async _start() {
    if (this._started) return;
    this._started = true;
    loadFont();
    this._renderShell();
    try {
      const res = await this._hass.callWS({ type: "notanotherdash/settings/get" });
      this._settings = res.settings || {};
    } catch (e) {
      this._settings = {};
    }
    await this._loadRegistries();
    this._applyLook();
    this._rebuild();
    this._subscribe();
    this._subscribeForecast();
    this._loadWaste();
  }

  async _loadRegistries() {
    const ws = (type) => this._hass.callWS({ type: type }).catch(() => []);
    const r = await Promise.all([
      ws("config/area_registry/list"),
      ws("config/floor_registry/list"),
      ws("config/device_registry/list"),
      ws("config/entity_registry/list"),
      ws("config/label_registry/list")
    ]);
    this._reg = { areas: r[0], floors: r[1], devices: r[2], entities: r[3], labels: r[4] };
  }

  _subscribe() {
    const conn = this._hass.connection;
    let pending = null;
    const reload = () => {
      clearTimeout(pending);
      pending = setTimeout(async () => {
        await this._loadRegistries();
        this._rebuild();
        if (this._q(".settings").classList.contains("open")) this._renderSettings();
      }, 1000);
    };
    REGISTRY_EVENTS.forEach((ev) => this._unsubs.push(conn.subscribeEvents(reload, ev)));
    this._unsubs.push(
      conn.subscribeMessage(
        (msg) => {
          this._settings = msg.settings || {};
          this._applyLook();
          this._rebuild();
          this._subscribeForecast();
          this._loadWaste();
        },
        { type: "notanotherdash/settings/subscribe" }
      )
    );
    // Laufende Timer der Geräte (Restzeit auf Kacheln und in der Raumansicht).
    this._unsubs.push(
      conn
        .subscribeMessage(
          (msg) => {
            this._timers = (msg && msg.timers) || {};
            this._devicesChanged();
          },
          { type: "notanotherdash/timers/subscribe" }
        )
        .catch(() => null)
    );
  }

  /** Timer oder Geräte-Einstellungen geändert: Kacheln, Chips und offene Raumansicht neu zeichnen. */
  _devicesChanged() {
    if (!this._model) return;
    Object.keys(this._model.rooms).forEach((rid) => this._renderTile(rid));
    this._renderChips();
    if (this._roomView && this._roomView.room) this._roomView.refresh();
    const v = this._views && this._views[this._view];
    if (v && v.devicesChanged) v.devicesChanged();
  }

  _devCfg(key) {
    return ((this._settings && this._settings.devices) || {})[key] || {};
  }

  async _saveDevCfg(key, cfg) {
    const devices = Object.assign({}, this._settings.devices || {});
    devices[key] = cfg;
    await this._savePatch({ devices: devices });
    this._devicesChanged();
  }

  async _setTimer(id, minutes) {
    try {
      const res = await this._hass.callWS({ type: "notanotherdash/timer/set", entity_id: id, minutes: minutes });
      this._timers = (res && res.timers) || this._timers;
      this._devicesChanged();
    } catch (e) {
      this._toast("Timer fehlgeschlagen");
    }
  }

  async _cancelTimer(id, turnOff) {
    try {
      const res = await this._hass.callWS({ type: "notanotherdash/timer/cancel", entity_id: id, turn_off: !!turnOff });
      this._timers = (res && res.timers) || this._timers;
      this._devicesChanged();
    } catch (e) {
      this._toast("Befehl fehlgeschlagen");
    }
  }

  /** Laufende Geräte, die auf Kacheln und im Chip zählen: an (nicht Standby), nicht geschützt oder nur Anzeige. */
  _activeDevices(room) {
    const all = (this._model && this._model.devices) || {};
    const ids = room ? room.devices || [] : Object.keys(all);
    return ids
      .map((id) => all[id])
      .filter((d) => d && d.behavior !== "protected" && d.behavior !== "display" && this._devCfg(d.key).tile !== false)
      .map((d) => ({ dev: d, ds: deviceState(d, this._hass.states, this._devCfg(d.key), this._timers[d.id], Date.now()) }))
      .filter((x) => x.ds.active);
  }

  _weatherEntity() {
    const s = this._settings.weather_entity;
    if (s && this._hass.states[s]) return s;
    const ids = Object.keys(this._hass.states).filter((id) => domainOf(id) === "weather");
    return ids[0] || null;
  }

  _subscribeForecast() {
    if (this._forecastUnsub) {
      Promise.resolve(this._forecastUnsub).then((f) => f && f());
      this._forecastUnsub = null;
    }
    this._forecast = null;
    const id = this._weatherEntity();
    if (!id) return;
    this._forecastUnsub = this._hass.connection
      .subscribeMessage(
        (msg) => {
          this._forecast = (msg && msg.forecast) || null;
          this._renderWeather();
        },
        { type: "weather/subscribe_forecast", forecast_type: "daily", entity_id: id }
      )
      .catch(() => null);
  }

  async _loadWaste() {
    const id = this._settings.waste_calendar;
    if (!id || !this._hass) {
      this._waste = [];
      this._renderSide();
      return;
    }
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    const end = new Date(start.getTime() + 15 * 86400000);
    try {
      this._waste = await this._hass.callApi(
        "GET",
        "calendars/" + id + "?start=" + encodeURIComponent(start.toISOString()) + "&end=" + encodeURIComponent(end.toISOString())
      );
    } catch (e) {
      this._waste = [];
    }
    this._renderSide();
  }

  // ---------- Aufbau ----------

  _rebuild() {
    if (!this._reg) return;
    this._model = buildModel(this._reg, this._settings, this._hass.states);
    this._watch = {};
    Object.keys(this._model.rooms).forEach((rid) => {
      roomEntities(this._model.rooms[rid]).forEach((eid) => {
        (this._watch[eid] = this._watch[eid] || []).push(rid);
      });
    });
    this._last = {};
    Object.keys(this._watch).forEach((eid) => (this._last[eid] = this._hass.states[eid]));
    this._checkHealth(true);
    this._renderRooms();
    this._renderChips();
    this._renderWeather();
    this._renderSide();
    this._renderInfo();
    const open = this._roomView && this._roomView.room;
    if (open) {
      if (this._model.rooms[open.id]) this._roomView.refresh(this._model.rooms[open.id]);
      else this._roomView.close();
    }
    const cv = this._views && this._views[this._view];
    if (cv) cv.show();
  }

  _update() {
    const states = this._hass.states;
    const dirty = {};
    let any = false;
    Object.keys(this._watch).forEach((eid) => {
      if (states[eid] !== this._last[eid]) {
        this._last[eid] = states[eid];
        this._watch[eid].forEach((rid) => (dirty[rid] = true));
        any = true;
      }
    });
    Object.keys(dirty).forEach((rid) => this._renderTile(rid));
    const open = this._roomView && this._roomView.room;
    if (open && dirty[open.id]) this._roomView.refresh(this._model.rooms[open.id]);
    if (any) {
      this._checkHealth(false);
      this._renderChips();
      this._renderInfo();
    }

    const side = [this._weatherEntity(), this._settings.outdoor_temp_entity].concat(this._depSource().ids);
    let sideDirty = false;
    side.forEach((eid) => {
      if (eid && states[eid] !== this._last["side:" + eid]) {
        this._last["side:" + eid] = states[eid];
        sideDirty = true;
      }
    });
    if (sideDirty) {
      this._renderWeather();
      this._renderSide();
    }
    this._viewChanged(states);
  }

  _tick() {
    const el = this._q(".clock");
    if (!el) return;
    const now = new Date();
    el.textContent = now.toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" });
    this._q(".date").textContent = now.toLocaleDateString("de-DE", { weekday: "long", day: "numeric", month: "long" });
    // Abfahrten zählen Minuten herunter, auch ohne neuen Zustand.
    if (this._depSource().ids.length) this._renderSide();
    // Restzeit der Timer: einmal pro Minute neu zeichnen.
    const minute = Math.floor(Date.now() / 60000);
    if (Object.keys(this._timers || {}).length && minute !== this._timerMinute) {
      this._timerMinute = minute;
      this._devicesChanged();
    }
    if (this._model && this._hass && this._checkHealth(false)) this._renderChips();
    this._tickRest(now);
  }

  // ---------- Hinweise: Batterien und Erreichbarkeit ----------

  /** Hinweise neu ermitteln (höchstens alle 30 s, außer force); true, wenn sich die Anzahl geändert hat. */
  _checkHealth(force) {
    const now = Date.now();
    if (!force && now - this._healthAt < HEALTH_EVERY_MS) return false;
    this._healthAt = now;
    const before = this._health.battery.length + "|" + this._health.offline.length;
    this._health = healthIssues(this._reg || {}, this._hass.states, this._settings, this._model);
    return before !== this._health.battery.length + "|" + this._health.offline.length;
  }

  // ---------- Ruhemodus (je Gerät): nach einiger Zeit ohne Berührung Übersicht und abgedunkelte Uhr ----------

  _idleMs() {
    const min = parseInt(local("idle") || "0", 10);
    return min > 0 ? min * 60000 : 0;
  }

  _tickRest(now) {
    const root = this._q(".root");
    if (!root) return;
    if (root.classList.contains("resting")) {
      this._q(".restclock").textContent = this._q(".clock").textContent;
      this._q(".restdate").textContent = this._q(".date").textContent;
      // Gegen Einbrennen: die Uhr wandert jede Minute ein Stück.
      const m = now.getHours() * 60 + now.getMinutes();
      this._q(".restbox").style.transform = "translate(calc(-50% + " + Math.round(Math.sin(m / 7) * 70) + "px),calc(-50% + " + Math.round(Math.cos(m / 11) * 50) + "px))";
      return;
    }
    const idle = this._idleMs();
    // Nicht mitten in den Einstellungen: dort kann ein ungespeicherter Entwurf offen sein.
    if (!idle || Date.now() - this._lastTouch < idle || this._q(".settings").classList.contains("open")) return;
    this._closeInfo();
    if (this._view !== "home") this._showView("home");
    else if (this._roomView && this._roomView.isOpen()) this._roomView.close();
    root.classList.add("resting");
    this._tickRest(now);
  }

  _wake() {
    this._lastTouch = Date.now();
    this._q(".root").classList.remove("resting");
  }

  _q(sel) {
    return this.shadowRoot.querySelector(sel);
  }

  _applyLook() {
    const mode = local("lite") || "auto";
    const lite = mode === "on" || (mode === "auto" && oldIpad());
    const root = this._q(".root");
    if (!root) return;
    root.classList.toggle("lite", lite);
    const tint = TINTS[this._settings.tint] || TINTS.plum;
    this._q(".glow").style.background = "radial-gradient(closest-side, " + tint + " 0%, " + tint + " 96%, rgba(0,0,0,0) 100%)";
  }

  // ---------- Darstellung ----------

  _renderShell() {
    this.shadowRoot.innerHTML =
      "<style>" +
      CSS +
      "</style>" +
      '<div class="root" lang="de">' +
      '<div class="glow" aria-hidden="true"></div>' +
      '<div class="home"><header><div><div class="lbl date"></div><div class="clock"></div></div>' +
      '<div class="weather"></div><div class="chips"></div></header>' +
      '<div class="body"><aside class="side" aria-label="Erinnerungen und Abfahrten"></aside><main class="rooms"></main></div></div>' +
      '<section class="view" aria-live="polite"></section>' +
      '<nav class="dock" aria-label="Bereiche">' +
      this._dockBtn("home", "Übersicht", "home", true) +
      this._dockBtn("thermo", "Klima", "climate") +
      this._dockBtn("bulb", "Licht", "light") +
      this._dockBtn("bolt", "Energie", "energy") +
      this._dockBtn("vacuum", "Sauger", "vacuum") +
      "</nav>" +
      '<button class="gear" aria-label="Einstellungen, gedrückt halten">' +
      '<svg class="ring" viewBox="0 0 58 58" aria-hidden="true"><circle cx="29" cy="29" r="27"></circle></svg>' +
      icon("gear", "gic") +
      "</button>" +
      '<section class="roomsheet"></section>' +
      '<section class="info"></section>' +
      '<div class="toast" role="status"></div>' +
      '<section class="settings" aria-label="Einstellungen"></section>' +
      '<div class="offline" role="status">' + icon("close") + "Keine Verbindung zu Home Assistant</div>" +
      '<button class="rest" aria-label="Ruhemodus beenden"><div class="restbox"><div class="restclock"></div><div class="restdate"></div></div></button>' +
      "</div>";
    this._tick();
    if (this._offline) this._q(".root").classList.add("isoffline");

    const sr = this.shadowRoot;
    sr.querySelector(".rooms").addEventListener("click", (e) => {
      const t = e.target.closest ? e.target.closest(".tile") : null;
      if (t && this._model && this._model.rooms[t.getAttribute("data-room")]) this._roomView.open(this._model.rooms[t.getAttribute("data-room")]);
    });
    sr.querySelector("nav.dock").addEventListener("click", (e) => {
      const b = e.target.closest ? e.target.closest(".dockbtn") : null;
      if (!b || b.classList.contains("act")) return;
      const view = b.getAttribute("data-view");
      if (view) this._showView(view);
    });
    sr.querySelector(".chips").addEventListener("click", (e) => {
      const c = e.target.closest ? e.target.closest("[data-chip]") : null;
      const k = c ? c.getAttribute("data-chip") : "";
      if (k === "scenes") this._showView("scenes");
      else if (k) this._openInfo(k);
    });
    // Ruhemodus: jede Berührung zählt; beendet wird er mit einem Tipp auf die abgedunkelte Fläche.
    const touched = () => (this._lastTouch = Date.now());
    sr.querySelector(".root").addEventListener("pointerdown", touched, true);
    sr.querySelector(".root").addEventListener("keydown", touched, true);
    sr.querySelector(".rest").addEventListener("click", () => this._wake());
    this._bindGear(sr.querySelector(".gear"));
    // Schmale Bildschirme (Handy): Zahnrad oben im Kopf statt unten rechts, wo die Leiste liegt.
    if (window.matchMedia) {
      const mq = window.matchMedia(MOBILE_MQ);
      const place = () => {
        const gear = sr.querySelector(".gear");
        const root = sr.querySelector(".root");
        if (!gear || !root) return;
        if (mq.matches) sr.querySelector(".home > header").appendChild(gear);
        else root.insertBefore(gear, sr.querySelector(".roomsheet"));
      };
      place();
      if (mq.addEventListener) mq.addEventListener("change", place);
      else if (mq.addListener) mq.addListener(place);
    }
    this._roomView = new RoomView({
      el: sr.querySelector(".roomsheet"),
      hass: () => this._hass,
      toast: (text) => this._toast(text),
      showGraph: () => this._settings.show_graph !== false,
      reg: () => this._reg || {},
      model: () => this._model,
      timers: () => this._timers,
      devCfg: (key) => this._devCfg(key),
      saveDevCfg: (key, cfg) => this._saveDevCfg(key, cfg),
      setTimer: (id, m) => this._setTimer(id, m),
      cancelTimer: (id, off) => this._cancelTimer(id, off),
      floorName: (id) => {
        const f = (this._reg && this._reg.floors ? this._reg.floors : []).filter((x) => x.floor_id === id)[0];
        return f ? f.name : "";
      }
    });
    const viewEl = sr.querySelector(".view");
    const panelHost = {
      el: viewEl,
      hass: () => this._hass,
      model: () => this._model,
      settings: () => this._settings,
      toast: (text) => this._toast(text),
      openRoom: (id) => {
        if (this._model && this._model.rooms[id]) this._roomView.open(this._model.rooms[id]);
      }
    };
    this._views = {
      energy: new EnergyView({
        el: viewEl,
        hass: () => this._hass,
        settings: () => this._settings,
        forecast: () => this._forecast,
        weatherEntity: () => this._weatherEntity(),
        toast: (text) => this._toast(text),
        model: () => this._model,
        areaName: (id) => this._areaName(id),
        devCfg: (key) => this._devCfg(key),
        timers: () => this._timers
      }),
      climate: new ClimateView(panelHost),
      light: new LightView(panelHost),
      camera: new CameraView(panelHost),
      scenes: new ScenesView(panelHost),
      vacuum: new VacuumView({
        el: viewEl,
        hass: () => this._hass,
        settings: () => this._settings,
        reg: () => this._reg || {},
        areas: () => ((this._reg && this._reg.areas) || []).slice().sort((a, b) => a.name.localeCompare(b.name, "de")),
        saveSettings: (patch) => this._savePatch(patch),
        toast: (text) => this._toast(text)
      })
    };
    this._view = "home";
  }

  _dockBtn(ic, label, view, active) {
    return (
      '<button class="dockbtn' + (active ? " act" : "") + '"' + (view ? ' data-view="' + view + '"' : "") + (active ? ' aria-current="page"' : "") + ">" + icon(ic) + esc(label) + "</button>"
    );
  }

  _showView(view) {
    const old = this._views[this._view];
    if (old) old.hide();
    this._view = view;
    const root = this._q(".root");
    root.classList.toggle("inview", view !== "home");
    Array.prototype.forEach.call(this.shadowRoot.querySelectorAll(".dockbtn"), (b) => {
      const on = (b.getAttribute("data-view") || "") === view;
      b.classList.toggle("act", on);
      if (on) b.setAttribute("aria-current", "page");
      else b.removeAttribute("aria-current");
    });
    if (this._roomView && this._roomView.isOpen()) this._roomView.close();
    const v = this._views[view];
    this._q(".view").scrollTop = 0;
    if (v && this._hass && this._reg) v.show();
  }

  _viewChanged(states) {
    const v = this._views && this._views[this._view];
    if (!v) return;
    const ids = v.watched ? v.watched() : [];
    let changed = false;
    ids.forEach((id) => {
      if (states[id] !== this._last["view:" + id]) {
        this._last["view:" + id] = states[id];
        changed = true;
      }
    });
    if (changed) v.render();
  }

  _bindGear(btn) {
    let timer = null;
    let pressing = false;
    const down = (e) => {
      e.preventDefault();
      pressing = true;
      btn.classList.add("press");
      timer = setTimeout(() => {
        pressing = false;
        btn.classList.remove("press");
        this._openSettings();
      }, LONG_PRESS_MS);
    };
    const up = () => {
      if (!pressing) return;
      pressing = false;
      clearTimeout(timer);
      btn.classList.remove("press");
      this._toast("Gedrückt halten für Einstellungen");
    };
    btn.addEventListener("pointerdown", down);
    btn.addEventListener("pointerup", up);
    btn.addEventListener("pointerleave", up);
    btn.addEventListener("pointercancel", up);
    btn.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  _toast(text) {
    const t = this._q(".toast");
    t.textContent = text;
    t.classList.add("show");
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.remove("show"), 2000);
  }

  _renderRooms() {
    const main = this._q(".rooms");
    const floors = this._model.floors;
    if (!floors.length) {
      main.innerHTML =
        '<div class="empty">Keine Bereiche gefunden. Lege in Home Assistant unter Einstellungen → Bereiche Räume an und ordne ihnen Geräte zu.</div>';
      return;
    }
    main.innerHTML = floors
      .map(
        (f) =>
          '<section class="floor">' +
          (f.name ? '<div class="lbl">' + esc(f.name) + "</div>" : "") +
          '<div class="grid">' +
          f.rooms.map((r) => '<button class="tile" data-room="' + esc(r.id) + '"></button>').join("") +
          "</div></section>"
      )
      .join("");
    Object.keys(this._model.rooms).forEach((rid) => this._renderTile(rid));
  }

  _renderTile(rid) {
    const room = this._model.rooms[rid];
    const el = this.shadowRoot.querySelector('.tile[data-room="' + (window.CSS && window.CSS.escape ? window.CSS.escape(rid) : rid) + '"]');
    if (!room || !el) return;
    const s = roomSummary(room, this._hass.states, Date.now());
    // Ist/Soll: Zahlen orange, wenn geheizt wird (nur bei Räumen mit Thermostat).
    let temp = "";
    if (s.temp != null) {
      temp = fmtNum(s.temp, 1) + "°";
      if (room.climates.length) {
        temp =
          '<span class="ttemp' + (s.heating ? " on" : "") + '" aria-label="' + (s.heating ? "heizt" : "heizt nicht") + '">' +
          temp + (s.target != null ? '<span class="tgt">/' + fmtNum(s.target, s.target % 1 ? 1 : 0) + "°</span>" : "") +
          "</span>";
      }
    }
    const sub = [temp];
    if (s.hum != null) sub.push(Math.round(s.hum) + " %");
    // Offene Fenster zuerst: der Hinweis darf nicht hinter den übrigen (höchstens drei) verschwinden.
    const pills = [];
    if (s.windowsOpen) pills.push('<span class="pill alert">' + icon("window") + (s.windowsOpen > 1 ? s.windowsOpen + " Fenster" : "Fenster") + "</span>");
    if (s.lightsOn) pills.push('<span class="pill light">' + icon("bulb") + s.lightsOn + "/" + s.lightsTotal + "</span>");
    const act = this._activeDevices(room);
    if (act.length === 1) {
      const x = act[0];
      pills.push(
        '<span class="pill ' + (x.dev.icon === "heater" ? "heat" : "light") + '">' + icon(x.ds.left != null ? "timer" : x.dev.icon) +
          esc(shortName(x.dev.name, room.name)) + (x.ds.left != null ? " " + fmtMin(x.ds.left) : "") + "</span>"
      );
    } else if (act.length > 1) pills.push('<span class="pill light">' + icon("plug") + act.length + " Geräte</span>");
    if (s.cover) pills.push('<span class="pill">' + icon("shade") + esc(s.cover) + "</span>");
    if (s.presence) pills.push('<span class="pill">' + icon("person") + esc(s.presence) + "</span>");
    if (s.cameras && pills.length < 3) pills.push('<span class="pill">' + icon("camera") + "Kamera</span>");
    pills.length = Math.min(pills.length, 3);
    el.classList.toggle("on", s.lightsOn > 0);
    el.setAttribute("aria-label", room.name + " öffnen");
    el.innerHTML =
      '<div><div class="tname">' + esc(room.name) + '</div><div class="tsub">' + sub.filter(Boolean).join('<span class="dot">·</span>') + "</div></div>" +
      '<div class="pills">' + pills.join("") + "</div>";
  }

  /** Chip der Kopfzeile; mit key ein Knopf, der eine Ansicht oder ein Hinweisblatt öffnet. */
  _chip(ic, color, label, small, key, cls) {
    const body = icon(ic).replace('class="ic"', 'class="ic" style="color:' + color + '"') + label + (small ? " <small>" + small + "</small>" : "");
    return key ? '<button class="chip' + (cls ? " " + cls : "") + '" data-chip="' + key + '">' + body + "</button>" : '<span class="chip">' + body + "</span>";
  }

  _renderChips() {
    const rooms = this._model.rooms;
    const t = totals(Object.keys(rooms).map((rid) => roomSummary(rooms[rid], this._hass.states, Date.now())));
    let devices = "";
    if (Object.keys(this._model.devices || {}).length) {
      const act = this._activeDevices();
      const w = act.reduce((a, x) => a + (x.ds.w || 0), 0);
      devices = this._chip("plug", "#f2a65a", "Geräte", act.length + " an" + (w >= 1 ? " · " + (w >= 1000 ? fmtNum(w / 1000, 1) + " kW" : Math.round(w) + " W") : ""));
    }
    const issues = this._health.battery.length + this._health.offline.length;
    this._q(".chips").innerHTML =
      (issues ? this._chip("wrench", "currentColor", String(issues), "", "health", "warn").replace("<button ", '<button aria-label="' + issues + (issues === 1 ? " Hinweis" : " Hinweise") + '" ') : "") +
      this._chip("bulb", "#f2a65a", "Licht", t.lights + " an") +
      this._chip("flame", "#ff8f5c", "Heizung", t.heating + " aktiv") +
      devices +
      this._chip("play", "#c9a6ff", "Szenen", "", "scenes") +
      this._chip("window", "#a9c6ff", "Fenster", t.windows ? t.windows + " offen" : "alle zu", "windows");
  }

  // ---------- Hinweisblätter: offene Fenster, Batterien und Erreichbarkeit ----------

  _openInfo(kind) {
    this._info = kind;
    this._renderInfo();
  }

  _closeInfo() {
    if (!this._info) return;
    this._info = null;
    this._q(".info").innerHTML = "";
  }

  _renderInfo() {
    const el = this._q(".info");
    if (!el || !this._info || !this._model) return;
    const roomRow = (room, sub, right) =>
      '<button class="row link" data-inforoom="' + esc(room.id) + '"><div><div class="t">' + esc(room.name) + '</div><div class="d">' + sub + "</div></div>" +
      (right || "") + icon("chev") + "</button>";
    let title;
    let body = "";
    if (this._info === "windows") {
      title = "Fenster";
      const now = Date.now();
      const list = openWindows(this._model, this._hass.states);
      const total = Object.keys(this._model.rooms).reduce((n, rid) => n + this._model.rooms[rid].windows.length, 0);
      body = list.length
        ? '<div class="group">' +
          list
            .map((x) =>
              roomRow(
                x.room,
                esc(x.items.map((i) => i.name + (i.since ? " · " + ago(now - i.since) : "")).join(", ")),
                x.heating ? '<span class="ival low">Heizung läuft</span>' : ""
              )
            )
            .join("") +
          "</div>"
        : '<div class="note">' + (total ? "Alle " + total + " Fenster sind zu." : "Keine Fensterkontakte in deinen Bereichen gefunden.") + "</div>";
    } else {
      title = "Hinweise";
      const h = this._health;
      const rows = (items, right) =>
        '<div class="group">' + items.map((x) => '<button class="row link" data-inforoom="' + esc(x.room.id) + '"><div><div class="t">' + esc(x.name) + '</div><div class="d">' + esc(x.room.name) + "</div></div>" + right(x) + icon("chev") + "</button>").join("") + "</div>";
      if (h.battery.length) body += '<div class="ilbl">Batterie schwach</div>' + rows(h.battery, (x) => '<span class="ival low">' + (x.pct != null ? Math.round(x.pct) + " %" : "schwach") + "</span>");
      if (h.offline.length) body += '<div class="ilbl">Nicht erreichbar</div>' + rows(h.offline, () => "");
      if (!body) body = '<div class="note">Alles in Ordnung: keine schwache Batterie, alle Geräte erreichbar.</div>';
    }
    el.innerHTML =
      '<div class="edetail"><div class="sheet edsheet infosheet" role="dialog" aria-label="' + title + '">' +
      '<div class="chead"><div class="ptitle">' + title + '</div><button class="round" data-infoclose="1" aria-label="Schließen">' + icon("close") + "</button></div>" +
      '<div class="edbody">' + body + "</div></div></div>";
    const ov = el.querySelector(".edetail");
    ov.addEventListener("click", (e) => {
      if (e.target === ov) this._closeInfo();
    });
    el.querySelector("[data-infoclose]").onclick = () => this._closeInfo();
    Array.prototype.forEach.call(el.querySelectorAll("[data-inforoom]"), (b) => (b.onclick = () => {
      const room = this._model.rooms[b.getAttribute("data-inforoom")];
      this._closeInfo();
      if (!room) return;
      if (this._view !== "home") this._showView("home");
      this._roomView.open(room);
    }));
  }

  _renderWeather() {
    const el = this._q(".weather");
    if (!el || !this._hass) return;
    const wid = this._weatherEntity();
    const w = wid ? this._hass.states[wid] : null;
    const out = this._settings.outdoor_temp_entity ? this._hass.states[this._settings.outdoor_temp_entity] : null;
    let temp = null;
    if (out && isFinite(parseFloat(out.state))) temp = parseFloat(out.state);
    else if (w && w.attributes && w.attributes.temperature != null) temp = parseFloat(w.attributes.temperature);
    if (!w && temp == null) {
      el.innerHTML = "";
      return;
    }
    const parts = [];
    if (w) parts.push(conditionText(w.state));
    const f = this._forecast && this._forecast[0];
    if (f && f.temperature != null) parts.push((f.templow != null ? Math.round(f.templow) + "° / " : "") + Math.round(f.temperature) + "°");
    el.innerHTML =
      icon(weatherIcon(w ? w.state : "")) +
      '<div style="display:flex;flex-direction:column"><span class="t">' + (temp != null ? Math.round(temp) + "°" : "–") + '</span><span class="s">' +
      esc(parts.filter(Boolean).join(" · ")) + "</span></div>";
  }

  _renderSide() {
    const el = this._q(".side");
    if (!el || !this._hass) return;
    const st = this._settings;
    let html = "";
    if (st.waste_calendar) {
      const items = wasteItems(this._waste, Date.now(), 3);
      html +=
        '<div class="waste">' +
        (items.length
          ? items
              .map(
                (i) =>
                  '<div class="rem' + (i.soon ? " soon" : "") + '"><span class="badge">' + icon(i.icon) + '</span><span class="t">' + esc(i.title) + '</span><span class="s">' + esc(i.when) + "</span></div>"
              )
              .join("")
          : '<div class="empty">Keine Abholung in den nächsten zwei Wochen</div>') +
        "</div>";
    }
    const src = this._depSource();
    if (src.ids.length) {
      const now = Date.now();
      const list = departuresMulti(src.ids.map((id) => this._hass.states[id]), now, st.departures_count || 3);
      const name = src.name;
      if (html) html += '<div class="sep"></div>';
      html +=
        '<div class="deps"><div class="stop">' + icon("bus") + esc(name) + "</div>" +
        (list.length
          ? list
              .map(
                (d) =>
                  '<div class="dep' + (d.cancelled ? " gone" : "") + '"><span class="line" style="' + this._lineStyle(d) + '">' + esc(d.line) + '</span><span class="to">' + esc(d.to) + '</span><span class="min' + (d.delay > 0 ? " late" : "") + '">' +
                  (d.cancelled
                    ? "fällt aus"
                    : d.minutes == null
                    ? ""
                    : d.minutes < 1
                    ? "jetzt"
                    : d.minutes > 59
                    ? new Date(d.at).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" })
                    : d.minutes + " Min.") +
                  (d.delay > 0 && !d.cancelled ? " <small>+" + d.delay + "</small>" : "") +
                  "</span></div>"
              )
              .join("")
          : '<div class="empty">Keine Abfahrten gefunden</div>') +
        "</div>";
    }
    if (!html) html = '<div class="empty">Müllkalender und Abfahrten wählst du in den Einstellungen (Zahnrad unten rechts gedrückt halten).</div>';
    el.innerHTML = html;
  }

  // ---------- Einstellungen ----------

  _openSettings() {
    this._draft = JSON.parse(JSON.stringify(this._settings || {}));
    this._devDetail = null;
    this._sQuery = "";
    this._sPane = false;
    this._q(".settings").classList.add("open");
    this._renderSettings();
  }

  _closeSettings() {
    this._q(".settings").classList.remove("open");
  }

  async _saveSettings() {
    try {
      await this._hass.callWS({ type: "notanotherdash/settings/save", settings: this._draft });
      this._settings = this._draft;
      this._applyLook();
      this._rebuild();
      this._subscribeForecast();
      this._loadWaste();
      this._closeSettings();
    } catch (e) {
      this._toast("Speichern fehlgeschlagen");
    }
  }

  /** Einzelne Einstellungen aus einer Ansicht heraus speichern (z. B. Reinigungsplan). */
  async _savePatch(patch) {
    const next = Object.assign({}, this._settings, patch);
    await this._hass.callWS({ type: "notanotherdash/settings/save", settings: next });
    this._settings = next;
  }

  _entityOptions(filter, current) {
    const states = this._hass.states;
    const ids = Object.keys(states).filter((id) => filter(id, states[id])).sort();
    return (
      '<option value="">– keine –</option>' +
      ids
        .map((id) => {
          const n = states[id].attributes.friendly_name || id;
          return '<option value="' + esc(id) + '"' + (id === current ? " selected" : "") + ">" + esc(n) + " (" + esc(id) + ")</option>";
        })
        .join("")
    );
  }

  // ---------- Einstellungen (Aufbau wie die iPad-Einstellungen) ----------

  _pages() {
    return [
      [
        { key: "look", title: "Darstellung", icon: "paint", color: "#8e5cf7" },
        { key: "side", title: "Kopfzeile & Erinnerungen", icon: "layout", color: "#f08a24" }
      ],
      [
        { key: "rooms", title: "Räume", icon: "home", color: "#2f7cf6" },
        { key: "devices", title: "Geräte", icon: "plug", color: "#34b75a" },
        { key: "presence", title: "Anwesenheit", icon: "person", color: "#20a8b8" }
      ],
      [
        { key: "energy", title: "Energie", icon: "bolt", color: "#2fb36b" },
        { key: "burner", title: "Gas & Brenner", icon: "flame", color: "#f07a2a" },
        { key: "vacuum", title: "Sauger", icon: "vacuum", color: "#5b5fe0" }
      ]
    ];
  }

  _tileIcon(name, color, size) {
    return '<span class="stile' + (size ? " " + size : "") + '" style="background:' + color + '">' + icon(name) + "</span>";
  }

  /** Abschnitt: Überschrift, gruppierte Zeilen, Fußnote. */
  _sec(header, rows, footer) {
    return (
      '<div class="sec">' +
      (header ? '<div class="shdr">' + esc(header) + "</div>" : "") +
      '<div class="group">' + rows + "</div>" +
      (footer ? '<div class="sfoot">' + footer + "</div>" : "") +
      "</div>"
    );
  }

  _swRow(title, desc, on, attrs) {
    return (
      '<div class="row"><div><div class="t">' + esc(title) + "</div>" + (desc ? '<div class="d">' + esc(desc) + "</div>" : "") + "</div>" +
      '<button class="sw' + (on ? " on" : "") + '" role="switch" aria-checked="' + !!on + '" aria-label="' + esc(title) + '" ' + attrs + "></button></div>"
    );
  }

  _pageHtml(key) {
    const d = this._draft;
    const reg = this._reg || {};
    if (key === "look") {
      const lite = local("lite") || "auto";
      return (
        this._sec(
          "Dieses Gerät",
          '<div class="row"><div><div class="t">Lite-Modus</div><div class="d">Ohne Unschärfe und Schatten, für ältere iPads</div></div><div class="seg" data-local="lite">' +
            [["auto", "Auto"], ["on", "An"], ["off", "Aus"]].map((o) => '<button data-val="' + o[0] + '" class="' + (lite === o[0] ? "on" : "") + '">' + o[1] + "</button>").join("") +
            "</div></div>" +
            '<div class="row"><div><div class="t">Ruhemodus</div><div class="d">Ohne Berührung: Übersicht und abgedunkelte Uhr</div></div><div class="seg" data-local="idle">' +
            IDLE_CHOICES.map((o) => '<button data-val="' + o[0] + '" class="' + ((local("idle") || "0") === o[0] ? "on" : "") + '">' + o[1] + "</button>").join("") +
            "</div></div>",
          "Gilt nur für dieses Tablet bzw. diesen Browser."
        ) +
        this._sec(
          "Alle Geräte",
          '<div class="row"><div><div class="t">Hintergrund-Farbton</div><div class="d">' + TINT_NAMES[TINTS[d.tint] ? d.tint : "plum"] + '</div></div><div style="margin-left:auto;display:flex;gap:10px">' +
            Object.keys(TINTS).map((k) => '<button class="tint' + ((d.tint || "plum") === k ? " on" : "") + '" data-tint="' + k + '" aria-label="' + TINT_NAMES[k] + '" style="background:' + TINTS[k] + '"></button>').join("") +
            "</div></div>" +
            this._swRow("Temperaturverlauf in der Heizungskarte", "", d.show_graph !== false, 'data-flag="show_graph"')
        )
      );
    }
    if (key === "side") {
      return (
        this._sec(
          "Kopfzeile",
          this._entRow("weather_entity", "Wetter", "Ohne Auswahl die erste Wetter-Entität", (id) => domainOf(id) === "weather") +
            this._entRow("outdoor_temp_entity", "Außentemperatur", "Ersetzt die Temperatur des Wetterdienstes", (id, s) => domainOf(id) === "sensor" && (s.attributes.device_class === "temperature" || s.attributes.unit_of_measurement === "°C"))
        ) +
        this._sec("Erinnerungen", this._entRow("waste_calendar", "Müllkalender", "Termine der nächsten zwei Wochen", (id) => domainOf(id) === "calendar")) +
        this._sec(
          "Abfahrten",
          this._depRow() +
            '<div class="row"><div><div class="t">Anzahl Abfahrten</div></div><div class="seg" data-seg="departures_count">' +
            [2, 3, 4].map((n) => '<button data-val="' + n + '" class="' + ((d.departures_count || 3) === n ? "on" : "") + '">' + n + "</button>").join("") +
            "</div></div>"
        )
      );
    }
    if (key === "rooms") {
      const hidden = d.hidden_rooms || [];
      return this._sec(
        "In der Übersicht zeigen",
        (reg.areas || [])
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name, "de"))
          .map((a) => this._swRow(a.name, "", hidden.indexOf(a.area_id) < 0, 'data-room="' + esc(a.area_id) + '"'))
          .join(""),
        "Räume kommen aus den Bereichen in Home Assistant. Einzelne Geräte blendest du unter „Geräte“ aus oder in HA mit dem Label „Dashboard aus“."
      );
    }
    if (key === "presence") {
      const PRES = ["input_boolean", "binary_sensor", "switch", "person", "device_tracker", "zone", "group"];
      return this._sec(
        "",
        this._entRow("presence_entity", "Anwesenheit", "Zuhause = an / home / Personen in der Zone > 0", (id) => PRES.indexOf(domainOf(id)) >= 0) +
          this._entRow("guest_entity", "Gäste", "Schalter (input_boolean) für „Gäste da“ im Klima-Panel", (id) => ["input_boolean", "switch"].indexOf(domainOf(id)) >= 0) +
          this._entRow("return_entity", "Rückkehrtermin", "input_datetime mit Datum und Uhrzeit", (id, s) => domainOf(id) === "input_datetime" && s.attributes.has_date && s.attributes.has_time),
        "Das Dashboard zeigt und schaltet nur diese Entitäten. Was bei Abwesenheit passiert, regeln deine Automationen in Home Assistant. Auch der Zeitplan des Saugers richtet sich nach der Anwesenheit."
      );
    }
    if (key === "energy") {
      const isTotal = (s) => s.attributes.state_class === "total_increasing" || s.attributes.state_class === "total";
      return (
        this._sec(
          "Zähler",
          this._entRow("gas_entity", "Gaszähler", "Zählerstand (kWh oder m³) mit Langzeitstatistik", (id, s) => domainOf(id) === "sensor" && isTotal(s) && (s.attributes.device_class === "gas" || s.attributes.device_class === "energy")) +
            this._entRow("electricity_entity", "Stromzähler", "Zählerstand in kWh", (id, s) => domainOf(id) === "sensor" && isTotal(s) && s.attributes.device_class === "energy") +
            this._entRow("power_entity", "Aktuelle Leistung", "Strom jetzt in W", (id, s) => domainOf(id) === "sensor" && s.attributes.device_class === "power")
        ) +
        this._sec(
          "Gasmodell",
          '<div class="row"><div><div class="t">Heizgrenze</div><div class="d">Auto: aus dem Verlauf gelernt</div></div><div class="seg" data-seg="hdd_base">' +
            [0, 12, 15, 18].map((n) => '<button data-val="' + n + '" class="' + ((d.hdd_base || 0) === n ? "on" : "") + '">' + (n ? n + "°" : "Auto") + "</button>").join("") +
            "</div></div>" +
            '<div class="row"><div><div class="t">Modell lernt ab</div><div class="d">Leer = ganze Historie</div></div><input type="date" class="dinput" data-date="model_since" value="' + esc(d.model_since || "") + '"></div>' +
            '<div class="row"><div><div class="t">Gas-Grundpreis pro Monat</div></div><input type="number" step="0.01" min="0" class="dinput" data-num="gas_base_price_month" value="' + esc(d.gas_base_price_month != null ? d.gas_base_price_month : "") + '" placeholder="€"></div>' +
            this._entRow("energy_temp_entity", "Außentemperatur (Historie)", "Ergänzt ältere Tage für das Modell", (id, s) => domainOf(id) === "sensor" && (s.attributes.device_class === "temperature" || s.attributes.unit_of_measurement === "°C")),
          "Heizgrenze und Lernzeitraum bestimmen die Gas-Prognose. Der Grundpreis zählt nur in der Monatskachel."
        ) +
        this._sec(
          "Verbraucher",
          '<button class="row link" data-page="devices"><div class="t">Geräte in der Verbraucherliste</div><span class="val">' +
            ((this._model && Object.keys(this._model.devices || {}).filter((k) => this._model.devices[k].power || this._model.devices[k].energy).length) || 0) + "</span>" + icon("chev") + "</button>",
          "Steckdosen mit Leistungsmessung erscheinen automatisch. Welche gezeigt werden, legst du je Gerät fest."
        )
      );
    }
    if (key === "burner") {
      const tempOnly = (id, s) => domainOf(id) === "sensor" && (s.attributes.device_class === "temperature" || s.attributes.unit_of_measurement === "°C");
      return (
        this._sec(
          "Brenner",
          this._entRow("burner_entity", "Brenner an", "binary_sensor, der an ist, solange der Brenner läuft", (id) => domainOf(id) === "binary_sensor") +
            this._entRow("burner_starts_entity", "Brennerstarts heute", "Zähler, der um Mitternacht auf 0 springt", (id, s) => domainOf(id) === "sensor" && !!s.attributes.state_class && s.attributes.device_class !== "temperature") +
            this._entRow("burner_runtime_entity", "Brennerlaufzeit heute", "Laufzeit seit Mitternacht (h, min oder s)", (id, s) => domainOf(id) === "sensor" && ["h", "min", "s"].indexOf(s.attributes.unit_of_measurement) >= 0),
          "Für den Tab „Brenner“ in der Gas-Analyse. Nötig ist nur „Brenner an“."
        ) +
        this._sec(
          "Typenschild",
          this._numRow("gas_kwh_per_unit", "Energie je Einheit Gas", "kWh je m³; bei Zählern in kWh leer lassen", "kWh") +
            this._numRow("burner_min_kw", "Kleinste Brennerleistung", "In kW", "kW") +
            this._numRow("burner_max_kw", "Größte Brennerleistung", "In kW", "kW")
        ) +
        this._sec(
          "Fühler",
          this._entRow("boiler_return_entity", "Kesselrücklauf", "Für die Brennwertnutzung", tempOnly) +
            this._numRow("condensing_temp", "Taupunkt", "Leer = 55 °C", "°C") +
            this._entRow("dhw_flow_entity", "Speicherladeleitung", "Warmwasser-Läufe erkennen (+10 K)", tempOnly)
        )
      );
    }
    if (key === "vacuum") {
      const map = d.vacuum_rooms || {};
      const robot = this._robotRooms;
      return this._sec(
        "",
        this._entRow("vacuum_entity", "Saugroboter", "Roborock oder anderer Saugroboter", (id) => domainOf(id) === "vacuum") +
          '<div class="row"><div><div class="t">Räume zuordnen</div><div class="d">Lädt die Räume aus der Roborock-Karte</div></div>' +
          '<button class="sbtn" data-loadrooms="1">' + (robot ? "Neu laden" : "Räume laden") + "</button></div>" +
          (robot === false ? '<div class="row"><div class="d">Räume konnten nicht geladen werden. Ist die Roborock-Integration eingerichtet und der Sauger ausgewählt?</div></div>' : "") +
          (robot
            ? (reg.areas || [])
                .slice()
                .sort((a, b) => a.name.localeCompare(b.name, "de"))
                .map(
                  (a) =>
                    '<div class="row"><div class="t">' + esc(a.name) + '</div><select class="ent" data-room-map="' + esc(a.area_id) + '"><option value="">– nicht zugeordnet –</option>' +
                    robot.map((r) => '<option value="' + esc(r.id) + '"' + (String(map[a.area_id]) === String(r.id) ? " selected" : "") + ">" + esc(r.name) + " (" + esc(r.id) + ")</option>").join("") +
                    "</select></div>"
                )
                .join("")
            : Object.keys(map).length
            ? '<div class="row"><div class="d">' + Object.keys(map).length + " Bereiche zugeordnet</div></div>"
            : "")
      );
    }
    if (key === "devices") return this._devicesPage();
    if (key === "about") {
      const m = this._model || { rooms: {}, devices: {} };
      return this._sec(
        "",
        '<div class="row"><div class="t">Version</div><span class="val">' + esc((this._panelConfig && this._panelConfig.version) || "") + "</span></div>" +
          '<div class="row"><div class="t">Räume</div><span class="val">' + Object.keys(m.rooms).length + "</span></div>" +
          '<div class="row"><div class="t">Geräte</div><span class="val">' + Object.keys(m.devices || {}).length + "</span></div>",
        "Einstellungen und Daten kommen aus deiner Home-Assistant-Instanz und gelten für alle Tablets."
      );
    }
    return "";
  }

  _allDevices() {
    return listDevices(this._reg || {}, this._hass.states, this._draft || this._settings, (this._reg || {}).labels);
  }

  _areaName(id) {
    const a = ((this._reg && this._reg.areas) || []).filter((x) => x.area_id === id)[0];
    return a ? a.name : "";
  }

  _devRow(dev) {
    const ds = deviceState(dev, this._hass.states, (this._draft.devices || {})[dev.key], this._timers[dev.id], Date.now());
    const beh = BEHAVIORS.filter((b) => b.key === dev.behavior)[0];
    const cfg = (this._draft.devices || {})[dev.key] || {};
    let val = dev.hidden ? "Dashboard aus" : beh ? beh.label : "";
    if (!dev.hidden && cfg.standby && cfg.standby.enabled !== false && dev.behavior === "normal") val = "Standby-Erkennung";
    const color = dev.hidden ? "#4a4a50" : ds.on ? "#34b75a" : "#6b6b73";
    return (
      '<button class="row link dev" data-devopen="' + esc(dev.key) + '">' + this._tileIcon(dev.icon, color) +
      '<div><div class="t">' + esc(dev.name) + '</div><div class="d">' + esc(ds.text) + '</div></div><span class="val">' + esc(val) + "</span>" + icon("chev") + "</button>"
    );
  }

  _devicesPage() {
    const list = this._allDevices();
    if (!list.length) return '<div class="sfoot">Keine schaltbaren Geräte gefunden. Steckdosen und Ventile erscheinen hier, sobald sie in Home Assistant einem Gerät mit Hauptschalter angehören.</div>';
    const d = this._draft;
    const seen = d.devices_seen || [];
    const fresh = list.filter((x) => !x.hidden && x.behavior === "normal" && !(d.devices || {})[x.key] && seen.indexOf(x.key) < 0);
    let html =
      '<div class="seg wide" data-devgroup="1"><button class="' + (this._devGroup !== "behavior" ? "on" : "") + '" data-val="room">Nach Raum</button><button class="' +
      (this._devGroup === "behavior" ? "on" : "") + '" data-val="behavior">Nach Verhalten</button></div>';
    if (fresh.length) {
      const f = fresh[0];
      html +=
        '<div class="snew">' + this._tileIcon(f.icon, "#2f7cf6", "lg") +
        '<div><div class="t">' + (fresh.length > 1 ? fresh.length + " neue Geräte" : "Neues Gerät: " + esc(f.name)) + '</div><div class="d">' +
        esc([this._areaName(f.area) || "Ohne Raum", f.power ? "misst Leistung" : "", "noch kein Verhalten gewählt"].filter(Boolean).join(" · ")) +
        '</div></div><button class="sbtn blue" data-devopen="' + esc(f.key) + '">Einrichten</button><button class="sbtn" data-devseen="1">Später</button></div>';
    }
    const shown = list.filter((x) => !x.hidden);
    const hidden = list.filter((x) => x.hidden);
    const groups = {};
    const order = [];
    shown.forEach((x) => {
      const g = this._devGroup === "behavior" ? (BEHAVIORS.filter((b) => b.key === x.behavior)[0] || BEHAVIORS[0]).label : this._areaName(x.area) || "Ohne Raum";
      if (!groups[g]) {
        groups[g] = [];
        order.push(g);
      }
      groups[g].push(x);
    });
    if (this._devGroup === "behavior") order.sort((a, b) => BEHAVIORS.map((x) => x.label).indexOf(a) - BEHAVIORS.map((x) => x.label).indexOf(b));
    else order.sort((a, b) => a.localeCompare(b, "de"));
    order.forEach((g) => (html += this._sec(g, groups[g].map((x) => this._devRow(x)).join(""))));
    if (hidden.length) html += this._sec("Ausgeblendet", hidden.map((x) => this._devRow(x)).join(""));
    html += '<div class="sfoot">Nebenschalter (Kindersicherung, LED, Netzwerkanzeige) erscheinen nie. Verhalten und Ausblenden werden als Label am Gerät in Home Assistant gespeichert und gelten damit für jedes Dashboard.</div>';
    return html;
  }

  _deviceDetailHtml(key) {
    const dev = this._allDevices().filter((x) => x.key === key)[0];
    if (!dev) return '<div class="sfoot">Gerät nicht gefunden.</div>';
    const d = this._draft;
    const cfg = (d.devices || {})[key] || {};
    const ds = deviceState(dev, this._hass.states, cfg, this._timers[dev.id], Date.now());
    const areas = (this._reg.areas || []).slice().sort((a, b) => a.name.localeCompare(b.name, "de"));
    const sb = cfg.standby || {};
    const sbOn = !!cfg.standby && sb.enabled !== false;
    const step = (k, label, v) =>
      '<div class="row"><div class="t">' + label + '</div><span class="val">' + v + ' W</span><span class="stepper"><button data-sbstep="' + k + '|-1" aria-label="' + label + ' weniger">−</button><i></i><button data-sbstep="' + k + '|1" aria-label="' + label + ' mehr">+</button></span></div>';
    return (
      '<div class="dhero">' + this._tileIcon(dev.icon, dev.hidden ? "#4a4a50" : "#2f7cf6", "xl") +
      '<div class="t">' + esc(dev.name) + '</div><div class="d">' + esc([this._areaName(dev.area) || "Ohne Raum", dev.model].filter(Boolean).join(" · ")) + '</div><div class="st' + (ds.on ? " on" : "") + '">' + esc(ds.text) + "</div></div>" +
      this._sec(
        "Allgemein",
        '<div class="row"><div class="t">Name</div><input class="tinput" data-devname="1" value="' + esc(dev.name) + '" aria-label="Name"></div>' +
          '<div class="row"><div class="t">Raum</div><select class="ent" data-devarea="1" aria-label="Raum"><option value="">– ohne Raum –</option>' +
          areas.map((a) => '<option value="' + esc(a.area_id) + '"' + (a.area_id === dev.area ? " selected" : "") + ">" + esc(a.name) + "</option>").join("") +
          "</select></div>" +
          '<div class="row"><div class="t">Symbol</div><select class="ent" data-devicon="1" aria-label="Symbol">' +
          DEVICE_ICONS.map((i) => '<option value="' + i[0] + '"' + (i[0] === dev.icon ? " selected" : "") + ">" + i[1] + "</option>").join("") +
          "</select></div>",
        dev.device ? "Name und Raum werden direkt in Home Assistant geändert." : ""
      ) +
      this._sec(
        "Verhalten",
        BEHAVIORS.map(
          (b) =>
            '<button class="row link" data-behavior="' + b.key + '"><div><div class="t">' + b.label + '</div><div class="d">' + b.desc + "</div></div>" +
            (dev.behavior === b.key ? '<span class="chk">' + icon("check") + "</span>" : "") + "</button>"
        ).join(""),
        dev.behavior === "schedule" ? "Den Zeitplan stellst du in der Raumansicht ein." : ""
      ) +
      (dev.power
        ? this._sec(
            "Zustand aus Leistung",
            this._swRow("Standby-Erkennung", "", sbOn, 'data-sbtoggle="1"') +
              (sbOn ? step("off", "Aus unter", sb.off != null ? sb.off : 2) + step("standby", "Standby unter", sb.standby != null ? sb.standby : 15) : ""),
            "Die Kachel zeigt „An“, „Standby“ oder „Aus“ statt nur den Zustand der Steckdose. Standby zählt nicht als laufendes Gerät."
          )
        : "") +
      this._sec(
        "Anzeige",
        this._swRow("Auf der Raumkachel", "Laufendes Gerät als Hinweis in der Übersicht", cfg.tile !== false, 'data-devflag="tile"') +
          (dev.power || dev.energy ? this._swRow("In der Verbraucherliste", "", cfg.energy !== false, 'data-devflag="energy"') : "") +
          this._swRow("Im Dashboard ausblenden", "Label „Dashboard aus“ in Home Assistant", dev.hidden, 'data-devhide="1"')
      )
    );
  }

  /** Label anlegen, falls es noch fehlt; gibt die Label-ID zurück. */
  async _ensureLabel(name, id, iconName) {
    const labels = (this._reg && this._reg.labels) || [];
    const hit = labels.filter((l) => l.label_id === id || String(l.name).toLowerCase() === name.toLowerCase())[0];
    if (hit) return hit.label_id;
    const res = await this._hass.callWS({ type: "config/label_registry/create", name: name, icon: iconName || "mdi:view-dashboard-variant-outline" });
    labels.push(res);
    if (this._reg) this._reg.labels = labels;
    return res.label_id;
  }

  /** Labels eines Geräts (oder einer Entität ohne Gerät) setzen. */
  async _setDevLabels(dev, fn) {
    const reg = this._reg || {};
    if (dev.device) {
      const rd = (reg.devices || []).filter((x) => x.id === dev.device)[0];
      const labels = fn((rd && rd.labels) || []);
      const res = await this._hass.callWS({ type: "config/device_registry/update", device_id: dev.device, labels: labels });
      if (rd) rd.labels = (res && res.labels) || labels;
    } else {
      const re = (reg.entities || []).filter((x) => x.entity_id === dev.id)[0];
      const labels = fn((re && re.labels) || []);
      await this._hass.callWS({ type: "config/entity_registry/update", entity_id: dev.id, labels: labels });
      if (re) re.labels = labels;
    }
  }

  async _setBehavior(dev, key) {
    try {
      const ids = behaviorLabels((this._reg || {}).labels);
      let add = null;
      const b = BEHAVIORS.filter((x) => x.key === key)[0];
      if (b && b.labelName) add = await this._ensureLabel(b.labelName, b.labelId);
      const all = Object.keys(ids).map((k) => ids[k]);
      await this._setDevLabels(dev, (cur) => cur.filter((l) => all.indexOf(l) < 0).concat(add ? [add] : []));
      this._toast("Verhalten: " + (b ? b.label : key));
      this._rebuild();
      this._renderSettings();
    } catch (e) {
      this._toast("Ändern fehlgeschlagen");
    }
  }

  async _setHidden(dev, hide) {
    try {
      const id = await this._ensureLabel("Dashboard aus", this._settings.hide_label || "dashboard_aus", "mdi:eye-off-outline");
      await this._setDevLabels(dev, (cur) => (hide ? cur.filter((l) => l !== id).concat([id]) : cur.filter((l) => l !== id)));
      this._toast(hide ? "Ausgeblendet" : "Wird wieder gezeigt");
      this._rebuild();
      this._renderSettings();
    } catch (e) {
      this._toast("Ändern fehlgeschlagen");
    }
  }

  async _updateDevice(dev, patch) {
    try {
      if (dev.device) await this._hass.callWS(Object.assign({ type: "config/device_registry/update", device_id: dev.device }, patch));
      else if (patch.area_id !== undefined) await this._hass.callWS({ type: "config/entity_registry/update", entity_id: dev.id, area_id: patch.area_id });
      else if (patch.name_by_user !== undefined) await this._hass.callWS({ type: "config/entity_registry/update", entity_id: dev.id, name: patch.name_by_user });
      await this._loadRegistries();
      this._rebuild();
      this._renderSettings();
      this._toast("Gespeichert");
    } catch (e) {
      this._toast("Ändern fehlgeschlagen");
    }
  }

  _renderSettings() {
    const d = this._draft;
    const el = this._q(".settings");
    if (!el || !d) return;
    const pages = this._pages();
    const flat = [].concat.apply([], pages).concat([{ key: "about", title: "Über notanotherdash" }]);
    if (!flat.some((p) => p.key === this._tab)) this._tab = "look";
    const page = flat.filter((p) => p.key === this._tab)[0];
    const query = (this._sQuery || "").trim().toLowerCase();
    const detail = this._tab === "devices" && this._devDetail ? this._allDevices().filter((x) => x.key === this._devDetail)[0] : null;
    const scroll = el.querySelector(".spbody") ? el.querySelector(".spbody").scrollTop : 0;
    const keepScroll = this._sKeep === this._tab + "|" + (this._devDetail || "");

    let body;
    let title = page.title;
    let back = "";
    if (query) {
      title = "Suche";
      body = flat
        .filter((p) => p.key !== "about")
        .map((p) => '<div class="sres" data-respage="' + p.key + '"><div class="sreshd">' + esc(p.title) + "</div>" + this._pageHtml(p.key) + "</div>")
        .join("") + '<div class="sfoot snone">Keine Treffer</div>';
    } else if (detail) {
      title = detail.name;
      back = "Geräte";
      body = this._deviceDetailHtml(detail.key);
    } else {
      body = this._pageHtml(this._tab);
    }
    const side =
      '<div class="ssb">' +
      '<div class="ssbtitle">Einstellungen</div>' +
      '<label class="ssearch">' + icon("search") + '<input type="search" placeholder="Suchen" aria-label="Einstellungen durchsuchen" value="' + esc(this._sQuery || "") + '"></label>' +
      '<button class="sabout' + (this._tab === "about" && !query ? " on" : "") + '" data-page="about"><span class="sapp">' + icon("home") + '</span><div><div class="t">notanotherdash</div><div class="d">Home Assistant · verbunden</div></div>' + icon("chev") + "</button>" +
      pages
        .map(
          (g) =>
            '<div class="sgrp">' +
            g.map((p) => '<button class="sitem' + (p.key === this._tab && !query ? " on" : "") + '" data-page="' + p.key + '">' + this._tileIcon(p.icon, p.color) + "<span>" + esc(p.title) + "</span></button>").join("") +
            "</div>"
        )
        .join("") +
      "</div>";
    el.classList.toggle("pane", !!this._sPane);
    el.innerHTML =
      side +
      '<div class="spn">' +
      '<div class="snb"><span>' +
      (back
        ? '<button class="sback" data-devback="1">' + icon("chevl") + esc(back) + "</button>"
        : '<button class="sback mob" data-paneback="1">' + icon("chevl") + "Einstellungen</button>") +
      '</span><div class="snbt">' + esc(title) + '</div><button class="done">Fertig</button></div>' +
      '<div class="spbody">' + body + "</div></div>";

    if (keepScroll) el.querySelector(".spbody").scrollTop = scroll;
    this._sKeep = this._tab + "|" + (this._devDetail || "");
    if (query) this._filterSettings(el, query);
    this._bindSettings(el, d, detail);
  }

  _filterSettings(el, query) {
    let any = false;
    el.querySelectorAll(".sres").forEach((res) => {
      const pageHit = res.querySelector(".sreshd").textContent.toLowerCase().indexOf(query) >= 0;
      let visible = 0;
      res.querySelectorAll(".row").forEach((r) => {
        const txt = Array.prototype.map.call(r.querySelectorAll(".t,.d,.val"), (x) => x.textContent).join(" ").toLowerCase();
        const hit = pageHit || txt.indexOf(query) >= 0;
        r.style.display = hit ? "" : "none";
        if (hit) visible++;
      });
      res.querySelectorAll(".sec").forEach((s) => {
        const n = Array.prototype.filter.call(s.querySelectorAll(".row"), (r) => r.style.display !== "none").length;
        s.style.display = n ? "" : "none";
      });
      res.querySelectorAll(".seg.wide,.snew,.sres > .sfoot").forEach((x) => (x.style.display = "none"));
      res.style.display = visible ? "" : "none";
      if (visible) any = true;
    });
    const none = el.querySelector(".snone");
    if (none) none.style.display = any ? "none" : "";
  }

  _bindSettings(el, d, detail) {
    const all = (sel) => Array.prototype.slice.call(el.querySelectorAll(sel));
    el.querySelector(".done").onclick = () => this._saveSettings();
    const search = el.querySelector(".ssearch input");
    search.oninput = () => {
      this._sQuery = search.value;
      if (this._sQuery) this._sPane = true;
      this._renderSettings();
      const s = el.querySelector(".ssearch input");
      s.focus();
      try {
        s.setSelectionRange(s.value.length, s.value.length);
      } catch (e) {}
    };
    all("[data-page]").forEach((b) => (b.onclick = () => {
      this._tab = b.getAttribute("data-page");
      this._devDetail = null;
      this._sQuery = "";
      this._sPane = true;
      this._renderSettings();
    }));
    all("[data-paneback]").forEach((b) => (b.onclick = () => {
      this._sPane = false;
      this._sQuery = "";
      this._renderSettings();
    }));
    all("[data-devback]").forEach((b) => (b.onclick = () => {
      this._devDetail = null;
      this._renderSettings();
    }));
    all("[data-devopen]").forEach((b) => (b.onclick = () => {
      const k = b.getAttribute("data-devopen");
      d.devices_seen = (d.devices_seen || []).filter((x) => x !== k).concat([k]);
      this._tab = "devices";
      this._devDetail = k;
      this._sQuery = "";
      this._sPane = true;
      this._renderSettings();
    }));
    all("[data-devseen]").forEach((b) => (b.onclick = () => {
      const list = this._allDevices().filter((x) => !x.hidden && x.behavior === "normal").map((x) => x.key);
      d.devices_seen = (d.devices_seen || []).concat(list.filter((k) => (d.devices_seen || []).indexOf(k) < 0));
      this._renderSettings();
    }));
    all("[data-devgroup] button").forEach((b) => (b.onclick = () => {
      this._devGroup = b.getAttribute("data-val");
      this._renderSettings();
    }));
    all("select[data-key]").forEach((s) => (s.onchange = () => {
      d[s.getAttribute("data-key")] = s.value || null;
      if (s.getAttribute("data-key") === "departures_source") this._renderSettings();
    }));
    all("[data-num]").forEach((i) => (i.onchange = () => {
      const v = parseFloat(i.value);
      d[i.getAttribute("data-num")] = isFinite(v) ? v : null;
    }));
    all("[data-date]").forEach((i) => (i.onchange = () => (d[i.getAttribute("data-date")] = i.value || null)));
    all("[data-seg] button").forEach((b) => (b.onclick = () => {
      d[b.parentNode.getAttribute("data-seg")] = parseInt(b.getAttribute("data-val"), 10);
      this._renderSettings();
    }));
    all("[data-local] button").forEach((b) => (b.onclick = () => {
      local(b.parentNode.getAttribute("data-local"), b.getAttribute("data-val"));
      this._applyLook();
      this._renderSettings();
    }));
    all("[data-tint]").forEach((b) => (b.onclick = () => {
      d.tint = b.getAttribute("data-tint");
      this._renderSettings();
    }));
    all("input[data-linecolor]").forEach((i) => (i.onchange = () => {
      d.line_colors = d.line_colors || {};
      d.line_colors[i.getAttribute("data-linecolor")] = i.value;
    }));
    all("select[data-room-map]").forEach((s) => (s.onchange = () => {
      const m = (d.vacuum_rooms = d.vacuum_rooms || {});
      if (s.value) m[s.getAttribute("data-room-map")] = s.value;
      else delete m[s.getAttribute("data-room-map")];
    }));
    all("[data-loadrooms]").forEach((b) => (b.onclick = async () => {
      if (!d.vacuum_entity) {
        this._toast("Erst den Saugroboter auswählen");
        return;
      }
      b.textContent = "Lädt …";
      const rooms = await this._views.vacuum.loadRobotRooms(d.vacuum_entity);
      this._robotRooms = rooms && rooms.length ? rooms : false;
      this._renderSettings();
    }));
    all(".sw[data-flag]").forEach((b) => (b.onclick = () => {
      const k = b.getAttribute("data-flag");
      d[k] = d[k] === false;
      this._renderSettings();
    }));
    all(".sw[data-room]").forEach((b) => (b.onclick = () => {
      const id = b.getAttribute("data-room");
      const list = (d.hidden_rooms = d.hidden_rooms || []);
      const i = list.indexOf(id);
      if (i >= 0) list.splice(i, 1);
      else list.push(id);
      this._renderSettings();
    }));
    if (!detail) return;

    // Gerät: Registry-Änderungen sofort in HA, Anzeige-Optionen mit „Fertig“.
    const cfg = () => {
      d.devices = d.devices || {};
      return (d.devices[detail.key] = d.devices[detail.key] || {});
    };
    all("[data-devname]").forEach((i) => (i.onchange = () => {
      const v = i.value.trim();
      if (v && v !== detail.name) this._updateDevice(detail, { name_by_user: v });
    }));
    all("[data-devarea]").forEach((s) => (s.onchange = () => this._updateDevice(detail, { area_id: s.value || null })));
    all("[data-devicon]").forEach((s) => (s.onchange = () => {
      cfg().icon = s.value;
      this._renderSettings();
    }));
    all("[data-behavior]").forEach((b) => (b.onclick = () => {
      const k = b.getAttribute("data-behavior");
      if (k !== detail.behavior) this._setBehavior(detail, k);
    }));
    all("[data-sbtoggle]").forEach((b) => (b.onclick = () => {
      const c = cfg();
      const on = !(c.standby && c.standby.enabled !== false);
      c.standby = Object.assign({ off: 2, standby: 15 }, c.standby || {}, { enabled: on });
      this._renderSettings();
    }));
    all("[data-sbstep]").forEach((b) => (b.onclick = () => {
      const v = b.getAttribute("data-sbstep").split("|");
      const c = cfg();
      c.standby = Object.assign({ off: 2, standby: 15, enabled: true }, c.standby || {});
      const cur = c.standby[v[0]];
      const stepW = cur >= 20 ? 5 : 1;
      c.standby[v[0]] = Math.max(0, cur + parseInt(v[1], 10) * stepW);
      if (c.standby.off > c.standby.standby) c.standby.standby = c.standby.off;
      this._renderSettings();
    }));
    all(".sw[data-devflag]").forEach((b) => (b.onclick = () => {
      const k = b.getAttribute("data-devflag");
      const c = cfg();
      c[k] = c[k] === false;
      this._renderSettings();
    }));
    all(".sw[data-devhide]").forEach((b) => (b.onclick = () => this._setHidden(detail, !detail.hidden)));
  }

  /** Quelle der Abfahrten: ganze Haltestelle (Gerät) oder einzelner Sensor. */
  _depSource() {
    const st = this._settings || {};
    const src = st.departures_source || (st.departures_entity ? "entity:" + st.departures_entity : "");
    if (!src || !this._hass) return { ids: [], name: "" };
    if (src.indexOf("device:") === 0) {
      const dev = src.slice(7);
      const d = ((this._reg && this._reg.devices) || []).filter((x) => x.id === dev)[0];
      const ids = ((this._reg && this._reg.entities) || [])
        .filter((e) => e.device_id === dev && !e.disabled_by && hasDepartures(this._hass.states[e.entity_id]))
        .map((e) => e.entity_id);
      return { ids: ids, name: d ? d.name_by_user || d.name : "Haltestelle" };
    }
    const id = src.slice(7);
    const so = this._hass.states[id];
    return { ids: [id], name: so ? so.attributes.friendly_name || id : id };
  }

  /** Linienfarbe: eigene Farbe aus den Einstellungen, sonst nach Verkehrsmittel; Schrift hell oder dunkel nach Kontrast. */
  _lineStyle(d) {
    const own = (this._settings.line_colors || {})[d.line];
    const bg = own || lineColor(d.transport);
    return "background:" + bg + ";color:" + textOn(bg);
  }

  _depRow() {
    const d = this._draft;
    const cur = d.departures_source || (d.departures_entity ? "entity:" + d.departures_entity : "");
    const states = this._hass.states;
    const reg = this._reg || {};
    const devs = {};
    (reg.entities || []).forEach((e) => {
      if (e.device_id && hasDepartures(states[e.entity_id])) devs[e.device_id] = (devs[e.device_id] || 0) + 1;
    });
    const devOpts = (reg.devices || [])
      .filter((x) => devs[x.id])
      .map((x) => '<option value="device:' + esc(x.id) + '"' + (cur === "device:" + x.id ? " selected" : "") + ">" + esc(x.name_by_user || x.name) + " (" + devs[x.id] + " Linien)</option>")
      .join("");
    const entOpts = Object.keys(states)
      .filter((id) => domainOf(id) === "sensor" && hasDepartures(states[id]))
      .sort()
      .map((id) => '<option value="entity:' + esc(id) + '"' + (cur === "entity:" + id ? " selected" : "") + ">" + esc(states[id].attributes.friendly_name || id) + "</option>")
      .join("");
    return (
      '<div class="row"><div><div class="t">Abfahrten</div><div class="d">Ganze Haltestelle (alle Linien) oder einzelne Linie</div></div>' +
      '<select class="ent" data-key="departures_source" aria-label="Abfahrten"><option value="">– keine –</option>' +
      (devOpts ? '<optgroup label="Haltestellen">' + devOpts + "</optgroup>" : "") +
      (entOpts ? '<optgroup label="Einzelne Linien">' + entOpts + "</optgroup>" : "") +
      "</select></div>" +
      this._lineColorRows()
    );
  }

  _lineColorRows() {
    const d = this._draft;
    const saved = this._settings;
    this._settings = d;
    const src = this._depSource();
    this._settings = saved;
    const lines = [];
    src.ids.forEach((id) => {
      const so = this._hass.states[id];
      const n = so && so.attributes.line_name;
      if (n && lines.indexOf(n) < 0) lines.push(n);
    });
    if (!lines.length) return "";
    const colors = d.line_colors || {};
    return (
      '<div class="row"><div><div class="t">Linienfarben</div><div class="d">Farbe je Linie für die Abfahrten</div></div><div class="lcolors">' +
      lines
        .sort((a, b) => a.localeCompare(b, "de", { numeric: true }))
        .map((n) => '<label class="lcol"><span>' + esc(n) + '</span><input type="color" value="' + esc(colors[n] || "#f2a65a") + '" data-linecolor="' + esc(n) + '"></label>')
        .join("") +
      "</div></div>"
    );
  }

  _numRow(key, title, desc, ph) {
    const v = this._draft[key];
    return (
      '<div class="row"><div><div class="t">' + esc(title) + '</div><div class="d">' + esc(desc) + "</div></div>" +
      '<input type="number" step="0.1" min="0" class="dinput" data-num="' + key + '" aria-label="' + esc(title) + '" value="' + esc(v != null ? v : "") + '" placeholder="' + esc(ph) + '"></div>'
    );
  }

  _entRow(key, title, desc, filter) {
    return (
      '<div class="row"><div><div class="t">' + esc(title) + '</div><div class="d">' + esc(desc) + "</div></div>" +
      '<select class="ent" data-key="' + key + '" aria-label="' + esc(title) + '">' + this._entityOptions(filter, this._draft[key]) + "</select></div>"
    );
  }
}

if (!customElements.get("notanotherdash-panel")) customElements.define("notanotherdash-panel", NotAnotherDashPanel);

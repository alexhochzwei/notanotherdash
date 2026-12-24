// Not Another Dash – Übersicht (Schritt 1).
// Ein Web Component ohne Build-Schritt. Ziel ist Safari 15 (iPad Air 2):
// keine privaten Klassenfelder, kein @container, kein structuredClone.
// Aktualisiert wird gezielt: nur die Kacheln, deren Entitäten sich geändert haben.

import { CSS, TINTS } from "./lib/styles.js";
import { esc, local, localMidnight, setHtml, attachLayer, watchScroll, deferWhileScrolling } from "./lib/util.js";
import { installSettings } from "./lib/settings.js";
import { icon, weatherIcon } from "./lib/icons.js";
import { RoomView } from "./lib/room.js";
import { EnergyView } from "./lib/energy.js";
import { dayCompare } from "./lib/energycalc.js";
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
  tileMode,
  meterParents,
  electricityPrice,
  openWindows,
  healthIssues,
  sideSections,
  ago,
  setMotionHistory,
  motionFromHistory,
  noteMotionEnd
} from "./lib/model.js";

/** Ab dieser Breite abwärts stellt sich das Dashboard auf Handy-Ansicht um (gleich wie in styles.js). */
const MOBILE_MQ = "(max-width: 600px)";
const LONG_PRESS_MS = 600;
const HEALTH_EVERY_MS = 30000; // Batterien und Erreichbarkeit höchstens so oft neu prüfen
const SIDE_ENERGY_MS = 5 * 60000; // Verbrauch heute in der Infoleiste: so oft wie die 5-Minuten-Statistik
const REGISTRY_EVENTS = ["area_registry_updated", "floor_registry_updated", "device_registry_updated", "entity_registry_updated", "label_registry_updated"];

const LINE_COLORS = { SUBWAY: "#6f9ff0", TRAM: "#f2a65a", BUS: "#e0786a", REGIONAL_RAIL: "#9fd38a", SUBURBAN: "#5ec8a8", RAIL: "#c9b6f2" };

function lineColor(transport) {
  const t = String(transport || "").toUpperCase();
  for (const k in LINE_COLORS) if (t.indexOf(k) >= 0) return LINE_COLORS[k];
  return "#f2a65a";
}

/** Schwarz oder Weiß, je nachdem was auf der Hintergrundfarbe besser lesbar ist. */
/** Leistung kurz: „84 W“, „1,9 kW“. */
function fmtW(w) {
  return w >= 1000 ? fmtNum(w / 1000, 1) + " kW" : fmtNum(w, w < 10 ? 1 : 0) + " W";
}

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
    this._health = { battery: [], offline: [], long: [] };
    this._healthAt = 0;
    this._info = null; // offenes Hinweisblatt: "windows" | "devices" | "health"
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
    await this._loadEnergyPrefs();
    this._applyLook();
    this._rebuild();
    this._subscribe();
    this._subscribeForecast();
    this._loadWaste();
    this._loadSideEnergy();
  }

  /** Einstellungen des Energie-Dashboards von HA (Strompreis). Fehlt das Recht oder die Funktion: ohne. */
  async _loadEnergyPrefs() {
    try {
      this._energyPrefs = await this._hass.callWS({ type: "energy/get_prefs" });
    } catch (e) {
      this._energyPrefs = null;
    }
  }

  /** Strompreis in €/kWh: eigener Wert, sonst aus dem Energie-Dashboard von HA. */
  _price() {
    return electricityPrice(this._settings, this._energyPrefs, this._hass.states);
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
          // Eigene Änderungen sind schon lokal; erst wieder übernehmen, wenn keine mehr unterwegs ist.
          if (this._savesPending) return;
          this._settings = msg.settings || {};
          this._applyLook();
          this._rebuild();
          this._subscribeForecast();
          this._loadWaste();
          const ae = this.shadowRoot.activeElement;
          if (this._q(".settings").classList.contains("open") && !(ae && /^(INPUT|SELECT)$/.test(ae.tagName))) this._renderSettings();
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
            this._restarts = (msg && msg.restarts) || [];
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
    if (this._info === "devices") this._renderInfo();
    if (this._roomView && this._roomView.room) this._roomView.refresh();
    const v = this._views && this._views[this._view];
    if (v && v.devicesChanged) v.devicesChanged();
  }

  _devCfg(key) {
    return ((this._settings && this._settings.devices) || {})[key] || {};
  }

  async _saveDevCfg(key, cfg) {
    const devices = {};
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

  /** Gerät aus, kurz warten, wieder an. Läuft in der Integration, auch wenn dabei das WLAN wegfällt. */
  async _restartDevice(id) {
    try {
      const res = await this._hass.callWS({ type: "notanotherdash/device/restart", entity_id: id, seconds: 10 });
      this._restarts = (res && res.restarts) || [];
      this._devicesChanged();
    } catch (e) {
      this._toast("Neustart fehlgeschlagen");
    }
  }

  /** Letzte echte Bewegung je Raum aus dem Verlauf laden (24 h), damit ein HA-Neustart nicht als Bewegung zählt. */
  async _loadMotion() {
    const ids = [];
    Object.keys(this._model.rooms).forEach((rid) => this._model.rooms[rid].presence.forEach((id) => ids.push(id)));
    this._presenceIds = ids;
    if (!ids.length) return;
    const key = ids.join(",");
    if (key === this._motionKey) return;
    this._motionKey = key;
    try {
      const end = new Date();
      const hist = await this._hass.callWS({
        type: "history/history_during_period",
        start_time: new Date(end.getTime() - 24 * 3600000).toISOString(),
        end_time: end.toISOString(),
        entity_ids: ids,
        minimal_response: true,
        no_attributes: true,
        significant_changes_only: false
      });
      setMotionHistory(motionFromHistory(hist, end.getTime()));
      Object.keys(this._model.rooms).forEach((rid) => this._renderTile(rid));
    } catch (e) {
      this._motionKey = null;
    }
  }

  /**
   * Geräte für Raumkachel und Chip, je nach Anzeige des Geräts: „Wenn an“ nur laufend (nicht Standby),
   * „Immer“ auch aus. Mit onlyActive nur die laufenden (für die Zählung im Chip).
   */
  _activeDevices(room, onlyActive) {
    const all = (this._model && this._model.devices) || {};
    const ids = room ? room.devices || [] : Object.keys(all);
    return ids
      .map((id) => all[id])
      .filter((d) => d && tileMode(this._devCfg(d.key)) !== "off")
      .map((d) => ({ dev: d, always: tileMode(this._devCfg(d.key)) === "always", ds: deviceState(d, this._hass.states, this._devCfg(d.key), this._timers[d.id], Date.now()) }))
      .filter((x) => x.ds.active || (x.always && !onlyActive));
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
    this._loadMotion();
    this._renderRooms();
    this._renderChips();
    this._renderWeather();
    this._renderSide();
    this._loadSideEnergy();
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
        const was = this._last[eid];
        if (was && was.state === "on" && states[eid] && states[eid].state === "off" && (this._presenceIds || []).indexOf(eid) >= 0) noteMotionEnd(eid, Date.now());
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

    const side = [this._weatherEntity(), this._settings.outdoor_temp_entity, this._settings.power_entity].concat(this._depSource().ids);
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
    this._loadSideEnergy();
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
    const key = (h) => h.battery.length + "|" + h.offline.length + "|" + h.long.length;
    const before = key(this._health);
    this._health = healthIssues(this._reg || {}, this._hass.states, this._settings, this._model, { now: now, timers: this._timers });
    return before !== key(this._health);
  }

  // ---------- Zurück zur Übersicht (je Gerät): nach einiger Zeit ohne Berührung, ohne Abdunkeln ----------

  _tickHome() {
    const min = parseInt(local("home") || "0", 10);
    if (!(min > 0) || Date.now() - this._lastTouch < min * 60000 || this._q(".settings").classList.contains("open")) return;
    this._goHome();
  }

  /** Offene Blätter und Ansichten schließen und die Übersicht zeigen. */
  _goHome() {
    this._closeInfo();
    if (this._view !== "home") this._showView("home");
    else if (this._roomView && this._roomView.isOpen()) this._roomView.close();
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
    this._tickHome();
    const idle = this._idleMs();
    // Nicht mitten in den Einstellungen: dort kann ein ungespeicherter Entwurf offen sein.
    if (!idle || Date.now() - this._lastTouch < idle || this._q(".settings").classList.contains("open")) return;
    this._goHome();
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
    // Erklärtexte (.expl): standardmäßig ausgeblendet, je Kachel über (i) aufklappbar.
    root.classList.toggle("xpl", this._settings.show_explanations === true);
    const tint = TINTS[this._settings.tint] || TINTS.plum;
    this._q(".glow").style.background = "radial-gradient(closest-side, " + tint + " 0%, " + tint + " 96%, rgba(0,0,0,0) 100%)";
  }

  // ---------- Darstellung ----------

  _renderShell() {
    this._chipsHtml = this._sideHtml = null;
    this.shadowRoot.innerHTML =
      "<style>" +
      CSS +
      "</style>" +
      '<div class="root" lang="de">' +
      '<div class="glow" aria-hidden="true"></div>' +
      '<div class="home"><header><div><div class="lbl date"></div><div class="clock"></div></div>' +
      '<div class="weather"></div><div class="chips"></div></header>' +
      '<div class="body"><aside class="side" aria-label="Infoleiste"></aside><main class="rooms"></main></div></div>' +
      '<section class="view" aria-live="polite"></section>' +
      '<section class="vlayer"></section>' +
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
      if (["scenes", "light", "climate"].indexOf(k) >= 0) this._showView(k);
      else if (k) this._openInfo(k);
    });
    sr.querySelector(".side").addEventListener("click", (e) => {
      if (e.target.closest && e.target.closest("[data-sideenergy]")) this._showView("energy");
    });
    // Ruhemodus und Rückkehr: jede Berührung zählt; beendet wird er mit einem Tipp auf die abgedunkelte Fläche.
    const touched = () => (this._lastTouch = Date.now());
    // wheel und change: Scrollen mit der Maus und Auswahllisten des Systems melden keinen pointerdown.
    ["pointerdown", "pointerup", "keydown", "wheel", "change"].forEach((ev) => sr.querySelector(".root").addEventListener(ev, touched, { capture: true, passive: true }));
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
      settings: () => this._settings,
      price: () => this._price().price,
      energyPrefs: () => this._energyPrefs,
      reg: () => this._reg || {},
      model: () => this._model,
      timers: () => this._timers,
      devCfg: (key) => this._devCfg(key),
      saveDevCfg: (key, cfg) => this._saveDevCfg(key, cfg),
      setTimer: (id, m) => this._setTimer(id, m),
      cancelTimer: (id, off) => this._cancelTimer(id, off),
      restarts: () => this._restarts || [],
      restartDevice: (id) => this._restartDevice(id),
      floorName: (id) => {
        const f = (this._reg && this._reg.floors ? this._reg.floors : []).filter((x) => x.floor_id === id)[0];
        return f ? f.name : "";
      }
    });
    const viewEl = sr.querySelector(".view");
    attachLayer(viewEl, sr.querySelector(".vlayer"));
    watchScroll(sr);
    deferWhileScrolling(this._roomView, "refresh");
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
        timers: () => this._timers,
        price: () => this._price().price,
        energyPrefs: () => this._energyPrefs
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
    Object.keys(this._views).forEach((k) => deferWhileScrolling(this._views[k], "render"));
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
    this._q(".vlayer").innerHTML = "";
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
    setHtml(main, floors
      .map(
        (f) =>
          '<section class="floor">' +
          (f.name ? '<div class="lbl">' + esc(f.name) + "</div>" : "") +
          '<div class="grid">' +
          f.rooms.map((r) => '<button class="tile" data-room="' + esc(r.id) + '"></button>').join("") +
          "</div></section>"
      )
      .join(""));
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
    const devPill = (x) => {
      const name = esc(shortName(x.dev.name, room.name));
      let extra = "";
      if (x.ds.left != null) extra = " " + fmtMin(x.ds.left);
      else if (x.always) extra = x.ds.state === "unavailable" ? " offline" : !x.ds.on ? " aus" : x.ds.state === "standby" ? " Standby" : x.ds.w != null ? " " + fmtW(x.ds.w) : "";
      const cls = !x.ds.active ? "" : x.dev.icon === "heater" ? "heat" : "light";
      // Wert vor dem Namen: Wird es eng, kürzt die Kachel den Namen, nicht die Leistung.
      return (
        '<span class="pill dev ' + cls + '">' + icon(x.ds.left != null ? "timer" : x.dev.icon) +
        (extra ? "<b>" + extra.trim() + "</b>" : "") + '<span class="pn">' + name + "</span></span>"
      );
    };
    // Bis zu zwei Geräte einzeln, mehr zusammengefasst (Geräte mit „Immer“ zuerst).
    act.sort((a, b) => b.always - a.always);
    if (act.length <= 2) act.forEach((x) => pills.push(devPill(x)));
    else pills.push(devPill(act[0]), '<span class="pill light">' + icon("plug") + "+" + (act.length - 1) + "</span>");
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
      const act = this._activeDevices(null, true);
      // Leistung eines Geräts, das an einer ebenfalls gezählten Messsteckdose hängt, steckt schon in deren Wert.
      const parents = meterParents(Object.keys(this._model.devices).map((id) => this._model.devices[id]), this._energyPrefs);
      const counted = {};
      act.forEach((x) => (counted[x.dev.key] = true));
      const w = act.reduce((a, x) => a + (counted[parents[x.dev.key]] ? 0 : x.ds.w || 0), 0);
      devices = this._chip("plug", "#f2a65a", "Geräte", act.length + " an" + (w >= 1 ? " · " + (w >= 1000 ? fmtNum(w / 1000, 1) + " kW" : Math.round(w) + " W") : ""), "devices");
    }
    const issues = this._health.battery.length + this._health.offline.length + this._health.long.length;
    const html =
      (issues ? this._chip("wrench", "currentColor", String(issues), "", "health", "warn").replace("<button ", '<button aria-label="' + issues + (issues === 1 ? " Hinweis" : " Hinweise") + '" ') : "") +
      this._chip("bulb", "#f2a65a", "Licht", t.lights + " an", "light") +
      this._chip("flame", "#ff8f5c", "Heizung", t.heating + " aktiv", "climate") +
      devices +
      this._chip("play", "#c9a6ff", "Szenen", "", "scenes") +
      this._chip("window", "#a9c6ff", "Fenster", t.windows ? t.windows + " offen" : "alle zu", "windows");
    // Nur bei Änderung neu setzen, sonst geht ein Tipp verloren, der gerade läuft.
    if (html !== this._chipsHtml) this._q(".chips").innerHTML = this._chipsHtml = html;
  }

  // ---------- Hinweisblätter: offene Fenster, laufende Geräte, Batterien und Erreichbarkeit ----------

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
    } else if (this._info === "devices") {
      title = "Geräte";
      const list = this._activeDevices(null, true).sort((a, b) => (b.ds.w || 0) - (a.ds.w || 0));
      body = list.length
        ? '<div class="group">' +
          list
            .map((x) => {
              const room = this._model.rooms[x.dev.area];
              const val = x.ds.w != null ? '<span class="ival">' + fmtW(x.ds.w) + "</span>" : "";
              const sub = [room ? room.name : "Ohne Raum", x.ds.left != null ? "noch " + fmtMin(x.ds.left) : ""].filter(Boolean).join(" · ");
              const text = '<div><div class="t">' + esc(x.dev.name) + '</div><div class="d">' + esc(sub) + "</div></div>" + val;
              return room ? '<button class="row link" data-inforoom="' + esc(room.id) + '">' + text + icon("chev") + "</button>" : '<div class="row">' + text + "</div>";
            })
            .join("") +
          "</div>"
        : '<div class="note">Gerade läuft kein Gerät.</div>';
    } else {
      title = "Hinweise";
      const h = this._health;
      const rows = (items, right) =>
        '<div class="group">' + items.map((x) => '<button class="row link" data-inforoom="' + esc(x.room.id) + '"><div><div class="t">' + esc(x.name) + '</div><div class="d">' + esc(x.room.name) + "</div></div>" + right(x) + icon("chev") + "</button>").join("") + "</div>";
      if (h.battery.length) body += '<div class="ilbl">Batterie schwach</div>' + rows(h.battery, (x) => '<span class="ival low">' + (x.pct != null ? Math.round(x.pct) + " %" : "schwach") + "</span>");
      if (h.long.length) body += '<div class="ilbl">Läuft schon lange</div>' + rows(h.long, (x) => '<span class="ival low">' + fmtMin(Math.round(x.hours * 60)) + "</span>");
      if (h.offline.length) body += '<div class="ilbl">Nicht erreichbar</div>' + rows(h.offline, () => "");
      if (!body) body = '<div class="note">Alles in Ordnung: keine schwache Batterie, alle Geräte erreichbar, kein Gerät im Dauerbetrieb.</div>';
    }
    setHtml(el, '<div class="edetail"><div class="sheet edsheet infosheet" role="dialog" aria-label="' + title + '">' +
      '<div class="chead"><div class="ptitle">' + title + '</div><button class="round" data-infoclose="1" aria-label="Schließen">' + icon("close") + "</button></div>" +
      '<div class="edbody">' + body + "</div></div></div>");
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
    const render = { waste: () => this._sideWaste(), departures: () => this._sideDepartures(), energy: () => this._sideEnergy() };
    const on = sideSections(this._settings).filter((s) => s.on);
    el.classList.toggle("off", !on.length);
    const html =
      on.map((s) => render[s.key]()).filter(Boolean).join('<div class="sep"></div>') ||
      '<div class="empty">Müllkalender, Abfahrten und Energiezähler wählst du in den Einstellungen (Zahnrad gedrückt halten).</div>';
    // Nur bei Änderung neu setzen, sonst geht ein Tipp verloren, der gerade läuft.
    if (html !== this._sideHtml) el.innerHTML = this._sideHtml = html;
  }

  _sideWaste() {
    if (!this._settings.waste_calendar) return "";
    const items = wasteItems(this._waste, Date.now(), 3);
    return (
      '<div class="waste">' +
      (items.length
        ? items
            .map(
              (i) =>
                '<div class="rem' + (i.soon ? " soon" : "") + '"><span class="badge">' + icon(i.icon) + '</span><span class="t">' + esc(i.title) + '</span><span class="s">' + esc(i.when) + "</span></div>"
            )
            .join("")
        : '<div class="empty">Keine Abholung in den nächsten zwei Wochen</div>') +
      "</div>"
    );
  }

  _sideDepartures() {
    const src = this._depSource();
    if (!src.ids.length) return "";
    const now = Date.now();
    const list = departuresMulti(src.ids.map((id) => this._hass.states[id]), now, this._settings.departures_count || 3);
    return (
      '<div class="deps"><div class="stop">' + icon("bus") + esc(src.name) + "</div>" +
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
      "</div>"
    );
  }

  /** Energie: Leistung jetzt, Strom und Gas heute im Vergleich zu gestern bis zur gleichen Uhrzeit. */
  _sideEnergy() {
    const st = this._settings;
    const states = this._hass.states;
    const day = this._sideDay || {};
    const unit = (id, def) => (states[id] && states[id].attributes.unit_of_measurement) || def;
    const row = (label, val, diff) => '<div class="senr"><span class="k">' + label + '</span><span class="v">' + val + "</span>" + (diff || "") + "</div>";
    let html = "";
    if (st.power_entity) {
      const w = parseFloat(states[st.power_entity] && states[st.power_entity].state) * (unit(st.power_entity, "W") === "kW" ? 1000 : 1);
      html += row("Strom jetzt", isFinite(w) ? fmtW(w) : "–");
    }
    let until = null;
    [["Strom heute", st.electricity_entity, "kWh"], ["Gas heute", st.gas_entity, ""]].forEach((x) => {
      if (!x[1]) return;
      const c = day[x[1]] || {};
      let diff = "";
      if (c.today != null && c.yesterday > 0) {
        const p = Math.round((c.today / c.yesterday - 1) * 100);
        diff = '<span class="df' + (p > 0 ? " up" : p < 0 ? " down" : "") + '">' + (p > 0 ? "+" : p < 0 ? "−" : "±") + Math.abs(p) + " %</span>";
        until = Math.max(until || 0, c.until);
      }
      html += row(x[0], c.today != null ? fmtNum(c.today, 1) + " " + esc(unit(x[1], x[2])) : "–", diff);
    });
    if (!html) return "";
    const time = until ? new Date(until).toLocaleTimeString("de-DE", { hour: "2-digit", minute: "2-digit" }) : "";
    return (
      '<button class="sen" data-sideenergy="1" aria-label="Energie öffnen"><div class="stop">' + icon("bolt") + "Energie</div>" + html +
      (time ? '<div class="cmp">Vergleich: gestern bis ' + time + "</div>" : "") + "</button>"
    );
  }

  /** Verbrauch für die Infoleiste laden: höchstens alle 5 Minuten, bei anderem Zähler oder neuem Tag sofort. */
  async _loadSideEnergy() {
    const st = this._settings || {};
    const ids = [st.electricity_entity, st.gas_entity].filter(Boolean);
    if (!this._hass || !ids.length || !sideSections(st).some((s) => s.key === "energy" && s.on)) return;
    const now = Date.now();
    const key = ids.join(",") + "|" + localMidnight(now);
    if (key === this._sideKey && now - this._sideAt < SIDE_ENERGY_MS) return;
    if (key !== this._sideKey) this._sideDay = {};
    this._sideKey = key;
    this._sideAt = now;
    try {
      const res = await this._hass.callWS({
        type: "recorder/statistics_during_period",
        start_time: new Date(localMidnight(now, -1)).toISOString(),
        end_time: new Date(now).toISOString(),
        statistic_ids: ids,
        period: "5minute",
        types: ["change"]
      });
      if (key !== this._sideKey) return;
      const out = {};
      ids.forEach((id) => (out[id] = dayCompare(res[id], now)));
      this._sideDay = out;
    } catch (e) {
      return; // letzter Stand bleibt stehen, nächster Versuch in 5 Minuten
    }
    this._renderSide();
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
}

installSettings(NotAnotherDashPanel);

if (!customElements.get("notanotherdash-panel")) customElements.define("notanotherdash-panel", NotAnotherDashPanel);

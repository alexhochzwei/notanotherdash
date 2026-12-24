// Datenmodell: baut Räume und Stockwerke aus den Registern von Home Assistant.
// Feste Regeln statt Raten:
//  - Ein Gerät/eine Entität gehört zu dem Bereich, der in HA eingetragen ist (Entität vor Gerät).
//  - Ausgeblendet wird, was in HA versteckt ist, eine Entitätskategorie hat oder das Label aus den Einstellungen trägt.
//  - Raumtemperatur und -feuchte kommen aus der Bereichseinstellung in HA; sonst aus dem Thermostat des Raums.
// Reine Funktionen ohne DOM, damit sie sich in Node testen lassen.

import { pad } from "./util.js";

export const DEFAULT_HIDE_LABEL = "dashboard_aus";

const WINDOW_CLASSES = ["window", "opening"];
const PRESENCE_CLASSES = ["motion", "occupancy", "presence"];

export function domainOf(entityId) {
  return entityId.slice(0, entityId.indexOf("."));
}

/** Ordnet Entitäten Bereichen zu und sortiert sie in Raum-Gruppen. */
export function buildModel(reg, settings, states) {
  settings = settings || {};
  states = states || {};
  const hideLabel = settings.hide_label || DEFAULT_HIDE_LABEL;
  const hiddenRooms = settings.hidden_rooms || [];
  const deviceArea = {};
  const hiddenDevices = {};
  (reg.devices || []).forEach((d) => {
    deviceArea[d.id] = d.area_id || null;
    if (d.disabled_by || (d.labels || []).indexOf(hideLabel) >= 0) hiddenDevices[d.id] = true;
  });

  const rooms = {};
  const looseScenes = []; // Szenen ohne Bereich
  (reg.areas || []).forEach((a) => {
    if (hiddenRooms.indexOf(a.area_id) >= 0) return;
    if ((a.labels || []).indexOf(hideLabel) >= 0) return;
    rooms[a.area_id] = {
      id: a.area_id,
      name: a.name,
      floor: a.floor_id || null,
      tempSensor: a.temperature_entity_id || null,
      humSensor: a.humidity_entity_id || null,
      lights: [],
      covers: [],
      climates: [],
      windows: [],
      presence: [],
      cameras: [],
      scenes: [],
      co2: [],
      devices: [],
      devWatch: []
    };
  });

  (reg.entities || []).forEach((e) => {
    if (e.disabled_by || e.hidden_by || e.entity_category) return;
    if ((e.labels || []).indexOf(hideLabel) >= 0) return;
    if (e.device_id && hiddenDevices[e.device_id]) return;
    const areaId = e.area_id || (e.device_id ? deviceArea[e.device_id] : null);
    const room = areaId && rooms[areaId];
    if (!room) {
      if (!areaId && domainOf(e.entity_id) === "scene") looseScenes.push(e.entity_id);
      return;
    }
    const id = e.entity_id;
    const domain = domainOf(id);
    const st = states[id];
    const deviceClass =
      e.device_class || e.original_device_class || (st && st.attributes && st.attributes.device_class) || null;
    if (domain === "light") room.lights.push(id);
    else if (domain === "cover") room.covers.push(id);
    else if (domain === "climate") room.climates.push(id);
    else if (domain === "camera") room.cameras.push(id);
    else if (domain === "scene") room.scenes.push(id);
    else if (domain === "sensor" && deviceClass === "carbon_dioxide") room.co2.push(id);
    else if (domain === "binary_sensor" && deviceClass) {
      if (WINDOW_CLASSES.indexOf(deviceClass) >= 0) room.windows.push(id);
      else if (PRESENCE_CLASSES.indexOf(deviceClass) >= 0) room.presence.push(id);
    }
  });

  const devices = {};
  listDevices(reg, states, settings, reg.labels).forEach((d) => {
    const room = !d.hidden && d.area && rooms[d.area];
    if (!room) return;
    room.devices.push(d.id);
    room.devWatch.push(d.id);
    if (d.power) room.devWatch.push(d.power);
    devices[d.id] = d;
  });

  const floorsById = {};
  const floors = (reg.floors || []).map((f) => (floorsById[f.floor_id] = { id: f.floor_id, name: f.name, level: f.level, rooms: [] }));
  const noFloor = { id: null, name: floors.length ? "Ohne Stockwerk" : "", level: null, rooms: [] };

  const order = settings.room_order || [];
  const rank = (r) => {
    const i = order.indexOf(r.id);
    return i < 0 ? 9999 : i;
  };
  Object.keys(rooms)
    .map((k) => rooms[k])
    .sort((a, b) => rank(a) - rank(b) || a.name.localeCompare(b.name, "de"))
    .forEach((r) => (floorsById[r.floor] || noFloor).rooms.push(r));

  // Reihenfolge: Erdgeschoss, dann aufwärts, dann Keller, dann Stockwerke ohne Ebene.
  const sorted = floors.slice().sort((a, b) => floorRank(a.level) - floorRank(b.level));
  const result = sorted.filter((f) => f.rooms.length);
  if (noFloor.rooms.length) result.push(noFloor);
  return { floors: result, rooms: rooms, looseScenes: looseScenes, devices: devices };
}

function floorRank(level) {
  if (level == null) return 50;
  return level >= 0 ? level : 100 - level;
}

/** Alle Entitäten, die eine Raumkachel braucht (für gezielte Aktualisierung). */
export function roomEntities(room) {
  const ids = [].concat(room.lights, room.covers, room.climates, room.windows, room.presence, room.cameras, room.co2, room.devWatch || []);
  if (room.tempSensor) ids.push(room.tempSensor);
  if (room.humSensor) ids.push(room.humSensor);
  return ids;
}

function num(v) {
  const n = parseFloat(v);
  return isFinite(n) ? n : null;
}

/** Zusammenfassung eines Raums aus den aktuellen Zuständen. */
// Letzte echte Bewegung je Sensor (Ende des letzten „an“), gefüllt aus dem Verlauf und aus live gesehenen Wechseln.
const motion = { loaded: false, at: {} };

/** Verlauf übernehmen: {entity_id: ms}. Ohne Eintrag gilt „keine Bewegung bekannt“. */
export function setMotionHistory(map) {
  motion.loaded = !!map;
  motion.at = map || {};
}

/** Ein Sensor ist gerade von „an“ auf „aus“ gegangen. */
export function noteMotionEnd(id, ms) {
  motion.at[id] = ms;
}

/** Aus history/history_during_period: je Sensor das Ende des letzten „an“ (läuft es noch: now). */
export function motionFromHistory(hist, now) {
  const out = {};
  Object.keys(hist || {}).forEach((id) => {
    const rows = hist[id] || [];
    const at = (r) => (r.lu != null ? r.lu * 1000 : r.lc != null ? r.lc * 1000 : Date.parse(r.last_updated || r.last_changed));
    const state = (r) => (r.s !== undefined ? r.s : r.state);
    for (let i = rows.length - 1; i >= 0; i--) {
      if (state(rows[i]) === "on") {
        out[id] = i + 1 < rows.length ? at(rows[i + 1]) : now;
        break;
      }
    }
  });
  return out;
}

export function roomSummary(room, states, now) {
  const st = (id) => states[id];
  let temp = room.tempSensor && st(room.tempSensor) ? num(st(room.tempSensor).state) : null;
  const hum = room.humSensor && st(room.humSensor) ? num(st(room.humSensor).state) : null;
  if (temp == null) {
    for (let i = 0; i < room.climates.length; i++) {
      const c = st(room.climates[i]);
      if (c && c.attributes && num(c.attributes.current_temperature) != null) {
        temp = num(c.attributes.current_temperature);
        break;
      }
    }
  }

  const lights = room.lights.map(st).filter(Boolean);
  const lightsOn = lights.filter((s) => s.state === "on").length;

  const positions = room.covers
    .map(st)
    .filter((s) => s && s.attributes && num(s.attributes.current_position) != null)
    .map((s) => num(s.attributes.current_position));
  const coverStates = room.covers.map(st).filter(Boolean);
  let cover = null;
  if (positions.length) {
    const avg = Math.round(positions.reduce((a, b) => a + b, 0) / positions.length);
    cover = avg >= 100 ? "Offen" : avg <= 0 ? "Zu" : avg + " %";
  } else if (coverStates.length) {
    const open = coverStates.filter((s) => s.state === "open").length;
    cover = open === coverStates.length ? "Offen" : open === 0 ? "Zu" : open + "/" + coverStates.length + " offen";
  }

  let heating = false;
  let target = null;
  room.climates.map(st).forEach((c) => {
    if (!c || !c.attributes) return;
    if (c.attributes.hvac_action === "heating") heating = true;
    if (target == null && num(c.attributes.temperature) != null) target = num(c.attributes.temperature);
  });

  const windowsOpen = room.windows.map(st).filter((s) => s && s.state === "on").length;

  let presence = null;
  const pres = room.presence.map(st).filter(Boolean);
  if (pres.some((s) => s.state === "on")) presence = "Jetzt";
  else if (pres.length) {
    // Nach einem HA-Neustart springt last_changed auf den Neustart; deshalb zählt die letzte echte Bewegung aus dem Verlauf.
    const last = Math.max.apply(null, pres.map((s) => (motion.loaded ? motion.at[s.entity_id] || 0 : Date.parse(s.last_changed) || 0)));
    if (last) presence = ago(now - last);
  }

  return {
    temp: temp,
    hum: hum,
    lightsOn: lightsOn,
    lightsTotal: lights.length,
    cover: cover,
    heating: heating,
    target: target,
    windowsOpen: windowsOpen,
    presence: presence,
    cameras: room.cameras.length
  };
}

export function ago(ms) {
  const min = Math.round(ms / 60000);
  if (min < 1) return "gerade";
  if (min < 60) return "vor " + min + " Min.";
  const h = Math.round(min / 60);
  if (h < 24) return "vor " + h + " Std.";
  return "vor " + Math.round(h / 24) + " T.";
}

export function fmtNum(n, digits) {
  if (n == null) return "";
  return n.toLocaleString("de-DE", { minimumFractionDigits: digits, maximumFractionDigits: digits });
}

/** Summen für die Chips in der Kopfzeile. */
export function totals(summaries) {
  let lights = 0;
  let heating = 0;
  let windows = 0;
  summaries.forEach((s) => {
    lights += s.lightsOn;
    if (s.heating) heating += 1;
    windows += s.windowsOpen;
  });
  return { lights: lights, heating: heating, windows: windows };
}

const CONDITIONS = {
  "clear-night": "Klar",
  cloudy: "Bewölkt",
  exceptional: "Unwetter",
  fog: "Nebel",
  hail: "Hagel",
  lightning: "Gewitter",
  "lightning-rainy": "Gewitter",
  partlycloudy: "Teils bewölkt",
  pouring: "Starkregen",
  rainy: "Regen",
  snowy: "Schnee",
  "snowy-rainy": "Schneeregen",
  sunny: "Sonnig",
  windy: "Windig",
  "windy-variant": "Windig"
};

export function conditionText(c) {
  return CONDITIONS[c] || "";
}

/** Piktogramm zur Abfallart (nach dem Titel des Kalendereintrags). */
export function wasteIcon(title) {
  const t = String(title || "").toLowerCase();
  if (/bio|kompost/.test(t)) return "leaf";
  if (/gelb|wertstoff|verpackung|plastik/.test(t)) return "sack";
  if (/papier|pappe|karton/.test(t)) return "paper";
  if (/grün|gruen|baum|strauch|garten/.test(t)) return "tree";
  return "bin";
}

/** Nächste Termine aus Kalenderereignissen: Titel plus „Heute“, „Morgen“ oder Wochentag. */
export function wasteItems(events, now, max) {
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return (events || [])
    .map((ev) => {
      const raw = (ev.start && (ev.start.date || ev.start.dateTime)) || ev.start;
      const d = typeof raw === "string" && raw.length === 10 ? new Date(raw + "T00:00:00") : new Date(raw);
      return { title: ev.summary || ev.message || "", date: d };
    })
    .filter((x) => !isNaN(x.date) && x.date >= today)
    .sort((a, b) => a.date - b.date)
    .slice(0, max || 3)
    .map((x) => {
      const day = new Date(x.date);
      day.setHours(0, 0, 0, 0);
      const diff = Math.round((day - today) / 86400000);
      const when =
        diff === 0
          ? "Heute"
          : diff === 1
          ? "Morgen"
          : diff < 7
          ? day.toLocaleDateString("de-DE", { weekday: "long" })
          : day.toLocaleDateString("de-DE", { day: "numeric", month: "short" });
      return { title: x.title, when: when, soon: diff <= 1, icon: wasteIcon(x.title) };
    });
}

/**
 * Abfahrten aus einer Sensor-Entität. Die Integrationen liefern unterschiedliche Formen;
 * unterstützt wird eine Liste in einem Attribut (departures, next_departures, journeys)
 * mit Linie, Ziel und Abfahrtszeit oder Minuten.
 */
export function departures(stateObj, now, max) {
  if (!stateObj || !stateObj.attributes) return [];
  const a = stateObj.attributes;
  const list = a.departures || a.next_departures || a.journeys || [];
  if (!Array.isArray(list)) return [];
  return list
    .map((d) => {
      const line = d.line || d.number || d.name || d.route || "";
      const to = d.direction || d.destination || d.to || "";
      let minutes = num(d.minutes != null ? d.minutes : d.time_left != null ? d.time_left : d.in);
      const at = d.departure || d.time || d.planned || d.departure_time || d.scheduled;
      if (minutes == null && at) {
        const t = Date.parse(at);
        if (!isNaN(t)) minutes = Math.round((t - now) / 60000);
      }
      const delay = num(d.delay);
      return { line: String(line), to: String(to), minutes: minutes, delay: delay };
    })
    .filter((d) => d.minutes == null || d.minutes >= 0)
    .slice(0, max || 3);
}

// ---------- Raumansicht ----------

export const COVER_SET_POSITION = 4;
export const LIGHT_DIMMABLE_MODES = ["brightness", "color_temp", "hs", "xy", "rgb", "rgbw", "rgbww", "white"];

export function lightInfo(s) {
  const a = (s && s.attributes) || {};
  const modes = a.supported_color_modes || [];
  const dimmable = modes.some((m) => LIGHT_DIMMABLE_MODES.indexOf(m) >= 0);
  const on = !!s && s.state === "on";
  const bri = on && a.brightness != null ? Math.max(1, Math.round((a.brightness / 255) * 100)) : on ? 100 : 0;
  return { on: on, bri: bri, dimmable: dimmable, unavailable: !s || s.state === "unavailable" };
}

export function coverInfo(s) {
  const a = (s && s.attributes) || {};
  const settable = !!((a.supported_features || 0) & COVER_SET_POSITION);
  let pos = num(a.current_position);
  if (pos == null) pos = s && (s.state === "open" || s.state === "opening") ? 100 : 0;
  return {
    pos: pos,
    settable: settable,
    opening: !!s && s.state === "opening",
    closing: !!s && s.state === "closing"
  };
}

/** Mehrere Rollläden als Gruppe: mittlere Position, fährt wenn einer fährt. */
export function coverGroup(list) {
  const infos = list.map(coverInfo);
  const pos = infos.length ? Math.round(infos.reduce((a, i) => a + i.pos, 0) / infos.length) : 0;
  return {
    pos: pos,
    settable: infos.length > 0 && infos.every((i) => i.settable),
    opening: infos.some((i) => i.opening),
    closing: infos.some((i) => i.closing)
  };
}

export function coverText(g) {
  if (g.opening) return "Fährt auf · " + g.pos + " %";
  if (g.closing) return "Fährt zu · " + g.pos + " %";
  return g.pos >= 100 ? "Offen" : g.pos <= 0 ? "Zu" : g.pos + " % offen";
}

export const PRESET_LABEL = { comfort: "Komfort", eco: "Eco", frost: "Frostschutz", away: "Abwesend", home: "Zuhause", boost: "Boost", sleep: "Schlafen", activity: "Aktiv", none: "Manuell" };
export const HVAC_LABEL = { auto: "Auto", heat: "Heizen", cool: "Kühlen", heat_cool: "Auto", off: "Aus", dry: "Trocknen", fan_only: "Lüften" };

/** Modus-Chips der Heizung: Presets, wenn das Thermostat welche hat, sonst Betriebsarten. */
export function climateModes(s) {
  const a = (s && s.attributes) || {};
  if (Array.isArray(a.preset_modes) && a.preset_modes.length) {
    return a.preset_modes.slice(0, 5).map((m) => ({ kind: "preset", value: m, label: PRESET_LABEL[m] || m, on: a.preset_mode === m }));
  }
  return (a.hvac_modes || []).filter((m) => HVAC_LABEL[m]).slice(0, 4).map((m) => ({ kind: "hvac", value: m, label: HVAC_LABEL[m], on: s.state === m }));
}

export function climateRange(s) {
  const a = (s && s.attributes) || {};
  return {
    min: num(a.min_temp) != null ? num(a.min_temp) : 5,
    max: num(a.max_temp) != null ? num(a.max_temp) : 30,
    step: num(a.target_temp_step) || 0.5,
    target: num(a.temperature)
  };
}

export function snap(v, step, min, max) {
  return Math.max(min, Math.min(max, Math.round(v / step) * step));
}

/** Verlauf aus history/history_during_period (kompakte oder volle Antwort) in [Zeit ms, Wert]. */
export function historyPoints(rows, attr) {
  return (rows || [])
    .map((r) => {
      const t = r.lu != null ? r.lu * 1000 : r.lc != null ? r.lc * 1000 : Date.parse(r.last_updated || r.last_changed);
      const raw = attr ? (r.a || r.attributes || {})[attr] : r.s != null ? r.s : r.state;
      return [t, num(raw)];
    })
    .filter((p) => p[1] != null && isFinite(p[0]));
}

/**
 * Verlauf glätten: in gleich breite Zeitfenster abtasten (letzter bekannter Wert),
 * dann gleitender Mittelwert. Ergebnis: [[t, v], …] gleichmäßig über start…end.
 */
export function smoothPoints(points, start, end, buckets, radius) {
  if (points.length < 2) return points;
  const n = buckets || 48;
  const r = radius == null ? 2 : radius;
  const step = (end - start) / n;
  const raw = [];
  let j = 0;
  let last = points[0][1];
  for (let i = 0; i <= n; i++) {
    const t = start + i * step;
    while (j < points.length && points[j][0] <= t) last = points[j++][1];
    raw.push([t, last]);
  }
  return raw.map((p, i) => {
    let sum = 0;
    let w = 0;
    for (let k = -r; k <= r; k++) {
      const q = raw[i + k];
      if (!q) continue;
      const wk = r + 1 - Math.abs(k);
      sum += q[1] * wk;
      w += wk;
    }
    return [p[0], sum / w];
  });
}

/** Pfade für den Temperaturverlauf (geglättet): Linie, Fläche und Sollwertlinie in einer W×H-Box. */
export function graphPaths(points, target, start, end, W, H, halfK) {
  if (points.length < 2) return null;
  const sm = smoothPoints(points, start, end, 48, 2);
  const data = sm.map((p) => p[1]);
  const dMin = Math.min.apply(null, data);
  const dMax = Math.max.apply(null, data);
  // Achse: ±halfK um den Sollwert (Sollwertlinie mittig); weicht die Temperatur weiter ab,
  // nur so weit wie nötig erweitern. Ohne Sollwert um die Mitte der Kurve.
  const half = halfK || 1.5;
  const mid = target != null ? target : (dMin + dMax) / 2;
  const span = Math.max(half, mid - dMin, dMax - mid);
  const lo = mid - span;
  const hi = mid + span;
  const top = H * 0.16;
  const bottom = H * 0.92;
  const x = (t) => ((Math.max(start, t) - start) / (end - start)) * W;
  const y = (v) => bottom - ((v - lo) / (hi - lo)) * (bottom - top);
  const pts = sm.map((p) => [x(p[0]), y(p[1])]);
  // Catmull-Rom als kubische Bézier: weiche Kurve durch alle Punkte.
  const f = (v) => v.toFixed(1);
  let line = "M" + f(pts[0][0]) + " " + f(pts[0][1]);
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] || pts[i];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2] || p2;
    line +=
      " C" + f(p1[0] + (p2[0] - p0[0]) / 6) + " " + f(p1[1] + (p2[1] - p0[1]) / 6) +
      " " + f(p2[0] - (p3[0] - p1[0]) / 6) + " " + f(p2[1] - (p3[1] - p1[1]) / 6) +
      " " + f(p2[0]) + " " + f(p2[1]);
  }
  const ty = target != null ? y(target).toFixed(1) : null;
  return {
    line: line,
    area: line + " L" + W + " " + H + " L0 " + H + " Z",
    target: ty != null ? "M0 " + ty + " L" + W + " " + ty : ""
  };
}

/** Kurzname eines Geräts im Raum: Raumname vorne abschneiden („Wohnzimmer Decke“ → „Decke“). */
export function shortName(name, roomName) {
  if (!name) return "";
  const n = String(name);
  if (roomName && n.toLowerCase().indexOf(roomName.toLowerCase()) === 0) {
    const rest = n.slice(roomName.length).replace(/^[\s\-–:]+/, "");
    if (rest) return rest.charAt(0).toUpperCase() + rest.slice(1);
  }
  return n;
}

// ---------- Abfahrten (ha_departures: ein Sensor je Linie und Richtung) ----------

/** Abfahrten aus mehreren Sensoren zusammenführen, nach nächster Abfahrt sortiert. */
export function departuresMulti(stateObjs, now, max) {
  const out = [];
  (stateObjs || []).forEach((so) => {
    if (!so || !so.attributes) return;
    const a = so.attributes;
    if (Array.isArray(a.times)) {
      a.times.forEach((t) => {
        const at = Date.parse(t.estimated || t.planned);
        if (isNaN(at)) return;
        out.push({
          line: String(a.line_name || ""),
          to: String(t.head_sign || a.direction || ""),
          transport: a.transport || "",
          at: at,
          minutes: Math.round((at - now) / 60000),
          delay: num(t.delay),
          cancelled: !!t.cancelled
        });
      });
    } else {
      departures(so, now, 10).forEach((d) => out.push(Object.assign({ at: now + (d.minutes || 0) * 60000, transport: "", cancelled: false }, d)));
    }
  });
  return out
    .filter((d) => d.minutes == null || d.minutes >= 0)
    .sort((x, y) => x.at - y.at)
    .slice(0, max || 3);
}

/** Hat ein Zustand eine Abfahrtsliste, die das Dashboard lesen kann? */
export function hasDepartures(so) {
  const a = (so && so.attributes) || {};
  return Array.isArray(a.times) || Array.isArray(a.departures) || Array.isArray(a.next_departures) || Array.isArray(a.journeys);
}

/**
 * Anwesenheit aus einer beliebigen Entität: true = jemand zuhause, false = niemand, null = unbekannt.
 * input_boolean/binary_sensor/switch (an = zuhause), person/device_tracker (home), zone (Anzahl > 0).
 * Gleiche Regeln wie im Reinigungsplan der Integration (schedule.py).
 */
export function presenceOf(so) {
  if (!so || so.state === "unknown" || so.state === "unavailable" || so.state === "") return null;
  const s = String(so.state).toLowerCase();
  if (s === "on" || s === "home" || s === "true") return true;
  if (s === "off" || s === "not_home" || s === "away" || s === "false") return false;
  const n = parseFloat(s);
  return isFinite(n) ? n > 0 : false;
}

const WD = ["So", "Mo", "Di", "Mi", "Do", "Fr", "Sa"];

/** Rückkehrtermin aus input_datetime als Date (lokal), sonst null. */
export function returnTime(so) {
  if (!so || !so.attributes || !so.attributes.has_date) return null;
  const a = so.attributes;
  if (a.year == null) return null;
  const d = new Date(a.year, a.month - 1, a.day, a.hour || 0, a.minute || 0);
  return isFinite(d.getTime()) ? d : null;
}

/** „Fr 22:00“, bei heute „heute 22:00“, morgen „morgen 22:00“. */
export function fmtWhen(d, now) {
  if (!d) return "";
  const n = now instanceof Date ? now : new Date(now || Date.now());
  const day0 = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  const dd = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
  const diff = Math.round((dd - day0) / 86400000);
  const hm = pad(d.getHours()) + ":" + pad(d.getMinutes());
  if (diff === 0) return "heute " + hm;
  if (diff === 1) return "morgen " + hm;
  if (diff > 1 && diff < 7) return WD[d.getDay()] + " " + hm;
  return d.getDate() + "." + (d.getMonth() + 1) + ". " + hm;
}

// ---------- Geräte (Schaltsteckdosen, Ventile) ----------
// Ein Gerät ist der Hauptschalter eines HA-Geräts: switch- oder valve-Entität ohne Entitätskategorie,
// die den Namen des Geräts trägt (kein eigener Name, z. B. switch.liv_tv). Nebenschalter wie
// „Kindersicherung“ oder „LED“ haben einen eigenen Namen und erscheinen nicht.
// Verhalten und Schutz kommen aus Labels in HA, damit sie für jedes Dashboard gelten.
// Der Schutz („gegen Ausschalten sichern“) ist unabhängig vom Verhalten und von der Anzeige.

export const BEHAVIORS = [
  { key: "normal", label: "Normal", desc: "Tippen schaltet sofort" },
  { key: "timer", label: "Mit Timer", desc: "Beim Einschalten Dauer wählen", labelName: "Dashboard Timer", labelId: "dashboard_timer" },
  { key: "display", label: "Nur Anzeige", desc: "Status und Leistung, kein Schalter", labelName: "Dashboard nur Anzeige", labelId: "dashboard_nur_anzeige" },
  { key: "schedule", label: "Mit Zeitplan", desc: "Täglich ein und aus, z. B. Pflanzenlicht", labelName: "Dashboard Zeitplan", labelId: "dashboard_zeitplan" }
];

export const PROTECT_LABEL = { labelName: "Dashboard geschützt", labelId: "dashboard_geschutzt" };

/** Anzeige auf der Raumkachel der Übersicht: aus, nur wenn an (Standard), immer mit Zustand und Leistung. */
export const TILE_MODES = [["off", "Aus"], ["on", "Wenn an"], ["always", "Immer"]];

export function tileMode(cfg) {
  const t = cfg && cfg.tile;
  if (t === false || t === "off") return "off";
  if (t === "always") return "always";
  return "on";
}

export const DEVICE_ICONS = [
  ["plug", "Steckdose"],
  ["tv", "Fernseher"],
  ["monitor", "Computer"],
  ["server", "Server"],
  ["router", "Router"],
  ["heater", "Heizlüfter"],
  ["bulb", "Lampe"],
  ["sun", "Pflanzenlicht"],
  ["drop", "Wasser"],
  ["fan", "Ventilator"],
  ["dehumid", "Entfeuchter"],
  ["washer", "Waschmaschine"],
  ["dryer", "Trockner"],
  ["dish", "Spülmaschine"],
  ["fridge", "Kühlschrank"],
  ["coffee", "Kaffeemaschine"],
  ["speaker", "Lautsprecher"],
  ["gamepad", "Spielkonsole"],
  ["printer", "Drucker"],
  ["charger", "Ladegerät"],
  ["pump", "Pumpe"],
  ["camera", "Kamera"]
];

const ENERGY_SKIP = /_(today|yesterday|month|week|year|returned|export|produced)$/;

/** Label-IDs der Verhaltensarten aus dem Label-Register (nach Name), sonst die üblichen IDs. */
export function behaviorLabels(labels) {
  const byName = {};
  (labels || []).forEach((l) => (byName[String(l.name || "").toLowerCase()] = l.label_id));
  const out = {};
  BEHAVIORS.concat([Object.assign({ key: "protected" }, PROTECT_LABEL)]).forEach((b) => {
    if (b.labelName) out[b.key] = byName[b.labelName.toLowerCase()] || b.labelId;
  });
  return out;
}

function devIcon(name, cfg) {
  if (cfg && cfg.icon) return cfg.icon;
  const n = String(name || "").toLowerCase();
  if (/entfeucht|dehumid/.test(n)) return "dehumid";
  if (/trockn|dryer/.test(n)) return "dryer";
  if (/waschmasch|washer|washing|\bwm\b/.test(n)) return "washer";
  if (/sp[üu]lmasch|geschirr|dishwash/.test(n)) return "dish";
  if (/k[üu]hl|gefrier|fridge|freezer/.test(n)) return "fridge";
  if (/kaffee|coffee|espresso/.test(n)) return "coffee";
  if (/lautspr|speaker|sonos|homepod|\becho\b/.test(n)) return "speaker";
  if (/konsole|playstation|\bps[45]\b|xbox|console/.test(n)) return "gamepad";
  if (/drucker|printer/.test(n)) return "printer";
  if (/ladeger|charger|akku/.test(n)) return "charger";
  if (/pumpe|\bpump/.test(n)) return "pump";
  if (/kamera|camera/.test(n)) return "camera";
  if (/\btv\b|fernseh/.test(n)) return "tv";
  if (/server|pve|nas\b/.test(n)) return "server";
  if (/router|modem|switch\b/.test(n)) return "router";
  if (/heizl|heater|radiator/.test(n)) return "heater";
  if (/pc\b|desk|computer|schreibtisch|monitor/.test(n)) return "monitor";
  if (/wasser|wässer|water|ventil|valve|gie[sß]|irrig/.test(n)) return "drop";
  if (/lamp|licht|light|grow/.test(n)) return "bulb";
  if (/l[üu]fter|fan\b/.test(n)) return "fan";
  return "plug";
}

/**
 * Alle Geräte mit Hauptschalter, auch ausgeblendete (für die Einstellungen).
 * Ergebnis: [{id, device, area, name, power, energy, flow, battery, status, problems, behavior, hidden, icon}]
 */
export function listDevices(reg, states, settings, labels) {
  settings = settings || {};
  states = states || {};
  const hideLabel = settings.hide_label || DEFAULT_HIDE_LABEL;
  const bl = behaviorLabels(labels);
  const devs = {};
  (reg.devices || []).forEach((d) => (devs[d.id] = d));
  const byDevice = {};
  (reg.entities || []).forEach((e) => {
    if (e.device_id) (byDevice[e.device_id] = byDevice[e.device_id] || []).push(e);
  });
  const cls = (e) => {
    const st = states[e.entity_id];
    return e.device_class || e.original_device_class || (st && st.attributes && st.attributes.device_class) || null;
  };
  const out = [];
  (reg.entities || []).forEach((e) => {
    const domain = domainOf(e.entity_id);
    if (domain !== "switch" && domain !== "valve") return;
    if (e.disabled_by || e.entity_category) return;
    const main = !e.device_id || (!e.name && !e.original_name);
    if (!main) return;
    const d = e.device_id ? devs[e.device_id] : null;
    if (d && d.disabled_by) return;
    const sib = e.device_id ? byDevice[e.device_id] || [] : [];
    const live = sib.filter((x) => !x.disabled_by && states[x.entity_id]);
    const pick = (fn) => {
      const x = live.filter(fn)[0];
      return x ? x.entity_id : null;
    };
    const sensor = (x) => domainOf(x.entity_id) === "sensor";
    const power = pick((x) => sensor(x) && cls(x) === "power");
    const energy = pick((x) => {
      if (!sensor(x) || cls(x) !== "energy" || ENERGY_SKIP.test(x.entity_id)) return false;
      const sc = states[x.entity_id].attributes.state_class;
      return sc === "total_increasing" || sc === "total";
    });
    const flow = pick((x) => sensor(x) && cls(x) === "volume_flow_rate");
    const battery = pick((x) => sensor(x) && cls(x) === "battery");
    const status = pick((x) => sensor(x) && /_(current_)?device_status$/.test(x.entity_id));
    const daily = pick((x) => sensor(x) && /daily.*volume|volume.*daily|_today$/.test(x.entity_id) && /^(l|L|m³)$/.test(states[x.entity_id].attributes.unit_of_measurement || ""));
    const problems = live.filter((x) => domainOf(x.entity_id) === "binary_sensor" && cls(x) === "problem").map((x) => x.entity_id);
    const labelsOf = [].concat(e.labels || [], d ? d.labels || [] : []);
    let behavior = "normal";
    ["display", "timer", "schedule"].forEach((k) => {
      if (behavior === "normal" && labelsOf.indexOf(bl[k]) >= 0) behavior = k;
    });
    const so = states[e.entity_id];
    const name = (d && (d.name_by_user || d.name)) || (so && so.attributes.friendly_name) || e.entity_id;
    const cfg = (settings.devices || {})[d ? d.id : e.entity_id] || {};
    out.push({
      id: e.entity_id,
      key: d ? d.id : e.entity_id,
      device: d ? d.id : null,
      area: e.area_id || (d ? d.area_id : null) || null,
      name: name,
      model: d ? [d.manufacturer, d.model_id || d.model].filter(Boolean).join(" ") : "",
      power: power,
      energy: energy,
      flow: flow,
      valve: !!flow || domain === "valve",
      battery: battery,
      status: status,
      daily: daily,
      problems: problems,
      behavior: behavior,
      protected: labelsOf.indexOf(bl.protected) >= 0,
      hidden: labelsOf.indexOf(hideLabel) >= 0 || !!e.hidden_by,
      icon: devIcon(name, cfg)
    });
  });
  return out.sort((a, b) => a.name.localeCompare(b.name, "de"));
}

/** Leistung in W (oder null). kW-Sensoren werden umgerechnet. */
export function watts(so) {
  if (!so) return null;
  const v = num(so.state);
  if (v == null) return null;
  const u = (so.attributes && so.attributes.unit_of_measurement) || "W";
  return u === "kW" ? v * 1000 : v;
}

/**
 * Zustand eines Geräts: on/standby/off/unavailable, Leistung, Text für die Kachel.
 * Standby-Erkennung (cfg.standby = {off, standby} in W): an der Steckdose an, aber wenig Leistung.
 */
export function deviceState(dev, states, cfg, timer, now) {
  cfg = cfg || {};
  const so = states[dev.id];
  const w = dev.power ? watts(states[dev.power]) : null;
  if (!so || so.state === "unavailable" || so.state === "unknown") return { state: "unavailable", on: false, w: null, text: "Nicht erreichbar" };
  const isOn = so.state === "on" || so.state === "open" || so.state === "opening";
  let state = isOn ? "on" : "off";
  const sb = cfg.standby;
  if (isOn && sb && sb.enabled !== false && w != null) {
    const offW = num(sb.off) != null ? num(sb.off) : 2;
    const sbW = num(sb.standby) != null ? num(sb.standby) : 15;
    if (w < offW) state = "idle";
    else if (w < sbW) state = "standby";
  }
  const label = dev.valve ? { on: "Offen", off: "Zu", standby: "Offen", idle: "Offen" } : { on: "An", off: "Aus", standby: "Standby", idle: "Aus" };
  const parts = [label[state]];
  if (w != null && (isOn || w > 0)) parts.push(fmtNum(w, w < 10 ? 1 : 0) + " W");
  const base = parts.join(" · ");
  let left = null;
  if (timer && timer.end && isOn) {
    left = Math.max(0, Math.ceil((Date.parse(timer.end) - (now || Date.now())) / 60000));
    parts.push("noch " + fmtMin(left));
  }
  return { state: state, on: isOn, active: state === "on", w: w, left: left, text: parts.join(" · "), base: base };
}

export function fmtMin(min) {
  if (min < 60) return min + " min";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h + " h" + (m ? " " + m + " min" : "");
}

/** Ein- und Ausschaltzeit eines Zeitplans als Minuten des Tages (Aus kann über Mitternacht gehen). */
export function planWindow(plan) {
  if (!plan || !plan.on) return null;
  const m = /^(\d{1,2}):(\d{2})/.exec(plan.on);
  const hours = num(plan.hours);
  if (!m || hours == null || hours <= 0 || hours >= 24) return null;
  const on = parseInt(m[1], 10) * 60 + parseInt(m[2], 10);
  const off = (on + Math.round(hours * 60)) % 1440;
  const hm = (x) => pad(Math.floor(x / 60)) + ":" + pad(x % 60);
  return { on: on, off: off, hours: hours, onText: hm(on), offText: hm(off) };
}

// ---------- Fenster, Batterien, Erreichbarkeit ----------

export const BATTERY_LOW = 20; // Prozent, ab hier gilt eine Batterie als schwach

/**
 * Offene Fenster je Raum, am längsten offene zuerst.
 * Ergebnis: [{room, heating, items: [{id, name, since}]}]; heating = im Raum wird gerade geheizt.
 */
export function openWindows(model, states) {
  const out = [];
  ((model && model.floors) || []).forEach((f) =>
    f.rooms.forEach((room) => {
      const items = room.windows
        .map((id) => states[id])
        .filter((s) => s && s.state === "on")
        .map((s) => ({ id: s.entity_id, name: shortName(s.attributes.friendly_name || s.entity_id, room.name), since: Date.parse(s.last_changed) || null }))
        .sort((a, b) => (a.since || 0) - (b.since || 0));
      if (!items.length) return;
      const heating = room.climates.some((id) => states[id] && states[id].attributes && states[id].attributes.hvac_action === "heating");
      out.push({ room: room, heating: heating, items: items });
    })
  );
  return out;
}

/**
 * Hinweise für die Übersicht: schwache Batterien und nicht erreichbare Geräte.
 * Feste Regeln: Batterien zählen nur an Geräten, die einem sichtbaren Raum zugeordnet sind
 * (Telefone und Tablets ohne Raum bleiben außen vor); je Gerät ein Eintrag. Schwach heißt
 * Sensor (Geräteklasse battery, %) bis BATTERY_LOW oder binary_sensor (battery) an.
 * Nicht erreichbar: Lichter, Rollläden, Thermostate, Fenster und Geräte der Räume mit Zustand „unavailable“.
 * Ergebnis: { battery: [{id, name, room, pct}], offline: [{id, name, room}] }
 */
/** Ab wie vielen Stunden Dauerbetrieb ein Gerät als Hinweis erscheint (0 = nie). Heizlüfter standardmäßig nach 2 h. */
export function warnHours(dev, cfg) {
  const v = cfg && cfg.warn_hours;
  if (v != null) return num(v) || 0;
  return dev.icon === "heater" ? 2 : 0;
}

/** Ob die Detailansicht „Neu starten“ anbietet (aus, kurz warten, an). Router standardmäßig ja. */
export function restartOffered(dev, cfg) {
  if (cfg && cfg.restart != null) return !!cfg.restart;
  return dev.icon === "router";
}

/** Betrag in Euro, z. B. „1,82 €“. */
export function fmtEuro(v) {
  return fmtNum(v, 2) + " €";
}

/**
 * Einstellungen mit einer Änderung zusammenführen (wie merge_settings in plan.py):
 * null löscht ein Feld, unter "devices" wird je Gerät ersetzt.
 */
export function mergeSettings(data, patch) {
  const out = Object.assign({}, data || {});
  Object.keys(patch || {}).forEach((key) => {
    const value = patch[key];
    if (key === "devices" && value && typeof value === "object") {
      const devices = Object.assign({}, out.devices || {});
      Object.keys(value).forEach((dev) => {
        if (value[dev] == null) delete devices[dev];
        else devices[dev] = value[dev];
      });
      out.devices = devices;
    } else if (value == null) delete out[key];
    else out[key] = value;
  });
  return out;
}

// ---------- Infoleiste der Übersicht ----------

/** Bereiche der Infoleiste in Standardreihenfolge: [Schlüssel, Titel]. */
export const SIDE_SECTIONS = [["waste", "Müll"], ["departures", "Abfahrten"], ["energy", "Energie"]];

/** Bereiche in eingestellter Reihenfolge: [{key, title, on}]; unbekannte fallen weg, neue kommen ans Ende. */
export function sideSections(settings) {
  const order = (settings && settings.side_order) || [];
  const hidden = (settings && settings.side_hidden) || [];
  const keys = SIDE_SECTIONS.map((s) => s[0]);
  const sorted = order.filter((k, i) => keys.indexOf(k) >= 0 && order.indexOf(k) === i);
  return sorted
    .concat(keys.filter((k) => sorted.indexOf(k) < 0))
    .map((k) => ({ key: k, title: SIDE_SECTIONS[keys.indexOf(k)][1], on: hidden.indexOf(k) < 0 }));
}

export function healthIssues(reg, states, settings, model, opts) {
  settings = settings || {};
  opts = opts || {};
  const hideLabel = settings.hide_label || DEFAULT_HIDE_LABEL;
  const rooms = (model && model.rooms) || {};
  const devs = {};
  (reg.devices || []).forEach((d) => (devs[d.id] = d));
  const hidden = (labels) => (labels || []).indexOf(hideLabel) >= 0;
  const byKey = {};
  (reg.entities || []).forEach((e) => {
    if (e.disabled_by || e.hidden_by || hidden(e.labels)) return;
    const domain = domainOf(e.entity_id);
    if (domain !== "sensor" && domain !== "binary_sensor") return;
    const so = states[e.entity_id];
    if (!so || so.state === "unavailable" || so.state === "unknown") return;
    const cls = e.device_class || e.original_device_class || (so.attributes && so.attributes.device_class) || null;
    if (cls !== "battery") return;
    const d = e.device_id ? devs[e.device_id] : null;
    if (d && (d.disabled_by || hidden(d.labels))) return;
    const room = rooms[e.area_id || (d ? d.area_id : null)];
    if (!room) return;
    let pct = null;
    if (domain === "sensor") {
      pct = num(so.state);
      if (pct == null || (so.attributes.unit_of_measurement || "%") !== "%" || pct > BATTERY_LOW) return;
    } else if (so.state !== "on") return;
    const key = d ? d.id : e.entity_id;
    const name = d ? d.name_by_user || d.name : so.attributes.friendly_name || e.entity_id;
    // Je Gerät ein Eintrag; ein Prozentwert geht vor „schwach“ ohne Zahl.
    if (!byKey[key] || (byKey[key].pct == null && pct != null)) byKey[key] = { id: e.entity_id, name: String(name || e.entity_id), room: room, pct: pct };
  });
  const battery = Object.keys(byKey)
    .map((k) => byKey[k])
    .sort((a, b) => (a.pct == null ? -1 : a.pct) - (b.pct == null ? -1 : b.pct) || a.name.localeCompare(b.name, "de"));

  const offline = [];
  Object.keys(rooms).forEach((rid) => {
    const room = rooms[rid];
    [].concat(room.lights, room.covers, room.climates, room.windows, room.devices || []).forEach((id) => {
      const so = states[id];
      if (so && so.state === "unavailable") offline.push({ id: id, name: shortName(so.attributes.friendly_name || id, room.name), room: room });
    });
  });
  offline.sort((a, b) => a.room.name.localeCompare(b.room.name, "de") || a.name.localeCompare(b.name, "de"));

  // Dauerläufer: Gerät ist länger an als eingestellt und hat keinen laufenden Timer.
  const now = opts.now || Date.now();
  const timers = opts.timers || {};
  const long = [];
  const devices = (model && model.devices) || {};
  Object.keys(devices).forEach((id) => {
    const dev = devices[id];
    const cfg = (settings.devices || {})[dev.key];
    const limit = warnHours(dev, cfg);
    const room = rooms[dev.area];
    if (!limit || !room || timers[id]) return;
    const ds = deviceState(dev, states, cfg);
    if (!ds.active) return;
    const since = Date.parse(states[id].last_changed);
    if (since && now - since >= limit * 3600000) long.push({ id: id, name: shortName(dev.name, room.name), room: room, hours: (now - since) / 3600000 });
  });
  long.sort((a, b) => b.hours - a.hours);
  return { battery: battery, offline: offline, long: long };
}

// ---------- Steckdosen hintereinander („Hängt an“) ----------
// Hängt ein gemessenes Gerät an einer anderen Messsteckdose (PVE-Server im Serverschrank),
// steckt seine Leistung schon in der übergeordneten. Summen zählen dann nur die oberste.
// Die Zuordnung steht im Energie-Dashboard von HA: Geräteverbrauch mit „included_in_stat“.

/**
 * Gültige Zuordnungen {key: parentKey} aus den Energie-Einstellungen von HA.
 * ``devices``: Geräte mit ``key`` und ``energy`` (Energiesensor = Statistik im Energie-Dashboard).
 * Nur Geräte aus der Liste; Verweise auf sich selbst oder im Kreis werden verworfen.
 */
export function meterParents(devices, prefs) {
  const byStat = {};
  (devices || []).forEach((d) => {
    if (d.energy) byStat[d.energy] = d.key;
  });
  const raw = {};
  ((prefs && prefs.device_consumption) || []).forEach((c) => {
    const k = byStat[c.stat_consumption];
    const p = byStat[c.included_in_stat];
    if (k && p && k !== p) raw[k] = p;
  });
  const out = {};
  Object.keys(raw).forEach((k) => {
    const seen = {};
    let cur = k;
    while (raw[cur] && !seen[cur]) {
      seen[cur] = true;
      cur = raw[cur];
    }
    if (!raw[cur]) out[k] = raw[k]; // Kette endet oben, kein Kreis
  });
  return out;
}

/**
 * Geräteverbrauch im Energie-Dashboard nach einer Änderung von „Hängt an“: Gerät (und bei Bedarf die
 * übergeordnete Steckdose) eintragen, included_in_stat setzen oder entfernen. Übrige Einträge bleiben.
 */
export function withParent(list, dev, parent) {
  const out = (list || []).map((c) => Object.assign({}, c));
  const ensure = (d) => {
    let e = out.filter((c) => c.stat_consumption === d.energy)[0];
    if (!e) {
      e = { stat_consumption: d.energy, name: d.name };
      out.push(e);
    }
    return e;
  };
  const e = ensure(dev);
  if (parent) {
    ensure(parent);
    e.included_in_stat = parent.energy;
  } else delete e.included_in_stat;
  return out;
}

/** Alle Geräte unterhalb von ``key`` (Kinder, Enkel …). */
export function meterDescendants(key, parents) {
  const out = [];
  const walk = (k) =>
    Object.keys(parents).forEach((c) => {
      if (parents[c] === k && out.indexOf(c) < 0) {
        out.push(c);
        walk(c);
      }
    });
  walk(key);
  return out;
}

/**
 * Strompreis in €/kWh: eigener Wert aus den Einstellungen, sonst aus dem Energie-Dashboard von HA
 * (Netzbezug passend zum Stromzähler, sonst der erste): fester Preis oder aktueller Wert der Preis-Entität.
 * Ergebnis: { price, source: "own" | "ha" | null, entity }.
 */
export function electricityPrice(settings, prefs, states) {
  const own = num(settings && settings.electricity_price);
  if (own != null && own > 0) return { price: own, source: "own" };
  const grids = ((prefs && prefs.energy_sources) || []).filter((s) => s.type === "grid");
  const meter = settings && settings.electricity_entity;
  const g = grids.filter((s) => meter && s.stat_energy_from === meter)[0] || grids[0];
  if (!g) return { price: null, source: null };
  if (g.number_energy_price != null && num(g.number_energy_price) > 0) return { price: num(g.number_energy_price), source: "ha" };
  const so = g.entity_energy_price && states && states[g.entity_energy_price];
  const v = so ? num(so.state) : null;
  if (v == null || v <= 0) return { price: null, source: null };
  const unit = String((so.attributes && so.attributes.unit_of_measurement) || "").toLowerCase();
  const perKwh = /\/mwh/.test(unit) ? v / 1000 : /\/wh/.test(unit) ? v * 1000 : /ct|cent/.test(unit) ? v / 100 : v;
  return { price: perKwh, source: "ha", entity: g.entity_energy_price };
}

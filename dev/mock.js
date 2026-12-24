// Nachgebautes Home Assistant für die Entwicklung ohne echte Instanz (siehe dev/README.md).
// Stellt window.__hass bereit: Zustände, Register, die WebSocket-Befehle des Dashboards.
const now = Date.now();
const H = 3600e3;
const states = {};
const add = (id, state, attrs, agoMs) => {
  const t = new Date(now - (agoMs == null ? H : agoMs)).toISOString();
  states[id] = { entity_id: id, state: String(state), attributes: attrs || {}, last_changed: t, last_updated: t };
};
const power = (id, w) => add(id, w, { device_class: "power", unit_of_measurement: "W", state_class: "measurement" });
const energy = (id, kwh) => add(id, kwh, { device_class: "energy", unit_of_measurement: "kWh", state_class: "total_increasing" });

add("switch.heizlufter", "on", { friendly_name: "Heizlüfter" });
power("sensor.heizlufter_power", 1940);
energy("sensor.heizlufter_energy", 76);
add("switch.heizlufter_led", "on", { friendly_name: "Heizlüfter LED" });
add("switch.server", "on", { friendly_name: "Server" });
power("sensor.server_power", 36.3);
energy("sensor.server_energy", 211);
add("binary_sensor.server_overheating", "off", { device_class: "problem", friendly_name: "Server Überhitzung" });
add("switch.serverschrank", "on", { friendly_name: "Serverschrank" });
power("sensor.serverschrank_power", 92);
energy("sensor.serverschrank_energy", 640);
add("switch.fernseher", "on", { friendly_name: "Fernseher" });
power("sensor.fernseher_power", 9.5);
energy("sensor.fernseher_energy", 4.1);
add("switch.pflanzenlampe", "on", { friendly_name: "Pflanzenlampe" });
power("sensor.pflanzenlampe_power", 120);
energy("sensor.pflanzenlampe_energy", 247);
add("switch.bewasserung", "off", { friendly_name: "Bewässerung" });
add("sensor.bewasserung_flow", 0, { device_class: "volume_flow_rate", unit_of_measurement: "m³/h" });
add("sensor.bewasserung_battery", 100, { device_class: "battery", unit_of_measurement: "%" });
add("sensor.bewasserung_device_status", "normal", {});
add("sensor.bewasserung_daily_irrigation_volume", 1.5, { unit_of_measurement: "L" });
add("switch.zwischenstecker", "off", { friendly_name: "Zwischenstecker" });
add("switch.schreibtisch", "on", { friendly_name: "Schreibtisch" }, 3 * H);
power("sensor.schreibtisch_power", 84);
energy("sensor.schreibtisch_energy", 34);
add("switch.router", "on", { friendly_name: "Router" });
power("sensor.router_power", 8);
add("light.bad_decke", "on", { friendly_name: "Bad Decke", supported_color_modes: ["brightness"], brightness: 200 });
add("light.wohnzimmer_stehlampe", "on", { friendly_name: "Wohnzimmer Stehlampe", supported_color_modes: ["brightness"], brightness: 120 });
add("climate.heizung_bad", "heat", { friendly_name: "Heizung Bad", current_temperature: 20.8, temperature: 22, hvac_action: "heating", hvac_modes: ["heat", "off"], min_temp: 5, max_temp: 30, target_temp_step: 0.5 });
add("climate.heizung_wohnzimmer", "heat", { friendly_name: "Heizung Wohnzimmer", current_temperature: 21.4, temperature: 21.5, hvac_action: "idle", hvac_modes: ["heat", "off"], min_temp: 5, max_temp: 30, target_temp_step: 0.5 });
add("binary_sensor.flur_bewegung", "off", { friendly_name: "Flur Bewegung", device_class: "occupancy" }, 60e3); // „Neustart vor 1 min“
add("binary_sensor.buro_fenster", "on", { friendly_name: "Büro Fenster", device_class: "window" }, 20 * 60e3);
add("sensor.flur_melder_battery", 12, { device_class: "battery", unit_of_measurement: "%", friendly_name: "Flur Melder Batterie" });
power("sensor.strom_leistung", 2310);
energy("sensor.stromzahler", 23742);
add("sensor.aussen_temperatur", 3.8, { device_class: "temperature", unit_of_measurement: "°C", state_class: "measurement", friendly_name: "Außentemperatur" });
const temp = (id, v, name) => add(id, v, { device_class: "temperature", unit_of_measurement: "°C", state_class: "measurement", friendly_name: name });
temp("sensor.hk_a_vorlauf", 38.4, "HK A Vorlauf");
temp("sensor.speicher", 44.6, "Warmwasserspeicher");
temp("sensor.speicher_ladeleitung", 33.5, "Speicherladeleitung");
temp("sensor.waschkueche", 18.7, "Waschküche");
temp("sensor.hk_a_rucklauf", 34.1, "HK A Rücklauf");
temp("sensor.hk_b_vorlauf", 52.6, "HK B Vorlauf");
temp("sensor.hk_b_rucklauf", 41.9, "HK B Rücklauf");
add("sensor.gaszahler", 8123.4, { device_class: "gas", unit_of_measurement: "m³", state_class: "total_increasing", friendly_name: "Gaszähler" });
add("binary_sensor.brenner", "off", { friendly_name: "Brenner" });
add("weather.home", "partlycloudy", { temperature: 4, friendly_name: "Zuhause" });

const areas = ["wohnzimmer:Wohnzimmer", "bad:Bad", "buro:Büro", "esszimmer:Esszimmer", "flur:Flur", "technik:Technikraum", "gewachshaus:Gewächshaus", "ankleide:Ankleide"].map((x) => ({ area_id: x.split(":")[0], name: x.split(":")[1], floor_id: null, labels: [] }));
const DEV = {
  heizlufter: ["Heizlüfter", "bad", ["dashboard_timer"]],
  server: ["Server", "technik", ["dashboard_geschutzt"]],
  serverschrank: ["Serverschrank", "technik", ["dashboard_geschutzt"]],
  fernseher: ["Fernseher", "wohnzimmer", []],
  pflanzenlampe: ["Pflanzenlampe", "gewachshaus", ["dashboard_zeitplan"]],
  bewasserung: ["Bewässerung", "gewachshaus", []],
  zwischenstecker: ["Zwischenstecker", "ankleide", ["dashboard_aus"]],
  schreibtisch: ["Schreibtisch", "buro", ["dashboard_geschutzt"]],
  router: ["Router", "esszimmer", ["dashboard_geschutzt"]],
  bad_decke: ["Bad Decke", "bad", []],
  wohnzimmer_stehlampe: ["Wohnzimmer Stehlampe", "wohnzimmer", []],
  heizung_bad: ["Heizung Bad", "bad", []],
  heizung_wohnzimmer: ["Heizung Wohnzimmer", "wohnzimmer", []],
  flur: ["Flur Melder", "flur", []],
  buro_fenster: ["Büro Fenster", "buro", []]
};
const devices = Object.keys(DEV).map((k) => ({ id: "d_" + k, name: DEV[k][0], name_by_user: null, area_id: DEV[k][1], labels: DEV[k][2], manufacturer: "Beispiel", model: "Steckdose", model_id: "SP-1" }));
const entities = Object.keys(states).map((id) => {
  const obj = id.split(".")[1];
  const key = Object.keys(DEV).filter((k) => obj === k || obj.indexOf(k + "_") === 0).sort((a, b) => b.length - a.length)[0];
  const main = obj === key;
  return { entity_id: id, device_id: key ? "d_" + key : null, area_id: null, name: null, original_name: main ? null : "Teil", entity_category: /_led$/.test(id) ? "config" : null, labels: [], disabled_by: null, hidden_by: null };
});
const labels = ["Dashboard Timer:dashboard_timer", "Dashboard geschützt:dashboard_geschutzt", "Dashboard Zeitplan:dashboard_zeitplan", "Dashboard aus:dashboard_aus"].map((x) => ({ name: x.split(":")[0], label_id: x.split(":")[1] }));

let settings = {
  power_entity: "sensor.strom_leistung",
  electricity_entity: "sensor.stromzahler",
  outdoor_temp_entity: "sensor.aussen_temperatur",
  gas_entity: "sensor.gaszahler",
  burner_entity: "binary_sensor.brenner",
  circuit_a_flow_entity: "sensor.hk_a_vorlauf",
  circuit_a_return_entity: "sensor.hk_a_rucklauf",
  circuit_b_flow_entity: "sensor.hk_b_vorlauf",
  circuit_b_return_entity: "sensor.hk_b_rucklauf",
  dhw_tank_entity: "sensor.speicher",
  dhw_flow_entity: "sensor.speicher_ladeleitung",
  dhw_room_entity: "sensor.waschkueche",
  devices: {
    d_fernseher: { standby: { enabled: true, off: 2, standby: 15 } },
    d_pflanzenlampe: { plan: { entity_id: "switch.pflanzenlampe", on: "06:00", hours: 16, active: true } },
    d_schreibtisch: { warn_hours: 2, tile: "always" }
  }
};
let timers = { "switch.heizlufter": { end: new Date(now + 18 * 60e3).toISOString(), minutes: 30 } };
let restarts = [];
let prefsDevices = [{ stat_consumption: "sensor.serverschrank_energy", name: "Serverschrank" }, { stat_consumption: "sensor.server_energy", name: "Server", included_in_stat: "sensor.serverschrank_energy" }];
const merge = (data, patch) => {
  const out = Object.assign({}, data);
  Object.keys(patch).forEach((k) => {
    if (k === "devices" && patch[k]) {
      out.devices = Object.assign({}, out.devices);
      Object.keys(patch[k]).forEach((d) => (patch[k][d] == null ? delete out.devices[d] : (out.devices[d] = patch[k][d])));
    } else if (patch[k] == null) delete out[k];
    else out[k] = patch[k];
  });
  return out;
};
window.__calls = [];
window.__hass = {
  states: states,
  language: "de",
  connected: true,
  callService: (d, s, data) => {
    window.__calls.push([d, s, data]);
    return Promise.resolve();
  },
  callApi: () => Promise.resolve([]),
  callWS: (msg) => {
    window.__calls.push(["ws", msg.type, msg]);
    const ok = (x) => Promise.resolve(x);
    switch (msg.type) {
      case "notanotherdash/settings/get": return ok({ settings: settings, revision: 1 });
      case "notanotherdash/settings/save": settings = msg.settings; return ok({ revision: 2 });
      case "notanotherdash/settings/patch": settings = merge(settings, msg.patch); return ok({ revision: 2 });
      case "energy/get_prefs": return ok({ energy_sources: [{ type: "grid", stat_energy_from: "sensor.stromzahler", number_energy_price: 0.32, entity_energy_price: null }], device_consumption: prefsDevices });
      case "energy/save_prefs": prefsDevices = msg.device_consumption; return ok(null);
      case "config/area_registry/list": return ok(areas);
      case "config/floor_registry/list": return ok([]);
      case "config/device_registry/list": return ok(devices);
      case "config/entity_registry/list": return ok(entities);
      case "config/label_registry/list": return ok(labels);
      case "config/label_registry/create": { const l = { label_id: msg.name.toLowerCase().replace(/[^a-z]+/g, "_"), name: msg.name }; labels.push(l); return ok(l); }
      case "config/device_registry/update": { const d = devices.filter((x) => x.id === msg.device_id)[0]; Object.assign(d, msg); return ok(d); }
      case "notanotherdash/timer/set": timers[msg.entity_id] = { end: new Date(Date.now() + msg.minutes * 60e3).toISOString(), minutes: msg.minutes }; return ok({ timers: timers, restarts: restarts });
      case "notanotherdash/timer/cancel": delete timers[msg.entity_id]; return ok({ timers: timers, restarts: restarts });
      case "notanotherdash/device/restart": restarts = [msg.entity_id]; return ok({ timers: timers, restarts: restarts });
      case "history/history_during_period": {
        const out = {};
        msg.entity_ids.forEach((id) => {
          if (id.indexOf("binary_sensor.") === 0) out[id] = [{ s: "off", lu: (now - 20 * H) / 1000 }, { s: "on", lu: (now - 3 * H) / 1000 }, { s: "off", lu: (now - 3 * H + 40e3) / 1000 }, { s: "unknown", lu: (now - 70e3) / 1000 }, { s: "off", lu: (now - 60e3) / 1000 }];
          else { out[id] = []; for (let i = 0; i < 48; i++) out[id].push({ s: i > 30 ? 1900 + (i % 3) * 20 : 0, lu: (now - (48 - i) * 1800e3) / 1000 }); }
        });
        return ok(out);
      }
      case "recorder/statistics_during_period": {
        const out = {};
        (msg.statistic_ids || []).forEach((id, n) => {
          out[id] = [];
          // Zähler je 5 Minuten (Infoleiste): heute etwas weniger als gestern.
          if (msg.period === "5minute" && (id === "sensor.gaszahler" || id === "sensor.stromzahler")) {
            const today = new Date(new Date(now).toDateString()).getTime();
            for (let t = Date.parse(msg.start_time); t < now - 300e3; t += 300e3) out[id].push({ start: t, change: (id === "sensor.gaszahler" ? 0.02 : 0.035) * (t < today ? 1.1 : 1) });
            return;
          }
          // Heizkreise und Außentemperatur: Zeitreihe je Periode (5 Minuten oder Stunde), Gas: Tagesänderungen.
          // Gas je Tag: Heizbedarf nach Außentemperatur (wie unten) plus Warmwasser.
          if (id === "sensor.gaszahler" && msg.period === "day") {
            const t0 = Date.parse(msg.start_time);
            for (let t = new Date(new Date(t0).toDateString()).getTime(); t < now; t += 24 * H) {
              const out_t = 4 + 3 * Math.sin(t / (9 * 24 * H)) + 9 * Math.cos(((new Date(t).getMonth() + 0.5) / 12) * 2 * Math.PI + Math.PI);
              const v = 0.6 + 0.42 * Math.max(0, 15 - out_t);
              out[id].push({ start: t, change: t > now - 24 * H ? v * 0.5 : v });
            }
            return;
          }
          // Strom: Tageswerte mit Wochenrhythmus, Messsteckdosen als Teil davon; Stunden mit Grundlast nachts.
          if (id === "sensor.stromzahler" || /_energy$/.test(id)) {
            const t0 = Date.parse(msg.start_time);
            const part = id === "sensor.stromzahler" ? 1 : id === "sensor.serverschrank_energy" ? 0.28 : id === "sensor.server_energy" ? 0.2 : 0.07;
            if (msg.period === "hour") {
              for (let t = Math.ceil(t0 / H) * H; t < now; t += H) {
                const h = new Date(t).getHours();
                const day = Math.floor(t / (24 * H));
                const base = 0.115 + 0.012 * Math.sin(day / 9) - (t > now - 20 * 24 * H ? 0.01 : 0);
                out[id].push({ start: t, change: part * (h >= 1 && h < 6 ? base : base + 0.25 + 0.35 * Math.max(0, Math.sin(((h - 6) / 17) * Math.PI))) });
              }
              return;
            }
            for (let t = new Date(new Date(t0).toDateString()).getTime(); t < now; t += 24 * H) {
              const d = new Date(t);
              const wd = d.getDay();
              const season = 1 + 0.25 * Math.cos(((d.getMonth() + 0.5) / 12) * 2 * Math.PI);
              const v = (7.2 + (wd === 0 || wd === 6 ? 2.1 : 0) + 1.3 * Math.sin(t / 2.3e8)) * season;
              out[id].push({ start: t, change: part * (t > now - 24 * H ? v * 0.55 : v) });
            }
            return;
          }
          // Speicher: Ladung 07:00 und 21:00 (+8 K), Zapfungen 07:35 und 19:30, Abkühlen mit 2,2 W/K.
          if (/^sensor\.(speicher|speicher_ladeleitung|waschkueche)$/.test(id)) {
            const step = msg.period === "5minute" ? 300e3 : H;
            const t0 = Date.parse(msg.start_time);
            let v = 45;
            for (let t = Math.ceil(t0 / step) * step; t < now; t += step) {
              const d = new Date(t);
              const h = d.getHours() + d.getMinutes() / 60;
              const on = (h >= 7 && h < 7.4) || (h >= 21 && h < 21.4);
              if (on) v += (8 / 5) * (step / 300e3);
              else v -= ((2.2 * (v - 18.7)) / 232.6) * (step / H);
              if (Math.abs(h - 7.6) < 0.05 || Math.abs(h - 7.7) < 0.05) v -= 3;
              if (Math.abs(h - 19.5) < 0.05) v -= 2.5;
              out[id].push({ start: t, mean: id === "sensor.speicher" ? v : id === "sensor.waschkueche" ? 18.7 : on ? 58 : 33.5 });
            }
            return;
          }
          const hk = /hk_([ab])_(vorlauf|rucklauf)/.exec(id);
          if (hk || id === "sensor.aussen_temperatur") {
            const step = msg.period === "5minute" ? 300e3 : H;
            const t0 = Date.parse(msg.start_time);
            for (let t = Math.ceil(t0 / step) * step; t < now; t += step) {
              const out_t = 4 + 5 * Math.sin(t / (24 * H) * 2 * Math.PI) + 3 * Math.sin(t / (9 * 24 * H));
              if (!hk) { out[id].push({ start: t, mean: out_t }); continue; }
              const a = hk[1] === "a";
              const flow = (a ? 33 : 48) - (a ? 0.6 : 1.1) * out_t + Math.sin(t / 1.7e6);
              const on = Math.sin(t / 5.4e6) > -0.6;
              const spread = on ? (a ? 4 : 11) + Math.sin(t / 3.1e6) : 0.1;
              out[id].push({ start: t, mean: hk[2] === "vorlauf" ? flow : flow - spread });
            }
            return;
          }
          for (let i = 0; i < 6; i++) out[id].push({ start: now - (5 - i) * 24 * H, change: (0.4 + i * 0.1) * (1 + (n % 3)) });
        });
        return ok(out);
      }
      default: return ok([]);
    }
  },
  connection: {
    subscribeEvents: () => Promise.resolve(() => {}),
    subscribeMessage: (cb, msg) => {
      if (msg.type === "notanotherdash/timers/subscribe") setTimeout(() => cb({ timers: timers, restarts: restarts }), 50);
      return Promise.resolve(() => {});
    }
  }
};

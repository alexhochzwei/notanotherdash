import { test } from "node:test";
import assert from "node:assert/strict";
import { listDevices, deviceState, planWindow, behaviorLabels, buildModel } from "../custom_components/notanotherdash/frontend/lib/model.js";

const states = {
  "switch.tv": { state: "on", attributes: { friendly_name: "TV" } },
  "switch.tv_led": { state: "on", attributes: {} },
  "sensor.tv_power": { state: "9.5", attributes: { device_class: "power", unit_of_measurement: "W" } },
  "sensor.tv_energy": { state: "1", attributes: { device_class: "energy", state_class: "total_increasing", unit_of_measurement: "kWh" } },
  "sensor.tv_energy_today": { state: "0.1", attributes: { device_class: "energy", state_class: "total_increasing", unit_of_measurement: "kWh" } },
  "switch.heater": { state: "off", attributes: {} },
  "switch.valve": { state: "off", attributes: {} },
  "sensor.valve_flow": { state: "0", attributes: { device_class: "volume_flow_rate" } }
};
const reg = {
  areas: [{ area_id: "wz", name: "Wohnzimmer", labels: [] }],
  floors: [],
  devices: [
    { id: "d1", name: "TV", area_id: "wz", labels: [] },
    { id: "d2", name: "Heizlüfter", area_id: "wz", labels: ["dashboard_timer"] },
    { id: "d3", name: "Ventil", area_id: "wz", labels: ["dashboard_aus"] }
  ],
  entities: [
    { entity_id: "switch.tv", device_id: "d1", labels: [] },
    { entity_id: "switch.tv_led", device_id: "d1", original_name: "LED", labels: [] },
    { entity_id: "sensor.tv_power", device_id: "d1", original_name: "Power", labels: [] },
    { entity_id: "sensor.tv_energy", device_id: "d1", original_name: "Energy", labels: [] },
    { entity_id: "sensor.tv_energy_today", device_id: "d1", original_name: "Energy", labels: [] },
    { entity_id: "switch.heater", device_id: "d2", labels: [] },
    { entity_id: "switch.valve", device_id: "d3", labels: [] },
    { entity_id: "sensor.valve_flow", device_id: "d3", original_name: "Flow", labels: [] }
  ],
  labels: [{ label_id: "dashboard_timer", name: "Dashboard Timer" }]
};

test("Hauptschalter je Gerät, Nebenschalter nicht", () => {
  const list = listDevices(reg, states, {}, reg.labels);
  assert.deepEqual(list.map((d) => d.id).sort(), ["switch.heater", "switch.tv", "switch.valve"]);
  const tv = list.filter((d) => d.id === "switch.tv")[0];
  assert.equal(tv.power, "sensor.tv_power");
  assert.equal(tv.energy, "sensor.tv_energy");
  assert.equal(tv.icon, "tv");
});

test("Verhalten und Ausblenden aus Labels", () => {
  const list = listDevices(reg, states, {}, reg.labels);
  const by = (id) => list.filter((d) => d.id === id)[0];
  assert.equal(by("switch.heater").behavior, "timer");
  assert.equal(by("switch.valve").hidden, true);
  assert.equal(by("switch.valve").valve, true);
  const model = buildModel(reg, {}, states);
  assert.deepEqual(model.rooms.wz.devices.sort(), ["switch.heater", "switch.tv"]);
});

test("Label-IDs nach Name", () => {
  assert.equal(behaviorLabels([{ label_id: "x1", name: "dashboard timer" }]).timer, "x1");
  assert.equal(behaviorLabels([]).protected, "dashboard_geschutzt");
});

test("Standby-Erkennung aus der Leistung", () => {
  const tv = listDevices(reg, states, {}, reg.labels).filter((d) => d.id === "switch.tv")[0];
  assert.equal(deviceState(tv, states, {}).state, "on");
  const sb = deviceState(tv, states, { standby: { off: 2, standby: 15 } });
  assert.equal(sb.state, "standby");
  assert.equal(sb.active, false);
  assert.equal(deviceState(tv, states, { standby: { off: 10, standby: 15 } }).state, "idle");
  const s2 = Object.assign({}, states, { "sensor.tv_power": { state: "101", attributes: { unit_of_measurement: "W" } } });
  assert.equal(deviceState(tv, s2, { standby: { off: 2, standby: 15 } }).text, "An · 101 W");
});

test("Timer-Restzeit", () => {
  const tv = listDevices(reg, states, {}, reg.labels).filter((d) => d.id === "switch.tv")[0];
  const ds = deviceState(tv, states, {}, { end: new Date(1000 + 18 * 60000).toISOString() }, 1000);
  assert.equal(ds.left, 18);
  assert.match(ds.text, /noch 18 min$/);
  assert.equal(ds.base, "An · 9,5 W");
});

test("Zeitplan über Mitternacht", () => {
  const w = planWindow({ on: "08:00", hours: 18 });
  assert.equal(w.onText, "08:00");
  assert.equal(w.offText, "02:00");
  assert.equal(planWindow({ on: "08:00", hours: 0 }), null);
});

import { mergeSettings, warnHours, restartOffered, healthIssues, motionFromHistory, setMotionHistory, roomSummary } from "../custom_components/notanotherdash/frontend/lib/model.js";

test("Einstellungen: nur geänderte Felder, null löscht, Geräte einzeln", () => {
  const data = { tint: "plum", devices: { a: { icon: "tv" }, b: { tile: false } } };
  assert.deepEqual(mergeSettings(data, { tint: "forest" }), { tint: "forest", devices: data.devices });
  assert.deepEqual(mergeSettings(data, { tint: null }), { devices: data.devices });
  assert.deepEqual(mergeSettings(data, { devices: { a: { icon: "plug" }, b: null } }).devices, { a: { icon: "plug" } });
  assert.equal(data.tint, "plum");
});

test("Dauerbetrieb und Neustart: Standardwerte nach Symbol", () => {
  assert.equal(warnHours({ icon: "heater" }, {}), 2);
  assert.equal(warnHours({ icon: "heater" }, { warn_hours: 0 }), 0);
  assert.equal(warnHours({ icon: "tv" }, undefined), 0);
  assert.equal(restartOffered({ icon: "router" }, {}), true);
  assert.equal(restartOffered({ icon: "router" }, { restart: false }), false);
  assert.equal(restartOffered({ icon: "tv" }, { restart: true }), true);
});

test("Hinweis, wenn ein Gerät länger als eingestellt ohne Timer läuft", () => {
  const now = Date.parse("2026-12-07T12:00:00Z");
  const st = Object.assign({}, states, { "switch.tv": { state: "on", attributes: {}, last_changed: "2026-12-07T08:30:00Z" } });
  const model = buildModel(reg, {}, st);
  const settings = { devices: { d1: { warn_hours: 2 } } };
  const h = healthIssues(reg, st, settings, model, { now: now });
  assert.equal(h.long.length, 1);
  assert.equal(h.long[0].id, "switch.tv");
  assert.equal(Math.round(h.long[0].hours * 10) / 10, 3.5);
  assert.equal(healthIssues(reg, st, settings, model, { now: now, timers: { "switch.tv": { end: "x" } } }).long.length, 0);
  assert.equal(healthIssues(reg, st, { devices: { d1: { warn_hours: 4 } } }, model, { now: now }).long.length, 0);
});

test("Letzte Bewegung aus dem Verlauf statt last_changed (HA-Neustart)", () => {
  const now = 1000000000;
  const hist = { "binary_sensor.m": [{ s: "off", lu: 100 }, { s: "on", lu: 200 }, { s: "off", lu: 260 }, { s: "unknown", lu: 900 }, { s: "off", lu: 901 }], "binary_sensor.n": [{ s: "off", lu: 100 }] };
  const map = motionFromHistory(hist, now);
  assert.deepEqual(map, { "binary_sensor.m": 260000 });
  assert.equal(motionFromHistory({ x: [{ s: "on", lu: 5 }] }, now).x, now);
  const room = { name: "Flur", lights: [], covers: [], climates: [], windows: [], presence: ["binary_sensor.m"], cameras: [], co2: [], scenes: [], devices: [] };
  const st = { "binary_sensor.m": { entity_id: "binary_sensor.m", state: "off", attributes: {}, last_changed: new Date(now - 60000).toISOString() } };
  setMotionHistory({ "binary_sensor.m": now - 3 * 3600000 });
  assert.match(roomSummary(room, st, now).presence, /3 Std/);
  setMotionHistory({});
  assert.equal(roomSummary(room, st, now).presence, null);
  setMotionHistory(null);
});

import { tileMode } from "../custom_components/notanotherdash/frontend/lib/model.js";

test("Schutz ist unabhängig vom Verhalten", () => {
  const reg2 = JSON.parse(JSON.stringify(reg));
  reg2.labels.push({ label_id: "dashboard_geschutzt", name: "Dashboard geschützt" });
  reg2.devices[0].labels = ["dashboard_geschutzt"];
  reg2.devices[1].labels = ["dashboard_timer", "dashboard_geschutzt"];
  const list = listDevices(reg2, states, {}, reg2.labels);
  const by = (id) => list.filter((d) => d.id === id)[0];
  assert.equal(by("switch.tv").behavior, "normal");
  assert.equal(by("switch.tv").protected, true);
  assert.equal(by("switch.heater").behavior, "timer");
  assert.equal(by("switch.heater").protected, true);
  assert.equal(by("switch.valve").protected, false);
});

test("Anzeige auf der Raumkachel: aus, wenn an, immer", () => {
  assert.equal(tileMode(undefined), "on");
  assert.equal(tileMode({ tile: false }), "off");
  assert.equal(tileMode({ tile: "off" }), "off");
  assert.equal(tileMode({ tile: "always" }), "always");
  assert.equal(tileMode({ tile: true }), "on");
});

import { meterParents, meterDescendants, withParent } from "../custom_components/notanotherdash/frontend/lib/model.js";

test("Hängt an: aus dem Energie-Dashboard von HA, Kreise und Selbstbezug verworfen", () => {
  const devs = ["schrank", "pve", "nas", "tv"].map((k) => ({ key: k, name: k.toUpperCase(), energy: "sensor." + k + "_energy" }));
  const dc = (pairs) => ({ device_consumption: pairs.map((p) => ({ stat_consumption: "sensor." + p[0] + "_energy", included_in_stat: p[1] && "sensor." + p[1] + "_energy" })) });
  const prefs = dc([["pve", "schrank"], ["nas", "pve"], ["tv", "tv"], ["pve2", "schrank"], ["schrank"]]);
  assert.deepEqual(meterParents(devs, prefs), { pve: "schrank", nas: "pve" });
  assert.deepEqual(meterDescendants("schrank", meterParents(devs, prefs)).sort(), ["nas", "pve"]);
  assert.deepEqual(meterParents(devs, dc([["pve", "nas"], ["nas", "pve"]])), {});
  assert.deepEqual(meterParents(devs, dc([["pve", "fremd"]])), {});
  assert.deepEqual(meterParents(devs, null), {});
});

test("Hängt an speichern: Einträge ergänzen, Zuordnung setzen und lösen, Rest unverändert", () => {
  const pve = { key: "pve", name: "PVE", energy: "sensor.pve_energy" };
  const schrank = { key: "schrank", name: "Schrank", energy: "sensor.schrank_energy" };
  const list = [{ stat_consumption: "sensor.tv_energy", name: "TV" }, { stat_consumption: "sensor.pve_energy", name: "PVE" }];
  const out = withParent(list, pve, schrank);
  assert.deepEqual(out, [
    { stat_consumption: "sensor.tv_energy", name: "TV" },
    { stat_consumption: "sensor.pve_energy", name: "PVE", included_in_stat: "sensor.schrank_energy" },
    { stat_consumption: "sensor.schrank_energy", name: "Schrank" }
  ]);
  assert.deepEqual(withParent(out, pve, null)[1], { stat_consumption: "sensor.pve_energy", name: "PVE" });
  assert.equal(list[1].included_in_stat, undefined);
});

import { electricityPrice } from "../custom_components/notanotherdash/frontend/lib/model.js";

test("Strompreis: eigener Wert vor HA, sonst Energie-Dashboard", () => {
  const prefs = { energy_sources: [{ type: "gas", number_energy_price: 1.37 }, { type: "grid", stat_energy_from: "sensor.zaehler", number_energy_price: 0.3695 }] };
  assert.deepEqual(electricityPrice({}, prefs, {}), { price: 0.3695, source: "ha" });
  assert.deepEqual(electricityPrice({ electricity_price: 0.3 }, prefs, {}), { price: 0.3, source: "own" });
  assert.deepEqual(electricityPrice({}, null, {}), { price: null, source: null });
  const dyn = { energy_sources: [{ type: "grid", stat_energy_from: "sensor.zaehler", number_energy_price: null, entity_energy_price: "sensor.tarif" }] };
  const st = { "sensor.tarif": { state: "312.5", attributes: { unit_of_measurement: "EUR/MWh" } } };
  assert.equal(electricityPrice({}, dyn, st).price, 0.3125);
  assert.equal(electricityPrice({}, dyn, { "sensor.tarif": { state: "28", attributes: { unit_of_measurement: "ct/kWh" } } }).price, 0.28);
});

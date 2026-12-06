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

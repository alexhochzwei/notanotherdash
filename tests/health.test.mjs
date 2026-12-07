import test from "node:test";
import assert from "node:assert/strict";
import { buildModel, openWindows, healthIssues } from "../custom_components/notanotherdash/frontend/lib/model.js";

const st = (id, state, attributes, last_changed) => ({ entity_id: id, state: state, attributes: attributes || {}, last_changed: last_changed || "2026-12-07T10:00:00Z" });
const ent = (id, extra) => Object.assign({ entity_id: id, labels: [] }, extra);

const reg = {
  areas: [{ area_id: "wohn", name: "Wohnzimmer" }, { area_id: "bad", name: "Bad" }],
  floors: [],
  labels: [],
  devices: [
    { id: "fenster", name: "Fenster links", area_id: "wohn", labels: [] },
    { id: "trv", name: "Thermostat", name_by_user: "Bad Thermostat", area_id: "bad", labels: [] },
    { id: "handy", name: "iPhone", area_id: null, labels: [] },
    { id: "weg", name: "Versteckt", area_id: "bad", labels: ["dashboard_aus"] }
  ],
  entities: [
    ent("binary_sensor.wohn_fenster", { device_id: "fenster" }),
    ent("binary_sensor.wohn_fenster2", { area_id: "wohn" }),
    ent("binary_sensor.bad_fenster", { area_id: "bad" }),
    ent("climate.wohn", { area_id: "wohn" }),
    ent("climate.bad", { device_id: "trv" }),
    ent("light.bad", { area_id: "bad" }),
    ent("sensor.fenster_batterie", { device_id: "fenster", entity_category: "diagnostic" }),
    ent("binary_sensor.fenster_batterie_schwach", { device_id: "fenster", entity_category: "diagnostic" }),
    ent("sensor.trv_batterie", { device_id: "trv", entity_category: "diagnostic" }),
    ent("sensor.handy_batterie", { device_id: "handy" }),
    ent("sensor.weg_batterie", { device_id: "weg" })
  ]
};

const states = {};
[
  st("binary_sensor.wohn_fenster", "on", { friendly_name: "Wohnzimmer Fenster links", device_class: "window" }, "2026-12-07T09:00:00Z"),
  st("binary_sensor.wohn_fenster2", "on", { friendly_name: "Wohnzimmer Fenster rechts", device_class: "window" }, "2026-12-07T08:00:00Z"),
  st("binary_sensor.bad_fenster", "off", { friendly_name: "Bad Fenster", device_class: "window" }),
  st("climate.wohn", "heat", { hvac_action: "heating" }),
  st("climate.bad", "heat", { hvac_action: "idle" }),
  st("light.bad", "unavailable", { friendly_name: "Bad Spiegel" }),
  st("sensor.fenster_batterie", "12", { device_class: "battery", unit_of_measurement: "%" }),
  st("binary_sensor.fenster_batterie_schwach", "on", { device_class: "battery" }),
  st("sensor.trv_batterie", "55", { device_class: "battery", unit_of_measurement: "%" }),
  st("sensor.handy_batterie", "5", { device_class: "battery", unit_of_measurement: "%" }),
  st("sensor.weg_batterie", "3", { device_class: "battery", unit_of_measurement: "%" })
].forEach((s) => (states[s.entity_id] = s));

const model = buildModel(reg, {}, states);

test("offene Fenster je Raum, am längsten offen zuerst, mit Heiz-Hinweis", () => {
  const list = openWindows(model, states);
  assert.equal(list.length, 1);
  assert.equal(list[0].room.id, "wohn");
  assert.equal(list[0].heating, true);
  assert.deepEqual(list[0].items.map((i) => i.name), ["Fenster rechts", "Fenster links"]);
});

test("keine offenen Fenster: leere Liste", () => {
  const closed = Object.assign({}, states, {
    "binary_sensor.wohn_fenster": st("binary_sensor.wohn_fenster", "off"),
    "binary_sensor.wohn_fenster2": st("binary_sensor.wohn_fenster2", "off")
  });
  assert.deepEqual(openWindows(model, closed), []);
});

test("schwache Batterien: nur Geräte in Räumen, je Gerät ein Eintrag mit Prozentwert", () => {
  const h = healthIssues(reg, states, {}, model);
  assert.equal(h.battery.length, 1);
  assert.equal(h.battery[0].name, "Fenster links");
  assert.equal(h.battery[0].pct, 12);
  assert.equal(h.battery[0].room.id, "wohn");
});

test("Batterie ohne Prozentwert zählt über den binary_sensor", () => {
  const s2 = Object.assign({}, states, { "sensor.fenster_batterie": st("sensor.fenster_batterie", "unavailable") });
  const h = healthIssues(reg, s2, {}, model);
  assert.equal(h.battery.length, 1);
  assert.equal(h.battery[0].pct, null);
});

test("nicht erreichbar: Entitäten der Räume mit Zustand unavailable", () => {
  const h = healthIssues(reg, states, {}, model);
  assert.deepEqual(h.offline.map((o) => o.name), ["Spiegel"]);
  assert.equal(h.offline[0].room.id, "bad");
});

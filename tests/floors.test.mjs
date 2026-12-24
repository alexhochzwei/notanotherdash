import { test } from "node:test";
import assert from "node:assert/strict";
import { floorsWith, commonPresets } from "../custom_components/notanotherdash/frontend/lib/panels.js";

test("Stockwerke ohne Thermostat fallen weg, Räume ohne auch", () => {
  const room = (id, c) => ({ id: id, climates: c });
  const model = { floors: [
    { id: "eg", name: "EG", rooms: [room("a", ["climate.a"]), room("b", [])] },
    { id: "ug", name: "Keller", rooms: [room("c", [])] },
    { id: "og", name: "OG", rooms: [room("d", ["climate.d"])] }
  ] };
  assert.deepEqual(floorsWith(model, "climates").map((f) => [f.name, f.rooms.map((r) => r.id)]), [["EG", ["a"]], ["OG", ["d"]]]);
  assert.deepEqual(floorsWith(null, "climates"), []);
});

test("Presets je Gruppe ohne Doppelte und ohne none", () => {
  const s = (p) => ({ state: "heat", attributes: { preset_modes: p } });
  const states = { x: s(["none", "eco"]), y: s(["eco", "comfort"]) };
  assert.deepEqual(commonPresets(["x", "y"], states).map((m) => m.value), ["eco", "comfort"]);
  assert.deepEqual(commonPresets(["x"], states).map((m) => m.value), ["eco"]);
});

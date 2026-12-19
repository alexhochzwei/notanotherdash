import { test } from "node:test";
import assert from "node:assert/strict";
import { schemaSvg, pipeColor, since } from "../custom_components/notanotherdash/frontend/lib/schema.js";

const two = [
  { name: "Heizkreis A", color: "#e0683a", flow: 38.4, ret: 34.1 },
  { name: "Heizkreis B", color: "#2f9e7e", flow: 35.1, ret: 35.1 }
];

test("Schema zeigt Live-Werte, Spreizung und Betrieb je Kreis", () => {
  const s = schemaSvg({ burner: true, burnerMs: 6 * 60000, outdoor: 3.8, circuits: two });
  assert.match(s, /^<svg class="schema"/);
  assert.match(s, /VL 38,4°/);
  assert.match(s, /RL 34,1°/);
  assert.match(s, /Δ 4,3 K/);
  assert.match(s, /Δ 0,0 K/);
  assert.match(s, /in Betrieb/);
  assert.match(s, /steht/);
  assert.match(s, /Brenner an/);
  assert.match(s, /seit 6 min/);
  assert.match(s, /Außen 3,8°/);
  // Fluss nur im Kreis mit Spreizung: je ein Pfad hin und zurück
  assert.equal((s.match(/class="sfl"/g) || []).length, 1);
  assert.equal((s.match(/class="sfr"/g) || []).length, 1);
  assert.match(s, /class="sflame"/);
});

test("Schema ohne Werte und ohne Kreise bleibt lesbar", () => {
  const s = schemaSvg({ burner: null, burnerMs: null, outdoor: null, circuits: [{ name: "Heizkreis A", color: "#e0683a", flow: null, ret: 30 }] });
  assert.match(s, /VL –/);
  assert.match(s, /keine Werte/);
  assert.match(s, /Brenner –/);
  assert.doesNotMatch(s, /Außen/);
  assert.doesNotMatch(s, /sflame|sfl"/);
  const e = schemaSvg({ burner: false, circuits: [] });
  assert.match(e, /Heizkreise unter Einstellungen/);
  assert.match(e, /Brenner aus/);
});

test("Rohrfarbe nach Temperatur und Laufzeittext", () => {
  assert.equal(pipeColor(null), "#6b6266");
  assert.equal(pipeColor(10), "#6ea8ff");
  assert.equal(pipeColor(40), "#f2a65a");
  assert.equal(pipeColor(80), "#ff4b33");
  assert.equal(since(5 * 60000), "seit 5 min");
  assert.equal(since(80 * 60000), "seit 1 h 20 min");
  assert.equal(since(120 * 60000), "seit 2 h");
  assert.equal(since(null), "");
});

test("Namen werden entschärft", () => {
  const s = schemaSvg({ burner: false, circuits: [{ name: "<b>A</b>", color: "#fff", flow: 30, ret: 28 }] });
  assert.doesNotMatch(s, /<b>A<\/b>/);
});

test("Kesselvorlauf und Speicherstrang", () => {
  const s = schemaSvg({ burner: true, boilerFlow: 49, circuits: two, dhw: { load: 45, tank: 38.3 } });
  assert.match(s, /VL 49,0°/);
  assert.match(s, /Ladung 45,0°/);
  assert.match(s, /38,3°/);
  assert.match(s, /lädt/);
  assert.equal((s.match(/class="sfl"/g) || []).length, 2);
  const k = schemaSvg({ burner: false, boilerFlow: 49, circuits: two, dhw: { load: 34 } });
  assert.match(k, /steht/);
  const n = schemaSvg({ burner: false, circuits: two });
  assert.doesNotMatch(n, /Speicher<|Ladung/);
});

test("Ladeleitung unter Speichertemperatur lädt nicht", () => {
  const s = schemaSvg({ burner: true, boilerFlow: 49, circuits: two, dhw: { load: 45, tank: 47 } });
  assert.match(s, /steht/);
  assert.doesNotMatch(s, /lädt/);
});

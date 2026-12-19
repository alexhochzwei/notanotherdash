import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const css = readFileSync(new URL("../custom_components/notanotherdash/frontend/lib/styles.js", import.meta.url), "utf8");

test("Erklärtexte sind standardmäßig aus und je Kachel aufklappbar", () => {
  assert.match(css, /\.expl\{display:none\}/);
  assert.match(css, /\.root\.xpl \.expl,\.card\.xopen \.expl\{display:block\}/);
  assert.match(css, /\.root\.xpl \.ibtn\{display:none\}/);
});

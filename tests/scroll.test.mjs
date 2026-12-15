import { test } from "node:test";
import assert from "node:assert/strict";
import { watchScroll, scrollBusy, deferWhileScrolling } from "../custom_components/notanotherdash/frontend/lib/util.js";

function fakeRoot() {
  const h = {};
  return { h, addEventListener: (t, f) => (h[t] = f) };
}

test("Neuaufbau wartet, bis der Bildlauf ruht; Tippen bremst nicht", async () => {
  const r = fakeRoot();
  watchScroll(r);
  const view = { n: 0, render(x) { this.n += x; } };
  deferWhileScrolling(view, "render");
  // Tippen ohne Bildlauf: sofort
  r.h.touchstart(); r.h.touchend();
  view.render(1);
  assert.equal(view.n, 1);
  // Wischen: aufgeschoben, nur der letzte Aufruf zählt
  r.h.touchstart(); r.h.scroll();
  assert.equal(scrollBusy(), true);
  view.render(10); view.render(100);
  assert.equal(view.n, 1);
  r.h.touchend();
  await new Promise((res) => setTimeout(res, 700));
  assert.equal(view.n, 101);
  assert.equal(scrollBusy(), false);
});

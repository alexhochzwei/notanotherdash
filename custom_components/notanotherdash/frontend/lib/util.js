// Kleine Helfer, die mehrere Module brauchen. Ohne DOM, damit sie sich in Node testen lassen.

const ESC = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

/** Text für HTML und Attribute entschärfen. */
export function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ESC[c]);
}

/** Zweistellig mit führender Null. */
export function pad(n) {
  return ("0" + n).slice(-2);
}

/** Lokale Mitternacht des Tages von ms, um offsetDays verschoben (sommerzeitfest). */
export function localMidnight(ms, offsetDays) {
  const d = new Date(ms);
  d.setHours(0, 0, 0, 0);
  if (offsetDays) d.setDate(d.getDate() + offsetDays);
  return d.getTime();
}

/** Beginn einer Statistik-Zeile in ms (HA liefert Zahl oder ISO-Text). */
export function statStart(row) {
  return typeof row.start === "number" ? row.start : Date.parse(row.start);
}

/** Einstellung nur für dieses Gerät (localStorage); ohne value lesen. */
export function local(key, value) {
  try {
    if (value === undefined) return window.localStorage.getItem("notanotherdash." + key);
    window.localStorage.setItem("notanotherdash." + key, value);
  } catch (e) {
    return null;
  }
  return value;
}

/** Bildlaufbereiche, deren Position ein Neuaufbau mit innerHTML behalten soll. */
const SCROLLERS = ".edbody,.vside,.sright,.rooms,.spbody,.home,.spage,.detail,.cons,.vlist";

/**
 * Ebene für Detailfenster an eine Ansicht hängen: querySelector(All) der Ansicht sucht danach auch dort,
 * damit die Ansichten ihre Knöpfe wie bisher über host.el finden.
 */
export function attachLayer(el, layer) {
  const qsa = el.querySelectorAll.bind(el);
  const qs = el.querySelector.bind(el);
  el.__layer = layer;
  el.querySelectorAll = (s) => Array.prototype.slice.call(qsa(s)).concat(Array.prototype.slice.call(layer.querySelectorAll(s)));
  el.querySelector = (s) => qs(s) || layer.querySelector(s);
}

/**
 * Inhalt neu setzen, ohne dass Bildlaufbereiche nach oben springen (Aktualisierung bei neuen Daten).
 * Merkt sich die Position von el, seinen Vorfahren und den Bildlaufbereichen darin (nach Klasse und Reihenfolge).
 */
export function setHtml(el, html) {
  const keep = [];
  for (let p = el; p && p.nodeType === 1; p = p.parentNode) if (p.scrollTop) keep.push([p, p.scrollTop]);
  const inner = {};
  if (el.querySelectorAll)
    Array.prototype.forEach.call(el.querySelectorAll(SCROLLERS), (n, i) => {
      if (n.scrollTop) inner[String(n.className).split(" ")[0] + "#" + i] = n.scrollTop;
    });
  el.innerHTML = html;
  // Detailfenster (.edetail) liegen außerhalb des Bildlaufbereichs der Ansicht: in iOS hält ein
  // scrollender Elternbereich sonst position:fixed fest (eckiger Kasten, ruckelndes Scrollen).
  if (el.__layer) {
    el.__layer.innerHTML = "";
    Array.prototype.forEach.call(Element.prototype.querySelectorAll.call(el, ".edetail"), (n) => el.__layer.appendChild(n));
  }
  if (Object.keys(inner).length)
    Array.prototype.forEach.call(el.querySelectorAll(SCROLLERS), (n, i) => {
      const v = inner[String(n.className).split(" ")[0] + "#" + i];
      if (v) n.scrollTop = v;
    });
  keep.forEach((k) => {
    if (k[0].scrollTop !== k[1]) k[0].scrollTop = k[1];
  });
  decorateExpl(el);
  if (el.__layer) decorateExpl(el.__layer);
}

// Erklärtexte: Kacheln mit .expl bekommen ein (i) am Titel, das nur ihren Text aufklappt.
// Welche Kacheln offen sind, bleibt über Neuaufbauten erhalten (Schlüssel: Kacheltitel).
const openExpl = new Set();

function explKey(card) {
  const t = card.querySelector(".ctitle") || card.querySelector(".ptitle");
  return t ? t.textContent.trim() : "";
}

export function decorateExpl(root) {
  if (!root || !root.querySelectorAll) return;
  Array.prototype.forEach.call(Element.prototype.querySelectorAll.call(root, ".expl"), (n) => {
    const card = n.closest(".card") || n.parentNode;
    if (!card || card.querySelector(".ibtn")) return;
    const key = explKey(card);
    const at = card.querySelector(".ctitle") || card.querySelector(".ptitle");
    const b = document.createElement("button");
    b.className = "ibtn";
    b.setAttribute("aria-label", "Erklärung");
    b.textContent = "i";
    if (key && openExpl.has(key)) card.classList.add("xopen");
    b.onclick = (e) => {
      e.stopPropagation();
      const on = card.classList.toggle("xopen");
      if (key) on ? openExpl.add(key) : openExpl.delete(key);
    };
    if (at) at.appendChild(b);
    else card.insertBefore(b, card.firstChild);
  });
}

// Während gescrollt wird, keine Neuaufbauten: ein innerHTML-Tausch mitten im Wischen bremst iOS aus
// (Ruckeln, der Bildlauf bleibt stehen). Aufgeschobene Aufrufe laufen, sobald der Bildlauf ruht.
const SCROLL_IDLE_MS = 300;
let touching = false;
let moved = false;
let lastScroll = 0;
let flushTimer = null;
const pending = new Map();
let deferId = 0;

/** Bildlauf im Shadow-Root beobachten (scroll steigt nicht auf, daher capture). */
export function watchScroll(root) {
  const opt = { capture: true, passive: true };
  root.addEventListener("scroll", () => { lastScroll = Date.now(); moved = true; }, true);
  root.addEventListener("touchstart", () => { touching = true; moved = false; }, opt);
  const end = () => {
    touching = false;
    if (moved) lastScroll = Date.now();
  };
  root.addEventListener("touchend", end, opt);
  root.addEventListener("touchcancel", end, opt);
}

/** Läuft gerade ein Bildlauf (Finger wischt oder Schwung läuft aus)? Ein Tippen zählt nicht. */
export function scrollBusy(now) {
  return (touching && moved) || (now || Date.now()) - lastScroll < SCROLL_IDLE_MS;
}

function flush() {
  flushTimer = null;
  if (scrollBusy()) {
    flushTimer = setTimeout(flush, 150);
    return;
  }
  const fns = Array.from(pending.values());
  pending.clear();
  fns.forEach((f) => f());
}

/** obj[method] während des Bildlaufs aufschieben; nur der letzte Aufruf je Methode läuft danach. */
export function deferWhileScrolling(obj, method) {
  const orig = obj[method].bind(obj);
  const key = ++deferId + ":" + method;
  obj[method] = function () {
    const args = arguments;
    if (!scrollBusy()) return orig.apply(null, args);
    pending.set(key, () => orig.apply(null, args));
    if (!flushTimer) flushTimer = setTimeout(flush, 150);
  };
}

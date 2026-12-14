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
  if (Object.keys(inner).length)
    Array.prototype.forEach.call(el.querySelectorAll(SCROLLERS), (n, i) => {
      const v = inner[String(n.className).split(" ")[0] + "#" + i];
      if (v) n.scrollTop = v;
    });
  keep.forEach((k) => {
    if (k[0].scrollTop !== k[1]) k[0].scrollTop = k[1];
  });
}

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

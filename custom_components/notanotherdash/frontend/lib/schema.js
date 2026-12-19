// Anlagenschema für den Tab „Brenner“: Kessel mit Brenner, Heizkreise mit Vor- und Rücklauf als Rohre,
// Live-Werte und Spreizung. Reines SVG als Text, ohne DOM (testbar in Node).

import { esc } from "./util.js";
import { fmtNum } from "./model.js";
import { LOAD_K } from "./energycalc.js";

/** Ab dieser Spreizung (K) gilt ein Kreis als durchströmt; wie ACTIVE_K in circuitcalc.js. */
const FLOW_K = 0.5;

function ok(v) {
  return v != null && isFinite(v);
}

function mix(a, b, f) {
  const p = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const x = p(a);
  const y = p(b);
  return "#" + x.map((v, i) => ("0" + Math.round(v + (y[i] - v) * f).toString(16)).slice(-2)).join("");
}

/** Rohrfarbe nach Temperatur: kühl blau (≤ 20 °C), lauwarm orange (40 °C), heiß rot (≥ 60 °C); ohne Wert grau. */
export function pipeColor(t) {
  if (!ok(t)) return "#6b6266";
  if (t <= 20) return "#6ea8ff";
  if (t <= 40) return mix("#6ea8ff", "#f2a65a", (t - 20) / 20);
  if (t <= 60) return mix("#f2a65a", "#ff4b33", (t - 40) / 20);
  return "#ff4b33";
}

/** Laufzeit „seit …“ kurz: „seit 6 min“, „seit 1 h 20 min“. */
export function since(ms) {
  if (!ok(ms) || ms < 0) return "";
  const m = Math.floor(ms / 60000);
  if (m < 60) return "seit " + m + " min";
  return "seit " + Math.floor(m / 60) + " h" + (m % 60 ? " " + (m % 60) + " min" : "");
}

function deg(v) {
  return ok(v) ? fmtNum(v, 1) + "°" : "–";
}

function badge(x, y, text, color) {
  const w = 20 + text.length * 9.4;
  return (
    '<g transform="translate(' + x.toFixed(1) + " " + y + ')">' +
    '<rect x="' + (-w / 2).toFixed(1) + '" y="-12" width="' + w.toFixed(1) + '" height="24" rx="12" fill="#231c20" stroke="' + color + '" stroke-width="1.5"/>' +
    '<text class="sv" x="0" y="5" text-anchor="middle">' + esc(text) + "</text></g>"
  );
}

/** Heizkörper als Symbol: Rippen in der Farbe des Vorlaufs. */
function radiator(x, y, h, color) {
  let s = '<rect x="' + x + '" y="' + y + '" width="64" height="' + h + '" rx="6" fill="#2a2226" stroke="rgba(245,238,233,.25)"/>';
  for (let i = 0; i < 6; i++) s += '<rect x="' + (x + 6 + i * 9.6) + '" y="' + (y + 6) + '" width="5" height="' + (h - 12) + '" rx="2.5" fill="' + color + '" fill-opacity=".8"/>';
  return s;
}

/** Speicher als Symbol: stehender Behälter, gefüllt in der Farbe der Speichertemperatur. */
function tank(x, y, h, color) {
  return (
    '<rect x="' + x + '" y="' + y + '" width="64" height="' + h + '" rx="18" fill="#2a2226" stroke="rgba(245,238,233,.25)"/>' +
    '<rect x="' + (x + 7) + '" y="' + (y + 7) + '" width="50" height="' + (h - 14) + '" rx="12" fill="' + color + '" fill-opacity=".55"/>'
  );
}

/** Ab diesem Abstand (K) zum Kesselvorlauf gilt die Ladeleitung als durchströmt. */
const LOAD_GAP_K = 8;

/** Flamme (Brenner): leuchtend, wenn an. */
function flame(cx, cy, on) {
  const c = on ? "#ff8f5c" : "#5b5155";
  const glow = on ? '<circle cx="' + cx + '" cy="' + (cy + 4) + '" r="26" fill="#ff8f5c" fill-opacity=".18"/>' : "";
  return (
    glow +
    '<path d="M' + cx + " " + (cy - 22) + " C" + (cx + 14) + " " + (cy - 6) + " " + (cx + 16) + " " + (cy + 4) + " " + (cx + 12) + " " + (cy + 14) +
    " C" + (cx + 8) + " " + (cy + 22) + " " + (cx - 8) + " " + (cy + 22) + " " + (cx - 12) + " " + (cy + 14) +
    " C" + (cx - 16) + " " + (cy + 4) + " " + (cx - 8) + " " + (cy - 4) + " " + (cx - 4) + " " + (cy - 10) +
    " C" + (cx - 2) + " " + (cy - 2) + " " + (cx + 2) + " " + (cy - 2) + " " + cx + " " + (cy - 22) + 'Z" fill="' + c + '"' + (on ? ' class="sflame"' : "") + "/>" +
    (on ? '<path d="M' + cx + " " + (cy + 2) + " C" + (cx + 6) + " " + (cy + 8) + " " + (cx + 6) + " " + (cy + 16) + " " + cx + " " + (cy + 17) + " C" + (cx - 6) + " " + (cy + 16) + " " + (cx - 6) + " " + (cy + 8) + " " + cx + " " + (cy + 2) + 'Z" fill="#ffd27a"/>' : "")
  );
}

/**
 * Anlagenschema als HTML (SVG).
 * p: { burner: true|false|null, burnerMs (ms seit Start/Ende oder null), outdoor (°C oder null),
 *      boilerFlow (Kesselvorlauf °C oder null),
 *      circuits: [{ name, color, flow, ret }] (Live-Werte in °C oder null),
 *      dhw: { load, tank } oder null (Speicherladeleitung und Speichertemperatur in °C) }
 */
export function schemaSvg(p) {
  const list = (p.circuits || []).slice(0, 2);
  const W = 640;
  const rowH = 96;
  const top = 34;
  const dhw = p.dhw || null;
  const dhwH = dhw ? 64 : 0;
  const H = top + Math.max(1, list.length) * rowH + dhwH + 14;
  const kx = 24;
  const kw = 112;
  const ky = top + 4;
  const kh = H - ky - 14;
  const px0 = kx + kw;
  const px1 = 468;
  const on = p.burner === true;

  let s = "";
  // Kessel
  s += '<rect x="' + kx + '" y="' + ky + '" width="' + kw + '" height="' + kh + '" rx="14" fill="#2a2226" stroke="' + (on ? "rgba(255,143,92,.7)" : "rgba(245,238,233,.25)") + '" stroke-width="1.5"/>';
  s += '<text class="sl" x="' + (kx + kw / 2) + '" y="' + (ky + 22) + '" text-anchor="middle">Kessel</text>';
  s += flame(kx + kw / 2, ky + kh / 2 + 2, on);
  if (p.boilerFlow !== undefined)
    s += '<text class="sv" x="' + (kx + kw / 2) + '" y="' + (ky + 44) + '" text-anchor="middle" fill="' + pipeColor(p.boilerFlow) + '">VL ' + esc(deg(p.boilerFlow)) + "</text>";
  s +=
    '<text class="ss" x="' + (kx + kw / 2) + '" y="' + (ky + kh - 26) + '" text-anchor="middle"' + (on ? ' fill="#ff8f5c"' : "") + ">" +
    (p.burner == null ? "Brenner –" : on ? "Brenner an" : "Brenner aus") + "</text>";
  const sn = since(p.burnerMs);
  if (p.burner != null && sn) s += '<text class="ss" x="' + (kx + kw / 2) + '" y="' + (ky + kh - 10) + '" text-anchor="middle">' + sn + "</text>";

  // Außentemperatur oben rechts
  if (ok(p.outdoor)) s += '<text class="ss" x="' + W + '" y="16" text-anchor="end">Außen ' + esc(deg(p.outdoor)) + "</text>";

  if (!list.length)
    s += '<text class="ss" x="' + (px0 + 24) + '" y="' + (top + rowH / 2) + '">Heizkreise unter Einstellungen → Gas &amp; Brenner eintragen</text>';

  list.forEach((c, i) => {
    const y0 = top + i * rowH;
    const yf = y0 + 30;
    const yr = y0 + 70;
    const spread = ok(c.flow) && ok(c.ret) ? c.flow - c.ret : null;
    const moving = spread != null && spread >= FLOW_K;
    const cf = pipeColor(c.flow);
    const cr = pipeColor(c.ret);
    const mid = (px0 + px1) / 2;
    s += '<text class="sl" x="' + (px0 + 18) + '" y="' + (y0 + 8) + '" fill="' + c.color + '">' + esc(c.name) + "</text>";
    // Rohre: Vorlauf hin, Rücklauf zurück; der Fluss läuft nur bei messbarer Spreizung.
    s += '<path d="M' + px0 + " " + yf + "H" + px1 + '" stroke="' + cf + '" stroke-width="9" stroke-linecap="round"/>';
    s += '<path d="M' + px0 + " " + yr + "H" + px1 + '" stroke="' + cr + '" stroke-width="9" stroke-linecap="round"/>';
    if (moving) {
      s += '<path class="sfl" d="M' + px0 + " " + yf + "H" + px1 + '" stroke="rgba(255,255,255,.45)" stroke-width="3" stroke-dasharray="3 17" stroke-linecap="round"/>';
      s += '<path class="sfr" d="M' + px1 + " " + yr + "H" + px0 + '" stroke="rgba(255,255,255,.35)" stroke-width="3" stroke-dasharray="3 17" stroke-linecap="round"/>';
    }
    // Pfeile für die Richtung
    s += '<path d="M' + (px0 + 40) + " " + (yf - 5) + "l7 5 -7 5" + '" fill="none" stroke="#1b1619" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';
    s += '<path d="M' + (px0 + 47) + " " + (yr - 5) + "l-7 5 7 5" + '" fill="none" stroke="#1b1619" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';
    s += badge(mid, yf, "VL " + deg(c.flow), cf);
    s += badge(mid, yr, "RL " + deg(c.ret), cr);
    // Heizkörper verbindet Vor- und Rücklauf
    s += '<path d="M' + px1 + " " + yf + "V" + yr + '" stroke="rgba(245,238,233,.18)" stroke-width="9"/>';
    s += radiator(px1 + 8, yf - 14, yr - yf + 28, cf);
    s +=
      '<text class="sv" x="' + W + '" y="' + (y0 + 48) + '" text-anchor="end"' + (c.color ? ' fill="' + c.color + '"' : "") + ">" +
      (spread != null ? "Δ " + fmtNum(spread, 1) + " K" : "Δ –") + "</text>";
    s += '<text class="ss" x="' + W + '" y="' + (y0 + 66) + '" text-anchor="end">' + (spread == null ? "keine Werte" : moving ? "in Betrieb" : "steht") + "</text>";
  });

  if (dhw) {
    const y0 = top + Math.max(1, list.length) * rowH;
    const yl = y0 + 30;
    const cl = pipeColor(dhw.load);
    // Unter der Speichertemperatur kann die Leitung nicht laden (sie würde den Speicher entladen).
    const loading =
      ok(dhw.load) && ok(p.boilerFlow) && p.boilerFlow - dhw.load <= LOAD_GAP_K && dhw.load > 30 && (!ok(dhw.tank) || dhw.load >= dhw.tank + LOAD_K);
    s += '<text class="sl" x="' + (px0 + 18) + '" y="' + (y0 + 8) + '" fill="#c9a6ff">Speicher</text>';
    s += '<path d="M' + px0 + " " + yl + "H" + px1 + '" stroke="' + cl + '" stroke-width="9" stroke-linecap="round"/>';
    if (loading) s += '<path class="sfl" d="M' + px0 + " " + yl + "H" + px1 + '" stroke="rgba(255,255,255,.45)" stroke-width="3" stroke-dasharray="3 17" stroke-linecap="round"/>';
    s += '<path d="M' + (px0 + 40) + " " + (yl - 5) + "l7 5 -7 5" + '" fill="none" stroke="#1b1619" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/>';
    s += badge((px0 + px1) / 2, yl, "Ladung " + deg(dhw.load), cl);
    s += tank(px1 + 8, y0 + 4, 52, pipeColor(dhw.tank));
    s +=
      '<text class="sv" x="' + W + '" y="' + (y0 + 24) + '" text-anchor="end" fill="#c9a6ff">' +
      (ok(dhw.tank) ? esc(deg(dhw.tank)) : dhw.tank === undefined ? "" : "–") + "</text>";
    s += '<text class="ss" x="' + W + '" y="' + (y0 + 42) + '" text-anchor="end">' + (!ok(dhw.load) ? "keine Werte" : loading ? "lädt" : "steht") + "</text>";
  }

  return (
    '<svg class="schema" width="100%" viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Anlagenschema: Kessel, Heizkreise und Speicher mit Vor- und Rücklauf">' +
    s +
    "</svg>"
  );
}

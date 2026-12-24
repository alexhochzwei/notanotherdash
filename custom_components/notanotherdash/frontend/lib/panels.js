// Panels Klima, Licht und Kameras (untere Leiste).
// Sie zeigen alle Geräte eines Typs nach Räumen; ein Tipp auf den Raumnamen öffnet die Raumansicht.

import { esc, pad, setHtml } from "./util.js";
import { icon } from "./icons.js";
import { fmtNum, lightInfo, climateModes, climateRange, snap, shortName, roomSummary, presenceOf, returnTime, fmtWhen, domainOf } from "./model.js";

const DRAG_START_PX = 8;

/** Stockwerke mit ihren Räumen, die etwas vom Typ key haben: [{id, name, rooms}]. */
export function floorsWith(model, key) {
  return ((model && model.floors) || [])
    .map((f) => ({ id: f.id, name: f.name, rooms: f.rooms.filter((r) => r[key].length) }))
    .filter((f) => f.rooms.length);
}

function roomsWith(model, key) {
  return floorsWith(model, key).reduce((a, f) => a.concat(f.rooms), []);
}

/** Presets, die mindestens einer der Thermostate kennt (Reihenfolge des ersten Vorkommens). */
export function commonPresets(ids, states) {
  const out = [];
  ids.forEach((id) =>
    climateModes(states[id])
      .filter((m) => m.kind === "preset" && m.value !== "none")
      .forEach((m) => out.some((x) => x.value === m.value) || out.push(m))
  );
  return out;
}

const WHEEL_PX = 28; // Soll-Rad in der Klima-Übersicht: Pixel je Kelvin

/** Striche des Soll-Rads, mittig um t (viewBox -90…90 × 10), alle 0,5 K, ganze Grad länger. */
function wheelTicks(t) {
  let minor = "";
  let major = "";
  for (let k = Math.ceil((t - 4) * 2) / 2; k <= t + 4; k += 0.5) {
    const x = ((k - t) * WHEEL_PX).toFixed(1);
    if (Math.abs(x) > 90) continue;
    if (k % 1 === 0) major += "M" + x + " 1 L" + x + " 10 ";
    else minor += "M" + x + " 5 L" + x + " 10 ";
  }
  return (
    '<path d="' + (minor || "M0 0") + '" stroke="#f5eee9" stroke-opacity=".3" stroke-width="1.2" vector-effect="non-scaling-stroke"/>' +
    '<path d="' + (major || "M0 0") + '" stroke="#f5eee9" stroke-opacity=".6" stroke-width="1.6" vector-effect="non-scaling-stroke"/>' +
    '<path d="M0 0 L0 10" stroke="#ff9a6b" stroke-width="2" vector-effect="non-scaling-stroke"/>'
  );
}

class BaseView {
  constructor(host) {
    // host: { el, hass(), model(), settings(), toast(), openRoom(id) }
    this.host = host;
  }
  get hass() {
    return this.host.hass();
  }
  show() {
    this.render();
  }
  hide() {}
  call(domain, service, data) {
    return this.hass.callService(domain, service, data).catch(() => this.host.toast("Befehl fehlgeschlagen"));
  }
  bindRoomLinks() {
    Array.prototype.forEach.call(this.host.el.querySelectorAll("[data-openroom]"), (b) => (b.onclick = () => this.host.openRoom(b.getAttribute("data-openroom"))));
  }
}

// ---------- Klima ----------

export class ClimateView extends BaseView {
  constructor(host) {
    super(host);
    this.pending = {}; // entity_id -> {t, until}
  }

  watched() {
    const st = this.host.settings();
    const extra = [st.presence_entity, st.return_entity, st.guest_entity].filter(Boolean);
    return roomsWith(this.host.model(), "climates").reduce((a, r) => a.concat(r.climates, r.windows, r.tempSensor ? [r.tempSensor] : []), extra);
  }

  hide() {
    this.away = false;
    this.drag = null;
  }

  // ---------- Abwesenheit ----------
  // Das Dashboard schaltet nur die eingestellten Entitäten (Anwesenheit, Rückkehrtermin).
  // Was daraus folgt (Absenken, Vorheizen), regeln die Automationen in Home Assistant.

  guestChip() {
    const st = this.host.settings();
    const g = st.guest_entity ? this.hass.states[st.guest_entity] : null;
    if (!g) return "";
    const on = g.state === "on";
    return '<button class="scene awaychip' + (on ? " guests" : "") + '" data-guests="1">' + icon("person") + (on ? "Gäste da" : "Keine Gäste") + "</button>";
  }

  awayChip() {
    const st = this.host.settings();
    if (!st.presence_entity) return "";
    const states = this.hass.states;
    const home = presenceOf(states[st.presence_entity]);
    const back = returnTime(st.return_entity ? states[st.return_entity] : null);
    const txt =
      home === null ? "Anwesenheit unbekannt" : home ? "Zuhause" : "Abwesend" + (back && back.getTime() > Date.now() ? " · zurück " + fmtWhen(back) : "");
    return '<button class="scene awaychip' + (home === false ? " away" : "") + '" data-away="1">' + icon(home === false ? "away" : "home") + esc(txt) + "</button>";
  }

  awaySheet() {
    const st = this.host.settings();
    const states = this.hass.states;
    const pso = states[st.presence_entity];
    const home = presenceOf(pso);
    const canToggle = ["input_boolean", "switch"].indexOf(domainOf(st.presence_entity)) >= 0;
    const rso = st.return_entity ? states[st.return_entity] : null;
    const back = returnTime(rso);
    const val = back ? back.getFullYear() + "-" + pad(back.getMonth() + 1) + "-" + pad(back.getDate()) + "T" + pad(back.getHours()) + ":" + pad(back.getMinutes()) : "";
    const body =
      '<div class="group">' +
      '<div class="row"><div><div class="t">Zuhause</div><div class="d">' + esc((pso && pso.attributes.friendly_name) || st.presence_entity) + "</div></div>" +
      (canToggle
        ? '<button class="sw' + (home ? " on" : "") + '" role="switch" aria-checked="' + !!home + '" aria-label="Zuhause" data-awaytoggle="1"></button>'
        : '<span class="cap" style="margin-left:auto">' + (home === null ? "unbekannt" : home ? "ja" : "nein") + "</span>") +
      "</div>" +
      (rso
        ? '<div class="row"><div><div class="t">Rückkehr</div><div class="d">Damit rechtzeitig vorgeheizt werden kann</div></div>' +
          '<input type="datetime-local" class="dinput" data-return="1" value="' + esc(val) + '"></div>' +
          '<div class="row"><div class="d">Schnellwahl</div><div class="vopts" style="margin-left:auto">' +
          [["Heute 18:00", 0, 18], ["Morgen 18:00", 1, 18], ["Morgen 22:00", 1, 22], ["+2 Tage 18:00", 2, 18]]
            .map((q) => '<button class="opt" style="flex:none;white-space:nowrap" data-quick="' + q[1] + "," + q[2] + '">' + q[0] + "</button>")
            .join("") +
          "</div></div>"
        : "") +
      "</div>" +
      '<div class="note">Das Dashboard schaltet nur diese Entitäten. Absenken und Vorheizen erledigen deine Automationen in Home Assistant.</div>';
    return (
      '<div class="edetail"><div class="sheet edsheet awaysheet">' +
      '<div class="chead"><div class="ptitle">Abwesenheit</div><button class="round" data-closeaway="1" aria-label="Schließen">' + icon("close") + "</button></div>" +
      '<div class="edbody">' + body + "</div></div></div>"
    );
  }

  setReturn(d) {
    const st = this.host.settings();
    const v = d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + " " + pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":00";
    this.call("input_datetime", "set_datetime", { entity_id: st.return_entity, datetime: v });
    this.host.toast("Rückkehr: " + fmtWhen(d));
  }

  bindAway() {
    const el = this.host.el;
    const st = this.host.settings();
    const q = (s) => Array.prototype.slice.call(el.querySelectorAll(s));
    q("[data-away]").forEach((b) => (b.onclick = () => { this.away = true; this.render(); }));
    q("[data-guests]").forEach((b) => (b.onclick = () => {
      const on = b.classList.contains("guests");
      this.call(domainOf(st.guest_entity), on ? "turn_off" : "turn_on", { entity_id: st.guest_entity });
      this.host.toast(on ? "Keine Gäste" : "Gäste da");
    }));
    if (!this.away) return;
    const close = () => { this.away = false; this.drag = null; this.render(); };
    q("[data-closeaway]").forEach((b) => (b.onclick = close));
    const ov = el.querySelector(".edetail");
    if (ov) ov.addEventListener("click", (e) => { if (e.target === ov) close(); });
    q("[data-awaytoggle]").forEach((b) => (b.onclick = () => {
      const on = b.classList.contains("on");
      this.call(domainOf(st.presence_entity), on ? "turn_off" : "turn_on", { entity_id: st.presence_entity });
      this.host.toast(on ? "Abwesend" : "Zuhause");
    }));
    q("[data-return]").forEach((i) => {
      // Während der Eingabe nicht neu zeichnen, sonst schließt sich die Datumsauswahl.
      i.addEventListener("focus", () => { this.drag = { input: true }; });
      i.addEventListener("blur", () => { this.drag = null; if (this.dirty) { this.dirty = false; this.render(); } });
      i.addEventListener("change", () => {
        const d = new Date(i.value);
        if (i.value && isFinite(d.getTime())) this.setReturn(d);
      });
    });
    q("[data-quick]").forEach((b) => (b.onclick = () => {
      const p = b.getAttribute("data-quick").split(",");
      const n = new Date();
      this.setReturn(new Date(n.getFullYear(), n.getMonth(), n.getDate() + parseInt(p[0], 10), parseInt(p[1], 10), 0));
    }));
  }

  render() {
    // Während am Soll-Rad gezogen wird, nicht neu zeichnen (sonst reißt die Geste ab).
    if (this.drag) {
      this.dirty = true;
      return;
    }
    const rooms = roomsWith(this.host.model(), "climates");
    const el = this.host.el;
    if (!rooms.length) {
      el.innerHTML = '<div class="ehint">Keine Thermostate in deinen Bereichen gefunden.</div>';
      return;
    }
    const states = this.hass.states;
    const all = rooms.reduce((a, r) => a.concat(r.climates), []);
    const heating = all.filter((id) => states[id] && states[id].attributes.hvac_action === "heating").length;
    const climatesOf = (list) => list.reduce((a, r) => a.concat(r.climates), []);
    const heats = (r) => r.climates.some((id) => states[id] && states[id].attributes.hvac_action === "heating");
    // Preset-Knöpfe für alle Räume (floor null) oder ein Stockwerk (Index in floors).
    const presetBtns = (ids, floor) =>
      commonPresets(ids, states)
        .map((m) => '<button class="scene" data-allpreset="' + esc(m.value) + '"' + (floor == null ? "" : ' data-floor="' + floor + '"') + ">" + esc(m.label) + "</button>")
        .join("");
    const presets = presetBtns(all, null);
    // Nach Stockwerken nur gliedern, wenn es mehr als eines mit Thermostat gibt.
    const floors = floorsWith(this.host.model(), "climates");
    const now = Date.now();

    const cards = (list) => list
      .map((r) => {
        const s = roomSummary(r, states, now);
        const main = states[r.climates[0]];
        if (!main) return "";
        const range = climateRange(main);
        const p = this.pending[r.id];
        if (p && (now > p.until || range.target === p.t)) delete this.pending[r.id];
        const target = this.pending[r.id] ? this.pending[r.id].t : range.target;
        const hot = heats(r);
        const off = main.state === "off";
        const preset = climateModes(main).filter((m) => m.on)[0];
        return (
          '<div class="card ccard' + (hot ? " hot" : "") + '">' +
          '<button class="cname" data-openroom="' + esc(r.id) + '">' + esc(r.name) + icon("chev") + "</button>" +
          '<div class="cnow">' + (s.temp != null ? fmtNum(s.temp, 1) + "°" : "–") + "</div>" +
          '<div class="cstate">' +
          (off ? "Aus" : hot ? '<span class="hot">heizt</span>' : "hält") +
          (preset ? " · " + esc(preset.label) : "") +
          (s.windowsOpen ? ' · <span class="isopen">Fenster offen</span>' : "") +
          (s.hum != null ? " · " + Math.round(s.hum) + " %" : "") +
          "</div>" +
          '<div class="cset"><button class="round" data-cstep="-1" data-room="' + esc(r.id) + '" aria-label="' + esc(r.name) + ' kälter">' + icon("chevl") + "</button>" +
          '<div class="ctarget" data-cwheel="' + esc(r.id) + '" aria-label="' + esc(r.name) + ': Solltemperatur ziehen, nach rechts kälter"><span>Soll</span><b>' + (target != null ? fmtNum(target, 1) + "°" : "–") + "</b>" +
          (target != null ? '<svg class="cticks" viewBox="-90 0 180 10" preserveAspectRatio="none" aria-hidden="true">' + wheelTicks(target) + "</svg>" : "") +
          "</div>" +
          '<button class="round" data-cstep="1" data-room="' + esc(r.id) + '" aria-label="' + esc(r.name) + ' wärmer">' + icon("chev") + "</button></div>" +
          "</div>"
        );
      })
      .join("");

    setHtml(el, '<div class="phead wide"><div><div class="ptitle">Klima</div><div class="cap">' + heating + " von " + rooms.length + " Räumen heizen</div></div>" +
      this.awayChip() +
      this.guestChip() +
      (presets ? '<div class="pacts"><span class="cap">Alle:</span>' + presets + "</div>" : "") +
      "</div>" +
      (floors.length > 1
        ? floors
            .map((f, i) => {
              const btns = presetBtns(climatesOf(f.rooms), i);
              return (
                '<section class="cfloor"><div class="cfhead"><span class="lbl">' + esc(f.name) + '</span><span class="cap">' + f.rooms.filter(heats).length + " von " + f.rooms.length + (f.rooms.length === 1 ? " Raum heizt" : " Räumen heizen") + "</span>" +
                (btns ? '<div class="pacts">' + btns + "</div>" : "") + '</div><div class="cgrid">' + cards(f.rooms) + "</div></section>"
              );
            })
            .join("")
        : '<div class="cgrid">' + cards(rooms) + "</div>") +
      (this.away && this.host.settings().presence_entity ? this.awaySheet() : ""));

    const q = (s) => Array.prototype.slice.call(el.querySelectorAll(s));
    this.bindRoomLinks();
    this.bindAway();
    q("[data-cstep]").forEach((b) => (b.onclick = () => {
      const r = rooms.filter((x) => x.id === b.getAttribute("data-room"))[0];
      const main = states[r.climates[0]];
      const range = climateRange(main);
      const base = this.pending[r.id] ? this.pending[r.id].t : range.target != null ? range.target : 20;
      const t = snap(base + parseInt(b.getAttribute("data-cstep"), 10) * range.step, range.step, range.min, range.max);
      this.pending[r.id] = { t: t, until: Date.now() + 8000 };
      this.render();
      clearTimeout(this.sendTimer && this.sendTimer[r.id]);
      this.sendTimer = this.sendTimer || {};
      // Mehrere Tipps hintereinander zusammenfassen und einmal senden.
      this.sendTimer[r.id] = setTimeout(() => {
        this.call("climate", "set_temperature", { entity_id: r.climates, temperature: t });
        this.host.toast(r.name + ": " + fmtNum(t, 1) + "°");
      }, 700);
    }));
    q("[data-cwheel]").forEach((w) => this.bindWheel(w, rooms.filter((x) => x.id === w.getAttribute("data-cwheel"))[0]));
    q("[data-allpreset]").forEach((b) => (b.onclick = () => {
      const f = floors[b.getAttribute("data-floor")]; // ohne data-floor: alle Räume
      const ids = (f ? climatesOf(f.rooms) : all).filter((id) => states[id] && (states[id].attributes.preset_modes || []).indexOf(b.getAttribute("data-allpreset")) >= 0);
      this.call("climate", "set_preset_mode", { entity_id: ids, preset_mode: b.getAttribute("data-allpreset") });
      this.host.toast((f ? f.name : "Alle Räume") + ": " + b.textContent);
    }));
  }

  /** Soll-Rad: waagrecht ziehen (nach rechts kälter), WHEEL_PX px je Kelvin; beim Loslassen einmal senden. */
  bindWheel(w, r) {
    if (!r) return;
    const b = w.querySelector("b");
    const svg = w.querySelector(".cticks");
    w.addEventListener("pointerdown", (e) => {
      const range = climateRange(this.hass.states[r.climates[0]]);
      if (range.target == null && !this.pending[r.id]) return;
      try {
        w.setPointerCapture(e.pointerId);
      } catch (err) {}
      const t0 = this.pending[r.id] ? this.pending[r.id].t : range.target;
      this.drag = { x0: e.clientX, t0: t0, t: t0, range: range, moved: false };
    });
    w.addEventListener("pointermove", (e) => {
      const g = this.drag;
      if (!g) return;
      if (!g.moved && Math.abs(e.clientX - g.x0) < 4) return;
      g.moved = true;
      const raw = Math.max(g.range.min, Math.min(g.range.max, g.t0 - (e.clientX - g.x0) / WHEEL_PX));
      g.t = snap(raw, g.range.step, g.range.min, g.range.max);
      b.textContent = fmtNum(g.t, 1) + "°";
      if (svg) svg.innerHTML = wheelTicks(raw);
    });
    const end = () => {
      const g = this.drag;
      if (!g) return;
      this.drag = null;
      if (g.moved && g.t !== g.t0) {
        this.pending[r.id] = { t: g.t, until: Date.now() + 8000 };
        this.call("climate", "set_temperature", { entity_id: r.climates, temperature: g.t });
        this.host.toast(r.name + ": " + fmtNum(g.t, 1) + "°");
      }
      this.dirty = false;
      this.render();
    };
    w.addEventListener("pointerup", end);
    w.addEventListener("pointercancel", end);
  }
}

// ---------- Licht ----------

export class LightView extends BaseView {
  constructor(host) {
    super(host);
    this.gesture = null;
    this.pendingRender = false;
  }

  watched() {
    return roomsWith(this.host.model(), "lights").reduce((a, r) => a.concat(r.lights), []);
  }

  render() {
    if (this.gesture) {
      this.pendingRender = true;
      return;
    }
    this.pendingRender = false;
    const rooms = roomsWith(this.host.model(), "lights");
    const el = this.host.el;
    if (!rooms.length) {
      el.innerHTML = '<div class="ehint">Keine Lichter in deinen Bereichen gefunden.</div>';
      return;
    }
    const states = this.hass.states;
    const all = rooms.reduce((a, r) => a.concat(r.lights), []);
    const on = all.filter((id) => states[id] && states[id].state === "on");
    setHtml(el, '<div class="phead"><div><div class="ptitle">Licht</div><div class="cap">' + on.length + " von " + all.length + " an</div></div>" +
      '<div class="pacts">' + (on.length ? '<button class="scene" data-alloff="1">Alle aus</button>' : "") + "</div></div>" +
      rooms
        .map(
          (r) =>
            '<section class="lroom"><button class="cname" data-openroom="' + esc(r.id) + '">' + esc(r.name) + icon("chev") + "</button>" +
            '<div class="lights">' +
            r.lights
              .map((id) => {
                const st = states[id];
                const li = lightInfo(st);
                const name = shortName(st ? st.attributes.friendly_name : id, r.name);
                const txt = li.unavailable ? "Nicht erreichbar" : li.on ? (li.dimmable ? li.bri + " %" : "An") : "Aus";
                return (
                  '<button class="lt' + (li.on ? " on" : "") + (li.dimmable ? " dim" : "") + (li.unavailable ? " na" : "") + '" data-light="' + esc(id) + '" aria-label="' + esc(name) + '">' +
                  '<span class="fill" style="width:' + (li.on ? (li.dimmable ? li.bri : 100) : 0) + '%"></span>' +
                  '<span class="bulb">' + icon("bulb") + "</span>" +
                  '<span class="ltx"><span class="nm">' + esc(name) + '</span><span class="st">' + txt + "</span></span></button>"
                );
              })
              .join("") +
            "</div></section>"
        )
        .join(""));
    this.bindRoomLinks();
    const ao = el.querySelector("[data-alloff]");
    if (ao)
      ao.onclick = () => {
        this.call("light", "turn_off", { entity_id: on });
        this.host.toast("Alle Lichter aus");
      };
    Array.prototype.forEach.call(el.querySelectorAll("[data-light]"), (b) => this.bindLight(b));
  }

  bindLight(btn) {
    const id = btn.getAttribute("data-light");
    btn.addEventListener("pointerdown", (e) => {
      try {
        btn.setPointerCapture(e.pointerId);
      } catch (err) {}
      this.gesture = { x0: e.clientX, rect: btn.getBoundingClientRect(), moved: false, value: null };
    });
    btn.addEventListener("pointermove", (e) => {
      const g = this.gesture;
      if (!g || !btn.classList.contains("dim")) return;
      if (!g.moved && Math.abs(e.clientX - g.x0) < DRAG_START_PX) return;
      g.moved = true;
      g.value = Math.max(1, Math.min(100, Math.round(((e.clientX - g.rect.left) / g.rect.width) * 100)));
      btn.classList.add("on");
      btn.querySelector(".fill").style.width = g.value + "%";
      btn.querySelector(".st").textContent = g.value + " %";
    });
    const end = (cancel) => {
      const g = this.gesture;
      if (!g) return;
      this.gesture = null;
      if (!cancel) {
        if (g.moved && g.value != null) {
          this.call("light", "turn_on", { entity_id: id, brightness_pct: g.value });
          this.host.toast(btn.getAttribute("aria-label") + " → " + g.value + " %");
        } else this.call("light", "toggle", { entity_id: id });
      }
      if (this.pendingRender || g.moved) this.render();
    };
    btn.addEventListener("pointerup", () => end(false));
    btn.addEventListener("pointercancel", () => end(true));
  }
}

// ---------- Szenen ----------

export class ScenesView extends BaseView {
  watched() {
    const m = this.host.model();
    if (!m) return [];
    return roomsWith(m, "scenes").reduce((a, r) => a.concat(r.scenes), []).concat(m.looseScenes || []);
  }

  render() {
    const m = this.host.model();
    const states = this.hass.states;
    const groups = roomsWith(m, "scenes").map((r) => ({ id: r.id, name: r.name, scenes: r.scenes }));
    const loose = ((m && m.looseScenes) || []).filter((id) => states[id]);
    if (loose.length) groups.push({ id: null, name: "Ohne Raum", scenes: loose });
    const el = this.host.el;
    if (!groups.length) {
      el.innerHTML = '<div class="ehint">Keine Szenen gefunden.</div>';
      return;
    }
    const count = groups.reduce((n, g) => n + g.scenes.length, 0);
    setHtml(el, '<div class="phead"><div><div class="ptitle">Szenen</div><div class="cap">' + count + " Szenen</div></div></div>" +
      groups
        .map(
          (g) =>
            '<section class="lroom">' +
            (g.id ? '<button class="cname" data-openroom="' + esc(g.id) + '">' + esc(g.name) + icon("chev") + "</button>" : '<div class="cname">' + esc(g.name) + "</div>") +
            '<div class="scgrid">' +
            g.scenes
              .map((id) => {
                const st = states[id];
                const name = shortName(st ? st.attributes.friendly_name || id : id, g.id ? g.name : "");
                return '<button class="sc" data-scene="' + esc(id) + '"><span class="scic">' + icon("play") + '</span><span class="nm">' + esc(name) + "</span></button>";
              })
              .join("") +
            "</div></section>"
        )
        .join(""));
    this.bindRoomLinks();
    Array.prototype.forEach.call(el.querySelectorAll("[data-scene]"), (b) => {
      b.onclick = () => {
        this.call("scene", "turn_on", { entity_id: b.getAttribute("data-scene") });
        b.classList.add("fired");
        setTimeout(() => b.classList.remove("fired"), 900);
        this.host.toast(b.querySelector(".nm").textContent + " aktiviert");
      };
    });
  }
}

// ---------- Kameras ----------

const CAMERA_REFRESH_MS = 10000;

export class CameraView extends BaseView {
  constructor(host) {
    super(host);
    this.live = null;
  }

  watched() {
    return [];
  }

  cameras() {
    const m = this.host.model();
    const out = [];
    if (m)
      m.floors.forEach((f) =>
        f.rooms.forEach((r) => r.cameras.forEach((id) => out.push({ id: id, room: r })))
      );
    return out;
  }

  show() {
    this.render();
    clearInterval(this.timer);
    // Standbilder regelmäßig neu laden, nicht bei jeder Zustandsänderung.
    this.timer = setInterval(() => this.refreshStills(), CAMERA_REFRESH_MS);
  }

  hide() {
    clearInterval(this.timer);
    this.timer = null;
    this.live = null;
  }

  url(id, stream) {
    const st = this.hass.states[id];
    const token = st && st.attributes.access_token;
    if (!token) return "";
    return "/api/" + (stream ? "camera_proxy_stream/" : "camera_proxy/") + id + "?token=" + token + (stream ? "" : "&t=" + Date.now());
  }

  refreshStills() {
    Array.prototype.forEach.call(this.host.el.querySelectorAll("img[data-cam]"), (img) => {
      const u = this.url(img.getAttribute("data-cam"), false);
      if (u) img.src = u;
    });
  }

  render() {
    const el = this.host.el;
    const cams = this.cameras();
    if (!cams.length) {
      el.innerHTML = '<div class="ehint">Keine Kameras in deinen Bereichen gefunden. Sobald eine Kamera einem Bereich zugeordnet ist, erscheint sie hier.</div>';
      return;
    }
    const states = this.hass.states;
    setHtml(el, '<div class="phead"><div><div class="ptitle">Kameras</div><div class="cap">Antippen für Live-Bild</div></div></div>' +
      '<div class="camgrid">' +
      cams
        .map((c) => {
          const st = states[c.id];
          const name = shortName(st ? st.attributes.friendly_name : c.id, c.room.name);
          return (
            '<button class="card cam" data-live="' + esc(c.id) + '"><img data-cam="' + esc(c.id) + '" alt="' + esc(name) + '" src="' + esc(this.url(c.id, false)) + '">' +
            '<span class="camname">' + esc(c.room.name) + (name && name !== c.room.name ? " · " + esc(name) : "") + "</span></button>"
          );
        })
        .join("") +
      "</div>" +
      (this.live
        ? '<div class="camlive"><img alt="Live" src="' + esc(this.url(this.live, true)) + '"><button class="round" data-closelive="1" aria-label="Schließen">' + icon("close") + "</button></div>"
        : ""));
    Array.prototype.forEach.call(el.querySelectorAll("[data-live]"), (b) => (b.onclick = () => {
      this.live = b.getAttribute("data-live");
      this.render();
    }));
    const cl = el.querySelector("[data-closelive]");
    if (cl)
      cl.onclick = () => {
        this.live = null;
        this.render();
      };
  }
}

// Einstellungen: Aufbau wie die iPad-Einstellungen (Seitenleiste mit Suche, gruppierte Listen, Unterseiten).
// Die Methoden werden in das Panel eingehängt (installSettings) und arbeiten auf dessen Zustand.
// Jede Änderung wird sofort gespeichert, und zwar nur das geänderte Feld.

import { TINTS, TINT_NAMES } from "./styles.js";
import { esc, local } from "./util.js";
import { icon } from "./icons.js";
import { sideSections, domainOf, hasDepartures, listDevices, deviceState, behaviorLabels, mergeSettings, electricityPrice, fmtNum, warnHours, restartOffered, tileMode, meterParents, meterDescendants, withParent, BEHAVIORS, DEVICE_ICONS, PROTECT_LABEL, TILE_MODES } from "./model.js";

const HOME_CHOICES = [["0", "Aus"], ["1", "1 min"], ["2", "2 min"], ["5", "5 min"]];
const IDLE_CHOICES = [["0", "Aus"], ["2", "2 min"], ["5", "5 min"], ["10", "10 min"]];

class Settings {
  // ---------- Einstellungen ----------

  _openSettings() {
    this._loadEnergyPrefs().then(() => this._renderSettings());
    this._devDetail = null;
    this._pick = null;
    this._sQuery = "";
    this._sPane = false;
    this._q(".settings").classList.add("open");
    this._renderSettings();
  }

  _closeSettings() {
    this._q(".settings").classList.remove("open");
  }

  /**
   * Einstellungen ändern: sofort lokal, dann nur die geänderten Felder an HA (null löscht ein Feld;
   * unter "devices" je Gerät). So überschreiben sich zwei Tablets nicht gegenseitig.
   */
  async _savePatch(patch) {
    this._settings = mergeSettings(this._settings, patch);
    this._savesPending = (this._savesPending || 0) + 1;
    try {
      await this._hass.callWS({ type: "notanotherdash/settings/patch", patch: patch });
    } catch (e) {
      this._toast("Speichern fehlgeschlagen");
      try {
        const res = await this._hass.callWS({ type: "notanotherdash/settings/get" });
        this._settings = (res && res.settings) || this._settings;
      } catch (e2) {}
    }
    this._savesPending--;
  }

  /** Eine Einstellung setzen, speichern und die Ansichten nachziehen. */
  _setS(key, value, rerender) {
    const patch = {};
    patch[key] = value;
    this._savePatch(patch);
    this._settingsChanged();
    if (rerender !== false) this._renderSettings();
  }

  /** Nach einer Änderung: Farbton sofort, Übersicht und Abos kurz gebündelt. */
  _settingsChanged() {
    this._applyLook();
    clearTimeout(this._settingsTimer);
    this._settingsTimer = setTimeout(() => {
      this._rebuild();
      this._subscribeForecast();
      this._loadWaste();
    }, 250);
  }

  // ---------- Einstellungen (Aufbau wie die iPad-Einstellungen) ----------

  _pages() {
    return [
      [
        { key: "look", title: "Darstellung", icon: "paint", color: "#8e5cf7" },
        { key: "side", title: "Kopfzeile & Infoleiste", icon: "layout", color: "#f08a24" }
      ],
      [
        { key: "rooms", title: "Räume", icon: "home", color: "#2f7cf6" },
        { key: "devices", title: "Geräte", icon: "plug", color: "#34b75a" },
        { key: "presence", title: "Anwesenheit", icon: "person", color: "#20a8b8" }
      ],
      [
        { key: "energy", title: "Energie", icon: "bolt", color: "#2fb36b" },
        { key: "burner", title: "Gas & Brenner", icon: "flame", color: "#f07a2a" },
        { key: "vacuum", title: "Sauger", icon: "vacuum", color: "#5b5fe0" }
      ]
    ];
  }

  _tileIcon(name, color, size) {
    return '<span class="stile' + (size ? " " + size : "") + '" style="background:' + color + '">' + icon(name) + "</span>";
  }

  /** Abschnitt: Überschrift, gruppierte Zeilen, Fußnote. */
  _sec(header, rows, footer) {
    return (
      '<div class="sec">' +
      (header ? '<div class="shdr">' + esc(header) + "</div>" : "") +
      '<div class="group">' + rows + "</div>" +
      (footer ? '<div class="sfoot">' + footer + "</div>" : "") +
      "</div>"
    );
  }

  _swRow(title, desc, on, attrs) {
    return (
      '<div class="row"><div><div class="t">' + esc(title) + "</div>" + (desc ? '<div class="d">' + esc(desc) + "</div>" : "") + "</div>" +
      '<button class="sw' + (on ? " on" : "") + '" role="switch" aria-checked="' + !!on + '" aria-label="' + esc(title) + '" ' + attrs + "></button></div>"
    );
  }

  _pageHtml(key) {
    const d = this._settings;
    const reg = this._reg || {};
    if (key === "look") {
      const lite = local("lite") || "auto";
      return (
        this._sec(
          "Dieses Gerät",
          '<div class="row"><div><div class="t">Lite-Modus</div><div class="d">Ohne Unschärfe und Schatten, für ältere iPads</div></div><div class="seg" data-local="lite">' +
            [["auto", "Auto"], ["on", "An"], ["off", "Aus"]].map((o) => '<button data-val="' + o[0] + '" class="' + (lite === o[0] ? "on" : "") + '">' + o[1] + "</button>").join("") +
            "</div></div>" +
            '<div class="row"><div><div class="t">Zurück zur Übersicht</div><div class="d">Ohne Berührung, ohne Abdunkeln</div></div><div class="seg" data-local="home">' +
            HOME_CHOICES.map((o) => '<button data-val="' + o[0] + '" class="' + ((local("home") || "0") === o[0] ? "on" : "") + '">' + o[1] + "</button>").join("") +
            "</div></div>" +
            '<div class="row"><div><div class="t">Ruhemodus</div><div class="d">Ohne Berührung: Übersicht und abgedunkelte Uhr</div></div><div class="seg" data-local="idle">' +
            IDLE_CHOICES.map((o) => '<button data-val="' + o[0] + '" class="' + ((local("idle") || "0") === o[0] ? "on" : "") + '">' + o[1] + "</button>").join("") +
            "</div></div>",
          "Gilt nur für dieses Tablet bzw. diesen Browser."
        ) +
        this._sec(
          "Alle Geräte",
          '<div class="row"><div><div class="t">Hintergrund-Farbton</div><div class="d">' + TINT_NAMES[TINTS[d.tint] ? d.tint : "plum"] + '</div></div><div style="margin-left:auto;display:flex;gap:10px">' +
            Object.keys(TINTS).map((k) => '<button class="tint' + ((d.tint || "plum") === k ? " on" : "") + '" data-tint="' + k + '" aria-label="' + TINT_NAMES[k] + '" style="background:' + TINTS[k] + '"></button>').join("") +
            "</div></div>" +
            this._swRow("Temperaturverlauf in der Heizungskarte", "", d.show_graph !== false, 'data-flag="show_graph"') +
            this._swRow("Erklärungen anzeigen", "Rechenwege und Hinweise in den Kacheln; sonst einzeln über (i)", d.show_explanations === true, 'data-flagon="show_explanations"')
        )
      );
    }
    if (key === "side") {
      return (
        this._sec(
          "Kopfzeile",
          this._entRow("weather_entity", "Wetter", "Ohne Auswahl die erste Wetter-Entität", (id) => domainOf(id) === "weather") +
            this._entRow("outdoor_temp_entity", "Außentemperatur", "Ersetzt die Temperatur des Wetterdienstes", (id, s) => domainOf(id) === "sensor" && (s.attributes.device_class === "temperature" || s.attributes.unit_of_measurement === "°C"))
        ) +
        this._sec(
          "Infoleiste",
          sideSections(d)
            .map(
              (s, i, all) =>
                '<div class="row"><div class="t">' + s.title + '</div><span class="stepper smove">' +
                '<button data-sidemove="' + s.key + '|-1" aria-label="' + s.title + ' nach oben"' + (i ? "" : " disabled") + ">" + icon("chev") + "</button><i></i>" +
                '<button data-sidemove="' + s.key + '|1" aria-label="' + s.title + ' nach unten"' + (i < all.length - 1 ? "" : " disabled") + ">" + icon("chev") + "</button></span>" +
                '<button class="sw' + (s.on ? " on" : "") + '" role="switch" aria-checked="' + s.on + '" aria-label="' + s.title + '" data-side="' + s.key + '"></button></div>'
            )
            .join(""),
          "Gilt für alle Geräte. Ein Bereich erscheint, sobald seine Quelle gewählt ist; die Zähler für „Energie“ stehen auf der Seite „Energie“. Sind alle aus, nutzen die Räume die ganze Breite."
        ) +
        this._sec("Müll", this._entRow("waste_calendar", "Müllkalender", "Termine der nächsten zwei Wochen", (id) => domainOf(id) === "calendar")) +
        this._sec(
          "Abfahrten",
          this._depRow() +
            '<div class="row"><div><div class="t">Anzahl Abfahrten</div></div><div class="seg" data-seg="departures_count">' +
            [2, 3, 4].map((n) => '<button data-val="' + n + '" class="' + ((d.departures_count || 3) === n ? "on" : "") + '">' + n + "</button>").join("") +
            "</div></div>"
        )
      );
    }
    if (key === "rooms") {
      const hidden = d.hidden_rooms || [];
      return this._sec(
        "In der Übersicht zeigen",
        (reg.areas || [])
          .slice()
          .sort((a, b) => a.name.localeCompare(b.name, "de"))
          .map((a) => this._swRow(a.name, "", hidden.indexOf(a.area_id) < 0, 'data-room="' + esc(a.area_id) + '"'))
          .join(""),
        "Räume kommen aus den Bereichen in Home Assistant. Einzelne Geräte blendest du unter „Geräte“ aus oder in HA mit dem Label „Dashboard aus“."
      );
    }
    if (key === "presence") {
      const PRES = ["input_boolean", "binary_sensor", "switch", "person", "device_tracker", "zone", "group"];
      return this._sec(
        "",
        this._entRow("presence_entity", "Anwesenheit", "Zuhause = an / home / Personen in der Zone > 0", (id) => PRES.indexOf(domainOf(id)) >= 0) +
          this._entRow("guest_entity", "Gäste", "Schalter (input_boolean) für „Gäste da“ im Klima-Panel", (id) => ["input_boolean", "switch"].indexOf(domainOf(id)) >= 0) +
          this._entRow("return_entity", "Rückkehrtermin", "input_datetime mit Datum und Uhrzeit", (id, s) => domainOf(id) === "input_datetime" && s.attributes.has_date && s.attributes.has_time),
        "Das Dashboard zeigt und schaltet nur diese Entitäten. Was bei Abwesenheit passiert, regeln deine Automationen in Home Assistant. Auch der Zeitplan des Saugers richtet sich nach der Anwesenheit."
      );
    }
    if (key === "energy") {
      const isTotal = (s) => s.attributes.state_class === "total_increasing" || s.attributes.state_class === "total";
      return (
        this._sec(
          "Zähler",
          this._entRow("gas_entity", "Gaszähler", "Zählerstand (kWh oder m³) mit Langzeitstatistik", (id, s) => domainOf(id) === "sensor" && isTotal(s) && (s.attributes.device_class === "gas" || s.attributes.device_class === "energy")) +
            this._entRow("electricity_entity", "Stromzähler", "Zählerstand in kWh", (id, s) => domainOf(id) === "sensor" && isTotal(s) && s.attributes.device_class === "energy") +
            this._entRow("power_entity", "Aktuelle Leistung", "Strom jetzt in W", (id, s) => domainOf(id) === "sensor" && s.attributes.device_class === "power") +
            (() => {
              const p = electricityPrice({ electricity_entity: this._settings.electricity_entity }, this._energyPrefs, this._hass.states);
              const ha = p.price ? fmtNum(p.price, 4).replace(/0+$/, "").replace(/,$/, "") + " €/kWh" : null;
              return this._numRow(
                "electricity_price",
                "Eigener Strompreis",
                ha ? "Leer = aus dem Energie-Dashboard von HA: " + ha : "Im Energie-Dashboard von HA ist kein Strompreis hinterlegt",
                ha || "€/kWh",
                0.0001
              );
            })()
        ) +
        this._sec(
          "Gasmodell",
          '<div class="row"><div><div class="t">Heizgrenze</div><div class="d">Auto: aus dem Verlauf gelernt</div></div><div class="seg" data-seg="hdd_base">' +
            [0, 12, 15, 18].map((n) => '<button data-val="' + n + '" class="' + ((d.hdd_base || 0) === n ? "on" : "") + '">' + (n ? n + "°" : "Auto") + "</button>").join("") +
            "</div></div>" +
            '<div class="row"><div><div class="t">Modell lernt ab</div><div class="d">Leer = ganze Historie</div></div><input type="date" class="dinput" data-date="model_since" value="' + esc(d.model_since || "") + '"></div>' +
            '<div class="row"><div><div class="t">Gas-Grundpreis pro Monat</div></div><input type="number" step="0.01" min="0" class="dinput" data-num="gas_base_price_month" value="' + esc(d.gas_base_price_month != null ? d.gas_base_price_month : "") + '" placeholder="€"></div>' +
            this._entRow("energy_temp_entity", "Außentemperatur (Historie)", "Ergänzt ältere Tage für das Modell", (id, s) => domainOf(id) === "sensor" && (s.attributes.device_class === "temperature" || s.attributes.unit_of_measurement === "°C")),
          "Heizgrenze und Lernzeitraum bestimmen die Gas-Prognose. Der Grundpreis zählt nur in der Monatskachel."
        ) +
        this._sec(
          "Verbraucher",
          '<button class="row link" data-page="devices"><div class="t">Geräte in der Verbraucherliste</div><span class="val">' +
            ((this._model && Object.keys(this._model.devices || {}).filter((k) => this._model.devices[k].power || this._model.devices[k].energy).length) || 0) + "</span>" + icon("chev") + "</button>",
          "Steckdosen mit Leistungsmessung erscheinen automatisch. Welche gezeigt werden, legst du je Gerät fest."
        )
      );
    }
    if (key === "burner") {
      const tempOnly = (id, s) => domainOf(id) === "sensor" && (s.attributes.device_class === "temperature" || s.attributes.unit_of_measurement === "°C");
      return (
        this._sec(
          "Brenner",
          this._entRow("burner_entity", "Brenner an", "binary_sensor, der an ist, solange der Brenner läuft", (id) => domainOf(id) === "binary_sensor") +
            this._entRow("burner_starts_entity", "Brennerstarts heute", "Zähler, der um Mitternacht auf 0 springt", (id, s) => domainOf(id) === "sensor" && !!s.attributes.state_class && s.attributes.device_class !== "temperature") +
            this._entRow("burner_runtime_entity", "Brennerlaufzeit heute", "Laufzeit seit Mitternacht (h, min oder s)", (id, s) => domainOf(id) === "sensor" && ["h", "min", "s"].indexOf(s.attributes.unit_of_measurement) >= 0),
          "Für den Tab „Brenner“ in der Gas-Analyse. Nötig ist nur „Brenner an“."
        ) +
        this._sec(
          "Typenschild",
          this._numRow("gas_kwh_per_unit", "Energie je Einheit Gas", "kWh je m³; bei Zählern in kWh leer lassen", "kWh") +
            this._numRow("burner_min_kw", "Kleinste Brennerleistung", "In kW", "kW") +
            this._numRow("burner_max_kw", "Größte Brennerleistung", "In kW", "kW")
        ) +
        this._sec(
          "Fühler",
          this._entRow("boiler_flow_entity", "Kesselvorlauf", "Wasser am Kesselausgang, fürs Anlagenschema", tempOnly) +
            this._entRow("boiler_return_entity", "Kesselrücklauf", "Für die Brennwertnutzung", tempOnly) +
            this._numRow("condensing_temp", "Taupunkt", "Leer = 55 °C", "°C") +
            this._entRow("dhw_flow_entity", "Speicherladeleitung", "Warmwasser-Läufe erkennen (+10 K)", tempOnly) +
            this._entRow("dhw_tank_entity", "Speichertemperatur", "Wärme in den Speicher messen: Gas teilt sich in Speicher und Heizkreise", tempOnly) +
            this._entRow("dhw_room_entity", "Raum am Speicher", "Raumtemperatur für den Wärmeverlust; leer = 18 °C", tempOnly) +
            this._numRow("dhw_volume_l", "Speichervolumen", "Leer = 200 l", "l", 1) +
            this._numRow("boiler_efficiency", "Kesselwirkungsgrad", "Wärme je Gasenergie; leer = 95 %", "%", 1)
        ) +
        this._sec(
          "Heizkreise",
          this._entRow("circuit_a_flow_entity", "Heizkreis A · Vorlauf", "", tempOnly) +
            this._entRow("circuit_a_return_entity", "Heizkreis A · Rücklauf", "", tempOnly) +
            this._entRow("circuit_b_flow_entity", "Heizkreis B · Vorlauf", "", tempOnly) +
            this._entRow("circuit_b_return_entity", "Heizkreis B · Rücklauf", "", tempOnly),
          "Für den Tab „Heizkreise“ in der Gas-Analyse: Spreizung, gemessene Heizkurve und Bezug zum Brenner. Je Kreis Vor- und Rücklauf wählen; die Fühler brauchen eine Langzeitstatistik (state_class: measurement)."
        )
      );
    }
    if (key === "vacuum") {
      const map = d.vacuum_rooms || {};
      const robot = this._robotRooms;
      return this._sec(
        "",
        this._entRow("vacuum_entity", "Saugroboter", "Roborock oder anderer Saugroboter", (id) => domainOf(id) === "vacuum") +
          '<div class="row"><div><div class="t">Räume zuordnen</div><div class="d">Lädt die Räume aus der Roborock-Karte</div></div>' +
          '<button class="sbtn" data-loadrooms="1">' + (robot ? "Neu laden" : "Räume laden") + "</button></div>" +
          (robot === false ? '<div class="row"><div class="d">Räume konnten nicht geladen werden. Ist die Roborock-Integration eingerichtet und der Sauger ausgewählt?</div></div>' : "") +
          (robot
            ? (reg.areas || [])
                .slice()
                .sort((a, b) => a.name.localeCompare(b.name, "de"))
                .map(
                  (a) =>
                    '<div class="row"><div class="t">' + esc(a.name) + '</div><select class="ent" data-room-map="' + esc(a.area_id) + '"><option value="">– nicht zugeordnet –</option>' +
                    robot.map((r) => '<option value="' + esc(r.id) + '"' + (String(map[a.area_id]) === String(r.id) ? " selected" : "") + ">" + esc(r.name) + " (" + esc(r.id) + ")</option>").join("") +
                    "</select></div>"
                )
                .join("")
            : Object.keys(map).length
            ? '<div class="row"><div class="d">' + Object.keys(map).length + " Bereiche zugeordnet</div></div>"
            : "")
      );
    }
    if (key === "devices") return this._devicesPage();
    if (key === "about") {
      const m = this._model || { rooms: {}, devices: {} };
      return this._sec(
        "",
        '<div class="row"><div class="t">Version</div><span class="val">' + esc((this._panelConfig && this._panelConfig.version) || "") + "</span></div>" +
          '<div class="row"><div class="t">Räume</div><span class="val">' + Object.keys(m.rooms).length + "</span></div>" +
          '<div class="row"><div class="t">Geräte</div><span class="val">' + Object.keys(m.devices || {}).length + "</span></div>",
        "Einstellungen und Daten kommen aus deiner Home-Assistant-Instanz und gelten für alle Tablets."
      );
    }
    return "";
  }

  _allDevices() {
    return listDevices(this._reg || {}, this._hass.states, this._settings, (this._reg || {}).labels);
  }

  _areaName(id) {
    const a = ((this._reg && this._reg.areas) || []).filter((x) => x.area_id === id)[0];
    return a ? a.name : "";
  }

  _devRow(dev) {
    const ds = deviceState(dev, this._hass.states, (this._settings.devices || {})[dev.key], this._timers[dev.id], Date.now());
    const beh = BEHAVIORS.filter((b) => b.key === dev.behavior)[0];
    const cfg = (this._settings.devices || {})[dev.key] || {};
    let val = dev.hidden ? "Dashboard aus" : beh ? beh.label : "";
    if (!dev.hidden && cfg.standby && cfg.standby.enabled !== false && dev.behavior === "normal") val = "Standby-Erkennung";
    if (!dev.hidden && dev.protected) val = (dev.behavior === "normal" ? "" : val + " · ") + "Gesichert";
    const color = dev.hidden ? "#4a4a50" : ds.on ? "#34b75a" : "#6b6b73";
    return (
      '<button class="row link dev" data-devopen="' + esc(dev.key) + '">' + this._tileIcon(dev.icon, color) +
      '<div><div class="t">' + esc(dev.name) + '</div><div class="d">' + esc(ds.text) + '</div></div><span class="val">' + esc(val) + "</span>" + icon("chev") + "</button>"
    );
  }

  _devicesPage() {
    const list = this._allDevices();
    if (!list.length) return '<div class="sfoot">Keine schaltbaren Geräte gefunden. Steckdosen und Ventile erscheinen hier, sobald sie in Home Assistant einem Gerät mit Hauptschalter angehören.</div>';
    const d = this._settings;
    const seen = d.devices_seen || [];
    const fresh = list.filter((x) => !x.hidden && x.behavior === "normal" && !(d.devices || {})[x.key] && seen.indexOf(x.key) < 0);
    let html =
      '<div class="seg wide" data-devgroup="1"><button class="' + (this._devGroup !== "behavior" ? "on" : "") + '" data-val="room">Nach Raum</button><button class="' +
      (this._devGroup === "behavior" ? "on" : "") + '" data-val="behavior">Nach Verhalten</button></div>';
    if (fresh.length) {
      const f = fresh[0];
      html +=
        '<div class="snew">' + this._tileIcon(f.icon, "#2f7cf6", "lg") +
        '<div><div class="t">' + (fresh.length > 1 ? fresh.length + " neue Geräte" : "Neues Gerät: " + esc(f.name)) + '</div><div class="d">' +
        esc([this._areaName(f.area) || "Ohne Raum", f.power ? "misst Leistung" : "", "noch kein Verhalten gewählt"].filter(Boolean).join(" · ")) +
        '</div></div><button class="sbtn blue" data-devopen="' + esc(f.key) + '">Einrichten</button><button class="sbtn" data-devseen="1">Später</button></div>';
    }
    const shown = list.filter((x) => !x.hidden);
    const hidden = list.filter((x) => x.hidden);
    const groups = {};
    const order = [];
    shown.forEach((x) => {
      const g = this._devGroup === "behavior" ? (BEHAVIORS.filter((b) => b.key === x.behavior)[0] || BEHAVIORS[0]).label : this._areaName(x.area) || "Ohne Raum";
      if (!groups[g]) {
        groups[g] = [];
        order.push(g);
      }
      groups[g].push(x);
    });
    if (this._devGroup === "behavior") order.sort((a, b) => BEHAVIORS.map((x) => x.label).indexOf(a) - BEHAVIORS.map((x) => x.label).indexOf(b));
    else order.sort((a, b) => a.localeCompare(b, "de"));
    order.forEach((g) => (html += this._sec(g, groups[g].map((x) => this._devRow(x)).join(""))));
    if (hidden.length) html += this._sec("Ausgeblendet", hidden.map((x) => this._devRow(x)).join(""));
    html += '<div class="sfoot">Nebenschalter (Kindersicherung, LED, Netzwerkanzeige) erscheinen nie. Verhalten und Ausblenden werden als Label am Gerät in Home Assistant gespeichert und gelten damit für jedes Dashboard.</div>';
    return html;
  }

  _deviceDetailHtml(key) {
    const dev = this._allDevices().filter((x) => x.key === key)[0];
    if (!dev) return '<div class="sfoot">Gerät nicht gefunden.</div>';
    const d = this._settings;
    const cfg = (d.devices || {})[key] || {};
    const ds = deviceState(dev, this._hass.states, cfg, this._timers[dev.id], Date.now());
    const areas = (this._reg.areas || []).slice().sort((a, b) => a.name.localeCompare(b.name, "de"));
    const sb = cfg.standby || {};
    const sbOn = !!cfg.standby && sb.enabled !== false;
    const step = (k, label, v) =>
      '<div class="row"><div class="t">' + label + '</div><span class="val">' + v + ' W</span><span class="stepper"><button data-sbstep="' + k + '|-1" aria-label="' + label + ' weniger">−</button><i></i><button data-sbstep="' + k + '|1" aria-label="' + label + ' mehr">+</button></span></div>';
    return (
      '<div class="dhero">' + this._tileIcon(dev.icon, dev.hidden ? "#4a4a50" : "#2f7cf6", "xl") +
      '<div class="t">' + esc(dev.name) + '</div><div class="d">' + esc([this._areaName(dev.area) || "Ohne Raum", dev.model].filter(Boolean).join(" · ")) + '</div><div class="st' + (ds.on ? " on" : "") + '">' + esc(ds.text) + "</div></div>" +
      this._sec(
        "Allgemein",
        '<div class="row"><div class="t">Name</div><input class="tinput" data-devname="1" value="' + esc(dev.name) + '" aria-label="Name"></div>' +
          '<div class="row"><div class="t">Raum</div><select class="ent" data-devarea="1" aria-label="Raum"><option value="">– ohne Raum –</option>' +
          areas.map((a) => '<option value="' + esc(a.area_id) + '"' + (a.area_id === dev.area ? " selected" : "") + ">" + esc(a.name) + "</option>").join("") +
          "</select></div>",
        dev.device ? "Name und Raum werden direkt in Home Assistant geändert." : ""
      ) +
      // Symbolgalerie statt Auswahlliste: antippen übernimmt sofort.
      '<div class="sec"><div class="shdr">Symbol</div><div class="group igal" lang="de" role="radiogroup" aria-label="Symbol">' +
      DEVICE_ICONS.map(
        (i) =>
          '<button class="igi' + (i[0] === dev.icon ? " on" : "") + '" data-devicon="' + i[0] + '" role="radio" aria-checked="' + (i[0] === dev.icon) + '" aria-label="' + esc(i[1]) + '">' +
          this._tileIcon(i[0], i[0] === dev.icon ? "#2f7cf6" : "rgba(255,255,255,.1)", "lg") + "<span>" + esc(i[1]) + "</span></button>"
      ).join("") +
      "</div></div>" +
      this._sec(
        "Verhalten",
        BEHAVIORS.map(
          (b) =>
            '<button class="row link" data-behavior="' + b.key + '"><div><div class="t">' + b.label + '</div><div class="d">' + b.desc + "</div></div>" +
            (dev.behavior === b.key ? '<span class="chk">' + icon("check") + "</span>" : "") + "</button>"
        ).join(""),
        dev.behavior === "schedule" ? "Den Zeitplan stellst du in der Raumansicht ein." : ""
      ) +
      (dev.behavior !== "display"
        ? this._sec(
            "Schutz",
            this._swRow("Gegen Ausschalten sichern", "Ausschalten nur mit Rückfrage, Einschalten wie gewohnt", dev.protected, 'data-devprotect="1"'),
            "Label „Dashboard geschützt“ in Home Assistant. Unabhängig davon, wie das Gerät angezeigt wird."
          )
        : "") +
      (dev.power
        ? this._sec(
            "Zustand aus Leistung",
            this._swRow("Standby-Erkennung", "", sbOn, 'data-sbtoggle="1"') +
              (sbOn ? step("off", "Aus unter", sb.off != null ? sb.off : 2) + step("standby", "Standby unter", sb.standby != null ? sb.standby : 15) : ""),
            "Die Kachel zeigt „An“, „Standby“ oder „Aus“ statt nur den Zustand der Steckdose. Standby zählt nicht als laufendes Gerät."
          )
        : "") +
      this._sec(
        "Anzeige",
        '<div class="row"><div><div class="t">Auf der Raumkachel</div><div class="d">' +
          { off: "Nicht in der Übersicht", on: "Nur solange es läuft", always: "Immer, mit Zustand und Leistung" }[tileMode(cfg)] +
          '</div></div><div class="seg" data-devtile="1">' +
          TILE_MODES.map((o) => '<button data-val="' + o[0] + '" class="' + (tileMode(cfg) === o[0] ? "on" : "") + '">' + o[1] + "</button>").join("") +
          "</div></div>" +
          (dev.power || dev.energy ? this._swRow("In der Verbraucherliste", "", cfg.energy !== false, 'data-devflag="energy"') : "") +
          this._swRow("Im Dashboard ausblenden", "Label „Dashboard aus“ in Home Assistant", dev.hidden, 'data-devhide="1"')
      ) +
      (dev.energy
        ? this._sec(
            "Messung",
            (() => {
              const all = this._allDevices().filter((x) => x.energy);
              const parents = meterParents(all, this._energyPrefs);
              const below = meterDescendants(dev.key, parents);
              const opts = all.filter((x) => x.key !== dev.key && below.indexOf(x.key) < 0);
              const cur = parents[dev.key] || "";
              const names = below.map((k) => (all.filter((x) => x.key === k)[0] || {}).name).filter(Boolean);
              return (
                '<div class="row"><div><div class="t">Hängt an</div><div class="d">Steckdose, die dieses Gerät mitmisst</div></div>' +
                '<select class="ent" data-devparent="1" aria-label="Hängt an"><option value="">– direkt am Netz –</option>' +
                opts.map((x) => '<option value="' + esc(x.key) + '"' + (x.key === cur ? " selected" : "") + ">" + esc(x.name) + "</option>").join("") +
                "</select></div>" +
                (names.length ? '<div class="row"><div class="t">Daran ' + (names.length === 1 ? "hängt" : "hängen") + '</div><span class="val">' + esc(names.join(", ")) + "</span></div>" : "")
              );
            })(),
            "Hängt ein Gerät an einer anderen Messsteckdose (z. B. Server im Serverschrank), zählt seine Leistung nur einmal. Gespeichert im Energie-Dashboard von Home Assistant (Geräteverbrauch, „enthalten in“); dort geänderte Zuordnungen gelten hier genauso."
          )
        : "") +
      this._sec(
        "Mehr",
        '<div class="row"><div><div class="t">Hinweis bei Dauerbetrieb</div><div class="d">Erscheint unter „Hinweise“, wenn das Gerät so lange ohne Timer läuft</div></div><div class="seg" data-devseg="warn_hours">' +
          [[0, "Aus"], [1, "1 h"], [2, "2 h"], [4, "4 h"], [8, "8 h"]].map((o) => '<button data-val="' + o[0] + '" class="' + (warnHours(dev, cfg) === o[0] ? "on" : "") + '">' + o[1] + "</button>").join("") +
          "</div></div>" +
          (dev.valve ? "" : this._swRow("Neustart anbieten", "Knopf in der Detailansicht: aus, 10 s warten, wieder an", restartOffered(dev, cfg), 'data-devrestart="1"'))
      )
    );
  }

  /** Label anlegen, falls es noch fehlt; gibt die Label-ID zurück. */
  async _ensureLabel(name, id, iconName) {
    const labels = (this._reg && this._reg.labels) || [];
    const hit = labels.filter((l) => l.label_id === id || String(l.name).toLowerCase() === name.toLowerCase())[0];
    if (hit) return hit.label_id;
    const res = await this._hass.callWS({ type: "config/label_registry/create", name: name, icon: iconName || "mdi:view-dashboard-variant-outline" });
    labels.push(res);
    if (this._reg) this._reg.labels = labels;
    return res.label_id;
  }

  /** Labels eines Geräts (oder einer Entität ohne Gerät) setzen. */
  async _setDevLabels(dev, fn) {
    const reg = this._reg || {};
    if (dev.device) {
      const rd = (reg.devices || []).filter((x) => x.id === dev.device)[0];
      const labels = fn((rd && rd.labels) || []);
      const res = await this._hass.callWS({ type: "config/device_registry/update", device_id: dev.device, labels: labels });
      if (rd) rd.labels = (res && res.labels) || labels;
    } else {
      const re = (reg.entities || []).filter((x) => x.entity_id === dev.id)[0];
      const labels = fn((re && re.labels) || []);
      await this._hass.callWS({ type: "config/entity_registry/update", entity_id: dev.id, labels: labels });
      if (re) re.labels = labels;
    }
  }

  async _setBehavior(dev, key) {
    try {
      const ids = behaviorLabels((this._reg || {}).labels);
      let add = null;
      const b = BEHAVIORS.filter((x) => x.key === key)[0];
      if (b && b.labelName) add = await this._ensureLabel(b.labelName, b.labelId);
      const all = BEHAVIORS.filter((x) => x.labelName).map((x) => ids[x.key]);
      await this._setDevLabels(dev, (cur) => cur.filter((l) => all.indexOf(l) < 0).concat(add ? [add] : []));
      this._toast("Verhalten: " + (b ? b.label : key));
      this._rebuild();
      this._renderSettings();
    } catch (e) {
      this._toast("Ändern fehlgeschlagen");
    }
  }

  /** „Hängt an“ im Energie-Dashboard von HA speichern (Geräteverbrauch, included_in_stat). */
  async _setParent(dev, parentKey) {
    try {
      const prefs = await this._hass.callWS({ type: "energy/get_prefs" });
      const parent = parentKey ? this._allDevices().filter((x) => x.key === parentKey)[0] : null;
      const list = withParent(prefs.device_consumption, dev, parent);
      await this._hass.callWS({ type: "energy/save_prefs", device_consumption: list });
      this._energyPrefs = Object.assign({}, prefs, { device_consumption: list });
      this._toast(parent ? dev.name + " hängt an " + parent.name : dev.name + " direkt am Netz");
      this._devicesChanged();
    } catch (e) {
      this._toast("Speichern im Energie-Dashboard fehlgeschlagen (nur für Administratoren)");
    }
    this._renderSettings();
  }

  async _setProtected(dev, on) {
    try {
      const id = await this._ensureLabel(PROTECT_LABEL.labelName, PROTECT_LABEL.labelId, "mdi:lock-outline");
      await this._setDevLabels(dev, (cur) => (on ? cur.filter((l) => l !== id).concat([id]) : cur.filter((l) => l !== id)));
      this._toast(on ? "Gegen Ausschalten gesichert" : "Sicherung aufgehoben");
      this._rebuild();
      this._renderSettings();
    } catch (e) {
      this._toast("Ändern fehlgeschlagen");
    }
  }

  async _setHidden(dev, hide) {
    try {
      const id = await this._ensureLabel("Dashboard aus", this._settings.hide_label || "dashboard_aus", "mdi:eye-off-outline");
      await this._setDevLabels(dev, (cur) => (hide ? cur.filter((l) => l !== id).concat([id]) : cur.filter((l) => l !== id)));
      this._toast(hide ? "Ausgeblendet" : "Wird wieder gezeigt");
      this._rebuild();
      this._renderSettings();
    } catch (e) {
      this._toast("Ändern fehlgeschlagen");
    }
  }

  async _updateDevice(dev, patch) {
    try {
      if (dev.device) await this._hass.callWS(Object.assign({ type: "config/device_registry/update", device_id: dev.device }, patch));
      else if (patch.area_id !== undefined) await this._hass.callWS({ type: "config/entity_registry/update", entity_id: dev.id, area_id: patch.area_id });
      else if (patch.name_by_user !== undefined) await this._hass.callWS({ type: "config/entity_registry/update", entity_id: dev.id, name: patch.name_by_user });
      await this._loadRegistries();
      this._rebuild();
      this._renderSettings();
      this._toast("Gespeichert");
    } catch (e) {
      this._toast("Ändern fehlgeschlagen");
    }
  }

  _renderSettings() {
    const d = this._settings;
    const el = this._q(".settings");
    if (!el || !d) return;
    const pages = this._pages();
    const flat = [].concat.apply([], pages).concat([{ key: "about", title: "Über notanotherdash" }]);
    if (!flat.some((p) => p.key === this._tab)) this._tab = "look";
    const page = flat.filter((p) => p.key === this._tab)[0];
    const query = (this._sQuery || "").trim().toLowerCase();
    const detail = this._tab === "devices" && this._devDetail ? this._allDevices().filter((x) => x.key === this._devDetail)[0] : null;
    const scroll = el.querySelector(".spbody") ? el.querySelector(".spbody").scrollTop : 0;
    const where = this._tab + "|" + (this._devDetail || "") + "|" + (this._pick ? this._pick.key : "");
    const keepScroll = this._sKeep === where;

    let body;
    let title = page.title;
    let back = "";
    if (query) {
      title = "Suche";
      body = flat
        .filter((p) => p.key !== "about")
        .map((p) => '<div class="sres" data-respage="' + p.key + '"><div class="sreshd">' + esc(p.title) + "</div>" + this._pageHtml(p.key) + "</div>")
        .join("") + '<div class="sfoot snone">Keine Treffer</div>';
    } else if (this._pick) {
      title = this._pick.title;
      back = page.title;
      body = this._pickerHtml();
    } else if (detail) {
      title = detail.name;
      back = "Geräte";
      body = this._deviceDetailHtml(detail.key);
    } else {
      body = this._pageHtml(this._tab);
    }
    const side =
      '<div class="ssb">' +
      '<div class="ssbhd"><div class="ssbtitle">Einstellungen</div><button class="sdone" data-sdone="1">Fertig</button></div>' +
      '<label class="ssearch">' + icon("search") + '<input type="search" placeholder="Suchen" aria-label="Einstellungen durchsuchen" value="' + esc(this._sQuery || "") + '"></label>' +
      '<button class="sabout' + (this._tab === "about" && !query ? " on" : "") + '" data-page="about"><span class="sapp">' + icon("home") + '</span><div><div class="t">notanotherdash</div><div class="d">Home Assistant · verbunden</div></div>' + icon("chev") + "</button>" +
      pages
        .map(
          (g) =>
            '<div class="sgrp">' +
            g.map((p) => '<button class="sitem' + (p.key === this._tab && !query ? " on" : "") + '" data-page="' + p.key + '">' + this._tileIcon(p.icon, p.color) + "<span>" + esc(p.title) + "</span></button>").join("") +
            "</div>"
        )
        .join("") +
      "</div>";
    el.classList.toggle("pane", !!this._sPane);
    el.innerHTML =
      side +
      '<div class="spn">' +
      '<div class="snb"><span>' +
      (back
        ? '<button class="sback" data-back="1">' + icon("chevl") + esc(back) + "</button>"
        : '<button class="sback mob" data-paneback="1">' + icon("chevl") + "Einstellungen</button>") +
      '</span><div class="snbt">' + esc(title) + '</div><button class="done">Fertig</button></div>' +
      '<div class="spbody">' + body + "</div></div>";

    if (keepScroll) el.querySelector(".spbody").scrollTop = scroll;
    this._sKeep = where;
    if (query) this._filterSettings(el, query);
    this._bindSettings(el, d, detail);
  }

  _filterSettings(el, query) {
    let any = false;
    el.querySelectorAll(".sres").forEach((res) => {
      const pageHit = res.querySelector(".sreshd").textContent.toLowerCase().indexOf(query) >= 0;
      let visible = 0;
      res.querySelectorAll(".row").forEach((r) => {
        const txt = Array.prototype.map.call(r.querySelectorAll(".t,.d,.val"), (x) => x.textContent).join(" ").toLowerCase();
        const hit = pageHit || txt.indexOf(query) >= 0;
        r.style.display = hit ? "" : "none";
        if (hit) visible++;
      });
      res.querySelectorAll(".sec").forEach((s) => {
        const n = Array.prototype.filter.call(s.querySelectorAll(".row"), (r) => r.style.display !== "none").length;
        s.style.display = n ? "" : "none";
      });
      res.querySelectorAll(".seg.wide,.snew,.sres > .sfoot").forEach((x) => (x.style.display = "none"));
      res.style.display = visible ? "" : "none";
      if (visible) any = true;
    });
    const none = el.querySelector(".snone");
    if (none) none.style.display = any ? "none" : "";
  }

  _bindSettings(el, d, detail) {
    const all = (sel) => Array.prototype.slice.call(el.querySelectorAll(sel));
    const st = () => this._settings;
    el.querySelector(".done").onclick = () => this._closeSettings();
    // Telefon: Auf der Liste ist die rechte Hälfte mit „Fertig“ ausgeblendet, daher ein eigener Knopf.
    el.querySelector("[data-sdone]").onclick = () => this._closeSettings();
    const search = el.querySelector(".ssb .ssearch input");
    search.oninput = () => {
      this._sQuery = search.value;
      if (this._sQuery) this._sPane = true;
      this._pick = null;
      this._renderSettings();
      const s = el.querySelector(".ssb .ssearch input");
      s.focus();
      try {
        s.setSelectionRange(s.value.length, s.value.length);
      } catch (e) {}
    };
    all("[data-page]").forEach((b) => (b.onclick = () => {
      this._tab = b.getAttribute("data-page");
      this._devDetail = null;
      this._pick = null;
      this._sQuery = "";
      this._sPane = true;
      this._renderSettings();
    }));
    all("[data-paneback]").forEach((b) => (b.onclick = () => {
      this._sPane = false;
      this._sQuery = "";
      this._renderSettings();
    }));
    all("[data-back]").forEach((b) => (b.onclick = () => {
      if (this._pick) this._pick = null;
      else this._devDetail = null;
      this._renderSettings();
    }));

    // Entität wählen: Unterseite mit Suche.
    all("[data-pick]").forEach((b) => (b.onclick = () => {
      const key = b.getAttribute("data-pick");
      const res = b.closest(".sres");
      if (res) this._tab = res.getAttribute("data-respage");
      this._pick = Object.assign({ key: key }, (this._pickers || {})[key]);
      this._sQuery = "";
      this._sPane = true;
      this._renderSettings();
    }));
    all("[data-pickq]").forEach((i) => (i.oninput = () => {
      const q = i.value.trim().toLowerCase();
      all("[data-pickval]").forEach((r) => {
        r.style.display = !q || !r.getAttribute("data-pickval") || r.textContent.toLowerCase().indexOf(q) >= 0 ? "" : "none";
      });
    }));
    all("[data-pickval]").forEach((b) => (b.onclick = () => {
      const key = this._pick.key;
      this._pick = null;
      this._setS(key, b.getAttribute("data-pickval") || null);
    }));

    all("[data-devopen]").forEach((b) => (b.onclick = () => {
      const k = b.getAttribute("data-devopen");
      const seen = st().devices_seen || [];
      if (seen.indexOf(k) < 0) this._setS("devices_seen", seen.concat([k]), false);
      this._tab = "devices";
      this._devDetail = k;
      this._sQuery = "";
      this._sPane = true;
      this._renderSettings();
    }));
    all("[data-devseen]").forEach((b) => (b.onclick = () => {
      const seen = st().devices_seen || [];
      const list = this._allDevices().filter((x) => !x.hidden && x.behavior === "normal").map((x) => x.key);
      this._setS("devices_seen", seen.concat(list.filter((k) => seen.indexOf(k) < 0)));
    }));
    all("[data-devgroup] button").forEach((b) => (b.onclick = () => {
      this._devGroup = b.getAttribute("data-val");
      this._renderSettings();
    }));
    all("select[data-key]").forEach((s) => (s.onchange = () => this._setS(s.getAttribute("data-key"), s.value || null)));
    all("[data-num]").forEach((i) => (i.onchange = () => {
      const v = parseFloat(String(i.value).replace(",", "."));
      this._setS(i.getAttribute("data-num"), isFinite(v) ? v : null, false);
    }));
    all("[data-date]").forEach((i) => (i.onchange = () => this._setS(i.getAttribute("data-date"), i.value || null, false)));
    all("[data-seg] button").forEach((b) => (b.onclick = () => this._setS(b.parentNode.getAttribute("data-seg"), parseInt(b.getAttribute("data-val"), 10))));
    all("[data-local] button").forEach((b) => (b.onclick = () => {
      local(b.parentNode.getAttribute("data-local"), b.getAttribute("data-val"));
      this._applyLook();
      this._renderSettings();
    }));
    all("[data-tint]").forEach((b) => (b.onclick = () => this._setS("tint", b.getAttribute("data-tint"))));
    all("input[data-linecolor]").forEach((i) => (i.onchange = () => {
      const colors = Object.assign({}, st().line_colors || {});
      colors[i.getAttribute("data-linecolor")] = i.value;
      this._setS("line_colors", colors, false);
    }));
    all("select[data-room-map]").forEach((s) => (s.onchange = () => {
      const m = Object.assign({}, st().vacuum_rooms || {});
      if (s.value) m[s.getAttribute("data-room-map")] = s.value;
      else delete m[s.getAttribute("data-room-map")];
      this._setS("vacuum_rooms", m, false);
    }));
    all("[data-loadrooms]").forEach((b) => (b.onclick = async () => {
      if (!st().vacuum_entity) {
        this._toast("Erst den Saugroboter auswählen");
        return;
      }
      b.textContent = "Lädt …";
      const rooms = await this._views.vacuum.loadRobotRooms(st().vacuum_entity);
      this._robotRooms = rooms && rooms.length ? rooms : false;
      this._renderSettings();
    }));
    all(".sw[data-flag]").forEach((b) => (b.onclick = () => {
      const k = b.getAttribute("data-flag");
      this._setS(k, st()[k] === false);
    }));
    // Schalter, die standardmäßig aus sind.
    all(".sw[data-flagon]").forEach((b) => (b.onclick = () => {
      const k = b.getAttribute("data-flagon");
      this._setS(k, st()[k] !== true);
    }));
    all(".sw[data-side]").forEach((b) => (b.onclick = () => {
      const k = b.getAttribute("data-side");
      this._setS("side_hidden", sideSections(st()).filter((s) => (s.key === k ? s.on : !s.on)).map((s) => s.key));
    }));
    all("[data-sidemove]").forEach((b) => (b.onclick = () => {
      const v = b.getAttribute("data-sidemove").split("|");
      const list = sideSections(st()).map((s) => s.key);
      const i = list.indexOf(v[0]);
      const j = i + parseInt(v[1], 10);
      if (j < 0 || j >= list.length) return;
      list[i] = list[j];
      list[j] = v[0];
      this._setS("side_order", list);
    }));
    all(".sw[data-room]").forEach((b) => (b.onclick = () => {
      const id = b.getAttribute("data-room");
      const list = (st().hidden_rooms || []).slice();
      const i = list.indexOf(id);
      if (i >= 0) list.splice(i, 1);
      else list.push(id);
      this._setS("hidden_rooms", list);
    }));
    if (!detail || this._pick) return;

    // Gerät: Name, Raum, Verhalten und Ausblenden stehen in HA (Registry, Labels), der Rest in den Einstellungen.
    const setCfg = (change) => {
      this._saveDevCfg(detail.key, Object.assign({}, this._devCfg(detail.key), change));
      this._renderSettings();
    };
    all("[data-devname]").forEach((i) => (i.onchange = () => {
      const v = i.value.trim();
      if (v && v !== detail.name) this._updateDevice(detail, { name_by_user: v });
    }));
    all("[data-devarea]").forEach((s) => (s.onchange = () => this._updateDevice(detail, { area_id: s.value || null })));
    all("[data-devicon]").forEach((b) => (b.onclick = () => {
      const v = b.getAttribute("data-devicon");
      if (v !== detail.icon) setCfg({ icon: v });
    }));
    all("[data-behavior]").forEach((b) => (b.onclick = () => {
      const k = b.getAttribute("data-behavior");
      if (k !== detail.behavior) this._setBehavior(detail, k);
    }));
    all("[data-sbtoggle]").forEach((b) => (b.onclick = () => {
      const cur = this._devCfg(detail.key).standby;
      const on = !(cur && cur.enabled !== false);
      setCfg({ standby: Object.assign({ off: 2, standby: 15 }, cur || {}, { enabled: on }) });
    }));
    all("[data-sbstep]").forEach((b) => (b.onclick = () => {
      const v = b.getAttribute("data-sbstep").split("|");
      const sb = Object.assign({ off: 2, standby: 15, enabled: true }, this._devCfg(detail.key).standby || {});
      const stepW = sb[v[0]] >= 20 ? 5 : 1;
      sb[v[0]] = Math.max(0, sb[v[0]] + parseInt(v[1], 10) * stepW);
      if (sb.off > sb.standby) sb.standby = sb.off;
      setCfg({ standby: sb });
    }));
    all(".sw[data-devflag]").forEach((b) => (b.onclick = () => {
      const k = b.getAttribute("data-devflag");
      const change = {};
      change[k] = this._devCfg(detail.key)[k] === false;
      setCfg(change);
    }));
    all("[data-devseg] button").forEach((b) => (b.onclick = () => {
      const change = {};
      change[b.parentNode.getAttribute("data-devseg")] = parseFloat(b.getAttribute("data-val"));
      setCfg(change);
    }));
    all(".sw[data-devrestart]").forEach((b) => (b.onclick = () => setCfg({ restart: !restartOffered(detail, this._devCfg(detail.key)) })));
    all(".sw[data-devprotect]").forEach((b) => (b.onclick = () => this._setProtected(detail, !detail.protected)));
    all("select[data-devparent]").forEach((s) => (s.onchange = () => this._setParent(detail, s.value || null)));
    all("[data-devtile] button").forEach((b) => (b.onclick = () => setCfg({ tile: b.getAttribute("data-val") })));
    all(".sw[data-devhide]").forEach((b) => (b.onclick = () => this._setHidden(detail, !detail.hidden)));
  }

  _depRow() {
    const d = this._settings;
    const cur = d.departures_source || (d.departures_entity ? "entity:" + d.departures_entity : "");
    const states = this._hass.states;
    const reg = this._reg || {};
    const devs = {};
    (reg.entities || []).forEach((e) => {
      if (e.device_id && hasDepartures(states[e.entity_id])) devs[e.device_id] = (devs[e.device_id] || 0) + 1;
    });
    const devOpts = (reg.devices || [])
      .filter((x) => devs[x.id])
      .map((x) => '<option value="device:' + esc(x.id) + '"' + (cur === "device:" + x.id ? " selected" : "") + ">" + esc(x.name_by_user || x.name) + " (" + devs[x.id] + " Linien)</option>")
      .join("");
    const entOpts = Object.keys(states)
      .filter((id) => domainOf(id) === "sensor" && hasDepartures(states[id]))
      .sort()
      .map((id) => '<option value="entity:' + esc(id) + '"' + (cur === "entity:" + id ? " selected" : "") + ">" + esc(states[id].attributes.friendly_name || id) + "</option>")
      .join("");
    return (
      '<div class="row"><div><div class="t">Abfahrten</div><div class="d">Ganze Haltestelle (alle Linien) oder einzelne Linie</div></div>' +
      '<select class="ent" data-key="departures_source" aria-label="Abfahrten"><option value="">– keine –</option>' +
      (devOpts ? '<optgroup label="Haltestellen">' + devOpts + "</optgroup>" : "") +
      (entOpts ? '<optgroup label="Einzelne Linien">' + entOpts + "</optgroup>" : "") +
      "</select></div>" +
      this._lineColorRows()
    );
  }

  _lineColorRows() {
    const d = this._settings;
    const src = this._depSource();
    const lines = [];
    src.ids.forEach((id) => {
      const so = this._hass.states[id];
      const n = so && so.attributes.line_name;
      if (n && lines.indexOf(n) < 0) lines.push(n);
    });
    if (!lines.length) return "";
    const colors = d.line_colors || {};
    return (
      '<div class="row"><div><div class="t">Linienfarben</div><div class="d">Farbe je Linie für die Abfahrten</div></div><div class="lcolors">' +
      lines
        .sort((a, b) => a.localeCompare(b, "de", { numeric: true }))
        .map((n) => '<label class="lcol"><span>' + esc(n) + '</span><input type="color" value="' + esc(colors[n] || "#f2a65a") + '" data-linecolor="' + esc(n) + '"></label>')
        .join("") +
      "</div></div>"
    );
  }

  _numRow(key, title, desc, ph, step) {
    const v = this._settings[key];
    return (
      '<div class="row"><div><div class="t">' + esc(title) + '</div><div class="d">' + esc(desc) + "</div></div>" +
      '<input type="number" inputmode="decimal" step="' + (step || 0.1) + '" min="0" class="dinput" data-num="' + key + '" aria-label="' + esc(title) + '" value="' + esc(v != null ? v : "") + '" placeholder="' + esc(ph) + '"></div>'
    );
  }

  /** Zeile für eine Entität: zeigt die Auswahl, Tippen öffnet die Liste mit Suche. */
  _entRow(key, title, desc, filter) {
    (this._pickers = this._pickers || {})[key] = { title: title, desc: desc, filter: filter };
    const id = this._settings[key];
    const so = id && this._hass.states[id];
    const val = id ? (so ? so.attributes.friendly_name || id : id) : "Keine";
    return (
      '<button class="row link" data-pick="' + key + '"><div><div class="t">' + esc(title) + '</div><div class="d">' + esc(desc) + "</div></div>" +
      '<span class="val">' + esc(val) + "</span>" + icon("chev") + "</button>"
    );
  }

  /** Unterseite zur Auswahl einer Entität: Suchfeld, „Keine“, passende Entitäten nach Namen. */
  _pickerHtml() {
    const p = this._pick;
    const states = this._hass.states;
    const cur = this._settings[p.key] || "";
    const name = (id) => (states[id] && states[id].attributes.friendly_name) || id;
    const ids = Object.keys(states)
      .filter((id) => p.filter(id, states[id]))
      .sort((a, b) => name(a).localeCompare(name(b), "de", { numeric: true }));
    if (cur && ids.indexOf(cur) < 0) ids.unshift(cur);
    const chk = '<span class="chk">' + icon("check") + "</span>";
    const row = (id, t, d) =>
      '<button class="row link" data-pickval="' + esc(id) + '"><div><div class="t">' + esc(t) + "</div>" + (d ? '<div class="d">' + esc(d) + "</div>" : "") + "</div>" + (id === cur ? chk : "") + "</button>";
    return (
      '<label class="ssearch pk">' + icon("search") + '<input type="search" placeholder="Suchen" aria-label="Entitäten durchsuchen" data-pickq="1"></label>' +
      this._sec("", row("", "Keine", "")) +
      (ids.length
        ? this._sec(ids.length + " passende Entitäten", ids.map((id) => row(id, name(id), id + (states[id] ? "" : " · nicht verfügbar"))).join(""), esc(p.desc))
        : '<div class="sfoot">Keine passende Entität in Home Assistant gefunden. ' + esc(p.desc) + "</div>")
    );
  }

}

/** Hängt die Einstellungs-Methoden in die Panel-Klasse ein. */
export function installSettings(Panel) {
  Object.getOwnPropertyNames(Settings.prototype).forEach((k) => {
    if (k !== "constructor") Panel.prototype[k] = Settings.prototype[k];
  });
}

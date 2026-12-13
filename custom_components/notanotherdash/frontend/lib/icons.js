// Strich-Icons (24×24), currentColor.
const P = {
  bulb: '<path d="M9 18h6M10 21h4M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2V16h5v-.1c0-.8.4-1.5 1-2A6 6 0 0 0 12 3z"/>',
  flame:
    '<path d="M12 21c3.9 0 6-2.6 6-6 0-3.5-2.5-5.5-3.5-8.5-1.5 2-2.5 3-4 3 .5-2.5-.5-5-2.5-6.5C8 8 6 10.5 6 15c0 3.4 2.1 6 6 6z"/>',
  window: '<path d="M4 4h16v16H4zM12 4v16M4 12h16"/>',
  shade: '<path d="M4 4h16M5 4v11h14V4M5 8h14M5 11.5h14M12 15v4"/>',
  person: '<circle cx="12" cy="8" r="3.5"/><path d="M5 20c1-3.5 3.8-5 7-5s6 1.5 7 5"/>',
  camera: '<path d="M3 7h12v10H3zM15 10l6-3v10l-6-3"/>',
  home: '<path d="M4 11l8-7 8 7v9H4zM10 20v-5h4v5"/>',
  thermo: '<path d="M10 14.5V5a2 2 0 1 1 4 0v9.5a4 4 0 1 1-4 0z"/>',
  bolt: '<path d="M13 3L5 14h6l-1 7 8-11h-6z"/>',
  vacuum: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="3"/><path d="M12 3.5v3"/>',
  leaf: '<path d="M5 19c0-8 5-13 14-14-1 9-6 14-14 14zM5 19l7-7"/>',
  sack: '<path d="M8.5 8.5C6.5 10.5 5 13 5 16c0 3 2.5 5 7 5s7-2 7-5c0-3-1.5-5.5-3.5-7.5M8.5 8.5h7M9.5 8.5L8 4l4 2.2L16 4l-1.5 4.5"/>',
  paper: '<path d="M5 4h11l3 3v13H5zM8 9h8M8 12.5h8M8 16h5"/>',
  tree: '<path d="M12 3l-5 7h3l-4 6h12l-4-6h3zM12 16v5"/>',
  bin: '<path d="M4 7h16M9 7V4h6v3M6 7l1 13h10l1-13"/>',
  bus:
    '<path d="M7 3h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM5 11h14M8 21l1.5-4M16 21l-1.5-4"/>',
  cloud: '<path d="M7 18h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 18z"/>',
  sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/>',
  rain: '<path d="M7 15h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 15zM9 18l-1 3M13 18l-1 3M17 18l-1 3"/>',
  snow: '<path d="M7 15h10a4 4 0 0 0 .5-8 6 6 0 0 0-11.5 1.5A3.3 3.3 0 0 0 7 15zM9 19h.01M12 21h.01M15 19h.01"/>',
  moon: '<path d="M20 14.5A8 8 0 1 1 9.5 4a6.5 6.5 0 0 0 10.5 10.5z"/>',
  gear:
    '<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>',
  close: '<path d="M6 6l12 12M18 6L6 18"/>',
  drop: '<path d="M12 3s6 6.5 6 11a6 6 0 0 1-12 0c0-4.5 6-11 6-11z"/>',
  gauge: '<path d="M4 15a8 8 0 0 1 16 0M12 15l4-5"/>',
  chev: '<path d="M9 6l6 6-6 6"/>',
  chevl: '<path d="M15 6l-6 6 6 6"/>',
  up: '<path d="M6 15l6-6 6 6"/>',
  down: '<path d="M6 9l6 6 6-6"/>',
  stopsq: '<rect x="7" y="7" width="10" height="10" rx="1.5"/>',
  check: '<path d="M5 12l5 5 9-10"/>',
  play: '<path d="M8 5l11 7-11 7z"/>',
  pause: '<path d="M9 5v14M15 5v14"/>',
  wrench: '<path d="M14.7 6.3a1 1 0 0 0 0 1.4l1.6 1.6a1 1 0 0 0 1.4 0l3.8-3.8a6 6 0 0 1-7.9 7.9l-6.9 6.9a2.1 2.1 0 0 1-3-3l6.9-6.9a6 6 0 0 1 7.9-7.9z"/>',
  away: '<path d="M4 11l8-7 8 7M6 9.5V20h5"/><path d="M15 14h6M18 11l3 3-3 3"/>',
  plug: '<path d="M9 3v5M15 3v5M6 8h12v4a6 6 0 0 1-12 0zM12 18v3"/>',
  tv: '<rect x="3" y="5" width="18" height="12" rx="2"/><path d="M8 21h8"/>',
  monitor: '<rect x="3" y="4" width="18" height="12" rx="2"/><path d="M12 16v4M8 20h8"/>',
  server: '<rect x="4" y="4" width="16" height="7" rx="1.5"/><rect x="4" y="13" width="16" height="7" rx="1.5"/><path d="M8 7.5h.01M8 16.5h.01"/>',
  router: '<rect x="3" y="13" width="18" height="7" rx="2"/><path d="M8 13V8M16 13V8M7 16.5h.01"/>',
  heater: '<rect x="4" y="5" width="16" height="13" rx="3"/><path d="M8 9v5M12 9v5M16 9v5M7 21v-3M17 21v-3"/>',
  fan: '<circle cx="12" cy="12" r="2"/><path d="M12 10c0-4 1-7 4-7 2 0 2 3 0 5M14 12c4 0 7 1 7 4 0 2-3 2-5 0M12 14c0 4-1 7-4 7-2 0-2-3 0-5M10 12c-4 0-7-1-7-4 0-2 3-2 5 0"/>',
  refresh: '<path d="M20 12a8 8 0 1 1-2.6-5.9M20 4v5h-5"/>',
  lock: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>',
  timer: '<circle cx="12" cy="13" r="8"/><path d="M12 9v4l3 2M10 2h4"/>',
  power: '<path d="M12 3v9M6.3 7.5a8 8 0 1 0 11.4 0"/>',
  search: '<circle cx="11" cy="11" r="6"/><path d="M20 20l-4.5-4.5"/>',
  info: '<circle cx="12" cy="12" r="8.5"/><path d="M12 11v5M12 8h.01"/>',
  paint: '<circle cx="12" cy="12" r="8.5"/><path d="M9 10h.01M14 8.5h.01M12 20.5a2.5 2.5 0 0 1 0-5h3.5"/>',
  layout: '<rect x="4" y="5" width="16" height="14" rx="2"/><path d="M4 9h16"/>',
  calendar: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>',
  dehumid: '<rect x="6" y="3" width="12" height="18" rx="2.5"/><path d="M9 6.5h6M12 10s-2.3 2.5-2.3 4.1a2.3 2.3 0 0 0 4.6 0c0-1.6-2.3-4.1-2.3-4.1z"/>',
  washer: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><circle cx="12" cy="13.5" r="4.5"/><path d="M4 7h16M7.5 5h.01M9.8 14.2c.8.6 1.6.6 2.2 0s1.4-.6 2.2 0"/>',
  dryer: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><circle cx="12" cy="13.5" r="4.5"/><circle cx="12" cy="13.5" r="1.4"/><path d="M4 7h16M7.5 5h.01M10.5 5h.01"/>',
  dish: '<rect x="4" y="3" width="16" height="18" rx="2.5"/><path d="M4 8h16M7.5 5.5h3M16 5.5h.01M8 12.5h8M8 16.5h8"/>',
  fridge: '<rect x="6" y="2.5" width="12" height="19" rx="2.5"/><path d="M6 10h12M9 5.5v2M9 13v3"/>',
  coffee: '<path d="M5 9h11v5a5 5 0 0 1-5 5h-1a5 5 0 0 1-5-5zM16 11h1.5a2.5 2.5 0 0 1 0 5H16M8.5 3.5v3M12.5 3.5v3M4 21.5h13"/>',
  speaker: '<rect x="6" y="3" width="12" height="18" rx="2.5"/><circle cx="12" cy="14" r="3.5"/><path d="M12 7h.01"/>',
  gamepad: '<path d="M7 8h10a4 4 0 0 1 4 4.5l-.6 4a2.5 2.5 0 0 1-4.3 1.3L14.5 16h-5l-1.6 1.8a2.5 2.5 0 0 1-4.3-1.3l-.6-4A4 4 0 0 1 7 8z"/><path d="M8 10.8v3M6.5 12.3h3M15.5 11.5h.01M17 13.3h.01"/>',
  printer: '<path d="M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2"/><rect x="7" y="14" width="10" height="7" rx="1"/>',
  charger: '<rect x="3" y="7" width="16" height="10" rx="2"/><path d="M22 10.5v3M12 9.5L9.5 12.5h3L10 15"/>',
  pump: '<circle cx="12" cy="14" r="6"/><path d="M2 14h4M18 14h4M9 3h6M12 3v5M10.5 12l3 2-3 2"/>'
};

export function icon(name, cls) {
  return (
    '<svg class="ic' + (cls ? " " + cls : "") + '" viewBox="0 0 24 24" aria-hidden="true">' + (P[name] || "") + "</svg>"
  );
}

export function weatherIcon(condition) {
  if (condition === "sunny") return "sun";
  if (condition === "clear-night") return "moon";
  if (/rain|pouring|lightning|hail/.test(condition || "")) return "rain";
  if (/snow/.test(condition || "")) return "snow";
  return "cloud";
}

"""Reine Logik ohne Home-Assistant-Abhängigkeiten (direkt mit pytest prüfbar)."""

from __future__ import annotations

from datetime import datetime
from typing import Any

DAY_MIN = 24 * 60


def parse_time(value: Any) -> tuple[int, int] | None:
    try:
        h, m = str(value).split(":")[:2]
        h, m = int(h), int(m)
    except (ValueError, TypeError):
        return None
    if 0 <= h < 24 and 0 <= m < 60:
        return h, m
    return None


def plan_window(plan: Any) -> tuple[int, int] | None:
    """Ein- und Ausschaltzeit eines aktiven Zeitplans als Minuten des Tages, sonst None."""
    if not isinstance(plan, dict) or plan.get("active") is False:
        return None
    start = parse_time(plan.get("on"))
    try:
        hours = float(plan.get("hours"))
    except (TypeError, ValueError):
        return None
    if start is None or not 0 < hours < 24:
        return None
    on_min = start[0] * 60 + start[1]
    return on_min, int(round(on_min + hours * 60)) % DAY_MIN


def plan_edges(plan: Any, now: datetime) -> str | None:
    """"on" oder "off", wenn ``now`` (auf die Minute) genau auf einer Grenze des Plans liegt."""
    win = plan_window(plan)
    if win is None:
        return None
    cur = now.hour * 60 + now.minute
    if cur == win[0]:
        return "on"
    if cur == win[1]:
        return "off"
    return None


def plan_target(plan: Any, now: datetime) -> str | None:
    """Soll-Zustand eines aktiven Plans zum Zeitpunkt ``now``: "on" im Fenster, sonst "off"."""
    win = plan_window(plan)
    if win is None:
        return None
    on_min, off_min = win
    cur = now.hour * 60 + now.minute
    inside = on_min <= cur < off_min if on_min < off_min else cur >= on_min or cur < off_min
    return "on" if inside else "off"


def merge_settings(data: dict[str, Any], patch: dict[str, Any]) -> dict[str, Any]:
    """Nur geänderte Felder übernehmen. ``None`` löscht; unter "devices" wird je Gerät ersetzt."""
    out = dict(data or {})
    for key, value in (patch or {}).items():
        if key == "devices" and isinstance(value, dict):
            devices = dict(out.get("devices") or {})
            for dev, cfg in value.items():
                if cfg is None:
                    devices.pop(dev, None)
                else:
                    devices[dev] = cfg
            out["devices"] = devices
        elif value is None:
            out.pop(key, None)
        else:
            out[key] = value
    return out

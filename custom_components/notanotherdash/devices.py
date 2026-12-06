"""Timer und Zeitpläne für Schaltsteckdosen und Ventile.

Läuft in der Integration, damit ein Gerät auch dann ausgeht, wenn kein Dashboard offen ist.

- Timer: ``set(entity_id, minutes)`` schaltet ein und nach Ablauf aus. Wird das Gerät vorher
  von Hand ausgeschaltet, verfällt der Timer. Die Timer überstehen einen Neustart von HA.
- Zeitplan: in den Einstellungen unter ``devices[<device_id>].plan`` als
  ``{"entity_id", "on": "HH:MM", "hours": n, "active": bool}``. Geschaltet wird nur an den
  Grenzen (Ein-Uhrzeit, Ein-Uhrzeit + Stunden), wie bei einer Automation mit Zeit-Auslöser.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta
from typing import Any

from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import (
    async_track_point_in_utc_time,
    async_track_state_change_event,
    async_track_time_change,
)
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import SIGNAL_TIMERS_UPDATED, STORAGE_VERSION, TIMER_STORAGE_KEY
from .schedule import parse_time

_LOGGER = logging.getLogger(__name__)

MAX_MINUTES = 24 * 60


def plan_edges(plan: dict, now: datetime) -> str | None:
    """"on" oder "off", wenn ``now`` (auf die Minute) genau auf einer Grenze des Plans liegt."""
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
    off_min = int(round(on_min + hours * 60)) % (24 * 60)
    cur = now.hour * 60 + now.minute
    if cur == on_min:
        return "on"
    if cur == off_min:
        return "off"
    return None


class DeviceTimers:
    """Timer (einmalig) und Zeitpläne (täglich) für Schalter."""

    def __init__(self, hass: HomeAssistant, settings) -> None:
        self.hass = hass
        self.settings = settings  # SettingsStore
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, TIMER_STORAGE_KEY)
        self.timers: dict[str, dict[str, Any]] = {}  # entity_id -> {"end": iso, "minutes": n}
        self._handles: dict[str, Any] = {}
        self._unsubs: list = []
        self._state_unsub = None

    async def async_start(self) -> None:
        data = await self._store.async_load() or {}
        now = dt_util.utcnow()
        for eid, t in (data.get("timers") or {}).items():
            end = dt_util.parse_datetime(t.get("end") or "")
            if end is None:
                continue
            if end <= now:
                # Während HA aus war abgelaufen: jetzt ausschalten.
                self.hass.async_create_task(self._turn("off", eid))
                continue
            self.timers[eid] = t
            self._arm(eid, end)
        self._watch_states()
        self._unsubs.append(async_track_time_change(self.hass, self._tick, second=0))
        await self._save()

    @callback
    def async_stop(self) -> None:
        for h in self._handles.values():
            h()
        self._handles = {}
        for u in self._unsubs:
            u()
        self._unsubs = []
        if self._state_unsub:
            self._state_unsub()
            self._state_unsub = None

    def state(self) -> dict[str, Any]:
        return {"timers": self.timers}

    async def async_set(self, entity_id: str, minutes: int) -> None:
        minutes = max(1, min(MAX_MINUTES, int(minutes)))
        end = dt_util.utcnow() + timedelta(minutes=minutes)
        self._cancel_handle(entity_id)
        self.timers[entity_id] = {"end": end.isoformat(), "minutes": minutes}
        self._arm(entity_id, end)
        self._watch_states()
        await self._save()
        await self._turn("on", entity_id)

    async def async_cancel(self, entity_id: str, turn_off: bool) -> None:
        self._cancel_handle(entity_id)
        self.timers.pop(entity_id, None)
        self._watch_states()
        await self._save()
        if turn_off:
            await self._turn("off", entity_id)

    # ---------- intern ----------

    def _arm(self, entity_id: str, end: datetime) -> None:
        @callback
        def fire(_now: datetime) -> None:
            self._handles.pop(entity_id, None)
            self.timers.pop(entity_id, None)
            self._watch_states()
            self.hass.async_create_task(self._expire(entity_id))

        self._handles[entity_id] = async_track_point_in_utc_time(self.hass, fire, end)

    async def _expire(self, entity_id: str) -> None:
        await self._save()
        await self._turn("off", entity_id)

    def _cancel_handle(self, entity_id: str) -> None:
        h = self._handles.pop(entity_id, None)
        if h:
            h()

    @callback
    def _watch_states(self) -> None:
        if self._state_unsub:
            self._state_unsub()
            self._state_unsub = None
        if self.timers:
            self._state_unsub = async_track_state_change_event(self.hass, list(self.timers), self._state_event)

    @callback
    def _state_event(self, event: Event) -> None:
        """Von Hand ausgeschaltet: Timer verfällt."""
        new = event.data.get("new_state")
        eid = event.data.get("entity_id")
        if new is not None and new.state == "off" and eid in self.timers:
            self._cancel_handle(eid)
            self.timers.pop(eid, None)
            self._watch_states()
            self.hass.async_create_task(self._save())

    @callback
    def _tick(self, now: datetime) -> None:
        devices = (self.settings.data or {}).get("devices") or {}
        local = dt_util.as_local(now)
        for cfg in devices.values():
            plan = (cfg or {}).get("plan")
            edge = plan_edges(plan, local) if plan else None
            if edge and plan.get("entity_id"):
                self.hass.async_create_task(self._turn(edge, plan["entity_id"]))

    async def _turn(self, action: str, entity_id: str) -> None:
        domain = entity_id.split(".", 1)[0]
        service = "turn_on" if action == "on" else "turn_off"
        if domain == "valve":
            service = "open_valve" if action == "on" else "close_valve"
        try:
            await self.hass.services.async_call(domain, service, {"entity_id": entity_id}, blocking=True)
        except Exception:  # noqa: BLE001 – ein Fehler soll die übrigen Timer nicht stoppen
            _LOGGER.exception("Schalten fehlgeschlagen (%s %s)", entity_id, action)

    async def _save(self) -> None:
        await self._store.async_save({"timers": self.timers})
        async_dispatcher_send(self.hass, SIGNAL_TIMERS_UPDATED)

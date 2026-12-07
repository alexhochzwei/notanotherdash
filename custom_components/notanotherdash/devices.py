"""Timer, Zeitpläne und Neustarts für Schaltsteckdosen und Ventile.

Läuft in der Integration, damit ein Gerät auch dann schaltet, wenn kein Dashboard offen ist.

- Timer: ``set(entity_id, minutes)`` schaltet ein und nach Ablauf aus. Wird das Gerät vorher
  von Hand ausgeschaltet, verfällt der Timer. Die Timer überstehen einen Neustart von HA.
- Zeitplan: in den Einstellungen unter ``devices[<device_id>].plan`` als
  ``{"entity_id", "on": "HH:MM", "hours": n, "active": bool}``. Geschaltet wird an den Grenzen
  (Ein-Uhrzeit, Ein-Uhrzeit + Stunden). Verpasste Grenzen werden nachgeholt: beim Start von HA,
  nach einer Änderung des Plans und sobald ein nicht erreichbares Gerät wieder da ist.
  Dazwischen bleibt Schalten von Hand unangetastet.
- Neustart: aus, warten, wieder an. Ein unterbrochener Neustart wird beim Start von HA beendet.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import datetime, timedelta
from typing import Any

from homeassistant.const import STATE_UNAVAILABLE, STATE_UNKNOWN
from homeassistant.core import Event, HomeAssistant, callback
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.event import (
    async_track_point_in_utc_time,
    async_track_state_change_event,
    async_track_time_change,
)
from homeassistant.helpers.start import async_at_started
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from .const import SIGNAL_TIMERS_UPDATED, STORAGE_VERSION, TIMER_STORAGE_KEY
from .plan import plan_edges, plan_target, plan_window  # noqa: F401 – plan_edges auch für Tests

_LOGGER = logging.getLogger(__name__)

MAX_MINUTES = 24 * 60
ON_STATES = ("on", "open", "opening")


class DeviceTimers:
    """Timer (einmalig), Zeitpläne (täglich) und Neustarts für Schalter."""

    def __init__(self, hass: HomeAssistant, settings) -> None:
        self.hass = hass
        self.settings = settings  # SettingsStore
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, TIMER_STORAGE_KEY)
        self.timers: dict[str, dict[str, Any]] = {}  # entity_id -> {"end": iso, "minutes": n}
        self.restarts: set[str] = set()  # Geräte, die gerade für einen Neustart aus sind
        self._handles: dict[str, Any] = {}
        self._unsubs: list = []
        self._state_unsub = None
        self._pending: dict[str, str] = {}  # entity_id -> "on"/"off": Grenze verpasst, Gerät war nicht erreichbar
        self._plans: dict[str, Any] = {}  # letzter Stand der Pläne, um Änderungen zu erkennen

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
        # Neustart, der durch einen HA-Neustart unterbrochen wurde: wieder einschalten.
        for eid in data.get("restarts") or []:
            self._pending[eid] = "on"
        self._plans = self._current_plans()
        self._watch_states()
        self._unsubs.append(async_track_time_change(self.hass, self._tick, second=0))
        self._unsubs.append(async_at_started(self.hass, self._started))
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
        return {"timers": self.timers, "restarts": sorted(self.restarts)}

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

    async def async_restart(self, entity_id: str, seconds: int) -> None:
        """Aus, ``seconds`` warten, wieder an. Läuft im Hintergrund weiter."""
        if entity_id in self.restarts:
            return
        self._cancel_handle(entity_id)
        self.timers.pop(entity_id, None)
        self.restarts.add(entity_id)
        await self._save()

        async def run() -> None:
            try:
                await self._turn("off", entity_id)
                await asyncio.sleep(max(1, min(300, int(seconds))))
                await self._turn("on", entity_id)
            finally:
                self.restarts.discard(entity_id)
                await self._save()

        self.hass.async_create_background_task(run(), f"notanotherdash restart {entity_id}")

    @callback
    def settings_changed(self) -> None:
        """Geänderte oder neue Zeitpläne gleich auf ihren Soll-Zustand bringen."""
        plans = self._current_plans()
        for key, plan in plans.items():
            if plan != self._plans.get(key):
                self._enforce(plan)
        self._plans = plans

    # ---------- intern ----------

    def _current_plans(self) -> dict[str, Any]:
        devices = (self.settings.data or {}).get("devices") or {}
        return {key: dict(cfg["plan"]) for key, cfg in devices.items() if isinstance(cfg, dict) and isinstance(cfg.get("plan"), dict)}

    @callback
    def _started(self, _hass: HomeAssistant) -> None:
        """HA ist hochgefahren: Pläne nachziehen, die während der Auszeit eine Grenze hatten."""
        for plan in self._current_plans().values():
            self._enforce(plan)
        self._retry_pending()

    @callback
    def _enforce(self, plan: dict) -> None:
        eid = plan.get("entity_id")
        target = plan_target(plan, dt_util.now())
        if eid and target:
            self._apply(eid, target)

    @callback
    def _apply(self, entity_id: str, action: str) -> None:
        """Schalten, falls nötig. Ist das Gerät nicht erreichbar, später nachholen."""
        state = self.hass.states.get(entity_id)
        if state is None or state.state in (STATE_UNAVAILABLE, STATE_UNKNOWN):
            self._pending[entity_id] = action
            return
        self._pending.pop(entity_id, None)
        if (state.state in ON_STATES) != (action == "on"):
            self.hass.async_create_task(self._turn(action, entity_id))

    @callback
    def _retry_pending(self) -> None:
        for eid, action in list(self._pending.items()):
            self._apply(eid, action)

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
        local = dt_util.as_local(now)
        for plan in self._current_plans().values():
            edge = plan_edges(plan, local)
            if edge and plan.get("entity_id"):
                self._apply(plan["entity_id"], edge)
        self._retry_pending()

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
        await self._store.async_save({"timers": self.timers, "restarts": sorted(self.restarts)})
        async_dispatcher_send(self.hass, SIGNAL_TIMERS_UPDATED)

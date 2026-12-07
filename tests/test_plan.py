"""Tests für die reine Logik in plan.py (ohne Home Assistant): pytest tests/"""

import importlib.util
from datetime import datetime
from pathlib import Path

_spec = importlib.util.spec_from_file_location(
    "nad_plan", Path(__file__).parent.parent / "custom_components" / "notanotherdash" / "plan.py"
)
plan = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(plan)


def at(h, m=0):
    return datetime(2026, 12, 7, h, m)


def test_parse_time():
    assert plan.parse_time("08:30") == (8, 30)
    assert plan.parse_time("8:05:00") == (8, 5)
    assert plan.parse_time("24:00") is None
    assert plan.parse_time(None) is None
    assert plan.parse_time("abc") is None


def test_window_over_midnight():
    assert plan.plan_window({"on": "08:00", "hours": 18}) == (480, 120)
    assert plan.plan_window({"on": "06:00", "hours": 16}) == (360, 1320)


def test_window_rejects_bad_plans():
    assert plan.plan_window({"on": "08:00", "hours": 0}) is None
    assert plan.plan_window({"on": "08:00", "hours": 24}) is None
    assert plan.plan_window({"on": "x", "hours": 12}) is None
    assert plan.plan_window({"on": "08:00", "hours": 12, "active": False}) is None
    assert plan.plan_window(None) is None


def test_edges_only_on_the_minute():
    p = {"on": "08:00", "hours": 18}
    assert plan.plan_edges(p, at(8)) == "on"
    assert plan.plan_edges(p, at(2)) == "off"
    assert plan.plan_edges(p, at(8, 1)) is None
    assert plan.plan_edges(dict(p, active=False), at(8)) is None


def test_target_inside_and_outside_window():
    day = {"on": "06:00", "hours": 16}  # 06:00–22:00
    assert plan.plan_target(day, at(6)) == "on"
    assert plan.plan_target(day, at(21, 59)) == "on"
    assert plan.plan_target(day, at(22)) == "off"
    assert plan.plan_target(day, at(3)) == "off"
    night = {"on": "08:00", "hours": 18}  # 08:00–02:00
    assert plan.plan_target(night, at(23)) == "on"
    assert plan.plan_target(night, at(1, 59)) == "on"
    assert plan.plan_target(night, at(2)) == "off"
    assert plan.plan_target(night, at(7, 59)) == "off"
    assert plan.plan_target(dict(night, active=False), at(23)) is None


def test_merge_settings_only_touches_given_keys():
    data = {"tint": "plum", "gas_entity": "sensor.gas", "devices": {"a": {"icon": "tv"}, "b": {"tile": False}}}
    out = plan.merge_settings(data, {"tint": "forest"})
    assert out == {"tint": "forest", "gas_entity": "sensor.gas", "devices": data["devices"]}
    assert data["tint"] == "plum"  # Eingabe bleibt unverändert


def test_merge_settings_none_deletes():
    assert plan.merge_settings({"a": 1, "b": 2}, {"a": None}) == {"b": 2}


def test_merge_settings_devices_per_device():
    data = {"devices": {"a": {"icon": "tv"}, "b": {"tile": False}}}
    out = plan.merge_settings(data, {"devices": {"a": {"icon": "plug"}, "c": {"energy": False}}})
    assert out["devices"] == {"a": {"icon": "plug"}, "b": {"tile": False}, "c": {"energy": False}}
    assert plan.merge_settings(data, {"devices": {"b": None}})["devices"] == {"a": {"icon": "tv"}}
    assert data["devices"]["a"] == {"icon": "tv"}

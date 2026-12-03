import json
import threading
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

import pytest
from fastapi.testclient import TestClient

from pipeline import direction, lookup, review, server

PLAYBOOK = review.load_playbook()
RULES = PLAYBOOK["by_id"]["unexpected_drone_link"]["first_step_by_direction"]


def threat(**overrides):
    base = {
        "id": "argus-1",
        "band": "5.8 GHz",
        "protocol": "DJI-type control/video link",
        "position": {"east_m": 400.0, "north_m": 420.0},
        "direction": "northeast",
        "bearing_deg": 44,
        "distance_m": 600,
        "distance_band": "medium",
        "distance_text": "about 600 m",
        "trend": "closer",
        "trend_text": "getting closer",
        "uncertainty_m": 40,
        "how_located": "bearings from 2 soldiers' gear crossing",
        "method": "crossed",
        "precision_note": "Bearings from different spots cross here, so it's fairly tight.",
        "sources": ["EW-1 (backpack): bearing 44°"],
        "actions": [{"kind": "alert", "text": "Take cover now.", "detail": "A drone is close."}],
        "ellipse": {"a": 40, "b": 20, "rot": 10},
    }
    return {**base, **overrides}


PICTURE = {"you": {"callsign": "RIFLE-2", "kit": "wearable drone detector"}, "squad": [], "threats": [threat()]}


# --- The playbook rules -------------------------------------------------------------------


@pytest.mark.parametrize(
    ("band", "trend", "expected"),
    [
        ("medium", "closer", "Take cover, report it, stay put."),
        ("far", "closer", "Take cover, report it, stay put."),
        ("near", "steady", "Take cover, report it, stay put."),
        ("near", "unknown", "Take cover, report it, stay put."),
        ("medium", "away", "Report it, keep Argus running."),
        ("far", "away", "Report it, keep Argus running."),
        ("far", "steady", "Report it."),
        ("medium", "steady", None),
        ("far", "unknown", None),
    ],
)
def test_distance_band_and_trend_pick_the_first_step(band, trend, expected):
    assert direction.first_step({"distance_band": band, "trend": trend}, RULES) == expected


def test_summary_carries_every_field_the_app_shows():
    found = direction.summarize(PICTURE, RULES)
    assert found["available"] is True and found["simulated"] is True
    (entry,) = found["threats"]
    for key in direction.FIELDS:
        assert entry[key] == PICTURE["threats"][0][key]
    assert entry["direction_short"] == "NE"
    assert entry["first_step"] == "Take cover, report it, stay put."
    assert entry["band_hz"] == [5.645e9, 5.945e9]
    assert entry["actions"] == [{"kind": "alert", "text": "Take cover now.", "detail": "A drone is close."}]
    assert direction.row_text(entry) == "NE · about 600 m · getting closer"


def test_a_presence_only_threat_reads_cleanly():
    unknown = threat(direction="unknown", position=None, distance_text="unknown (detection only)", trend="unknown",
                     trend_text="still checking", distance_band="unknown")
    entry = direction.summarize({"threats": [unknown]}, RULES)["threats"][0]
    assert entry["direction_short"] is None and "position" not in entry
    assert direction.row_text(entry) == "unknown (detection only) · still checking"


def test_band_matching():
    entry = direction.summarize(PICTURE, RULES)["threats"][0]
    assert direction.matches(entry, 5.78e9)
    assert not direction.matches(entry, 2.44e9)
    assert direction.band_key("900 MHz") == "900" and direction.band_key("70 cm") is None


# --- Review cards ---------------------------------------------------------------------------

DRONE = {"id": "d", "center_frequency_hz": 5.78e9, "bandwidth_hz": 10e6, "hopping": True, "remote_id": False}


def drone_facts(profile="commercial_ship"):
    bands, site = lookup.for_profile(profile)
    return review.signal_facts(DRONE, lookup.check(DRONE, bands, site), bands, site)


def test_a_drone_card_takes_its_first_step_from_the_simulation():
    summary = direction.summarize(PICTURE, RULES)
    card = review.build_card(drone_facts(), "commercial_ship", direction=summary)
    plain = review.build_card(drone_facts(), "commercial_ship")
    assert card["do_now"] == ["Take cover, report it, stay put."] + plain["do_now"]
    assert card["direction"] == {
        "text": "NE · about 600 m · getting closer",
        "how_located": "bearings from 2 soldiers' gear crossing",
        "uncertainty_m": 40,
        "simulated": True,
    }
    chars = {item["id"]: item["value"] for item in card["characteristics"]}
    assert chars["direction"] == "NE · about 600 m · getting closer (simulated)"
    assert "direction" not in plain and "direction" not in {item["id"] for item in plain["characteristics"]}


def test_no_rule_keeps_the_playbook_first_step():
    summary = direction.summarize({"threats": [threat(trend="steady", trend_text="holding about the same distance", distance_band="medium")]}, RULES)
    card = review.build_card(drone_facts(), "commercial_ship", direction=summary)
    assert card["do_now"] == PLAYBOOK["by_id"]["unexpected_drone_link"]["do_now"]["commercial_ship"]
    assert card["direction"]["text"] == "NE · about 600 m · holding about the same distance"


def test_a_drone_in_another_band_gets_no_direction():
    summary = direction.summarize({"threats": [threat(band="2.4 GHz")]}, RULES)
    assert "direction" not in review.build_card(drone_facts(), "commercial_ship", direction=summary)


def test_with_the_simulation_off_cards_are_unchanged():
    off = direction.summarize(None)
    assert off == {"available": False}
    assert review.build_card(drone_facts(), "commercial_ship", direction=off) == review.build_card(
        drone_facts(), "commercial_ship"
    )


# --- "Find the device" for ships ---------------------------------------------------------------

LIST = {"name": "Bridge laptop", "low_hz": 2400e6, "high_hz": 2401e6, "source": "list.json"}
BT = {"id": "bt", "center_frequency_hz": 2426e6, "bandwidth_hz": 1e6, "modulation": "GFSK", "hopping": True,
      "signal_class": "bluetooth", "class_confidence": 0.9}


def device_card(profile, **extra):
    bands, site = lookup.for_profile(profile, emitters=[LIST])
    observation = {**BT, **extra}
    facts = review.signal_facts(observation, lookup.check(observation, bands, site), bands, site)
    return review.build_card(facts, profile)


def test_a_ship_gets_the_find_the_device_walk_on_a_live_signal():
    walk = device_card("commercial_ship", level_db=-58.0)["walk"]
    assert walk["title"] == "Find the device"
    assert walk["steps"][1] == "Stronger means closer: keep going the way it rises."
    assert walk["signal"] == {"frequency_hz": 2426e6, "label": "bluetooth", "level_db": -58.0}


def test_no_walk_without_a_live_level_or_for_a_military_site():
    assert device_card("commercial_ship")["walk"] is None  # a recording: no live level
    assert device_card("military_site_survey", level_db=-58.0)["walk"] is None


# --- GET /direction -----------------------------------------------------------------------------


@pytest.fixture
def sim():
    """A stand-in for direction-sim's /picture on a free local port."""

    class Handler(BaseHTTPRequestHandler):
        def do_GET(self):
            body = json.dumps(PICTURE).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.end_headers()
            self.wfile.write(body)

        def log_message(self, *args):
            pass

    httpd = ThreadingHTTPServer(("127.0.0.1", 0), Handler)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    yield f"http://127.0.0.1:{httpd.server_address[1]}/picture"
    httpd.shutdown()


def test_direction_with_the_simulation_running(sim, monkeypatch):
    monkeypatch.setenv("ARGUS_DIRECTION_URL", sim)
    found = TestClient(server.app).get("/direction").json()
    assert found["available"] is True
    assert found["threats"][0]["direction"] == "northeast"
    assert found["threats"][0]["first_step"] == "Take cover, report it, stay put."


def test_direction_with_the_simulation_off(monkeypatch):
    monkeypatch.setenv("ARGUS_DIRECTION_URL", "http://127.0.0.1:9/picture")
    res = TestClient(server.app).get("/direction")
    assert res.status_code == 200 and res.json() == {"available": False}


@pytest.mark.parametrize("body", [b"not json", b"[1, 2]", b'{"threats": "many"}'])
def test_an_odd_answer_counts_as_off(monkeypatch, body):
    class Fake:
        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def read(self, *args):
            return body

    monkeypatch.setattr(direction.urllib.request, "urlopen", lambda *args, **kwargs: Fake())
    assert direction.fetch() is None
    assert server._direction() == {"available": False}


# --- The Direction tab's map, and live pages staying live --------------------------------------

MAPPED = {
    "you": {"callsign": "RIFLE-2", "kit": "wearable drone detector", "east_m": 0.0, "north_m": 0.0, "heading_deg": 30},
    "squad": [
        {"callsign": "EW-1", "kit": "EW backpack", "east_m": -69.3, "north_m": 40.0, "heading_deg": 30},
        {"callsign": "DF-4", "kit": "handheld direction finder", "east_m": 138.6, "north_m": -80.0, "heading_deg": 30},
    ],
    "threats": [
        threat(
            pilot={"east_m": 900.0, "north_m": 950.0, "distance_text": "about 1300 m", "direction": "northeast"},
            bearings=[{"callsign": "EW-1", "from": {"east_m": -69.3, "north_m": 40.0}, "bearing_deg": 44.5, "sigma_deg": 3.0}],
        )
    ],
}


def test_the_map_gets_squad_positions_bearings_ellipse_and_pilot():
    found = direction.summarize(MAPPED, RULES)
    assert found["you"] == {"callsign": "RIFLE-2", "kit": "wearable drone detector", "east_m": 0.0, "north_m": 0.0, "heading_deg": 30}
    assert [(m["callsign"], m["kit"], m["east_m"], m["north_m"]) for m in found["squad"]] == [
        ("EW-1", "EW backpack", -69.3, 40.0),
        ("DF-4", "handheld direction finder", 138.6, -80.0),
    ]
    (entry,) = found["threats"]
    assert entry["ellipse"] == {"a": 40, "b": 20, "rot": 10}
    assert entry["pilot"] == {"east_m": 900.0, "north_m": 950.0, "distance_text": "about 1300 m", "direction": "northeast"}
    assert entry["bearings"] == [{"callsign": "EW-1", "from": {"east_m": -69.3, "north_m": 40.0}, "bearing_deg": 44.5, "sigma_deg": 3.0}]


def test_an_older_picture_without_positions_still_works():
    found = direction.summarize(PICTURE, RULES)
    assert found["you"] == {"callsign": "RIFLE-2", "kit": "wearable drone detector"}
    assert found["squad"] == [] and found["threats"][0]["bearings"] == []
    assert found["threats"][0]["pilot"] is None


def test_juans_layer_publishes_positions_and_bearings():
    import sys
    from pathlib import Path

    sim_root = Path(__file__).resolve().parents[1] / "direction-sim"
    sys.path.insert(0, str(sim_root))
    try:
        from sim.field_demo import build, tick
    finally:
        sys.path.remove(str(sim_root))
    _cfg, squad, layer, _ = build()
    start = 1_790_000_000.0
    for step in range(60):
        picture, _truth = tick(squad, layer, start + step)
    assert {"callsign", "kit", "east_m", "north_m", "heading_deg"} <= set(picture["you"])
    assert picture["you"]["east_m"] == 0.0 and len(picture["squad"]) == 3
    assert all({"east_m", "north_m"} <= set(member) for member in picture["squad"])
    for found in picture["threats"]:
        assert {"band", "protocol", "direction", "distance_text", "trend", "actions"} <= set(found)  # Juan's fields stay
        for line in found["bearings"]:
            assert 0 <= line["bearing_deg"] < 360 and {"east_m", "north_m"} <= set(line["from"])
    # One sensor row per squad member, each emulated, with its status and what it gives.
    rows = picture["sensors"]
    assert [row["kit"] for row in rows] == ["backpack", "wearable", "wearable", "handheld"]
    assert [row["you"] for row in rows] == [False, True, False, False]
    assert all(row["status"] == "connected" and row["emulated"] and row["battery_pct"] is None for row in rows)
    assert {row["provides"] for row in rows} == {"decoded drone and pilot", "presence only", "bearing"}
    assert direction.summarize(picture, RULES)["sensors"][0]["callsign"] == rows[0]["callsign"]


def test_sensor_rows_pass_through_and_a_strange_status_reads_offline():
    picture = {**MAPPED, "sensors": [
        {"callsign": "EW-1", "kit": "backpack", "kit_label": "EW backpack", "provides": "decoded drone and pilot",
         "status": "stale", "last_heard_s": 12.0, "drone_rssi_dbm": -71.0, "battery_pct": None},
        {"callsign": "DF-4", "kit": "handheld", "status": "?", "last_heard_s": 90.0},
    ]}
    rows = direction.summarize(picture, RULES)["sensors"]
    assert rows[0]["status"] == "stale" and rows[0]["drone_rssi_dbm"] == -71.0 and rows[0]["emulated"] is True
    assert rows[1]["status"] == "offline"
    assert direction.summarize(PICTURE, RULES)["sensors"] == []


def test_live_review_cards_never_use_the_simulation(monkeypatch):
    from pipeline import live_risk

    monkeypatch.setattr(direction, "fetch", lambda *args, **kwargs: MAPPED)
    monkeypatch.setattr(server, "_active", None)
    snapshot = {
        "listening": True,
        "source": "radio",
        "stops": [{"name": "5.8 GHz", "frequency_hz": 5.8e9, "seen": [], "wifi": None, "signals": [
            # Above 5 GHz Wi-Fi, so it only fits a drone video link: a "Possible drone" card.
            {"frequency_hz": 5.917e9, "bandwidth_hz": 8e6, "snr_db": 20, "class": "unknown", "confidence": 0.3,
             "rule_class": "", "level_db": None, "distance": ""}]}],
        "alerts": [],
    }
    monkeypatch.setattr(server._live, "snapshot", lambda: snapshot)
    monkeypatch.setattr(server, "_device_clock", live_risk.DeviceClock())
    client = TestClient(server.app)
    assert client.post("/live/role", json={"profile": "commercial_ship"}).status_code == 200
    assert client.get("/direction").json()["available"] is True  # the simulation is "running"
    signal_id = next(iter(server._signals))
    card = client.post("/review", json={"signal_id": signal_id, "profile": {"id": "commercial_ship"}}).json()["card"]
    assert card["review_id"] == "unexpected_drone_link"
    assert "direction" not in card
    assert all(item["id"] != "direction" for item in card["characteristics"])
    assert "Take cover, report it, stay put." not in card["do_now"]

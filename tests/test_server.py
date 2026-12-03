import json

import pytest
from fastapi.testclient import TestClient

from pipeline import lookup, server, signal_classifier
from pipeline import review as review_module


def heard(frequency_mhz, label, confidence=0.9, width_mhz=1.0):
    return {
        "frequency_hz": frequency_mhz * 1e6,
        "bandwidth_hz": width_mhz * 1e6,
        "snr_db": 20.0,
        "class": label,
        "confidence": confidence,
        "rule_class": "",
        "level_db": None,
        "distance": "",
    }


def snapshot(*signals):
    return {
        "listening": True,
        "source": "radio",
        "stops": [{"name": "2.4 GHz", "frequency_hz": 2440e6, "seen": [], "wifi": {"frames": 0}, "signals": list(signals)}],
        "alerts": [],
    }


# A Bluetooth device that is not on the ship's authorised-devices list: it gets a review card.
STRANGER = "2.4 GHz:2426.0:bluetooth"
KNOWN = [{"name": "list.json", "text": json.dumps([{"name": "Bridge laptop", "low_mhz": 2400, "high_mhz": 2401}])}]


@pytest.fixture
def client(monkeypatch):
    monkeypatch.setattr(server, "_active", None)
    monkeypatch.setattr(server, "_signals", {})
    monkeypatch.setitem(server._live_role, "profile", None)
    monkeypatch.setitem(server._live_role, "setup", {})
    monkeypatch.setitem(server._live_role, "emitters", [])
    monkeypatch.setattr(server._live, "snapshot", lambda: snapshot(heard(2426, "bluetooth")))
    return TestClient(server.app)


def listen_as(client, profile="commercial_ship"):
    """Make the fake live snapshot the current result, checked for `profile`."""
    res = client.post("/live/role", json={"profile": profile, "emitters": KNOWN})
    assert res.status_code == 200
    return res.json()


def test_health(client):
    assert client.get("/health").json() == {"status": "ok"}


def test_no_context_before_listening(client):
    assert client.get("/context").json() == {"active": False}


def test_listening_activates_the_context_and_clearing_forgets_it(client):
    listen_as(client)
    assert client.get("/context").json()["active"] is True
    assert server._signals
    assert client.delete("/context").json() == {"active": False}
    assert server._signals == {}


def test_a_live_result_says_which_site_files_and_model_it_used(client):
    listen_as(client)
    found = client.get("/context").json()["summary"]["provenance"]
    assert found["versions"]["model"] == signal_classifier.MODEL_DIR.name
    assert found["versions"]["band_table"]


def test_a_live_result_stands_when_the_site_profile_cannot_be_read(client, monkeypatch):
    def broken(**_kwargs):
        raise OSError("gone")

    monkeypatch.setattr(server, "provenance", broken)
    listen_as(client)
    assert client.get("/context").json()["summary"]["provenance"] is None


def test_the_scan_endpoints_are_gone(client):
    for path in ("/scan", "/classify", "/reclassify", "/scene"):
        assert client.post(path, json={}).status_code in (404, 405)


SHIP = {"id": "commercial_ship", "fields": {"region": "US waters", "company_cso_phone": "+1 555 0100"}}


def test_profiles_lists_the_roles_ship_first(client):
    found = client.get("/profiles").json()["profiles"]
    assert [entry["id"] for entry in found] == ["commercial_ship", "military_site_survey", "rf_expert"]
    assert [entry["label"] for entry in found] == ["Commercial ship", "Military site survey", "RF expert"]
    assert [field["id"] for field in found[1]["setup_fields"]][:2] == ["site_type", "region"]
    assert "contacts_in_order" not in found[0]
    assert [entry["lands_on"] for entry in found] == ["overview", "overview", "rf"]


def test_review_card_for_an_unknown_device(client):
    listen_as(client)
    res = client.post("/review", json={"signal_id": STRANGER, "profile": SHIP})
    assert res.status_code == 200
    card = res.json()["card"]
    assert card["review_id"] == "unauthorized_device"
    assert card["contacts"][1]["phone"] == "+1 555 0100"


def test_review_needs_a_result(client):
    res = client.post("/review", json={"signal_id": STRANGER, "profile": SHIP})
    assert res.status_code == 400


def test_review_of_a_missing_signal_is_a_404(client):
    listen_as(client)
    assert client.post("/review", json={"signal_id": "zz", "profile": SHIP}).status_code == 404


def test_review_as_another_role_than_the_result_is_a_409(client):
    listen_as(client)
    res = client.post("/review", json={"signal_id": STRANGER, "profile": {"id": "military_site_survey"}})
    assert res.status_code == 409


def test_a_malformed_review_request_is_a_400(client):
    res = client.post("/review", json={"signal_id": STRANGER})
    assert res.status_code == 400 and "profile" in res.json()["error"]


def test_polish_falls_back_when_ollama_is_offline(client, monkeypatch):
    def offline(_prompt, _timeout):
        raise OSError("connection refused")

    monkeypatch.setattr(review_module, "_ask_model", offline)
    monkeypatch.setenv("ARGUS_POLISH", "1")
    listen_as(client)
    plain = client.post("/review", json={"signal_id": STRANGER, "profile": SHIP}).json()["card"]
    tried = client.post("/review", json={"signal_id": STRANGER, "profile": SHIP, "polish": True}).json()["card"]
    assert tried == plain


# --- Setup preview -------------------------------------------------------------------------


def preview(client, profile, fields):
    found = client.post("/contacts", json={"profile": profile, "fields": fields}).json()["contacts"]
    return [(contact["short"], contact["status"]) for contact in found]


def test_the_military_preview_calls_team_leader_then_s6(client):
    assert preview(client, "military_site_survey", {}) == [("Team leader", "not_set_up"), ("S6", "not_set_up")]
    assert preview(client, "military_site_survey", {"team_leader_phone": "+1 555 0101"}) == [
        ("Team leader", "ok"),
        ("S6", "not_set_up"),
    ]


def test_the_ship_preview_follows_the_sea_area_and_flag(client):
    gulf = "Red Sea / Gulf of Aden / Gulf of Oman / Persian Gulf"
    assert preview(client, "commercial_ship", {"region": gulf, "company_cso_phone": "+44 20 7946 0000"}) == [
        ("Officer of the watch", "on_board"),
        ("CSO", "ok"),
        ("UKMTO", "ok"),
        ("NATO Shipping Centre", "ok"),
    ]
    assert [short for short, _ in preview(client, "commercial_ship", {"region": "Baltic", "flag": "USA"})] == [
        "Officer of the watch",
        "CSO",
        "NATO Shipping Centre",
        "NAVCEN",
    ]


def test_the_preview_refuses_an_unknown_role(client):
    assert client.post("/contacts", json={"profile": "pirate"}).status_code == 400


def test_profiles_give_the_setup_sections_in_field_order(client):
    found = {entry["id"]: entry for entry in client.get("/profiles").json()["profiles"]}
    assert [section["title"] for section in found["commercial_ship"]["setup_sections"]] == [
        "Your ship",
        "Where you are",
        "Who to call",
        "Your sensor",
    ]
    for entry in found.values():
        # Every role is asked which antenna it uses; omnidirectional unless they say otherwise.
        (antenna,) = [field for field in entry["setup_fields"] if field["id"] == "antenna"]
        assert antenna["options"] == ["Omnidirectional", "Directional (patch / Yagi)", "4-antenna array"]
        assert antenna["default"] == "Omnidirectional"
        listed = [field for section in entry["setup_sections"] for field in section["fields"]]
        assert sorted(listed) == sorted(field["id"] for field in entry["setup_fields"])
        assert all(field["hint"] for field in entry["setup_fields"])


def test_model_health_returns_the_class_table_and_radios(client):
    res = client.get("/model-health")
    assert res.status_code == 200
    data = res.json()
    found = data["reliability"]
    assert found["model"]["path"] == "models/signal-classifier/"
    assert found["classes"]["bluetooth"]["tier"] == "well_tested"
    assert {radio["id"] for radio in data["radios"]["radios"]} == {"hackrf_one"}
    assert found["headline"]["lab_stress_accuracy"] == 0.851
    assert found["previous_model"]["window_accuracy"] == 0.9144
    assert data["known_issues"]["source"].startswith("Gabriel's PR #17 notes")



def test_bands_lists_what_to_watch_at_this_site(client):
    res = client.get("/bands")
    assert res.status_code == 200
    data = res.json()
    assert data["site"] == lookup.load_site()["name"]
    assert data["bands"][0]["priority"] in ("restricted", "any_signal")
    assert {"id", "name", "low_hz", "high_hz", "priority", "why"} <= set(data["bands"][0])

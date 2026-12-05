"""The judge (judge/): a blue, white or red verdict per live signal, and live jamming in the report.

Rows are built the way the live radio builds them (pipeline/live_risk.py), and the judge
reads the repository's own files: the classifier's meta.json, model_reliability.json and the
site check's band table.
"""

import json
from pathlib import Path

import pytest

import judge
from judge import evidence
from judge.rules import BLUE, RED, WHITE, more_cautious
from pipeline import live_risk, lookup, review
from pipeline.lookup import EXPECTED, REVIEW, UNKNOWN

ROOT = Path(__file__).resolve().parent.parent
META = json.loads((ROOT / "models" / "signal-classifier" / "meta.json").read_text())
RELIABILITY = json.loads((ROOT / "data" / "context" / "model_reliability.json").read_text())
BANDS, SITE = lookup.for_profile(None)


class Clock:
    def __init__(self):
        self.now = 0.0

    def __call__(self):
        return self.now


def heard(frequency_mhz, label, confidence=0.9, width_mhz=1.0, rule_class=""):
    return {
        "frequency_hz": frequency_mhz * 1e6,
        "bandwidth_hz": width_mhz * 1e6,
        "snr_db": 20.0,
        "class": label,
        "confidence": confidence,
        "rule_class": rule_class,
        "level_db": None,
        "distance": "",
    }


def stop(name, frequency_mhz, *signals, wifi_frames=0, seen=()):
    return {"name": name, "frequency_hz": frequency_mhz * 1e6, "span_hz": 20e6, "seen": list(seen),
            "wifi": {"frames": wifi_frames}, "signals": list(signals)}


def snapshot(*stops, alerts=()):
    return {"listening": True, "source": "radio", "stops": list(stops), "alerts": list(alerts)}


def facts_for(signal, stop_name="2.4 GHz", stop_mhz=2440, wifi_frames=0, profile=None, emitters=None):
    _, facts = live_risk.build(snapshot(stop(stop_name, stop_mhz, signal, wifi_frames=wifi_frames)),
                               live_risk.DeviceClock(Clock()), profile, emitters=emitters)
    (only,) = facts.values()
    return only


# --- What the judge reads ------------------------------------------------------------------


def test_the_threshold_and_tiers_come_from_the_repository_files():
    assert evidence.threshold() == META["threshold"]
    for name, entry in RELIABILITY["classes"].items():
        assert evidence.tier(name) == entry["tier"]


def test_service_classes_map_to_modulations_the_band_table_uses():
    names = {modulation for band in BANDS for modulation in band["modulations"]}
    for label in evidence.SERVICE_CLASSES:
        found = evidence.modulations_of(label)
        assert found, label
        assert found <= names, (label, found)
    assert evidence.modulations_of("qam") == set()  # a modulation, not a service: no band claim


# --- The rules, one by one, on live rows ---------------------------------------------------


def test_blue_for_a_named_signal_that_fits_an_expected_band():
    facts = facts_for(heard(2426, "bluetooth"))
    assert facts["group"] == EXPECTED
    assert facts["judge_verdict"]["disposition"] == BLUE
    assert facts["agree"] is True and facts["combined"] == EXPECTED
    assert facts["judge"].startswith("Blue (expected here):")


def test_the_site_check_calls_an_unknown_signal_normal_but_the_judge_never_makes_it_blue():
    facts = facts_for(heard(2426, "unknown", confidence=0.31))
    assert facts["group"] == EXPECTED  # the site check reads frequency and width only
    verdict = facts["judge_verdict"]
    assert (verdict["disposition"], verdict["rule_id"]) == (WHITE, "below-threshold")
    assert facts["agree"] is False and facts["combined"] == UNKNOWN


def test_confidence_under_the_classifier_threshold_is_white():
    facts = facts_for(heard(2426, "bluetooth", confidence=META["threshold"] - 0.01))
    assert facts["judge_verdict"]["rule_id"] == "below-threshold"


@pytest.mark.parametrize("label", sorted(set(RELIABILITY["model"]["classes"]) - {"noise"}))
def test_no_class_is_ever_blue_below_the_threshold(label):
    for mhz in (98.0, 433.92, 915.0, 2130.0, 2426.0, 2437.0):
        facts = facts_for(heard(mhz, label, confidence=0.2), stop_mhz=mhz)
        assert facts["judge_verdict"]["disposition"] != BLUE, (label, mhz)


def test_red_follows_the_site_check_on_gps():
    facts = facts_for(heard(1575.42, "unknown", width_mhz=2), stop_mhz=1575.42)
    assert facts["group"] == REVIEW
    assert facts["judge_verdict"]["disposition"] == RED
    assert facts["agree"] is True and facts["combined"] == REVIEW


def test_not_in_profile_when_the_site_check_finds_no_band():
    facts = facts_for(heard(1450.1, "carrier", width_mhz=0.01), stop_mhz=1450)
    assert facts["group"] == UNKNOWN
    assert facts["judge_verdict"]["rule_id"] == "not-in-profile"
    assert facts["agree"] is True


def test_a_label_that_does_not_fit_its_band_is_white():
    facts = facts_for(heard(98.7, "wifi", width_mhz=0.2), stop_name="FM radio", stop_mhz=98)
    assert facts["group"] == EXPECTED  # fits the FM band by frequency and width
    assert facts["judge_verdict"]["rule_id"] == "label-does-not-fit-band"
    assert "FM radio broadcast" in facts["judge"]


def test_a_device_on_the_sites_own_list_is_not_second_guessed_by_band():
    emitter = [{"name": "Plant link", "low_hz": 98.6e6, "high_hz": 98.8e6, "source": "list.json"}]
    facts = facts_for(heard(98.7, "wifi", width_mhz=0.2), stop_mhz=98, emitters=emitter)
    assert facts["title"] == "Known at this site"
    assert facts["judge_verdict"]["rule_id"] != "label-does-not-fit-band"


def test_model_and_band_rule_disagreeing_is_white():
    facts = facts_for(heard(2130, "qam", width_mhz=10, rule_class="cellular"), stop_mhz=2130)
    assert facts["judge_verdict"]["rule_id"] == "model-and-rule-disagree"
    assert "Cellular (LTE)" in facts["judge"]


def test_a_class_never_tested_is_white():
    assert RELIABILITY["classes"]["carrier"]["tier"] == "not_tested"
    facts = facts_for(heard(433.92, "carrier", width_mhz=0.01), stop_mhz=433.92)
    assert facts["judge_verdict"]["rule_id"] == "class-not-tested"


def test_blue_wifi_says_when_no_frames_were_confirmed():
    without = facts_for(heard(2437, "wifi", width_mhz=20))
    framed = facts_for(heard(2437, "wifi", width_mhz=20), wifi_frames=12)
    assert without["judge_verdict"]["disposition"] == framed["judge_verdict"]["disposition"] == BLUE
    assert "No Wi-Fi frames were confirmed" in without["judge"]
    assert "No Wi-Fi frames" not in framed["judge"]


def test_no_class_is_white():
    facts = review.signal_facts({"id": "x", "center_frequency_hz": 2426e6, "bandwidth_hz": 1e6},
                                lookup.check({"center_frequency_hz": 2426e6, "bandwidth_hz": 1e6}, BANDS, SITE),
                                BANDS, SITE)
    assert judge.judge_signal(facts, BANDS).rule_id == "not-classified"


def test_more_cautious_orders_the_groups():
    assert more_cautious(EXPECTED, UNKNOWN) == UNKNOWN
    assert more_cautious(UNKNOWN, REVIEW) == REVIEW
    assert more_cautious(EXPECTED, EXPECTED) == EXPECTED


# --- Where it shows in the app -------------------------------------------------------------


def test_the_judge_line_shows_on_the_review_card():
    facts = facts_for(heard(1450.1, "bluetooth", width_mhz=1), stop_mhz=1450)
    card = review.build_card(facts, "military_site_survey")
    rows = {row["id"]: row["value"] for row in card["characteristics"]}
    assert rows["judge"].startswith("White (not sure):")


def test_the_current_cards_do_not_change(monkeypatch):
    """The judge adds facts; the site check still decides the card (review.final_verdict)."""
    monkeypatch.setenv("ARGUS_JUDGE", "1")
    on, _ = live_risk.build(snapshot(stop("2.4 GHz", 2440, heard(2426, "unknown", 0.3), heard(1575.42, "unknown"))),
                            live_risk.DeviceClock(Clock()), "commercial_ship")
    monkeypatch.setenv("ARGUS_JUDGE", "0")
    off, facts = live_risk.build(snapshot(stop("2.4 GHz", 2440, heard(2426, "unknown", 0.3), heard(1575.42, "unknown"))),
                                 live_risk.DeviceClock(Clock()), "commercial_ship")
    assert on["risk"]["levels"] == off["risk"]["levels"]
    assert not any("judge" in entry for entry in facts.values())


# --- Jamming ------------------------------------------------------------------------------

JAM_ALERT = {"id": "jamming:Wi-Fi ch 6:2437.000", "kind": "jamming", "severity": "critical", "title": "Possible jamming",
             "reason": "A wide signal is covering this whole band all the time, which shared bands normally do not see.",
             "check_next": "Check.", "stop": "Wi-Fi ch 6", "frequency_hz": 2437e6, "first_seen": "2026-12-05T05:00:00+00:00",
             "last_seen": "2026-12-05T05:01:00+00:00", "active": True}


def test_an_active_jamming_alert_becomes_the_reports_jamming_assessment():
    seen = [{"name": "bluetooth", "passes": 4, "of": 5, "confidence": 0.9, "steady": True},
            {"name": "wifi", "passes": 1, "of": 5, "confidence": 0.6, "steady": False}]
    jammed = stop("Wi-Fi ch 6", 2437, heard(2437, "unknown", 0.3, width_mhz=18), seen=seen)
    report, facts = live_risk.build(snapshot(jammed, alerts=[JAM_ALERT]), live_risk.DeviceClock(Clock()), "military_site_survey")
    assert report["headline"] == "Possible jamming"
    entry = facts["jamming:Wi-Fi ch 6"]
    assert entry["jamming"] is True and entry["id"] == "jamming:Wi-Fi ch 6"
    assert "Bluetooth" in entry["reason"]  # steady before, missing from the latest pass
    assert review.review_id(entry) == "possible_jamming"
    assert report["risk"]["rows"]["urgent"][0]["review_id"] == "possible_jamming"
    assert "noise_rise_db" not in entry  # not measured live


def test_a_cleared_jamming_alert_is_not_an_assessment():
    cleared = {**JAM_ALERT, "active": False}
    assert judge.jamming_assessments(snapshot(stop("Wi-Fi ch 6", 2437), alerts=[cleared])) == []
    other = {**JAM_ALERT, "kind": "unknown"}
    assert judge.jamming_assessments(snapshot(stop("Wi-Fi ch 6", 2437), alerts=[other])) == []


def test_the_jamming_band_is_the_stops_view():
    (assessment,) = judge.jamming_assessments(snapshot(stop("Wi-Fi ch 6", 2437), alerts=[JAM_ALERT]))
    assert assessment["band"] == {"min_hz": 2427e6, "max_hz": 2447e6}


def test_the_service_serves_the_jamming_card_and_the_judge_line(monkeypatch):
    from fastapi.testclient import TestClient

    from pipeline import server

    monkeypatch.setattr(server, "_active", None)
    monkeypatch.setattr(server, "_signals", {})
    monkeypatch.setitem(server._live_role, "profile", None)
    monkeypatch.setitem(server._live_role, "emitters", [])
    jammed = snapshot(stop("Wi-Fi ch 6", 2437, heard(2437, "unknown", 0.3, width_mhz=18)), alerts=[JAM_ALERT])
    monkeypatch.setattr(server._live, "snapshot", lambda: jammed)
    client = TestClient(server.app)
    assert client.post("/live/role", json={"profile": "military_site_survey"}).json()["report"]["headline"] == "Possible jamming"
    card = client.post("/review", json={"signal_id": "jamming:Wi-Fi ch 6", "profile": {"id": "military_site_survey"}}).json()
    assert card["card"]["review_id"] == "possible_jamming"
    rows = {row["id"]: row["value"] for row in card["card"]["characteristics"]}
    assert rows["judge"].startswith("Red (not expected here):")

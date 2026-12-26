import json

import pytest

from pipeline import lookup, review, trace

PLAYBOOK = review.load_playbook()
PROFILES = lookup.load_profiles()
MILITARY, SHIP = "military_site_survey", "commercial_ship"
SITE = {"name": "Test site", "latitude": 41.7, "longitude": -86.24}


def facts_for(observation, profile=MILITARY):
    """Run the real site check for one signal and return its review facts."""
    bands, site = lookup.for_profile(profile)
    return review.signal_facts(observation, lookup.check(observation, bands, site), bands, site)


def card(facts, profile=MILITARY, fields=None):
    return review.build_card(facts, profile, fields or {}, PLAYBOOK, PROFILES, SITE)


GPS = {"id": "g", "center_frequency_hz": 1575.42e6, "bandwidth_hz": 2e6}
DRONE = {"id": "d", "center_frequency_hz": 2442.5e6, "bandwidth_hz": 8e6, "hopping": True, "remote_id": False}
BEACON = {"id": "b", "center_frequency_hz": 406.05e6, "bandwidth_hz": 3e3}
BARRAGE = {"id": "w", "center_frequency_hz": 2441.75e6, "bandwidth_hz": 83.5e6}
AIS_ODD = {"id": "a", "center_frequency_hz": 161.975e6, "bandwidth_hz": 200e3, "modulation": "OFDM"}
RADAR_ODD = {"id": "r", "center_frequency_hz": 1300e6, "bandwidth_hz": 20e3, "modulation": "FM"}
MYSTERY = {"id": "m", "center_frequency_hz": 5.95e9, "bandwidth_hz": 1e6}
WIFI = {"id": "ok", "center_frequency_hz": 2437e6, "bandwidth_hz": 20e6, "modulation": "OFDM", "hopping": False}


# --- Which review --------------------------------------------------------------------------


@pytest.mark.parametrize(
    ("observation", "profile", "expected"),
    [
        (GPS, MILITARY, "gnss_band_signal"),
        (DRONE, MILITARY, "unexpected_drone_link"),
        (BEACON, SHIP, "distress_beacon"),
        (BARRAGE, MILITARY, "possible_jamming"),
        (AIS_ODD, SHIP, "ais_band_anomaly"),
        (RADAR_ODD, MILITARY, "protected_band_activity"),
        ({**MYSTERY, "agree": False}, MILITARY, "layers_disagree"),
        ({**MYSTERY, "signal_class": "lora", "class_confidence": 0.3}, MILITARY, "low_confidence"),
        ({**MYSTERY, "signal_class": "unknown"}, MILITARY, "low_confidence"),
        (MYSTERY, MILITARY, "unknown_signal"),
    ],
)
def test_each_flagged_signal_gets_its_review(observation, profile, expected):
    assert review.review_id(facts_for(observation, profile)) == expected


def test_a_flagged_jamming_assessment_is_possible_jamming():
    bands, _site = lookup.for_profile(None)
    jamming = {"flagged": True, "band": {"min_hz": 902e6, "max_hz": 928e6}, "noise_rise_db": 18.0, "reason": "Noise rose."}
    facts = review.jamming_facts(jamming, bands)
    assert review.review_id(facts) == "possible_jamming"
    built = card(facts)
    assert "across 902-928 MHz ISM band (915 MHz), as" in built["detected"]
    assert {"id": "frequency", "label": "Frequency", "value": "902-928 MHz"} in built["characteristics"]
    assert {"id": "strength_vs_noise", "label": "Strength vs noise", "value": "noise up 18 dB"} in built["characteristics"]


def test_every_playbook_review_is_reachable():
    reached = {
        review.review_id(facts_for(observation, profile))
        for observation, profile in [
            (GPS, MILITARY),
            (DRONE, MILITARY),
            (BEACON, SHIP),
            (BARRAGE, MILITARY),
            (AIS_ODD, SHIP),
            (RADAR_ODD, MILITARY),
            ({**MYSTERY, "agree": False}, MILITARY),
            ({**MYSTERY, "class_confidence": 0.2, "signal_class": "x"}, MILITARY),
            (MYSTERY, MILITARY),
        ]
    }
    reached.add(review.review_id({**facts_for(BT_DEVICE), "authorized_list": True}))
    assert reached == {entry["id"] for entry in PLAYBOOK["reviews"]}


def test_an_expected_signal_has_no_card():
    facts = facts_for(WIFI)
    assert review.review_id(facts) is None
    assert card(facts) is None


def test_a_placeholder_class_is_not_treated_as_a_classifier_result():
    facts = facts_for({**MYSTERY, "signal_class": "unknown", "class_confidence": None, "class_source": "placeholder"})
    assert review.review_id(facts) == "unknown_signal"


def test_a_drone_in_a_safety_band_reads_as_a_drone_first():
    facts = {**facts_for(MYSTERY), "protected": True, "signal_class": "drone_link"}
    assert review.review_id(facts) == "unexpected_drone_link"


# --- The card -------------------------------------------------------------------------------


@pytest.mark.parametrize("profile", [MILITARY, SHIP])
def test_card_has_every_field_in_playbook_order(profile):
    built = card(facts_for(GPS, profile), profile)
    assert built["card_order"] == PLAYBOOK["card_order"]
    for field in PLAYBOOK["card_order"]:
        assert field in built
    entry = PLAYBOOK["by_id"]["gnss_band_signal"]
    assert built["title"] == entry["title"]
    assert built["urgency"] == {"level": "urgent", "label": "Act now"}
    assert built["do_now"] == entry["do_now"][profile]
    assert built["dont"] == entry["dont"]
    assert built["why_it_matters"] == entry["why_it_matters"]
    assert built["report_info"] == entry["report_info"]
    assert "GPS / GNSS L1" in built["reasons"][0]
    assert built["verdict"] == "needs_review" and built["polished"] is False


def test_the_two_profiles_get_their_own_steps():
    military = card(facts_for(GPS, MILITARY), MILITARY)
    ship = card(facts_for(GPS, SHIP), SHIP)
    assert military["do_now"] != ship["do_now"]
    assert any("NAVCEN" in step for step in ship["do_now"])


def test_placeholders_are_filled_from_the_signal():
    built = card(facts_for(BARRAGE))
    assert built["detected"] == (
        "Noise is rising across Wi-Fi 2.4 GHz (2.442 GHz), as jamming does."
    )
    low = card(facts_for({**MYSTERY, "signal_class": "lora", "class_confidence": 0.3}))
    assert "(30% sure)" in low["detected"]


def test_a_missing_fact_is_left_out():
    assert review.fill("at {frequency} but ({confidence} sure).", {"frequency": "1 GHz", "confidence": None}) == (
        "at 1 GHz but."
    )
    assert review.fill("across {band_name} ({frequency}).", {"band_name": None, "frequency": None}) == (
        "across this band."
    )
    no_confidence = card(facts_for({**MYSTERY, "signal_class": "unknown"}))
    assert "{" not in no_confidence["detected"] and "sure" not in no_confidence["detected"]


def test_characteristics_show_only_what_was_measured():
    built = card(facts_for({**DRONE, "snr_db": 21.4, "duty_cycle": 0.3, "first_seen": "2026-12-01T10:00:00Z"}))
    values = {item["id"]: item["value"] for item in built["characteristics"]}
    assert values == {
        "frequency": "2.442 GHz",
        "bandwidth": "8 MHz",
        "strength_vs_noise": "21 dB above the noise",
        "pattern": "hopping between channels, on 30% of the time",
        "first_seen": "2026-12-01T10:00:00Z",
        "site_check": "needs a closer look: Drone with no ID",
    }
    assert [item["id"] for item in built["characteristics"]] == [
        key for key in PLAYBOOK["by_id"]["unexpected_drone_link"]["characteristics"] if key in values
    ]


def test_the_card_is_deterministic():
    facts = facts_for(GPS, SHIP)
    fields = {"region": "US waters", "company_cso_phone": "+1 555 0100"}
    assert card(facts, SHIP, fields) == card(facts, SHIP, fields)


# --- Contacts -------------------------------------------------------------------------------


def names(contacts):
    return [contact["id"] for contact in contacts]


def test_military_contacts_come_from_setup_with_missing_phones_not_set_up():
    found = review.contacts(MILITARY, {"team_leader_phone": "+1 555 0101"}, PROFILES)
    assert names(found) == ["team_leader", "unit_spectrum_manager"]
    leader, manager = found
    assert (leader["phone"], leader["status"]) == ("+1 555 0101", "ok")
    assert manager["status"] == "not_set_up" and "phone" not in manager


def test_a_blank_phone_counts_as_not_set_up():
    found = review.contacts(MILITARY, {"team_leader_phone": "  "}, PROFILES)
    assert found[0]["status"] == "not_set_up"


def test_the_master_is_on_board():
    found = review.contacts(SHIP, {}, PROFILES)
    assert names(found)[:2] == ["ship_master", "company_cso"]
    assert found[0]["status"] == "on_board"
    assert found[1]["status"] == "not_set_up"


@pytest.mark.parametrize(
    ("region", "expected"),
    [
        ("US waters", ["navcen"]),
        ("Red Sea / Gulf of Aden / Gulf of Oman / Persian Gulf", ["ukmto", "nato_shipping"]),
        ("Mediterranean", ["nato_shipping"]),
        ("Black Sea", ["nato_shipping"]),
        ("Baltic", ["nato_shipping"]),
        ("Other", ["nato_shipping", "navcen"]),
        (None, []),
    ],
)
def test_ship_contacts_follow_the_sea_area(region, expected):
    found = review.contacts(SHIP, {"region": region} if region else {}, PROFILES)
    assert names(found) == ["ship_master", "company_cso", *expected]


@pytest.mark.parametrize("flag", ["United States", "USA", "U.S.", "us"])
def test_us_flag_ships_add_navcen(flag):
    found = review.contacts(SHIP, {"region": "Baltic", "flag": flag}, PROFILES)
    assert names(found) == ["ship_master", "company_cso", "nato_shipping", "navcen"]


def test_navcen_is_listed_once_for_a_us_ship_in_us_waters():
    found = review.contacts(SHIP, {"region": "US waters", "flag": "USA"}, PROFILES)
    assert names(found) == ["ship_master", "company_cso", "navcen"]


def test_a_foreign_flag_does_not_add_navcen():
    found = review.contacts(SHIP, {"region": "Baltic", "flag": "Panama"}, PROFILES)
    assert "navcen" not in names(found)


def test_public_contacts_carry_their_published_details():
    ukmto = review.contacts(SHIP, {"region": "Red Sea / Gulf of Aden / Gulf of Oman / Persian Gulf"}, PROFILES)[2]
    assert ukmto["phone"] == "+44 2392 222060"
    assert ukmto["email"] == "watchkeepers@ukmto.org"
    assert ukmto["phone_alt"] and ukmto["note"] and ukmto["status"] == "ok"


def test_the_military_profile_ignores_sea_areas():
    found = review.contacts(MILITARY, {"region": "US waters", "flag": "USA"}, PROFILES)
    assert names(found) == ["team_leader", "unit_spectrum_manager"]


# --- Report text ----------------------------------------------------------------------------


def test_report_text_is_prefilled_with_blanks_marked():
    built = card(facts_for(GPS, SHIP), SHIP, {"ship_name": "MV Example", "flag": "Panama"})
    text = built["report_text"]
    assert text.startswith("ARGUS REPORT: Signal in the GPS band (Act now)")
    assert "Ship: MV Example, flag Panama" in text
    assert "Position: Test site (41.7000, -86.2400, from the site profile)" in text
    assert "Time (UTC): (fill in)" in text and "Systems affected: (fill in)" in text
    assert built["detected"] in text


# --- Polish ---------------------------------------------------------------------------------


def polished(answer):
    facts = facts_for(GPS, SHIP)
    built = card(facts, SHIP)
    return built, review.polish(built, facts, SHIP, PLAYBOOK, PROFILES, ask=lambda _prompt, _timeout: answer)


def test_polish_rewords_only_detected_and_the_report():
    built, result = polished(
        json.dumps({"detected": "A signal sits in the GPS band at 1.575 GHz.", "report_text": "Report.\nTime (UTC): (fill in)\nSystems affected: (fill in)"})
    )
    assert result["polished"] is True
    assert result["detected"] == "A signal sits in the GPS band at 1.575 GHz."
    for key in ("contacts", "do_now", "verdict", "urgency", "characteristics", "dont", "title"):
        assert result[key] == built[key]


@pytest.mark.parametrize(
    "answer",
    [
        "not json",
        json.dumps(["a list"]),
        json.dumps({"detected": "Call +1 999 123 4567 now.", "report_text": "x (fill in) (fill in)"}),
        json.dumps({"detected": "Fine.", "report_text": "Dropped the blanks."}),
        json.dumps({"detected": "", "report_text": "x"}),
    ],
)
def test_polish_falls_back_to_the_playbook_text(answer):
    built, result = polished(answer)
    assert result == built


def test_polish_falls_back_when_the_model_is_offline():
    facts = facts_for(GPS)
    built = card(facts)

    def offline(_prompt, _timeout):
        raise OSError("connection refused")

    assert review.polish(built, facts, MILITARY, PLAYBOOK, PROFILES, ask=offline) == built


def test_the_polish_prompt_carries_the_llm_rules_and_tone():
    facts = facts_for(GPS, SHIP)
    seen = {}

    def ask(prompt, _timeout):
        seen["prompt"] = prompt
        raise TimeoutError

    review.polish(card(facts, SHIP), facts, SHIP, PLAYBOOK, PROFILES, ask=ask)
    for rule in PLAYBOOK["llm_rules"]:
        assert rule in seen["prompt"]
    assert PROFILES["profiles"][SHIP]["tone"] in seen["prompt"]


# --- Region raises urgency ----------------------------------------------------------------

RAISED = {
    "Europe",
    "Middle East",
    "Red Sea / Gulf of Aden / Gulf of Oman / Persian Gulf",
    "Mediterranean",
    "Black Sea",
    "Baltic",
}


def region_options(profile):
    return next(f["options"] for f in PROFILES["profiles"][profile]["setup_fields"] if f["id"] == "region")


@pytest.mark.parametrize(
    ("profile", "region"),
    [(MILITARY, option) for option in region_options(MILITARY)] + [(SHIP, option) for option in region_options(SHIP)],
)
def test_gps_is_act_now_in_the_raised_regions(profile, region):
    built = card(facts_for(GPS, profile), profile, {"region": region})
    if region in RAISED:
        assert built["urgency"] == {"level": "urgent", "label": "Act now"}
    assert set(PLAYBOOK["by_id"]["gnss_band_signal"]["raise_in_regions"]["regions"]) == RAISED


def test_raising_works_from_a_lower_urgency_and_never_lowers():
    entry = {**PLAYBOOK["by_id"]["gnss_band_signal"], "urgency": "soon"}
    assert review.urgency(entry, {"region": "Baltic"}) == "urgent"
    assert review.urgency(entry, {"region": "US waters"}) == "soon"
    assert review.urgency(entry, {}) == "soon"
    lowered = {**entry, "urgency": "urgent", "raise_in_regions": {"urgency": "log", "regions": ["Baltic"]}}
    assert review.urgency(lowered, {"region": "Baltic"}) == "urgent"


def test_other_reviews_ignore_the_region():
    built = card(facts_for(MYSTERY), MILITARY, {"region": "Europe"})
    assert built["urgency"]["level"] == "log"


def test_the_report_says_where_the_ship_is():
    built = card(facts_for(GPS, SHIP), SHIP, {"ship_name": "MV Example", "mode": "Coastal", "region": "Baltic"})
    assert "Where: Coastal, Baltic" in built["report_text"]
    military = card(facts_for(GPS), MILITARY, {"site_type": "Training area", "region": "Europe"})
    assert "Site type: Training area" in military["report_text"]
    assert "Region: Europe" in military["report_text"]


# --- Pipeline trace -----------------------------------------------------------------------


def test_a_trace_has_every_stage_with_the_real_values():
    observation = {
        **DRONE,
        "snr_db": 21.0,
        "duty_cycle": 0.3,
        "sample_rate_hz": 20e6,
        "signal_class": "drone_link",
        "class_confidence": 0.81,
        "class_probs": {"wifi": 0.12, "drone_link": 0.81, "bluetooth": 0.05, "lora": 0.02},
    }
    facts = facts_for(observation)
    built = card(facts)
    found = trace.signal_trace(observation, facts, built)
    stages = found["stages"]
    assert tuple(stages) == trace.STAGES
    assert stages["listen"] == {
        "frequency_hz": 2442.5e6,
        "range": None,
        "band_name": "Drone control link (2.4 GHz)",
        "coarse_band": "UHF",
        "sample_rate_hz": 20e6,
    }
    assert stages["detect"]["snr_db"] == 21.0
    assert stages["measure"]["bandwidth_hz"] == 8e6 and stages["measure"]["hopping"] is True
    assert [entry["label"] for entry in stages["classify"]["top"]] == ["drone_link", "wifi", "bluetooth"]
    assert stages["classify"]["source"] == "model"
    assert stages["classify"]["threshold"] == review.LOW_CONFIDENCE
    assert stages["check_site"]["group"] == "needs_review"
    assert stages["decide"]["review_id"] == "unexpected_drone_link"
    assert stages["decide"]["urgency"]["label"] == "Act now"
    assert stages["act"]["card"] == built


def test_a_trace_of_an_expected_signal_has_no_card_and_marks_missing_values():
    facts = facts_for(WIFI)
    found = trace.signal_trace(WIFI, facts, card(facts))
    assert found["stages"]["act"]["card"] is None
    assert found["stages"]["decide"]["review_id"] is None
    assert found["stages"]["detect"]["snr_db"] is None
    assert found["stages"]["classify"] == {"label": None, "confidence": None, "source": None, "top": [], "threshold": 0.5}


# --- Devices not on the authorised list -----------------------------------------------------

GATE = {"name": "Bridge laptop", "low_hz": 2400e6, "high_hz": 2401e6, "source": "authorised.json"}
BT_DEVICE = {"id": "bt", "center_frequency_hz": 2426e6, "bandwidth_hz": 1e6, "modulation": "GFSK",
             "hopping": True, "signal_class": "bluetooth", "class_confidence": 0.93}
WIFI_DEVICE = {"id": "wf", "center_frequency_hz": 2437e6, "bandwidth_hz": 20e6, "modulation": "OFDM",
               "hopping": False, "signal_class": "wifi", "class_confidence": 0.9}


def device_facts(observation, profile=SHIP, emitters=(GATE,)):
    bands, site = lookup.for_profile(profile, emitters=list(emitters))
    return review.signal_facts(observation, lookup.check(observation, bands, site), bands, site)


def test_a_bluetooth_device_not_on_the_list_is_flagged_check_soon():
    facts = device_facts(BT_DEVICE)
    assert facts["group"] == "expected"  # normal by band
    built = card(facts, SHIP)
    assert built["review_id"] == "unauthorized_device"
    assert built["title"] == "Not on the ship's list"
    assert built["urgency"]["level"] == "soon"
    assert built["do_now"] == ["Find the device.", "Check it is authorised.", "Report it to the officer of the watch."]
    assert "Bluetooth device at 2.426 GHz" in built["detected"]
    military = card(device_facts(BT_DEVICE, MILITARY), MILITARY)
    assert military["title"] == "Not on the site's list"
    assert military["do_now"][-1] == "Report it to your team leader."


def test_a_device_that_stays_over_ten_minutes_is_act_now():
    assert card(device_facts({**BT_DEVICE, "seen_for_s": 600}), SHIP)["urgency"]["level"] == "soon"
    assert card(device_facts({**BT_DEVICE, "seen_for_s": 601}), SHIP)["urgency"]["level"] == "urgent"


def test_wifi_is_flagged_only_with_confirmed_frames():
    assert review.review_id(device_facts(WIFI_DEVICE)) is None
    assert review.review_id(device_facts({**WIFI_DEVICE, "wifi_frames": 0})) is None
    assert review.review_id(device_facts({**WIFI_DEVICE, "wifi_frames": 12})) == "unauthorized_device"


def test_nothing_is_flagged_without_a_list_or_for_a_listed_device():
    assert review.review_id(device_facts(BT_DEVICE, emitters=())) is None
    listed = {**GATE, "low_hz": 2425e6, "high_hz": 2427e6}
    assert review.review_id(device_facts(BT_DEVICE, emitters=(listed,))) is None


def test_a_band_sample_class_is_not_a_device():
    sample = {**BT_DEVICE, "class_source": "placeholder"}
    assert review.review_id(device_facts(sample)) is None


@pytest.mark.parametrize(
    "named",
    [{"network_name": "STARLINK"}, {"ssid": "Starlink-5G"}, {"maker": "Space Exploration Technologies"}],
)
def test_a_starlink_router_is_named(named):
    built = card(device_facts({**WIFI_DEVICE, "wifi_frames": 3, **named}), SHIP)
    assert built["detected"].endswith("It looks like a Starlink router.")
    plain = card(device_facts({**WIFI_DEVICE, "wifi_frames": 3, "network_name": "BridgeNet"}), SHIP)
    assert "Starlink" not in plain["detected"]


# --- Distance and the RF expert role -------------------------------------------------------


def test_rough_distance_is_a_characteristic():
    built = card(device_facts({**BT_DEVICE, "distance": "~8 m", "level_db": -61.0}), SHIP)
    assert {"id": "distance", "label": "Rough distance", "value": "About 8 m"} in built["characteristics"]
    assert review.distance_text({"distance": ""}) is None


def test_the_rf_expert_uses_the_survey_wording_with_its_own_contacts():
    expert = card(facts_for(GPS), "rf_expert", {"unit_spectrum_manager_phone": "+1 555 0100"})
    survey = card(facts_for(GPS), MILITARY)
    assert expert["do_now"] == survey["do_now"] and expert["detected"] == survey["detected"]
    assert [contact["id"] for contact in expert["contacts"]] == ["unit_spectrum_manager"]

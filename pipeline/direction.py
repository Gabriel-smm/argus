"""Direction to a drone, from Juan Maddela's squad simulation (direction-sim/).

The simulation emulates fielded squad gear (wearable detectors, an EW backpack, a
handheld direction finder) with assumed performance, and serves what it worked out at
/picture: per drone, its band, protocol, compass direction and bearing, a distance band
and text, whether it is getting closer, how it was located, and ordered actions. It
runs on its own (`python -m sim.field_demo` in direction-sim/), so everything here is
simulated, never live data, and Argus keeps working when it is not running.

The first step on a drone's review card comes from the playbook's
`first_step_by_direction` rules (distance band and trend, the same rules as the
simulation's guidance), never from a language model.

    ARGUS_DIRECTION_URL  where /picture is served (default http://localhost:8080/picture)
"""

import json
import os
import urllib.error
import urllib.request

DEFAULT_URL = "http://localhost:8080/picture"
TIMEOUT_S = 1.5
SOURCE = "direction-sim (Juan Maddela): emulated squad sensors with assumed performance"

# The simulation's bands (direction-sim/sim/emitters.py), as frequency ranges an Argus
# signal can be matched against. 900 MHz includes 868 MHz builds.
BANDS_HZ = {"900": (860e6, 930e6), "2.4": (2.4e9, 2.4835e9), "5.8": (5.645e9, 5.945e9)}
SHORT = {
    "north": "N",
    "northeast": "NE",
    "east": "E",
    "southeast": "SE",
    "south": "S",
    "southwest": "SW",
    "west": "W",
    "northwest": "NW",
}
FIELDS = (
    "band",
    "protocol",
    "direction",
    "bearing_deg",
    "distance_text",
    "distance_band",
    "trend",
    "trend_text",
    "uncertainty_m",
    "how_located",
    "method",
    "precision_note",
)


def url():
    return os.environ.get("ARGUS_DIRECTION_URL", DEFAULT_URL)


def fetch(address=None, timeout=TIMEOUT_S):
    """The simulation's /picture, or None if it is not running or answers with anything odd."""
    try:
        with urllib.request.urlopen(address or url(), timeout=timeout) as response:
            picture = json.load(response)
    except (OSError, ValueError, urllib.error.URLError):
        return None
    return picture if isinstance(picture, dict) and isinstance(picture.get("threats"), list) else None


def band_key(band):
    """'5.8 GHz' -> '5.8'; '900 MHz' -> '900'; None if it is not one of the simulation's bands."""
    head = str(band or "").split()[0] if band else ""
    return head if head in BANDS_HZ else None


def matches(threat, frequency_hz):
    """True if an Argus signal at this frequency is in the threat's band."""
    key = band_key(threat.get("band"))
    if key is None or not isinstance(frequency_hz, (int, float)):
        return False
    low, high = BANDS_HZ[key]
    return low <= frequency_hz <= high


def first_step(threat, rules):
    """The first step for a drone, from the playbook's rules on its distance band and trend.

    The first rule whose conditions all hold wins; None when no rule applies (the card then
    keeps the playbook's own first step).
    """
    for rule in rules or []:
        when = rule.get("when", {})
        if all(threat.get(key) in allowed for key, allowed in when.items()):
            return rule["step"]
    return None


def _point(value):
    """{"east_m", "north_m"} from a picture entry, or None."""
    if not isinstance(value, dict):
        return None
    east, north = value.get("east_m"), value.get("north_m")
    return {"east_m": east, "north_m": north} if isinstance(east, (int, float)) and isinstance(north, (int, float)) else None


def _member(value):
    """A squad member for the map: callsign, kit, and position and heading when the simulation gives them."""
    value = value if isinstance(value, dict) else {}
    member = {"callsign": value.get("callsign"), "kit": value.get("kit")}
    place = _point(value)
    if place:
        member.update(place, heading_deg=value.get("heading_deg"))
    return member


SENSOR_STATUS = ("connected", "stale", "offline")


def _sensor(row):
    """One row of the "Sensors connected" list (direction-sim's `sensors`); every row is emulated."""
    status = row.get("status")
    return {
        "callsign": row.get("callsign"),
        "kit": row.get("kit"),
        "kit_label": row.get("kit_label"),
        "provides": row.get("provides"),
        "you": bool(row.get("you")),
        "status": status if status in SENSOR_STATUS else "offline",
        "last_heard_s": row.get("last_heard_s"),
        "drone_rssi_dbm": row.get("drone_rssi_dbm"),
        "battery_pct": row.get("battery_pct"),
        "emulated": True,
    }


def _bearings(threat):
    """Each soldier's latest line of bearing to the drone (direction-sim's `bearings`)."""
    found = []
    for line in threat.get("bearings") or []:
        start = _point((line or {}).get("from"))
        if start and isinstance(line.get("bearing_deg"), (int, float)):
            found.append(
                {"callsign": line.get("callsign"), "from": start, "bearing_deg": line["bearing_deg"], "sigma_deg": line.get("sigma_deg")}
            )
    return found


def summarize(picture, rules=None):
    """What GET /direction returns: per threat the fields the app shows, plus the rule-picked first step."""
    if picture is None:
        return {"available": False}
    threats = []
    for threat in picture["threats"]:
        entry = {key: threat.get(key) for key in FIELDS}
        entry["direction_short"] = SHORT.get(str(threat.get("direction")), None)
        position = threat.get("position")
        if isinstance(position, dict):
            entry["position"] = {"east_m": position.get("east_m"), "north_m": position.get("north_m")}
        entry["actions"] = [
            {key: action.get(key) for key in ("kind", "text", "detail") if action.get(key)}
            for action in threat.get("actions") or []
        ]
        entry["first_step"] = first_step(threat, rules)
        # For the Direction tab's map: uncertainty ellipse (metres, 2 sigma; rot in radians, as
        # drawn with north up), the pilot when decoded, the bearing lines, and who heard it.
        ellipse = threat.get("ellipse")
        entry["ellipse"] = (
            {key: ellipse.get(key) for key in ("a", "b", "rot")} if isinstance(ellipse, dict) else None
        )
        pilot = threat.get("pilot")
        entry["pilot"] = (
            {**_point(pilot), "distance_text": pilot.get("distance_text"), "direction": pilot.get("direction")}
            if isinstance(pilot, dict) and _point(pilot)
            else None
        )
        entry["bearings"] = _bearings(threat)
        entry["sources"] = [str(text) for text in threat.get("sources") or []]
        key = band_key(threat.get("band"))
        # The band as a frequency range, so the app can match it to a drone row.
        entry["band_hz"] = list(BANDS_HZ[key]) if key else None
        threats.append(entry)
    you = picture.get("you") or {}
    return {
        "available": True,
        "simulated": True,
        "source": SOURCE,
        "you": _member(you),
        "squad": [_member(member) for member in picture.get("squad") or []],
        "threats": threats,
        "sensors": [_sensor(row) for row in picture.get("sensors") or [] if isinstance(row, dict)],
    }


def for_signal(frequency_hz, summary):
    """The simulated threat in the same band as an Argus signal, closest-first (the simulation's order)."""
    if not summary or not summary.get("available"):
        return None
    return next((threat for threat in summary["threats"] if matches(threat, frequency_hz)), None)


def row_text(threat):
    """'NE · about 600 m · getting closer' for a report row."""
    where = threat.get("direction_short") or threat.get("direction") or ""
    parts = [where, threat.get("distance_text"), threat.get("trend_text")]
    return " · ".join(part for part in parts if part and part != "unknown")

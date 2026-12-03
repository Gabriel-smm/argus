"""The Argus service the dashboard uses: listen live with the HackRF, name each signal with the
signal classifier (models/signal-classifier), and read back what was found."""

import os
import time

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel

from pipeline import added_data, direction, live_risk, live_session, reliability, review, risk, signal_classifier
from pipeline.live_context import build_live_context, build_live_summary
from pipeline.live_session import LiveSession
from pipeline.inputs import InputError
from pipeline.lookup import (
    SITE_FIELDS,
    bands_to_watch,
    for_profile,
    load_profiles,
    provenance,
    site_for,
)
from pipeline.uploads import parse_emitters

app = FastAPI(title="Argus")

# One operator: a single result kept, the live radio's latest.
_active = None
# The measurements and site check behind the current result, by signal id, for review cards.
_signals = {}


class Upload(BaseModel):
    name: str
    text: str


class ContactsRequest(BaseModel):
    profile: str
    fields: dict[str, str] = {}


class ReviewProfile(BaseModel):
    id: str
    # The answers given at sign-in (setup_fields): region, flag, phone numbers...
    fields: dict[str, str] = {}


class ReviewRequest(BaseModel):
    signal_id: str
    profile: ReviewProfile
    # Let the local chat model reword the "detected" sentence and the report.
    polish: bool = False

class LiveRole(BaseModel):
    """Who is listening, for the live risk report: the role, its site answers and the
    site's authorised-devices list (known emitters added in the app)."""

    profile: str | None = None
    setup: dict[str, str] = {}
    emitters: list[Upload] = []


class LiveStartRequest(LiveRole):
    source: str = "radio"


_live_role = {"profile": None, "setup": {}, "emitters": []}
_device_clock = live_risk.DeviceClock()


def _polish_enabled():
    """The chat model rewording review cards is off unless ARGUS_POLISH is set (1, true, yes or on)."""
    return os.environ.get("ARGUS_POLISH", "").strip().lower() in {"1", "true", "yes", "on"}


def _live_update(snapshot):
    """Each live result becomes the current one, so the chat answers from what the radio hears now.

    It also carries the risk report for the signed-in role (pipeline/live_risk.py), so the
    Overview, its review cards and the chat all read the same live result.
    """
    global _active, _signals
    summary = build_live_summary(snapshot)
    profile, setup = _live_role["profile"], _live_role["setup"]
    try:
        report, facts = live_risk.build(snapshot, _device_clock, profile, setup, _live_role["emitters"])
    except (OSError, ValueError, KeyError):
        report, facts = None, {}
    context_text = build_live_context(snapshot)
    if report is not None:
        summary["site_report"] = report
        context_text += "\n\n" + risk.context_lines(report["risk"])
    summary.update(profile=profile, setup=setup, provenance=_provenance(profile, setup))
    _active = {"summary": summary, "context": context_text}
    _signals = facts


_live = LiveSession(on_update=_live_update)


def _error(status, message, field=None):
    return JSONResponse({"error": message, "field": field}, status_code=status)


def _state():
    state = {"active": _active is not None}
    return {**state, **_active} if _active else state


@app.exception_handler(RequestValidationError)
def _incomplete_request(request, exc):
    if "/live/" in request.url.path:
        return _error(400, 'Say which source to listen with: "radio" or "replay".')
    if request.url.path.rstrip("/").endswith("/review"):
        return _error(400, "Say which signal to review and who is asking (profile id and setup fields).")
    return _error(400, "The request is missing a field or has one of the wrong type.")


@app.get("/health")
def health():
    return {"status": "ok"}


@app.get("/context")
def context():
    """The current live result, as the chat model reads it."""
    return _state()


@app.get("/live")
def live():
    """What the radio has heard so far: each stop, the labels over recent passes, and the alerts.

    `report` is the live risk report for the signed-in role (the Overview's), when there is one.
    """
    snapshot = _live.snapshot()
    summary = (_active or {}).get("summary") or {}
    report = summary.get("site_report") if summary.get("kind") == "live" else None
    return {**snapshot, "report": report}


@app.get("/live/history")
def live_history():
    """Recent spectra per stop, newest first (one per pass), for the waterfall."""
    return _live.waterfall()


_device_cache = {"at": 0.0, "source": None, "device": None}
DEVICE_CACHE_S = 5.0


@app.get("/live/device")
def live_device(source: str = "radio"):
    """What would listen: the HackRF (serial, firmware, or why it cannot be found) or the saved recordings.

    While listening, the device the session started with: the radio cannot be probed while in use."""
    snapshot = _live.snapshot()
    if snapshot["listening"] and snapshot["device"]:
        return snapshot["device"]
    now = time.monotonic()
    if _device_cache["source"] == source and now - _device_cache["at"] < DEVICE_CACHE_S:
        return _device_cache["device"]
    device = live_session.replay_device() if source == "replay" else live_session.probe_radio()
    _device_cache.update(at=now, source=source, device=device)
    return device


def _set_live_role(request):
    """Remember who is listening; None if fine, else the error response."""
    if error := _profile_error(request.profile):
        return error
    try:
        emitters = parse_emitters(_parts(request.emitters))
    except InputError as exc:
        return _error(400, str(exc), exc.field)
    _live_role.update(profile=request.profile, setup=_site_setup(request.setup), emitters=emitters)
    return None


@app.post("/live/role")
def live_role(request: LiveRole):
    """Who is listening, and the site's authorised devices: the live report is rebuilt with them."""
    if error := _set_live_role(request):
        return error
    _live_update(_live.snapshot())
    return live()


@app.post("/live/start")
def live_start(request: LiveStartRequest):
    """Start listening: "radio" is the HackRF, "replay" plays saved recordings instead. Receive only."""
    if error := _set_live_role(request):
        return error
    _device_clock.reset()
    try:
        return _live.start(request.source)
    except RuntimeError as exc:
        return _error(409, str(exc))
    except Exception as exc:  # no radio software, a missing replay folder, a broken model file
        return _error(400, f"Could not start listening: {exc}")


@app.post("/live/stop")
def live_stop():
    return _live.stop()


@app.delete("/context")
def clear():
    global _active, _signals
    _active = None
    _signals = {}
    return _state()


def _profile_error(profile):
    """None if `profile` is empty or known; otherwise a 400 naming the known ones."""
    if not profile:
        return None
    try:
        known = load_profiles()["profiles"]
    except (OSError, ValueError, KeyError):
        return _error(500, "The user profiles file could not be read.")
    if profile not in known:
        return _error(400, f"Unknown profile {profile!r}. Known profiles: {', '.join(known)}.", "profile")
    return None


@app.get("/profiles")
def profiles():
    """Who can use Argus (data/context/user_profiles.json): the sign-in page's cards and setup fields."""
    try:
        found = load_profiles()
    except (OSError, ValueError) as exc:
        return _error(500, f"The user profiles file could not be read: {exc}")
    return {
        "profiles": [
            {
                "id": key,
                **{field: entry[field] for field in ("label", "who", "lands_on", "setup_fields", "setup_sections") if field in entry},
            }
            for key, entry in found["profiles"].items()
        ]
    }


@app.post("/contacts")
def contacts_preview(request: ContactsRequest):
    """Who a role's review cards will call, in order, for the setup screen's preview."""
    if error := _profile_error(request.profile):
        return error
    found = review.contacts(request.profile, request.fields, load_profiles())
    return {
        "contacts": [
            {key: contact[key] for key in ("id", "short", "name", "status") if key in contact} for contact in found
        ]
    }


def _site_setup(fields):
    """The sign-in answers the site check uses (site type and region), without empty ones."""
    return {key: str(fields[key]) for key in SITE_FIELDS if (fields or {}).get(key)}


def _provenance(profile=None, setup=None):
    """Site, coordinates and file versions behind a result, so a packet can say what it used.

    None if the site profile or band table cannot be read; the result itself still stands.
    """
    try:
        found = provenance(profile=profile, fields=setup)
    except (OSError, ValueError, KeyError):
        return None
    found["versions"]["model"] = signal_classifier.MODEL_DIR.name
    return found


def _location(profile=None, setup=None):
    """Where the sensor is, from the site profile. Never from a GPS fix or the browser.

    None if the site profile cannot be read.
    """
    try:
        site = site_for(profile, setup)
    except (OSError, ValueError, KeyError):
        return None
    location = {"name": site.get("name", "this site"), "source": "site_profile"}
    for key in ("latitude", "longitude"):
        if isinstance(site.get(key), (int, float)):
            location[key] = site[key]
    return location


def _parts(uploads):
    return [(item.name, item.text) for item in uploads]


def _direction():
    """GET /direction's summary: the simulation's picture with the playbook's first-step rules.

    {"available": false} when the simulation is not running or its files cannot be read.
    """
    try:
        rules = review.load_playbook()["by_id"]["unexpected_drone_link"].get("first_step_by_direction")
    except (OSError, ValueError, KeyError):
        rules = None
    try:
        return direction.summarize(direction.fetch(), rules)
    except Exception:  # an odd picture from the simulation must never break the app
        return {"available": False}


@app.get("/direction")
def direction_picture():
    """Direction to each drone, from Juan Maddela's squad simulation (direction-sim/, ARGUS_DIRECTION_URL).

    Simulated squad gear with assumed performance, not live data. Per threat: band, protocol,
    compass direction and bearing, distance text and band, trend, uncertainty, how it was
    located, the simulation's actions, and the first step the playbook's rules pick.
    """
    return _direction()


@app.get("/model-health")
def model_health(set: str = "current"):
    """How reliable each classifier class is, which radios suit it, and the known issues.

    `set=current` (default): Gabriel's signal classifier, the one the app uses
    (scripts/build_classifier_reliability.py). `set=w5`: the earlier wave-5 models trained on
    public datasets (scripts/build_reliability.py, the *_w5.json files). Read-only; nothing
    here runs a model."""
    if set not in ("current", "w5"):
        return _error(400, "set must be current or w5.", "set")
    found = reliability.load_w5() if set == "w5" else reliability.load()
    if found is None:
        return _error(404, "No model reliability data. Run python scripts/build_classifier_reliability.py.")
    issues = reliability.KNOWN_ISSUES_W5_FILE if set == "w5" else reliability.KNOWN_ISSUES_FILE
    return {**found, "set": set, "known_issues": reliability.load_known_issues(issues)}


@app.get("/added-data")
def added_data_list():
    """The saved recordings Replay plays (ARGUS_REPLAY_DIR), with format, privacy, phone-band
    and licence checks (pipeline/added_data.py). Read-only."""
    folder = live_session.replay_dir()
    return {"folder": folder.name, "recordings": added_data.replay_recordings(folder)}


@app.get("/bands")
def bands(profile: str | None = None, site_type: str | None = None, region: str | None = None):
    """The bands to keep an eye on at this site, most urgent first (pipeline/lookup.py bands_to_watch).

    For the signed-in role and its site answers, like the site check (a ship also watches
    marine bands). From the band table and the site profile only; nothing here runs a model."""
    if error := _profile_error(profile):
        return error
    try:
        band_table, site = for_profile(profile, fields=_site_setup({"site_type": site_type, "region": region}))
    except (OSError, ValueError, KeyError) as exc:
        return _error(500, f"The band table or site profile could not be read: {exc}")
    return {"site": site.get("name", "this site"), "bands": bands_to_watch(band_table, site)}


@app.post("/review")
def review_card(request: ReviewRequest):
    """The review card for one flagged signal of the current result: what to do, who to call.

    Built from data/context/review_playbook.json and the user's profile, with no chat model.
    With `polish`, the local chat model may reword the "detected" sentence and the report;
    if it is busy, slow or offline the card comes back as the playbook wrote it.
    """
    if _active is None:
        return _error(400, "Listen first: there is no result to review.")
    profile = request.profile.id
    if error := _profile_error(profile):
        return error
    used = _active["summary"].get("profile")
    if used and used != profile:
        return _error(409, "This result was checked for another role. Listen again to review it as this one.", "profile")
    facts = _signals.get(request.signal_id)
    if facts is None:
        return _error(404, f"Signal {request.signal_id!r} is not in the current result.")
    try:
        location = _location(profile, _active["summary"].get("setup"))
        card = review.build_card(
            # Live cards stay live: the direction simulation has its own tab (GET /direction).
            facts, profile, request.profile.fields, location=location
        )
    except (OSError, ValueError, KeyError) as exc:
        return _error(500, f"The review playbook could not be read: {exc}")
    if card is None:
        return _error(404, f"Signal {request.signal_id!r} is expected here, so it has no review card.")
    if request.polish and _polish_enabled():
        card = review.polish(card, facts, profile)
    # Off by default (ARGUS_POLISH): the page then never asks for a rewording.
    return {"card": card, "polish_available": _polish_enabled()}

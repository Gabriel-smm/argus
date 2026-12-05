"""The live radio's latest signals as the same risk report a scan gives.

Each pass of `pipeline.live_session` leaves, per frequency stop, its latest signals:
frequency, width, the classifier's label and confidence, Gabriel's rough distance from
signal strength and, at a Wi-Fi stop, how many Wi-Fi frames were confirmed. Here every
signal gets the site check for the signed-in role (with the site's authorised-devices
list, if one was added), review facts for its card, and the risk summary on top.

Live signal ids are the stop, the frequency to 0.1 MHz and the label, so a card stays
open while the same device keeps being heard.
"""

import time

import judge
from pipeline import lookup, review, risk
from pipeline.context import build_site_report

#: Two detections with the same label this close (Hz) are the same device.
SAME_DEVICE_HZ = 1e6
#: A device not heard for this long starts afresh when it comes back.
FORGET_AFTER_S = 120
#: Bursts that are not a device or a signal worth reporting.
SKIP = {"noise", ""}


class DeviceClock:
    """How long each live device has stayed: same label, within SAME_DEVICE_HZ."""

    def __init__(self, clock=time.monotonic):
        self.clock = clock
        self._seen = {}  # (label, MHz) -> (first, last)

    def seen_for(self, label, hertz):
        now = self.clock()
        key = (label, round(hertz / SAME_DEVICE_HZ))
        first, last = self._seen.get(key, (now, now))
        if now - last > FORGET_AFTER_S:
            first = now
        self._seen[key] = (first, now)
        return now - first

    def reset(self):
        self._seen.clear()


def observations(snapshot, clock):
    """One row per live signal, as the site check and the review cards read them."""
    rows, ids = [], set()
    for stop in snapshot.get("stops") or []:
        frames = (stop.get("wifi") or {}).get("frames") or 0
        for signal in stop.get("signals") or []:
            label = signal.get("class") or ""
            if label in SKIP:
                continue
            hertz = signal["frequency_hz"]
            row_id = f"{stop['name']}:{hertz / 1e6:.1f}:{label}"
            if row_id in ids:
                continue  # signals are strongest first: keep that one
            ids.add(row_id)
            rows.append(
                {
                    "id": row_id,
                    "center_frequency_hz": hertz,
                    "bandwidth_hz": signal.get("bandwidth_hz") or 0,
                    "modulation": "unknown",
                    "snr_db": signal.get("snr_db"),
                    "signal_class": label,
                    "class_confidence": signal.get("confidence"),
                    "rule_class": signal.get("rule_class") or None,
                    "level_db": signal.get("level_db"),
                    "distance": signal.get("distance") or None,
                    "wifi_frames": frames,
                    "seen_for_s": round(clock.seen_for(label, hertz)),
                }
            )
    return rows


def build(snapshot, clock, profile=None, setup=None, emitters=None):
    """(site report with its risk summary, review facts by signal id) for the live signals.

    The report is None while nothing has been heard yet.
    """
    bands, site = lookup.for_profile(profile, fields=setup, emitters=emitters)
    rows = observations(snapshot, clock)
    facts, checked = {}, []
    for row in rows:
        result = lookup.check(row, bands, site)
        checked.append({"id": row["id"], "lookup": result})
        facts[row["id"]] = review.signal_facts(row, result, bands, site)
    # The judge (judge/): a verdict per signal and the live jamming alert as an assessment.
    jamming = judge.annotate(facts, snapshot, bands) if judge.enabled() and facts else []
    report = build_site_report(checked, jamming[0] if jamming else None)
    if report is not None:
        report["risk"] = risk.summarize(list(facts.values()), profile, setup, report["site"])
    return report, facts

"""Possible jamming from the live radio, as the site report's jamming assessment (SRS FR-20).

The live radio already raises a jamming alert (`pipeline/live_alerts.py`): a wide signal that
covers a shared band all the time, several passes in a row. Until now that alert reached only
the banner; the site report and its review cards did not know. Here each active jamming alert
becomes the assessment `pipeline.context.build_site_report` and `pipeline.review.jamming_facts`
already read for the demo scenes:

    {"flagged": True, "reason": str, "band": {"min_hz", "max_hz"}, "expected_missing": [str]}

"Expected missing" (FR-20's second half) is what that stop heard steadily over the remembered
passes and not in its latest pass, from the snapshot's own `seen` list.

Not measured: the noise floor. The live spectrum is in dB above its own median
(`mod-classifier/ui/live.py`), so a rise of the whole floor does not show in it, and no
`noise_rise_db` is given.
"""

from pipeline.live_context import name as class_words

DEFAULT_SPAN_HZ = 20e6  # pipeline/live_session.py: every stop looks at 20 MHz


def _missing(stop):
    latest = {signal.get("class") for signal in stop.get("signals") or []}
    return [class_words(row["name"]) for row in stop.get("seen") or [] if row.get("steady") and row["name"] not in latest]


def jamming_assessments(snapshot):
    """One assessment per stop with an active jamming alert, in alert order."""
    stops = {stop["name"]: stop for stop in snapshot.get("stops") or []}
    out, done = [], set()
    for alert in snapshot.get("alerts") or []:
        if alert.get("kind") != "jamming" or not alert.get("active") or alert.get("stop") in done:
            continue
        done.add(alert.get("stop"))
        stop = stops.get(alert.get("stop"), {})
        middle = stop.get("frequency_hz") or alert["frequency_hz"]
        half = (stop.get("span_hz") or DEFAULT_SPAN_HZ) / 2
        out.append({
            "flagged": True,
            "stop": alert.get("stop"),
            "reason": alert.get("reason"),
            "band": {"min_hz": middle - half, "max_hz": middle + half},
            "expected_missing": _missing(stop),
            "first_seen": alert.get("first_seen"),
        })
    return out

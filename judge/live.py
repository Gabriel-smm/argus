"""Add the judge to the live risk report (`pipeline/live_risk.py`).

`annotate` gives every signal's facts the fields the rest of the app already reads:

- `judge`: the one line a review card shows under "Judge" (`pipeline/review.py`)
- `combined`: the more cautious of the site check and the judge (`pipeline/trace.py`)
- `agree`: whether the two gave the same group; false opens the "Checks disagree" review
  once the combined verdict decides (`review.final_verdict`)
- `judge_verdict`: the disposition, rule id, reason and next step, for the API

and adds one jamming entry per active jamming alert. Set ARGUS_JUDGE=0 to switch it off.
"""

import os

from judge.jamming import jamming_assessments
from judge.rules import judge_signal, more_cautious
from pipeline import review


def enabled():
    return os.environ.get("ARGUS_JUDGE", "1").strip().lower() not in {"0", "false", "no", "off"}


def annotate(facts_by_id, snapshot, bands, meta=None, reliability=None):
    """Judge every signal in place; return the jamming assessments (possibly empty).

    Each jamming assessment is also added to `facts_by_id` as `jamming:<stop>`, so the risk
    summary and the review card for it work like any other entry.
    """
    for facts in facts_by_id.values():
        if facts.get("jamming"):
            continue
        verdict = judge_signal(facts, bands, meta, reliability)
        facts["judge"] = verdict.text()
        facts["judge_verdict"] = verdict.as_dict()
        facts["agree"] = verdict.group == facts["group"]
        facts["combined"] = more_cautious(verdict.group, facts["group"])
    assessments = jamming_assessments(snapshot)
    for assessment in assessments:
        entry = review.jamming_facts(assessment, bands)
        entry["id"] = f"jamming:{assessment['stop']}"
        entry["judge"] = "Red (not expected here): " + entry["reason"]
        entry["first_seen"] = assessment.get("first_seen")
        facts_by_id[entry["id"]] = entry
    return assessments

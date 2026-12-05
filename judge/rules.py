"""One live signal in, one blue, white or red out, with the reason (SRS FR-18).

The rules run in order and the first that applies decides. Each one reads only what the
live radio and the site check already give (`pipeline.review.signal_facts`) and the files in
`judge/evidence.py`.

| # | Rule id | When | Then |
|---|---|---|---|
| 1 | not-classified | the signal has no class | white |
| 2 | site-check-red | the site check says it needs a closer look (GPS band, restricted list) | red |
| 3 | below-threshold | the classifier said "unknown", or its confidence is under its own threshold | white (FR-19) |
| 4 | not-in-profile | the site check found no band on this site's list that it fits | white |
| 5 | label-does-not-fit-band | the class names a service whose modulation none of the matched bands carries (Wi-Fi in the FM band) | white |
| 6 | model-and-rule-disagree | the band rule (`pipeline/signal_rules.py`) names it, and differently | white |
| 7 | class-not-tested | the reliability file says this class was never tested | white |
| 8 | expected-here | anything else the site check calls expected | blue |

A signal is blue only at rule 8, so an unknown, low-confidence or contradicted signal can
never be blue (NFR-4). A device on the site's own list of known emitters skips rule 5: the
operator said what lives at that frequency.
"""

from dataclasses import dataclass, field

from judge import evidence
from pipeline.lookup import EXPECTED, REVIEW, UNKNOWN

BLUE, WHITE, RED = "blue", "white", "red"
#: The site check's group for each disposition, so the two can be compared.
GROUP_OF = {BLUE: EXPECTED, WHITE: UNKNOWN, RED: REVIEW}
#: Most cautious first.
CAUTION = (REVIEW, UNKNOWN, EXPECTED)
WORDS = {BLUE: "Blue (expected here)", WHITE: "White (not sure)", RED: "Red (not expected here)"}
KNOWN_TITLE = "Known at this site"  # pipeline.lookup: a match on the site's known-emitters list


@dataclass
class Verdict:
    disposition: str
    rule_id: str
    reason: str
    next_step: str
    notes: list = field(default_factory=list)

    @property
    def group(self):
        return GROUP_OF[self.disposition]

    def text(self):
        """The one line a review card shows under "Judge"."""
        line = f"{WORDS[self.disposition]}: {self.reason}"
        return " ".join([line, *self.notes])

    def as_dict(self):
        return {"disposition": self.disposition, "rule_id": self.rule_id, "reason": self.reason,
                "next_step": self.next_step, "notes": list(self.notes)}


def more_cautious(group_a, group_b):
    """The more cautious of two site-check groups: needs_review, then unknown, then expected."""
    return min(group_a, group_b, key=CAUTION.index)


def _band_modulations(facts, bands):
    by_id = {band["id"]: band for band in bands}
    return [set(by_id[band_id]["modulations"]) for band_id in facts.get("matches") or [] if band_id in by_id]


def judge_signal(facts, bands, meta=None, reliability=None):
    """The verdict for one signal. `facts` is `pipeline.review.signal_facts`; `bands` the site check's bands."""
    label = str(facts.get("signal_class") or "").strip().lower()
    confidence = facts.get("class_confidence")
    group = facts.get("group")
    name = evidence.class_name(label, reliability) if label else ""

    if not label:
        return Verdict(WHITE, "not-classified", "The classifier has not named this signal, so it cannot be judged.",
                       "Keep listening; it is judged once the classifier names it.")
    if group == REVIEW:
        return Verdict(RED, "site-check-red", facts.get("reason") or "The site check flagged it.",
                       facts.get("check_next") or "Follow the review card.")
    bar = evidence.threshold(meta)
    if label == evidence.UNKNOWN or (isinstance(confidence, (int, float)) and confidence < bar):
        said = "" if label == evidence.UNKNOWN else f" (it said {name} at {confidence:.2f})"
        return Verdict(WHITE, "below-threshold",
                       f"The classifier was not sure enough to name it{said}; its threshold is {bar:.2f}.",
                       "Keep listening, or move closer for a stronger signal.")
    if group == UNKNOWN:
        return Verdict(WHITE, "not-in-profile",
                       f"Looks like {name}, but the site check found nothing on this site's list it fits.",
                       facts.get("check_next") or "Review it, and add it to the site's list if it belongs.")
    wanted = evidence.modulations_of(label, meta)
    carried = _band_modulations(facts, bands)
    if wanted and carried and facts.get("title") != KNOWN_TITLE and not any(wanted & mods for mods in carried):
        return Verdict(WHITE, "label-does-not-fit-band",
                       f"The classifier says {name}, but {facts.get('band_name') or 'this band'} does not carry that kind of signal.",
                       "Treat the label as doubtful; compare the frequency with the band's usual users.")
    rule = str(facts.get("rule_class") or "").strip().lower()
    if rule and rule != label:
        return Verdict(WHITE, "model-and-rule-disagree",
                       f"The classifier says {name}, but the band rule says {evidence.class_name(rule, reliability)}.",
                       "Log it; one of the two is wrong.")
    level = evidence.tier(label, reliability)
    if level == "not_tested":
        return Verdict(WHITE, "class-not-tested", f"Looks like {name}, a class the classifier was never tested on.",
                       "Confirm it another way before calling it normal.")
    notes = []
    if level == "limited":
        notes.append(f"{name} is only partly tested in this classifier.")
    if label == "wifi" and not facts.get("wifi_frames"):
        notes.append("No Wi-Fi frames were confirmed at this stop.")
    return Verdict(BLUE, "expected-here", facts.get("reason") or f"{name} that this site expects.", "No action.", notes)

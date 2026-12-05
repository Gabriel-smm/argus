# judge

The judge is a second opinion on each live signal, after the site check. It gives every signal a disposition of **blue** (expected here), **white** (not sure) or **red** (not expected here), with a one-line reason (SRS FR-18 to FR-20). Built by Andrew Hans; this version ports his rule-based judge (branch `AndrewWHans-judge-architecture`) onto the live app.

## Why it is needed

The site check (`pipeline/lookup.py`) asks "does this frequency and width fit a band this site expects?". It does not read the classifier's label. So on the live radio a signal the classifier could not name ("unknown"), or "Wi-Fi" heard in the FM band, is still "Normal here". The judge reads the label, its confidence, the band rule and how well tested the class is, and never calls such a signal blue (FR-19, NFR-4: a wrong "safe" verdict is the worst failure).

## What it reads

Only files already in the repository, so it adds no new policy values:

| What | From |
|---|---|
| The classifier's threshold (0.52) and which modulation each class stands for | `models/signal-classifier/meta.json` (`threshold`, `service_of`) |
| How far each class is tested | `data/context/model_reliability.json` (`tier`) |
| Which modulations each band carries | `data/context/bands.csv`, as the site check loads it |
| The site check's group, reason and matched bands | `pipeline/review.py` `signal_facts` |
| The live jamming alert and what each stop heard steadily | the live snapshot (`pipeline/live_alerts.py`, `pipeline/live_session.py`) |

## The rules

First match wins (`rules.py`):

| # | Rule id | When | Then |
|---|---|---|---|
| 1 | `not-classified` | no class | white |
| 2 | `site-check-red` | the site check says it needs a closer look (GPS band, restricted list) | red |
| 3 | `below-threshold` | the classifier said "unknown", or its confidence is under its threshold | white |
| 4 | `not-in-profile` | the site check found no band on this site's list it fits | white |
| 5 | `label-does-not-fit-band` | the class names a service (Wi-Fi, cellular, Bluetooth, key fob, FM) whose modulation none of the matched bands carries | white |
| 6 | `model-and-rule-disagree` | the band rule (`pipeline/signal_rules.py`) names the signal differently | white |
| 7 | `class-not-tested` | the class has no test results (today: carrier) | white |
| 8 | `expected-here` | anything else the site check calls expected | blue |

A device on the site's own list of known emitters skips rule 5. Blue Wi-Fi with no confirmed Wi-Fi frames, and classes that are only partly tested, say so in the reason.

**Jamming** (`jamming.py`): each active jamming alert from the live radio (a wide signal covering a shared band for 3 passes) becomes the site report's jamming assessment, so the report's headline reads "Possible jamming" and the **Possible jamming** review card opens, not only the banner. What the stop heard steadily and lost in its latest pass is listed as "usually heard here but missing".

## How it plugs in

One call in `pipeline/live_risk.py` (`judge.annotate`). It fills fields the app already reads:

| Field | Shown in |
|---|---|
| `judge` | the "Judge" line on review cards |
| `combined` | the more cautious of the site check and the judge |
| `agree` | false when the two differ; opens "Checks disagree" once the combined verdict decides |
| `judge_verdict` | disposition, rule id, reason, next step (API) |

The site check still decides each card (`review.final_verdict`); the judge does not change Diana's lookup, review or risk code. `ARGUS_JUDGE=0` switches the judge off.

## Limits

- **Noise floor is not measured live.** The live spectrum is in dB above its own median, so a rise of the whole floor does not show. Jamming comes from the live alert's wide, always-on signal.
- **No drone rule yet (FR-21).** Live rows carry no `hopping`, and the site check's "Possible drone" fired on everyday Wi-Fi and Bluetooth in the team's room recordings, so it is kept quiet live.
- **PSK, QAM and carrier** name a modulation, not a service, so rule 5 makes no band claim for them.
- The chat model does not see the judge's verdicts yet.

## Tests

`tests/test_judge.py`, run with the rest: `.venv/bin/python -m pytest tests`.

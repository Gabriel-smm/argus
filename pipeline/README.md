# pipeline

The Argus service behind the app (`server.py`, port 8000) and its command-line tools. This page maps the modules; the HTTP API is in the [root README](../README.md#the-argus-service), setup in [local-setup.md](../documentation/local-setup.md). Owners are the people who built each module; see [team.md](../documentation/team.md).

Tests are in `tests/test_<module>.py` (run `.venv/bin/python -m pytest tests` from the repository root). They do not touch a radio or call Ollama.

## Live listening (the HackRF)

| Module | What it does | Used by | Owner |
|---|---|---|---|
| `live_session.py` | Runs the radio loop from `mod-classifier/ui/live.py` in a background thread: scans the frequency stops over and over, keeps the latest result per stop and steady labels over the last 5 passes | `/live/start`, `/live/stop`, `/live`, `/live/history`, `/live/device` | Gabriel |
| `live_alerts.py` | Raises an alert the moment a signal needs a look: the site check flags it, a wide signal covers a shared band for several passes (possible jamming), or an unnamed signal keeps coming back. Says what was seen and what to check, never "hostile" | `/live` | Gabriel |
| `live_context.py` | Turns a live snapshot into the text the chat model answers from | `/live`, `/context` | Gabriel |
| `live_risk.py` | Gives the live signals the same risk report a scan gets, for the signed-in role and the site's authorised devices | `/live`, `/live/role` | Diana |
| `signal_level.py` | How strong a signal is, a Wi-Fi frame check, and a rough distance for Bluetooth and Wi-Fi (a factor of 2 either way is normal) | `mod-classifier/ui/live.py`, `review.py` | Gabriel |
| `signal_classifier.py` | Loads the trained signal classifier (`models/signal-classifier/`) and names each signal in an IQ capture, with "unknown" when unsure | `mod-classifier/ui/live.py`, `finetune/train_classifier.py` | Gabriel |
| `signal_features.py` | The features of one detected signal, the same in training and live | `signal_classifier.py`, `finetune/` | Gabriel |
| `signal_rules.py` | Reference labels from rules (FM only in 88-108 MHz, Bluetooth advertising on three channels, ...), to check the classifier on room recordings and to label them for training | `finetune/validate_rules.py`, `finetune/room_dataset.py`, `mod-classifier/ui/live.py` | Gabriel |

## Site check, review and risk

| Module | What it does | Used by | Owner |
|---|---|---|---|
| `lookup.py` | The site check: is this signal normal here? Sorts each signal into expected, unknown or needs review, from the band table and the site profile in `data/context/`. Also the bands to watch | every result, `/bands` | Diana |
| `review.py` | The review card for a flagged signal: urgency, steps, who to call, a report to copy, from `review_playbook.json` and the user's role | `/review`, `/contacts`, `/profiles` | Diana |
| `risk.py` | Every signal as Act now, Check soon, Log it or Normal here; the report order, counts and scan log | every result's `site_report.risk` | Diana |
| `reliability.py` | How far to trust each classifier class, which radios suit it, known issues (files built by `scripts/build_reliability.py` and `scripts/build_classifier_reliability.py`) | `/model-health` | Diana |
| `direction.py` | Reads Juan Maddela's squad simulation (`direction-sim/`) and adds the playbook's first step. Simulated, not live data | `/direction` | Diana (simulation by Juan) |

## Shared helpers

| Module | What it does | Used by | Owner |
|---|---|---|---|
| `context.py` | Builds the site report (`build_site_report`) and the group words the review cards use | `live_risk.py`, `review.py` | Diana |
| `added_data.py` | The saved recordings Replay plays, with format, privacy, phone-band and licence checks, for "Your added data" | `/added-data` | Diana |
| `uploads.py` | Lists of the site's known emitters added in the app (also reads recordings, for the archived scan) | `/live/start`, `/live/role` | Diana |
| `inputs.py` | File checks and the `InputError` a bad file raises | `server.py`, `uploads.py` | José, Gabriel |
| `ollama.py` | Local Ollama client: rewords two sentences of a review card when `ARGUS_POLISH=1` | `review.py` | José, Gabriel |

## Archived: the Laya file scan

Not used by the app since the demo became live-only (PR #19). Kept for reference; running it needs `pip install laya` and `models/laya-rf-modes`.

| Module | What it does | Owner |
|---|---|---|
| `laya.py`, `checkpoint.py` | The Laya wrapper and which checkpoint to load | Gabriel |
| `analysis.py` | One Laya run, sharing the GPU with Ollama (unloads it first, reloads after) | Diana, Gabriel |
| `trace.py` | What each of seven stages found for one signal, for the old Scan page | Diana |
| `__main__.py` | `python -m pipeline "question"`: classify a file from the terminal | Gabriel |

## Capture ingest

| Module | What it does | Used by | Owner |
|---|---|---|---|
| `sweep.py` | Reads rtl_power and hackrf_sweep CSVs and finds the signals | `ingest.py`, `uploads.py` | Inez |
| `iq.py` | Reads IQ recordings (`.cu8`, `.cs8`, SigMF) and finds the bursts | `ingest.py` | Inez |
| `features.py` | Finds the bursts in an IQ capture and measures each one | `iq.py`, `signal_features.py` | Gabriel |
| `ingest.py` | `python -m pipeline.ingest`: turns a capture into a data file the app accepts | CLI | Inez |

## The service

`server.py` holds the endpoints. It keeps one result in memory and runs one job at a time; a second run started while one is going is refused.

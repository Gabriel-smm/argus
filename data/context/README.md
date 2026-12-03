# Site check data

The signal classifier names each signal. The site check asks a second question: **is this signal normal here?** It compares every signal with the files in this folder and puts it in one of three groups, with a reason and what to check next.

| Group | When |
|---|---|
| **needs a closer look** | On the site's restricted list; any signal on GPS L1; or a drone-like link with no Remote ID heard (or not checked) |
| **unknown** | No band on the list covers it; its width or modulation does not fit the band it is in; a drone that *is* broadcasting Remote ID; or a band that is allowed but not normally seen at this site |
| **expected here** | It fits a band that is on the site's expected list |

The rules are in [pipeline/lookup.py](../../pipeline/lookup.py). They are plain rules, not a trained model, so anyone can read why a signal landed where it did, and changing the site file changes the answer without retraining.

Try it with no radio or Ollama:

```bash
python -m pipeline.lookup data/observations-site-demo.jsonl
```

## Files

| File | What | Built from |
|---|---|---|
| `bands.csv` | 32 frequency bands between 88 MHz and 6 GHz: what normally uses each one, its usual width and modulation, whether it hops, whether it is a drone link, and whether it is a protected safety band | NTIA US Frequency Allocation Chart; FCC Part 15; Open Drone ID; drone recordings in the source log. Edited by hand |
| `ism_devices.csv` | 392 consumer device types (weather stations, tire sensors, meters, remotes) that transmit at 315, 433, 868 and 915 MHz | [rtl_433](https://github.com/merbanan/rtl_433) device list (GPL-2.0). Rebuild with `python -m context_sources.rtl433` |
| `remote_id.json` | Where drones broadcast Remote ID, and what each message carries | [Open Drone ID](https://github.com/opendroneid) (`opendroneid.h`), ASTM F3411 |
| `site.json` | The demo site: Notre Dame campus, its expected bands, restricted list and nearby features | Hand-written. Fill `nearby` from OpenStreetMap with `python -m context_sources.osm_site` |
| `site_example_overseas.json` | Illustration of swapping the frequency list for another area. Not real allocations | Hand-written |
| `site_power_plant.json` | A critical-infrastructure site, for the military "Critical infrastructure" site type: the plant's own 5 GHz Wi-Fi, 433 MHz and 902-928 MHz sensors, phone networks and FM radio; no 2.4 GHz Wi-Fi, Bluetooth, aircraft or radar. Example values | Built from `site.json` with the bands of Andrew's judge example `site_power_plant.toml` (branch `AndrewWHans-judge-architecture`). Hand-written |
| `user_profiles.json` | The roles on the sign-in page, in order: commercial ship, military site survey, and RF expert (technical analysts; cards worded like the military survey's, `cards_like`); per role its setup sections and questions, the page it lands on, who to call in order, sea-area contacts, and extra bands a ship expects. Also the contact directory (NAVCEN, UKMTO, NATO Shipping Centre) with sources | Hand-written, verified 2026-12-01 |
| `bands_maritime.csv` | 7 bands a ship hears that a land site's table leaves out: marine VHF, AIS, distress beacons (406 MHz), Inmarsat, Iridium, ship S-band radar. Same columns as `bands.csv`; loaded only for the commercial ship role | ITU Radio Regulations, ITU-R M.1371, COSPAS-SARSAT. Edited by hand |
| `review_playbook.json` | What to do about a flagged signal: one review per situation (possible jamming, GPS, drone, distress beacon, AIS, safety band, unknown, not sure, checks disagree), each with urgency, steps per role, what not to do, why it matters and what to report, plus the rules the chat model follows when it rewords a card | Hand-written, verified 2026-12-01. [PLAYBOOK.md](PLAYBOOK.md) is the same content to read |
| `PLAYBOOK.md` | `review_playbook.json` and `user_profiles.json` as one readable page | Kept in step with the two JSON files by hand |
| `model_reliability.json` | How far to trust each class of the classifier the demo uses, Gabriel's room-trained model (`models/signal-classifier/`): lab test windows and accuracy, clean and with noise added; results at each place it never trained on (lab-only model against lab plus the other places); what it is most often taken for under noise (only a clear winner); a tier (**well tested**: 85%+ under noise in the lab and at every new place; **limited**; **not tested**); the confidence threshold; the data sources (lab and room recordings, real, team-recorded, no cellular IQ stored); and a short note on the previous model | Built by `python scripts/build_classifier_reliability.py` from `models/signal-classifier/meta.json` and the result tables in `finetune/README.md` (the full `classifier_report.md` is not committed). Do not edit by hand |
| `radios.json` | The radio the model was trained and tested on: HackRF One at 20 MS/s. Other radios are untested | Same script |
| `known_issues.json` | Known gaps in the current classifier from PR #17: the Wi-Fi reference rule fires on noise, LTE and FM are weak at a new place, lab signals are imitations. Each with a plain explanation, the planned fix and a status (`open`, `in_progress`, `fixed`) | Gabriel's PR #17 notes, 2026-12-02. Edited by hand: change `status` as fixes land |
| `model_reliability_w5.json`, `radios_w5.json`, `known_issues_w5.json` | The previous model, Odon's wave-5 classifiers (`mod-classifier/`): per class recall of three models, routing, datasets and licences, three radios, and Gabriel's wave 5 data audit. Only its headline is shown now, as "Previous model" | `python scripts/build_reliability.py` (the audit by hand) |

## What the sign-in answers change

`site_files` and `site_for` in [pipeline/lookup.py](../../pipeline/lookup.py):

| Answer | Effect |
|---|---|
| Military **Site type** | Critical infrastructure uses `site_power_plant.json`; base perimeter, forward operating site and training area use `site.json` (or `ARGUS_SITE`) |
| Military **Region**, ship **Sea area** | United States and US waters use the US table, as `site.json` does. Any other answer swaps in `site_example_overseas.json`: its expected bands, kept only where this kind of site uses them, plus bands only that region has (868 MHz devices), and its restricted list. The demo coordinates are dropped, since they are in the US |
| Region in Europe, Middle East, Red Sea / Gulf, Mediterranean, Black Sea or Baltic | "Signal in the GPS band" is **Act now** (`raise_in_regions` in `review_playbook.json`, which can only raise an urgency). It is already Act now everywhere in the playbook, so today this changes nothing on screen |
| Phones, flag | Contacts on the review cards (see below) |
| Ship name, flag, "Where are you?", site type | The report copied from a review card |
| **Antenna** (every role; `default` Omnidirectional) | Shown in the app's sensor bar and sets the Overview's direction line. It changes no verdict: Argus does not work out direction from any antenna yet |

Each setup field's `hint` in `user_profiles.json` says this in one line under the field.

## Review cards

When a signal needs a closer look or is unknown, [pipeline/review.py](../../pipeline/review.py) picks its review from `review_playbook.json`, most urgent first: a flagged jamming assessment or a wide, unexplained signal in a band the site relies on is **possible jamming**; then the GPS band, a distress beacon, a drone link, odd AIS activity, a safety band, checks that disagree, a classifier that is not sure (a real model result only, not a band-based sample), and otherwise **unknown signal**. The card is filled in for the signed-in role: its steps, and contacts in order (the role's own, then the ship's sea area, then NAVCEN for a US-flag ship). A phone left blank at sign-in shows "not set up yet". It is plain rules, so the same signal and role always give the same card. A signal on the site's restricted list gets the unknown-signal card for now: the playbook has no review for it yet.

Try it without a radio or Ollama: `python -m pipeline.review data/scenes/drone.jsonl commercial_ship`.

**Drones, with the direction simulation.** `first_step_by_direction` in `review_playbook.json` holds the rules on distance band and trend (getting closer or close: take cover, report it, stay put; moving away: report it, keep Argus running; far and holding still: report it). `GET /direction` applies them to the simulation's drones for the Direction (sim) tab; the live review cards do not use the simulation. **Find the device**: for ships, a live device not on the list gets the playbook's `guided_walk`, read on the radio's live signal level.

**Devices not on the list.** A list of known devices added in the app is the site's or ship's authorised list. A Wi-Fi or Bluetooth device (named so by the classifier, not by a band-based sample) that is normal by band but not on the list gets the **unauthorized_device** card, "Not on the ship's list" or "Not on the site's list": Check soon, raised to Act now once it has stayed more than 10 minutes (`raise_after_s`). Wi-Fi counts only when Wi-Fi frames were confirmed (`pipeline/signal_level.py`), because the Wi-Fi rule can fire on noise; with no list added, nothing is flagged. A network name or maker matching Starlink or SpaceX adds "It looks like a Starlink router." Live signals also carry a rough distance from signal strength ("About 8 m"), shown as a characteristic and on the report's rows; it is never a direction.

Each signal's level on the report is its card's urgency: **Act now**, **Check soon** or **Log it**, or **Normal here** when it is expected. [pipeline/risk.py](../../pipeline/risk.py) groups signals with the same review into one row, orders rows by review (jamming, GPS band, distress beacon, drone link, device not on the list, AIS, safety band, restricted, checks disagree, not sure, unknown) and writes the scan log from the same results.

## Optional fields in a data file

A signal row may carry two extra fields, which the site check uses:

- `hopping`: `true` if the signal jumps between channels, `false` if it stays put.
- `remote_id`: `true` if a Remote ID broadcast was heard from it, `false` if one was listened for and not heard. Leave it out if nobody checked.

## Changing the data

- **Another site:** copy `site.json`, change the name, coordinates and `expected_bands`, then start the app with `ARGUS_SITE=data/context/your_site.json`. Run `python -m context_sources.osm_site --site data/context/your_site.json` once, with internet, to fill in nearby airports, towers and power stations. Argus itself never goes online.
- **A band:** edit a row in `bands.csv`. Widths are in kHz, frequencies in MHz, lists are separated by `;`. Run `python -m pytest tests/test_lookup.py` afterwards; it checks the table is consistent.
- **Accuracy:** `data/observations-site-demo.jsonl` has 17 hand-made signals across the three use cases, each with the group it should land in (`expected_triage`). The demo command above prints the agreement. These rows were written together with the rules, so they show the rules work as intended; they are not evidence of accuracy on real recordings.

## Tried on real recordings

The burst features on `main` (`pipeline/features.py`) give real measurements to test against:

| Data | Signals | Site check result | What it means |
|---|---|---|---|
| DroneRF (`data/train/dronerf.jsonl`), real Parrot and DJI drone bursts at 2.4 GHz | 695 | 692 expected here (as Wi-Fi or Bluetooth), 3 unknown | **The site check cannot tell a drone from Wi-Fi by frequency and width alone.** These rows carry no Remote ID field, and a drone video link looks like Wi-Fi. Catching these is the classifier's job, trained on the burst features; the site check adds Remote ID and the site context on top |
| NIST 3.5 GHz radar (`data/train/nist_radar.jsonl`), simulated radar pulses | 91 | 80 unknown, 11 expected here | A signal on less than 1% of the time with a steady pulse interval is read as pulsed radar, which is not expected on campus. The 11 are radar bursts long enough to pass as a CBRS network |

## Known limits

- Drone link widths and the 900 MHz and 5.8 GHz drone rows are typical values from public specs, marked "to verify" in `source`. Check them against real recordings.
- Barrage jamming across a whole band lands in **unknown**, not **needs a closer look**: the table can say it fits nothing, not that it is jamming. Its review card does say **Possible jamming**: a signal over 1 MHz wide that fits nothing in a band the site normally hears gets that card.
- OpenSky and GPSJam are named as places to check GPS interference, not loaded: OpenSky's free live feed does not carry the navigation-accuracy fields, which need research access.
- Overture Maps overlaps OpenStreetMap for this purpose, so only OpenStreetMap is used.

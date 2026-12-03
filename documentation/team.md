# Who built what

Argus started at SprintHack@ND (October 2026) and grew into a live radio monitor for the Dec 5 demo. Six people built it. This page says who made each part, so you know whom to ask about it.

| Person | Main parts |
|---|---|
| [Gabriel Marques](#gabriel-marques) | Laya fine-tuning, the signal classifier and its recordings, live HackRF listening, signal level and distance, the signal monitor page, CI |
| [Diana Lara](#diana-lara) | Site check, review cards, risk report, classifier reliability, sign-in roles, the Scan page, uploads, the combined app (Overview, RF expert, nav bar), the direction integration |
| [Inez Odon](#inez-odon) | `mod-classifier/` (dataset loaders, models, CRC training waves 1 to 5, Burst Router), capture ingest |
| [José Lima](#josé-lima) | The first version: the chat app, the LangGraph agent and the Ollama connection |
| [Juan Maddela](#juan-maddela) | The squad direction simulation (`direction-sim/`) |
| [Andrew Hans](#andrew-hans) | The Software Requirements Specification, the rule-based judge, the demo scenarios |

## Recent work (Nov 25 to Dec 2)

| What | Who | Where | PR |
|---|---|---|---|
| Over-the-air recordings with RadioHound's signal generator | Gabriel | `collect/` | #13 |
| Signal classifier trained on those recordings, with a calibrated "unknown" | Gabriel | `pipeline/signal_classifier.py`, `pipeline/signal_features.py`, `finetune/`, `models/signal-classifier/` | #15 |
| Live HackRF test in the terminal and an unattended recording script | Gabriel | `mod-classifier/ui/hackrf.py`, `live.py`, `live_cli.py`, `mod-classifier/scripts/record.sh` | #18 |
| Rule-based reference labels, to check the classifier on room recordings | Gabriel | `pipeline/signal_rules.py` | #18 |
| Live listening over HTTP, with alerts and chat context | Gabriel | `pipeline/live_session.py`, `live_alerts.py`, `live_context.py`, `/live*` endpoints | #18 |
| Signal monitor page: panorama spectrum, waterfall, device card, alerts, chat that explains itself | Gabriel | `frontend/components/monitor/`, `hooks/use-live.ts`, `lib/signals.ts`, `lib/panorama.ts`, `lib/summary.ts` | #18 |
| Signal level, Wi-Fi frame check and rough Bluetooth / Wi-Fi distance | Gabriel | `pipeline/signal_level.py` | #18 |
| Classifier retrained with room recordings, scored by leaving each place out | Gabriel | `models/signal-classifier/` | #18 |
| Review cards, review playbook and user roles | Diana | `pipeline/review.py`, `data/context/review_playbook.json`, `user_profiles.json` | #18 |
| Risk-ordered report and scan log, live and for scans | Diana | `pipeline/risk.py`, `pipeline/live_risk.py`, `frontend/lib/risk.ts` | #18 |
| Scan page as a live pipeline view (removed again when the app became live-only, #19) | Diana | `pipeline/trace.py` | #18 |
| Uploaded recordings and lists of known emitters | Diana | `pipeline/uploads.py`, `frontend/components/added-files.tsx` | #18 |
| App made live-only: Laya scan, demo scenes and scan page taken out (code archived) | Gabriel | `pipeline/server.py`, `frontend/` | #19 |
| Combined app: sign-in, Overview, RF expert (Gabriel's monitor), Reliability and data, nav bar | Diana | `frontend/components/app-shell.tsx`, `nav-bar.tsx`, `overview.tsx`, `sign-in.tsx`, `role-menu.tsx` | #18 |
| Direction to drones from the squad simulation | Juan (simulation), Diana (connection to the app) | `direction-sim/`, `pipeline/direction.py`, `frontend/components/direction-page.tsx` | #20 |
| Direction tab with sensors connected; sensor bar and antenna setup; reliability sets (earlier model restored, your added data); live "How Argus is thinking"; logo opens role selection | Diana | `frontend/components/direction-page.tsx`, `sensor-bar.tsx`, `backend-view-w5.tsx`, `added-data-view.tsx`, `live-thinking.tsx`, `pipeline/added_data.py` | – |

## Gabriel Marques

- **Laya fine-tuning** (archived since #19): the data converters, dataset builder, training and evaluation in `finetune/`; the Laya wrapper (`pipeline/laya.py`, `checkpoint.py`).
- **Burst measurement**: `pipeline/features.py`, the NIST radar and DroneRF loaders.
- **Over-the-air collection** with RadioHound (`collect/`) and the **signal classifier** trained on it (`pipeline/signal_classifier.py`, `signal_features.py`), later retrained with room recordings labelled by the reference rules (`signal_rules.py`).
- **Live listening**: the HackRF test CLI (`mod-classifier/ui/live_cli.py`, `live.py`, `hackrf.py`), the service that runs it from the app (`pipeline/live_session.py`), its alerts (`live_alerts.py`) and chat text (`live_context.py`).
- **Signal level and rough distance** (`pipeline/signal_level.py`).
- **Signal monitor** (`frontend/components/monitor/`, the RF expert page) and `frontend/components/stop-list.tsx`, `chat-panel.tsx`.
- **Live-only app** (#19): took the Laya scan and demo scenes out of the app; Replay of saved recordings is the backup without a radio.
- **Repository tooling**: CI and the PR template (`.github/`), `CLAUDE.md`, the project write-up (`documentation/document.md`), the Dec 5 demo plan.

## Diana Lara

- **Site check**: is a signal normal here? (`pipeline/lookup.py`, the band table and site profiles in `data/context/`, the builders in `context_sources/`).
- **Review cards**: what to do about a flagged signal, who to call, a report to copy (`pipeline/review.py`, `data/context/review_playbook.json`, [PLAYBOOK.md](../data/context/PLAYBOOK.md)).
- **Risk report**: every signal as Act now, Check soon, Log it or Normal here (`pipeline/risk.py`, `live_risk.py`).
- **Classifier reliability**: how far to trust each class, which radios it works with, known issues (`pipeline/reliability.py`, `scripts/build_reliability.py`, `scripts/build_classifier_reliability.py`, `/model-health`).
- **Sign-in roles** (military site survey, commercial ship) and their setup questions (`data/context/user_profiles.json`, `/profiles`, `/contacts`).
- **Scan page** (taken out of the app in #19): demo scenes and the pipeline trace (`pipeline/trace.py`). Still in the app from that work: the frequency strip, the language menu (English, Spanish, French) and field-to-HQ packets (`frontend/lib/i18n.ts`, `lib/packet.ts`).
- **Uploads** of recordings and known emitters (`pipeline/uploads.py`).
- **Data page**: Air View and Backend View (`frontend/components/data-page.tsx`, `backend-view.tsx`, `/bands`).
- **The combined app**: Overview, RF expert, Reliability and data, nav bar, setup form (`frontend/components/app-shell.tsx` and neighbours).
- **Direction in the app**: connected Juan's simulation to the service and the pages (`pipeline/direction.py`, `/direction`, `frontend/lib/direction.ts`, and the Direction (sim) tab, `direction-page.tsx`).
- **Sensor bar and antenna setup** on the live pages (`frontend/components/sensor-bar.tsx`, `lib/sensor.ts`); the logo reopening role selection with answers kept.
- **Reliability sets**: the earlier model's view restored and "Your added data" with its checks (`backend-view-w5.tsx`, `added-data-view.tsx`, `pipeline/added_data.py`, `/added-data`).
- **How Argus is thinking** on live passes (`frontend/components/live-thinking.tsx`, `lib/live-thinking.ts`).

## Inez Odon

- **`mod-classifier/`**, the IQ classifier: the dataset catalogue and downloads (`mcls.acquire`), loaders for each dataset, window shards, 1D, 2D and fused CNN models, the training loop, calibration, evaluation, and the CRC jobs that trained waves 1 to 5 (`mod-classifier/crc/`, `mod-classifier/runs/crc/`).
- **Burst Router** page that sends each burst to the best model for its band (`mod-classifier/ui/app.py`).
- **Capture ingest**: rtl_power and hackrf_sweep sweeps (`pipeline/sweep.py`), IQ files (`pipeline/iq.py`) and the ingest CLI (`pipeline/ingest.py`).

## José Lima

- **The first version** (SprintHack@ND): the Next.js chat app on assistant-ui, the LangGraph agent (`frontend/backend/agent.ts`), the proxy (`frontend/app/api/`), and the local Ollama client (`pipeline/ollama.py`), with tool calling over the classified rows.

## Juan Maddela

- **Squad direction simulation** (`direction-sim/`, see its [README](../direction-sim/README.md)): emulated wearable detectors, an EW backpack and a handheld direction finder, and from them, per drone, a compass direction, a distance band, whether it is getting closer and what to do. Simulated, not live data. Diana committed it to this repository.

## Andrew Hans

- **Software Requirements Specification** (`Argus Software Requirements Specification (SRS).pdf`).
- **The judge**: a rule-based site judge with jamming and location checks, on the branch `AndrewWHans-judge-architecture`. Its power plant site bands are in `data/context/` (see [data/context/README.md](../data/context/README.md)).
- **Demo scenarios** (`data/scenes/`, see [data/scenes/README.md](../data/scenes/README.md)), played as scenes on the Scan page until the app became live-only (#19). Diana added them to the app.

## How this page was made

From the git history (`git log` per file) and the commit messages. Where someone committed another person's work, the commit message names the builder (Juan's simulation, Andrew's scenarios), and the builder gets the credit. Update this page in the same branch as new work.

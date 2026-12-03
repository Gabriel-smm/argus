# Argus

![Argus: plain-language answers about the radio spectrum, running locally](documentation/assets/01-hero.png)

Argus tells someone who is not an RF expert what signals are on the air around them, in plain language, on their own machine. A HackRF listens to the room, a classifier names each signal (Wi-Fi, FM radio, Bluetooth, ...), Argus raises an alert the moment something needs a look, and a local chat explains it all.

**HackRF → signal classifier (LightGBM) → local chat model → the app.**

Started at SprintHack@ND and built by Gabriel Marques, Diana Lara, Inez Odon, José Lima, Juan Maddela and Andrew Hans ([who built what](documentation/team.md)). Everything runs on one computer, with no cloud service.

| Read | For |
|---|---|
| [documentation/document.md](documentation/document.md) | The hackathon write-up (a snapshot: it describes the earlier Laya version) |
| [documentation/local-setup.md](documentation/local-setup.md) | Step-by-step setup on a new machine, with troubleshooting |
| [frontend/README.md](frontend/README.md) | The app and the chat agent |
| [finetune/README.md](finetune/README.md) | How the signal classifier is trained and tested |
| [mod-classifier/README.md](mod-classifier/README.md) | The IQ classifier research code, the live radio code and the Burst Router page |
| [direction-sim/](direction-sim/README.md) | Juan Maddela's squad direction simulation |
| [pipeline/README.md](pipeline/README.md) | The Argus service, module by module |
| [documentation/team.md](documentation/team.md) | Who built what |

## What it does

Sign in with a role (military site survey, commercial ship, RF expert) and, if you like, fill in the short setup. Then press **Listen**: Argus visits 12 everyday frequencies in turn with a HackRF (receive only), names each signal it finds, and keeps the labels over the last few passes.

- **Overview**: what needs doing, ordered by risk (act now, check soon, logged), with a review card per flagged signal: what to check, who to call, and a report to copy. **Package for HQ** saves the result as a file someone else can open.
- **RF expert**: the receiver, a spectrum and waterfall per frequency, and the alerts: something on GPS or a restricted band, a wide signal that never stops in a shared band (possible jamming), or an unknown signal that keeps coming back. Each alert says why it stands out and what to check next, never "hostile".
- **Reliability and data**: how far to trust each class the classifier names, and which radios suit it.
- **Chat**: answers questions such as "Is anything unusual?" from what was heard.

**Replay** (on the RF expert page) plays saved recordings instead of the radio, the backup when no HackRF is plugged in. See [frontend/README.md](frontend/README.md).

## Quick start

You need Python 3.12, Node 22 and [Ollama](https://ollama.com) running. For the radio, a HackRF One with `hackrf_transfer` on `PATH`; Replay needs none.

```bash
# from the repository root
python3.12 -m venv .venv
.venv/bin/pip install -r requirements.txt
ollama pull qwen3:4b-instruct

cd frontend
cp .env.example .env.local
npm install
npm run dev
```

Then open <http://localhost:3000>, choose a role, choose **Radio** or **Replay** on the RF expert page, and press **Listen**. `npm run dev` starts the web app, the chat agent and the Argus service together.

On the report, **Add data** takes a list of the site's known emitters (a name and a frequency each, as JSON or CSV); the live report then counts them as normal.

## How it works

| Process | Address | Job |
|---|---|---|
| Next.js app | `localhost:3000` | The page: sign-in, the Overview (risk-ordered report), live listening, alerts, the Reliability and data page and the chat. Forwards requests to the Argus service |
| LangGraph agent | `localhost:2024` | Builds each chat turn ([frontend/backend/agent.ts](frontend/backend/agent.ts)) |
| Argus service | `localhost:8000` | Listens with the HackRF, names each signal with the classifier, raises alerts and keeps the current result ([pipeline/server.py](pipeline/server.py)) |
| Ollama | `localhost:11434` | Runs the chat model |

**Listening.** For each frequency, the service records a short IQ capture, finds the signals in it, measures each one (`pipeline/signal_features.py`) and names it with the signal classifier, a LightGBM model in `models/signal-classifier/` (`pipeline/signal_classifier.py`). Below its confidence threshold the answer is `unknown`. The radio code is `mod-classifier/ui/live.py`; the service runs it in a background thread (`pipeline/live_session.py`).

**A chat turn.** On every message the agent asks the service for the current result and puts it in the system prompt, so the chat always answers from what the radio hears now. If nothing has been heard, or the service is down, the model is told to say so and not to invent signals.

**What the chat model is given.** Not the raw signals. The service does the counting and hands over a short summary: what was heard per frequency, the alerts, and the risk summary (`pipeline/live_context.py`).

### The site check

Next to the classifier's label, every signal is compared with a band table and a site profile and put in one of three groups: **needs a closer look**, **unknown** or **expected here**, with a reason and what to check next. The chat model is told to lead with these and never to call a signal hostile. It uses plain rules over small files in [data/context/](data/context/README.md), runs without a GPU, and changes with the site file instead of retraining. Try it alone with `python -m pipeline.lookup data/observations-site-demo.jsonl`.

### The Argus service

`npm run dev` starts it. To run it by itself:

```bash
python -m uvicorn pipeline.server:app --host 127.0.0.1 --port 8000
```

| Request | What it does |
|---|---|
| `POST /live/start` | Takes `{"source": "radio"}` (the HackRF) or `{"source": "replay"}` (saved recordings in `ARGUS_REPLAY_DIR`) and starts listening. Refused while already listening. Receive only |
| `POST /live/stop` | Stops listening |
| `GET /live/device?source=radio` | The HackRF (serial, firmware, sample rate, gain) or why it cannot be found; `source=replay` describes the saved recordings. While listening, the device in use |
| `GET /live/history` | The last 80 spectra per stop, newest first, for the waterfall |
| `GET /live` | What has been heard: per frequency, the spectrum, the latest signals and the labels over the last 5 passes, plus the alerts (`pipeline/live_alerts.py`). Each result also becomes the current result for the chat. Its `report` is the live risk report for the signed-in role (`pipeline/live_risk.py`): the Overview's |
| `GET /context` | The current result as the text the chat model answers from |
| `DELETE /context` | Forgets the current result |
| `GET /health` | Answers `{"status": "ok"}` |
| `GET /profiles` | The roles on the sign-in page (military site survey, commercial ship) and their setup questions, from `data/context/user_profiles.json` |
| `POST /contacts` | Takes `{"profile", "fields"}` and returns who that role's review cards will call, in order, for the setup screen's preview |
| `POST /live/role` | Takes `{"profile", "setup", "emitters"}`: who is listening and the site's authorised-devices list. The live risk report is rebuilt with them (`/live/start` takes the same) |
| `GET /direction` | Direction to each drone from the simulation in `direction-sim/`: band, protocol, compass direction and bearing, distance text and band, trend, uncertainty, how it was located, actions and the playbook's first step. `{"available": false}` when the simulation is not running. Simulated, not live data |
| `GET /bands` | The bands to watch at this site, most urgent first, for the role and site answers (query parameters). From the band table only |
| `GET /model-health` | How far to trust each classifier class, which radios suit it, and the known issues (`pipeline/reliability.py`). `?set=w5` gives the earlier wave-5 models (the `*_w5.json` files). 404 when `data/context/model_reliability.json` is missing (built by `scripts/build_classifier_reliability.py`) |
| `GET /added-data` | The saved recordings Replay plays (`ARGUS_REPLAY_DIR`): name, size, when saved, samples, and format, privacy, phone-band and licence checks (`pipeline/added_data.py`). Read only |
| `POST /review` | Takes `{"signal_id", "profile": {"id", "fields"}, "polish"?}` and returns the review card for one flagged signal of the current result: urgency, steps, contacts and a report to copy, from `data/context/review_playbook.json`. Plain rules, no chat model; `polish` lets the chat model reword two sentences (see [PLAYBOOK.md](data/context/PLAYBOOK.md)) |

`/live/start` and `/live/role` take the role's `profile` and `setup` (the sign-in answers `site_type` and `region`): a ship's site check also knows marine radio, AIS, distress beacons and ship satellite terminals, a critical-infrastructure site is judged as a power plant, and a region outside the US swaps in the overseas frequency list. `emitters` are lists of the site's known emitters, which the site check counts as normal (`pipeline/uploads.py`). A result's `site_report.risk` is the report ordered by risk (`pipeline/risk.py`).

One result is kept at a time, in memory: the live radio's latest.

## Configuration

| Setting | Where | Default |
|---|---|---|
| Chat model | `OLLAMA_MODEL`, in the shell and in `frontend/.env.local` | `qwen3:4b-instruct` |
| Ollama address | `OLLAMA_HOST`, in the shell and in `frontend/.env.local` | `http://127.0.0.1:11434` |
| Chat context window | `OLLAMA_NUM_CTX` in `frontend/.env.local` | Ollama's default |
| Argus service address | `PIPELINE_API_URL` in `frontend/.env.local` | `http://127.0.0.1:8000` |
| Site profile for the site check | `ARGUS_SITE` environment variable (a site file) | `data/context/site.json` |
| Recordings for Replay | `ARGUS_REPLAY_DIR` environment variable (a folder of `.sigmf-meta` files) | `mod-classifier/captures/2026-12-02-room-night` |
| Let the chat model reword review cards | `ARGUS_POLISH` environment variable (`1` to switch on) | off |
| Longest wait for the chat model to reword a review card | `ARGUS_POLISH_TIMEOUT_S` environment variable, in seconds | 30 |
| Where the direction simulation serves its picture | `ARGUS_DIRECTION_URL` environment variable | `http://localhost:8080/picture` |

The Argus service and the chat agent must name the same chat model (the service uses it to reword review cards). `qwen3:4b` (without `-instruct`) reasons at length and runs out of tokens before it answers.

## The signal classifier

A LightGBM model in [models/signal-classifier/](models/signal-classifier/) (6 MB, committed). It reads the IQ samples of each signal the HackRF finds and names one of 9 demo classes: `bluetooth`, `carrier`, `cellular`, `fm_broadcast`, `keyfob_ook`, `noise`, `psk`, `qam` or `wifi`, or `unknown` when it is not confident. It was trained on over-the-air lab recordings and retrained with recordings from a bedroom, a classroom and the library. How it is trained and scored, per class and on places it never trained on, is in [finetune/README.md](finetune/README.md#signal-classifier-radiohound); the app's Reliability and data page shows the same numbers.

[mod-classifier/](mod-classifier/) holds the research code behind it (other models trained on public lab recordings, a routing table) and the **Burst Router** ([mod-classifier/ui/](mod-classifier/ui/README.md)), its own local page: upload an IQ recording and see each burst classified. State and open gaps: [mod-classifier/STATUS.md](mod-classifier/STATUS.md).

## Direction (simulation)

[direction-sim/](direction-sim/README.md), built by Juan Maddela, simulates a squad carrying fielded RF gear (wearable detectors, an EW backpack, a handheld direction finder) and works out, per drone, its compass direction, a distance band, whether it is getting closer, how it was located, and what to do. The sensors are emulated with assumed performance, so everything it shows is **simulated, not live data**. It runs on its own, next to the app:

```bash
cd direction-sim
pip install -r requirements.txt   # numpy only; the repository's .venv already has it
python -m sim.field_demo          # serves /picture on http://localhost:8080
```

The Argus service reads it at `GET /direction` (`pipeline/direction.py`; set `ARGUS_DIRECTION_URL` to point elsewhere) and returns `{"available": false}` when it is not running, so the app never depends on it. With it running:

- It shows on the **Direction (sim)** tab (`/?view=direction`), kept apart from the live pages: a top-down map in metres with you at the centre, the squad at their positions with their kit, range rings at 300 m and 1 km, each drone with its uncertainty ellipse, the pilot when decoded, each soldier's line of bearing, colour by distance band and a trend arrow; beside it each drone's direction, distance, trend, how it was located and its numbered actions. A banner says it is a simulation, not live data.
- The Overview and RF expert pages show live data only: the simulation never reaches them or their review cards.
- `GET /direction` also gives each threat's first step from the playbook's rules on distance band and trend (getting closer or close: take cover, report it, stay put; moving away: report it, keep Argus running; far and holding still: report it). Rules only, never the language model.

## Laya (archived)

The hackathon version classified lists of observed signals from a file with a fine-tuned [Laya](https://github.com/NandhaKishorM/laya) model. The app no longer uses it. The code stays in the repository for reference: `pipeline/laya.py`, `checkpoint.py`, `analysis.py`, the `python -m pipeline` command, the training scripts in [finetune/](finetune/README.md), and the knowledge and observation files in [data/](data/). Running them needs `pip install laya` and the checkpoint in `models/laya-rf-modes`. Results and limits are in [the write-up](documentation/document.md#7-the-model).

## Tests

The tests cover the live session, the site check, review cards, the risk report and the HTTP service. They do not touch a radio or call Ollama.

```bash
pip install -r requirements-dev.txt
python -m pytest tests
```

**From a capture.** `python -m pipeline.ingest` turns an rtl_power or hackrf_sweep sweep (CSV), a raw `.cu8` / `.cs8` recording, or a SigMF recording into a list of signals, one row per signal found. See [documentation/local-setup.md](documentation/local-setup.md#from-a-capture-file).

## Limits

- One result is kept at a time, in memory: the live radio's latest. It survives a page reload but not a restart of the Argus service.
- One operator at a time.
- The classifier is weakest on LTE and FM at a place it has not heard before; see [finetune/README.md](finetune/README.md#signal-classifier-radiohound).
- Alerts flag what stands out (restricted bands, possible jamming, unknown signals that keep coming back), nothing more.
- Live listening needs a HackRF; other radios are untested.

## Repository map

| Path | What is there |
|---|---|
| [pipeline/](pipeline/README.md) | Live listening, the signal classifier, the site check, review cards, chat context and the HTTP service |
| [frontend/](frontend/) | The app: Overview, live listening (RF expert), Reliability and data, chat, the LangGraph agent and the proxies |
| [finetune/](finetune/) | Data converters and training for the signal classifier (and the archived Laya scripts) |
| [data/](data/) | The site check files (`data/context/`), and the archived Laya knowledge and observation files |
| [tests/](tests/) | Tests for the pipeline and the HTTP service |
| [mod-classifier/](mod-classifier/) | The live radio code, the IQ classifier research (training on CRC) and the Burst Router page |
| [direction-sim/](direction-sim/README.md) | Juan Maddela's squad direction simulation: compass direction, distance band and trend per drone, served at `/picture`. Runs on its own; simulated, not live data |
| [collect/](collect/README.md) | Over-the-air recordings with RadioHound's signal generator, for the signal classifier |
| [models/](models/) | The signal classifier (committed) and the archived Laya checkpoint (not committed) |
| [context_sources/](context_sources/), [scripts/](scripts/) | Builders for the site-check data and the reliability files in `data/context/` |
| [documentation/](documentation/) | The project write-up with its figures, the local setup guide, the demo plan and [who built what](documentation/team.md) |

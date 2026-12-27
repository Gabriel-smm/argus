# Run locally

This walks a new machine from a fresh clone to a working dashboard: a HackRF listens, a signal classifier (LightGBM) names each signal it finds, and a local Ollama model answers questions about what was heard.

When it is up you have three processes:

| What | Address |
|---|---|
| Dashboard (Next.js) | http://localhost:3000 |
| Chat agent (LangGraph) | http://localhost:2024 |
| Argus service | http://127.0.0.1:8000 |

Run every command from the repository root unless a step says otherwise. On Windows, use `.venv\Scripts\activate` instead of `source .venv/bin/activate`.

## 1. Prerequisites

Install these before the project-specific steps:

- **Git**
- **Python 3.12.** The virtual environment below is created with `python3.12`. Check with `python3.12 --version`.
- **Node.js 22** and **npm.** The LangGraph dev server is pinned to Node 22 in `frontend/langgraph.json`. Check with `node --version`.
- **Ollama.** Install it from [ollama.com](https://ollama.com): the macOS app, `brew install ollama`, or the Linux install script on that site. The Windows installer from the same site works too.

- **For the radio:** a HackRF One, with `hackrf_transfer` on `PATH` (the `hackrf` package). Replay needs no radio.

The chat model the app expects is `qwen3:4b-instruct`. That pull is several gigabytes and the model needs enough RAM or VRAM to load. If this machine cannot hold it, pick a smaller model that does not spend the reply on a long hidden reasoning trace, pull that instead, and set the same name in both places in the steps below (the shell for the Argus service, and `frontend/.env.local` for the chat).

The signal classifier is small (6 MB, `models/signal-classifier/`), comes with the repository and runs on the CPU.

## 2. Clone and Python environment

```bash
git clone https://github.com/Gabriel-smm/argus.git
cd argus
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

`requirements.txt` installs the service (`fastapi`, `uvicorn`) and the classifier (`numpy`, `lightgbm`, `scikit-learn`). The dashboard starts the Python service with `.venv/bin/python` itself, so that environment has to exist at the repository root even if your shell is not activated.

## 3. Ollama

Start Ollama. On macOS, opening the app is enough. Otherwise:

```bash
ollama serve
```

Leave that process running. In another terminal, pull the model:

```bash
ollama pull qwen3:4b-instruct
ollama list
```

`ollama list` should show `qwen3:4b-instruct`. A quick check that the server is up:

```bash
curl http://127.0.0.1:11434/api/tags
```

The Argus service and the dashboard must name the same model. They read it from different places:

| Setting | Where the Argus service reads it | Where the dashboard reads it | Default |
|---|---|---|---|
| Model | `OLLAMA_MODEL` in the shell | `OLLAMA_MODEL` in `frontend/.env.local` | `qwen3:4b-instruct` |
| Address | `OLLAMA_HOST` in the shell | `OLLAMA_HOST` in `frontend/.env.local` | `http://127.0.0.1:11434` |

Leave both unset to use the defaults. If you pulled a different model, export it in the shell that runs `npm run dev`, and put the same value in `frontend/.env.local`:

```bash
export OLLAMA_MODEL=your-model-name
```

`qwen3:4b` without `-instruct` reasons at length and runs out of tokens before it answers. Do not use that tag.

## 4. Dashboard

From `frontend/`:

```bash
cd frontend
cp .env.example .env.local
npm install
npm run dev
```

`npm run dev` starts all three processes. Leave `.env.local` on `OLLAMA_MODEL=qwen3:4b-instruct` unless you pulled a different model in step 3. The other values in that file already point at local Ollama, the Argus service on port 8000, and the LangGraph server on port 2024. LangSmith keys can stay blank.

Open http://localhost:3000.

To start one process at a time, from `frontend/`: `npm run dev:frontend`, `npm run dev:backend`, and `npm run dev:pipeline`.

## 5. Listen

1. Press **Open the demo**. On the **RF expert** page, choose **Radio** with the HackRF plugged in (`hackrf_transfer` must be on `PATH`), or **Replay** to play saved recordings with no radio. Replay reads `ARGUS_REPLAY_DIR`, default `mod-classifier/captures/2026-12-02-room-night`. The recordings are not in the repository: download the [demo recordings](https://github.com/Gabriel-smm/argus/releases/tag/demo-replay-2026-12) with the command in the [main README](../README.md#run-it). Without any, the app says there is nothing to play.
2. Press **Listen** (on the Overview or the RF expert page). The frequency rows fill in within a few seconds, and the pass counter goes up. The Overview fills in with the report ordered by risk.
3. Alerts appear at the top as soon as they are raised. **Show example alert** (or Shift+A) adds a made-up one, labelled as simulated, to show what an alert looks like.
4. Ask the chat, for example "What signals are around us?" or "Is anything unusual?". It answers from what Argus has heard.
5. Press **Stop** to end. If the radio is unplugged mid-run, listening stops and the error is shown at the top.

On the report, **Add data** takes a list of the site's known emitters (a name and a frequency each, as JSON or CSV). The live report counts them as normal from its next update. A file that cannot be used says why under its name.

The result stays until the Argus service restarts, including across a page reload.

**Direction (simulation).** To see the simulated direction to drones, start Juan Maddela's simulation next to the app, in another terminal from the repository root:

```bash
cd direction-sim
../.venv/bin/python -m sim.field_demo      # Windows: ..\.venv\Scripts\python -m sim.field_demo
```

It serves `http://localhost:8080/picture` (it listens on every network interface, so Windows may ask to allow it through the firewall; private networks are enough). Open a drone row on the **Overview** to see its direction and trend, tagged *simulated*. Stop it with Ctrl+C: the app keeps working without them. Everything it shows comes from emulated sensors with assumed performance, not from the radio. See [direction-sim/README.md](../direction-sim/README.md).

## 6. Without the dashboard

To serve the same HTTP API the dashboard uses, without Next.js:

```bash
python -m uvicorn pipeline.server:app --host 127.0.0.1 --port 8000
```

### From a capture file

`pipeline/ingest.py` turns a radio capture into a list of signals (JSONL). It finds each signal and writes one row per signal, with `modulation` set to `"unknown"` (a sweep or a burst measurement cannot see modulation).

```bash
# A sweep from rtl_power or hackrf_sweep (CSV)
rtl_power -f 88M:108M:100k -i 10 -e 2m fm.csv
python -m pipeline.ingest fm.csv -o fm-signals.jsonl

# A raw IQ recording: rtl_sdr writes .cu8, hackrf_transfer writes .cs8.
# These files do not record how they were made, so give the sample rate and tuned frequency.
python -m pipeline.ingest capture.cs8 --sample-rate 20M --center-freq 2.437G -o signals.jsonl

# A SigMF recording (.sigmf-meta next to .sigmf-data); the metadata gives rate and frequency
python -m pipeline.ingest recording.sigmf-meta -o signals.jsonl
```

What each row carries besides `center_frequency_hz`, `bandwidth_hz` and `modulation`:

- **Sweeps** (`pipeline/sweep.py`): `power_db`, `noise_floor_db` (the local floor under the signal), `snr_db`, `occupancy` (the share of sweep passes the signal was seen in: near 1 for a signal that is always on, low for one that comes and goes), `passes`, `first_seen` and `last_seen`.
- **IQ** (`pipeline/iq.py`, through `pipeline/features.py`, the same code that measures the training rows): `snr_db`, `duty_cycle`, `burst_duration_s`, `hopping`, `pulse_interval_s`, `truncated` and `start_s` (seconds from the start of the file).

**Signal class (optional, IQ only).** Add `--classify --model <run folder>` to run each burst through the signal classifier in `mod-classifier/` (see `mod-classifier/README.md`). Each row then also gets `signal_class` (for example `wifi`, or `unknown` when the classifier is not confident enough), `class_confidence` (0 to 1) and `class_probs` (one probability per class). `modulation` stays `"unknown"`. The run folder must hold a `calibration.json` (or pass `--calibration`); its threshold decides what counts as `unknown`. Without `--classify` the output is exactly as before.

```bash
python -m pipeline.ingest capture.cs8 --sample-rate 20M --center-freq 2.437G \
    --classify --model mod-classifier/runs/<name> -o signals.jsonl
```

Signals are runs of bins at least 10 dB above the local noise floor; `--threshold-db` changes that for sweeps. Large IQ files are read in chunks, and a burst that crosses a chunk boundary shows up in both chunks marked `truncated`. SigMF annotations are not used yet, and real-valued (`rf32`, `ri16`) and multi-channel recordings are refused.

## 7. If something fails

**Ollama is not running.** `curl http://127.0.0.1:11434/api/tags` fails, or a run errors while calling the model. Start `ollama serve` or the Ollama app, then `ollama pull qwen3:4b-instruct`.

**Chat and service use different models.** `OLLAMA_MODEL` in the shell (Argus service) and in `frontend/.env.local` (chat) must match, and that model must appear in `ollama list`. Restart `npm run dev` after changing `.env.local`.

**Port already in use.** The dashboard needs 3000, the agent needs 2024, and the Argus service needs 8000. Stop the other process using that port, or the second `npm run dev` will fail to bind.

**Listen says the service is not running.** The pipeline process is not up. From `frontend/`, `npm run dev` should show a `pipeline` line. By itself: `npm run dev:pipeline`, which runs `.venv/bin/python` from the repository root. If that binary is missing, repeat section 2.

**"The setup questions could not be loaded. Is the Argus service running?"** The service on port 8000 is down, or is an old copy started before you pulled. Stop `npm run dev` and start it again.

Tests do not touch a radio or call Ollama, so a green test run does not mean the stack is up. They check the live session, the site check, review cards and the HTTP service:

```bash
source .venv/bin/activate
pip install -r requirements-dev.txt
python -m pytest tests
```

Every pull request to `main` runs the same tests, plus `npx oxlint` in `frontend/`, through [.github/workflows/ci.yml](../.github/workflows/ci.yml). Run both locally before pushing.

The archived Laya path (`python -m pipeline`, the Laya checkpoint and its training) is described in [finetune/README.md](../finetune/README.md); the app does not use it.

# Argus

Argus listens with a HackRF, names each signal with a LightGBM signal classifier, and lets a local chat model (via Ollama) answer plain-language questions about what was heard. The demo pipeline is **HackRF → signal classifier → LLM → frontend**. Everything runs on one machine; there is no cloud service. The hackathon version used a fine-tuned Laya model on lists of observations; that code is archived in the repo and not used by the app (do not wire it back in). Started at SprintHack@ND; built by Gabriel Marques, Diana Lara, Inez Odon, José Lima, Juan Maddela and Andrew Hans (who built what: [documentation/team.md](documentation/team.md)).

[README.md](README.md) is the source of truth for setup; [documentation/reference.md](documentation/reference.md) for the HTTP API, configuration and limits. [documentation/document.md](documentation/document.md) is the hackathon write-up (a snapshot; do not extend it for new work).

**Current focus (since 2026-11-21):** the live demo on 2026-12-05: a HackRF listens to the room, the signal classifier (`models/signal-classifier/`) names each signal, and the app shows alerts, a risk report and a chat. Plan in [documentation/live-demo-plan.md](documentation/live-demo-plan.md). `mod-classifier/` (the earlier IQ classifier, waves 1 to 5) is not used live; its state is in [mod-classifier/STATUS.md](mod-classifier/STATUS.md).

## Layout

| Path | What |
|---|---|
| `pipeline/` | Python 3.12. FastAPI service (`server.py`, port 8000). Live listening (`live_session.py`, `live_context.py`, `live_alerts.py`, `live_risk.py`), signal classifier (`signal_classifier.py`, `signal_features.py`), review cards and risk (`review.py`, `risk.py`, `context.py` builds the site report), file checks (`inputs.py`). Archived Laya path, unused by the app: `laya.py`, `checkpoint.py`, `analysis.py`, CLI `__main__.py`. Capture ingest: sweep CSVs (`sweep.py`), IQ files (`iq.py`), burst measurement (`features.py`), CLI (`ingest.py`). Site check (`lookup.py`): band table and site profile in `data/context/`, builders in `context_sources/`. Also signal level and distance (`signal_level.py`), reference rules (`signal_rules.py`), reliability (`reliability.py`), uploads (`uploads.py`), direction (`direction.py`). Module map: [pipeline/README.md](pipeline/README.md) |
| `judge/` | The judge: blue, white or red per live signal after the site check, and live jamming in the site report. Called once from `pipeline/live_risk.py`; `ARGUS_JUDGE=0` turns it off. [judge/README.md](judge/README.md) |
| `frontend/` | Next.js app (port 3000), LangGraph chat agent in `backend/agent.ts` (port 2024), shared helpers in `lib/` |
| `mod-classifier/` | IQ signal classifier, self-contained: package `mcls/`, `configs/`, CRC jobs in `crc/`, trained runs in `runs/crc/` (committed on purpose; the rest of `runs/` and `data/` are ignored), Burst Router in `ui/` (port 8765), its own tests. Entry point: [mod-classifier/README.md](mod-classifier/README.md). `PLAN.md` and `docs/history/` are historical |
| `documentation/` | The write-up, its figures, `local-setup.md`, the demo plan and `team.md` (who built what) |
| `collect/` | Over-the-air recordings with RadioHound's signal generator, for the signal classifier |
| `direction-sim/` | Juan Maddela's squad direction simulation, run on its own; the service reads it at `/direction`. Simulated, not live data |
| `scripts/` | Builders for the reliability files in `data/context/` |
| `finetune/` | Data converters (`sources/`), signal classifier training (`train_classifier.py`); archived Laya scripts (`train.py`, `evaluate.py`, `build_dataset.py`) |
| `data/` | Site check files (`context/`); archived Laya knowledge files and observations |
| `tests/` | pytest for the pipeline; does not touch a radio or call Ollama |
| `models/` | The signal classifier (`signal-classifier`, 6 MB) is committed; the archived Laya checkpoint (`laya-rf-modes`) is not |

## Commands

```bash
.venv/bin/python -m pytest tests          # Python tests (what CI runs)
cd mod-classifier && ../.venv/bin/python -m pytest tests -q   # classifier tests; must run from mod-classifier/, not in CI
cd frontend && npm run dev                 # app + agent + Argus service together
cd frontend && npx oxlint                  # lint (what CI runs; `npm run lint` also checks formatting, which fails today)
```

## Constraints worth remembering

- The Argus service and the chat agent must name the same `OLLAMA_MODEL`.
- One result is held in memory at a time: the live radio's latest.
- The chat model never sees raw signals, only the summary built in `pipeline/live_context.py`.
- No-HackRF backup is Replay (saved recordings, `ARGUS_REPLAY_DIR`), not canned scenes.
- `mod-classifier` trains on CRC only. Its kNN and LightGBM models are pickles, so the UI environment (`.venv-ui`) pins the library versions used in training.
- `mod-classifier` splits data by recording, never by window, and builds the routing table from validation predictions only.
- The classifier names a signal type; it never decodes content. Do not call it demodulation.

## Git workflow

- **NEVER run `git push` (or anything that pushes, such as `gh pr create` on an unpushed branch) without explicit authorization from the user in that moment.** Approval for one push does not carry over to the next.
- Every major feature starts on its own branch off `main`. Do not commit feature work directly to `main`.
- Branch names: `feat/<short-name>` for features, `fix/<short-name>` for bug fixes, `docs/<short-name>` for documentation, `chore/<short-name>` for tooling and cleanup. Use kebab-case, e.g. `feat/live-sdr-input`.
- Commit often: small, focused commits with a short imperative subject (`feat: add reclassify count`, `docs: update setup steps`).
- Each major feature ends in one PR from its branch to `main`, opened only after the user authorizes the push.
- Fill in [.github/pull_request_template.md](.github/pull_request_template.md) when opening a PR; its review checkboxes are optional.
- A PR must pass the `CI` workflow ([.github/workflows/ci.yml](.github/workflows/ci.yml): pytest and `npx oxlint`) before merging. Run the same commands locally before asking to push.

## Documentation

Keep documentation good and brief, in plain language (readers are not RF experts).

- **Technical docs** (`documentation/local-setup.md`, `frontend/README.md`, `finetune/README.md`, `mod-classifier/README.md` and `STATUS.md`, `pipeline/README.md`, and any doc next to the code) are updated often: in the same branch as every change that affects them.
- **`documentation/team.md`** (who built what): add a line when someone builds a new part.
- **Main `README.md`** changes only for major developments (a new capability, a new API, changed setup), not on every PR.
- PR descriptions: what changed, why, and how it was tested. A few lines, no filler.

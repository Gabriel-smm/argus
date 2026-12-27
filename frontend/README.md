The Argus app: it listens with a HackRF (or plays saved recordings), names each signal with the signal classifier, says what needs doing in plain words, ordered by risk, shows the live spectrum in detail for technical users, says how far to trust the classifier, and opens a local chat that explains it all. It is a Next.js UI on [assistant-ui](https://github.com/assistant-ui/assistant-ui), with a small LangGraph agent (`backend/agent.ts`) on Ollama.

José Lima built the first version (chat app and agent). Diana Lara built the first sign-in page, Overview, review cards, Scan and Data pages and the combined app; Gabriel Marques built the live monitor (RF expert page). Details per file in [team.md](../documentation/team.md).

## Getting started

1. Set up the pipeline's Python environment from the repository root (see the [root README](../README.md)):

   ```bash
   python3.12 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   ```

   For the radio, `hackrf_transfer` must be on `PATH` (the `hackrf` package). Replay needs no radio.

2. Copy the env template:

   ```bash
   cp .env.example .env.local
   ```

   - Ollama must be running (`ollama serve`) with the model named in `OLLAMA_MODEL` already pulled. The default is `qwen3:4b-instruct`.
   - `PIPELINE_API_URL` is where the Argus service listens, `http://127.0.0.1:8000` by default.
   - In the shell that runs the service: `ARGUS_REPLAY_DIR` picks the saved recordings for **Replay** (default `mod-classifier/captures/2026-12-02-room-night`); `ARGUS_POLISH=1` lets the chat model reword review cards (off by default).

3. Install and run the web app, the agent and the Argus service together:

   ```bash
   npm install
   npm run dev
   ```

   - `localhost:3000`: the app
   - `localhost:2024`: the LangGraph agent
   - `localhost:8000`: the Argus service (`pipeline/server.py`)

   Run them one by one with `npm run dev:frontend`, `npm run dev:backend` and `npm run dev:pipeline`.

## Landing page and setup

The first page (`components/landing.tsx`) says what Argus is, with one **Open the demo** button that goes straight to the Overview. There is no sign-up and no account.

Everyone uses one profile, `military_site_survey` from `data/context/user_profiles.json` (`SITE_PROFILE` in `hooks/use-profile.ts`). The other profiles stay in the service, but the app no longer offers them.

**Set up for your team** (`components/setup.tsx`) opens from **Edit setup** in the menu at the top right: site type, region and two phone numbers, all optional, with a preview of who the review cards will call (`POST /contacts`). Answers are saved in this browser and sent only to the local service. Site type and region pick the site profile and frequency list (see [data/context/README.md](../data/context/README.md#what-the-setup-answers-change)); phone numbers never go with a live request.

`/?fresh=1` starts at the landing page with nothing saved, for a clean demo.

## Navigation

Every page after the landing page has a bar at the top (`components/nav-bar.tsx`): the eagle and **ARGUS** (back to the Overview), three links with the current one highlighted, then a live status (**Live · HackRF** while the radio receives, **Recording** while replaying, **No sensor** otherwise), the language menu (English, Español, Français) and the **Menu** (**Edit setup**, **Exit demo**). On a narrow screen the links fold into a menu button. The pages follow the URL:

| Page | URL | What |
|---|---|---|
| **Overview** | `/` | The executive view |
| **RF expert** | `/?view=rf` | Gabriel's live monitor: "Live signals in detail, for technical users." |
| **Reliability** | `/?view=data` | How often Argus names a signal correctly, and where it struggles |

The chat panel, live polling (`components/live-sync.tsx`) and the auto-explain are shared by every page (`components/app-shell.tsx`).

## Overview

`components/overview.tsx`. A line under the title says where (ship name or site), the sea area or region, the mode, how long Argus has been listening, and how many signals. **Listen live** starts the radio (or Replay, if picked on the RF expert page); **Chat** opens the chat.

The report (`components/site-report.tsx`, from `pipeline/risk.py`) is a headline, three cards and a table. The cards count the signals to **Act now**, to **Check soon** and with **No action** (to log, or normal here); a click on a card fills the table with its signals. The most urgent card that has signals is open at first. The report is fed live from `GET /live` (`pipeline/live_risk.py`) and updates as signals arrive.

Each table line gives the name, the frequency and, when the radio measured one, a rough distance. Opening a line explains it: for Act now and Check soon, the review card (`components/review-card.tsx`, `POST /review`) with what Argus detected, numbered steps, who to call, **Copy report** and what not to do. Before anything is heard, the page shows only a centred message, the **Listen live** button and a link to open a packet sent from the field. With no HackRF found, a line under the button points to Replay. A packet from before risk levels is browsed by type instead.

**Authorised devices.** A list of known devices added with **Add data** is the ship's or site's authorised list. A Wi-Fi or Bluetooth device not on it is "Not on the ship's list" (or the site's): Check soon, Act now once it has stayed more than 10 minutes. Wi-Fi counts only when Gabriel's Wi-Fi frame detection confirms it, since the Wi-Fi rule can fire on noise. A network name or maker that matches Starlink or SpaceX adds "It looks like a Starlink router."

**Without the radio.** Pick **Replay** on the RF expert page: Listen then plays saved recordings (`ARGUS_REPLAY_DIR`) through the same classifier and report. That is the backup if the HackRF fails. The recordings are not in the repository but in the release [`demo-replay-2026-12`](https://github.com/Gabriel-smm/argus/releases/tag/demo-replay-2026-12); on a computer without them, the app says so when Replay is picked.

On the report, **Add data** takes a known-devices list (`components/added-files.tsx`); the live report uses it from its next update. **Package for HQ** saves a fingerprinted file that starts with the same risk-ordered summary, then the plain-English findings and the scan log (`lib/packet.ts`).

## RF expert

Gabriel's live monitor (`components/monitor/monitor.tsx`), for technical users:

1. **Controls.** Choose **Radio** (the HackRF) or **Replay** (saved recordings), then press **Listen**. The status shows "Listening" or "Replaying" and how long it has run. **Chat** opens the chat.
2. **Banner.** The first critical alert not yet acknowledged, with its frequency, how long ago it started, and why it matters. **Acknowledge** hides it from the banner but keeps it in the list; **Ask Argus** opens the chat with the question.
3. **Around you.** What was heard, as plain device cards.
4. **Spectrum.** All 12 stops side by side, each a 20 MHz slice: the latest trace, a dashed max hold (**Reset hold** clears it), the noise line at 0 dB, a tick per signal heard, and a red shade on slices with an active alert. Click a slice to zoom; **← All** goes back.
5. **Technical details**, folded away: the waterfall (one row per round, newest on top; the service keeps the last 80 rounds), what each frequency hears (the label heard most over the last 5 rounds, how sure the model was, and the rule's reference), the receiver (serial, firmware, sample rate and gain, or why it cannot be found), and **Show example alert** (or **Shift+A**), a made-up alert labelled "Example · simulated" that never reaches the chat.

The alert rules live in `pipeline/live_alerts.py`. An alert never says "hostile": the classifier names a signal type and cannot judge intent.

**Direction (simulation).** With Juan Maddela's simulation running (`python -m sim.field_demo` in `direction-sim/`), an opened drone line on the Overview shows the direction and trend ("NE · about 600 m · getting closer", `GET /direction`), tagged *simulated*, and the first step the playbook's rules pick. When it is off, nothing changes.

## Reliability

`components/data-page.tsx`, from `GET /model-health`, for the classifier the app uses. Three figures (correct in the lab, correct with noise added, and the confidence needed to give a name), then three bar charts: results at places the model never trained on, results per signal type in the lab with noise added, and the most common mix-ups. They come from different models, and the page labels each: the figures are the model in use (lab and room recordings), the two lab charts are the earlier lab-only model, and each new place is scored by a model that never trained on it. Results under 60% are amber; hover or focus a bar for its sample count. The known problems follow, each opening on its detail and fix. **Download table (CSV)** and **Download full report (JSON)** hold the rest: the data sources, the radio and the previous model. Every number comes from `scripts/build_classifier_reliability.py`, which reads `models/signal-classifier/meta.json` and the result tables in `finetune/README.md`.

## Chat

A panel on the right (`components/chat-panel.tsx`); listening keeps running underneath. The expand button makes it full screen, and Esc closes it; the conversation is kept while it is closed. It answers only from what Argus has heard: `GET /context` (`pipeline/live_context.py` and the risk summary). After the first round of a session it explains by itself (`components/monitor/auto-explain.tsx`).

## Layout

```
app/page.tsx                    the app shell
components/app-shell.tsx        landing, navigation bar, the three pages, shared chat and polling
components/nav-bar.tsx          logo, page links, live status, language and role
components/overview.tsx         the executive view
components/monitor/             Gabriel's live monitor (RF expert page):
  monitor.tsx                     the page: panels, device, alerts, panorama, waterfall
  status-hero.tsx                 the one-line verdict: idle, clear, warning or critical
  around-you.tsx                  one card per kind of signal heard steadily
  alerts.tsx                      the alert list, each with an Ask button for the chat
  spectrum-panorama.tsx           the spectrum of one stop, dB above the noise floor
  waterfall.tsx                   the spectrum over time, sharing the panorama's axis
  device-card.tsx                 the HackRF in use (serial, firmware, rate, gain)
  auto-explain.tsx                the chat speaks up after the first round and on critical alerts
components/stop-list.tsx        one row per stop: its spectrum and steadiest label; click to zoom
components/data-page.tsx        Reliability: figures, bar charts and known problems
components/landing.tsx          the first page, and the frame of the pages without the bar
components/setup.tsx            Set up for your team
components/account-menu.tsx     the menu at the top right: Edit setup, Exit demo
components/language-menu.tsx    the globe button: English, Spanish, French
components/location-line.tsx    the site's location, with a warning when a signal sits on GPS
components/site-report.tsx      the report: three priority cards and the signal table
components/review-card.tsx      one review card: steps, contacts, Copy report
components/added-files.tsx      Add data (known-devices lists), the shared file list
components/packet.tsx           Package for HQ, Open a packet
components/live-sync.tsx        polls GET /live on every page; tells the service who is listening
components/chat-panel.tsx       chat runtime, side panel, useAsk()
backend/agent.ts                the LangGraph chat agent (port 2024)
app/api/[..._path]/route.ts     proxy to the agent (see Deployment security)
hooks/use-live.ts               the live snapshot, hold, history, zoom, alerts
hooks/use-added-files.ts        the known-devices lists added in the app
hooks/use-current-report.ts     the report the pages show: the live one
hooks/use-profile.ts            the open profile and the setup answers
hooks/use-view.ts               which page, from the URL
hooks/use-chat-panel.ts         chat panel closed, open or expanded, and the unread dot
hooks/use-direction.ts          polls GET /direction
hooks/use-element-size.ts       an element's size, for the charts
lib/view-url.ts                 page <-> URL, ?fresh=1 (tested)
lib/risk.ts                     risk levels, headline, log sentences (tested)
lib/added-files.ts              what an added file is (tested)
lib/report-types.ts             the report and summary shapes the service sends
lib/backend-view.ts             reliability types and the CSV (tested)
lib/packet.ts                   the packet (tested)
lib/signals.ts, lib/panorama.ts live types and spectrum maths (tested)
lib/summary.ts                  the monitor's verdict and kinds of signal, in plain words (tested)
lib/example-alert.ts            a made-up alert for the demo, never sent to the server
lib/direction.ts                direction types and helpers (tested)
lib/review.ts                   roles and review card types (tested)
lib/pipeline-trace.ts           the seven-stage trace and its timeline (tested)
lib/request-context.ts          the proxy's same-site check
lib/i18n.ts                     English, Spanish and French
```

`npm test` runs `lib/*.test.ts`. `npx oxlint` is what CI runs.

## Deployment security

The bundled proxy rejects browser requests marked same-site or cross-site, so the local app works without exposing `LANGCHAIN_API_KEY` to the client. Request-context checks are not user authentication. Before deploying with a cloud API key, require your application session in `app/api/[..._path]/route.ts` and apply a durable rate limit.

The Argus app: it listens with a HackRF (or plays saved recordings), names each signal with the signal classifier, says what needs doing in plain words, ordered by risk, shows the live spectrum in detail for technical users, says how far to trust the classifier, and opens a local chat that explains it all. It is a Next.js UI on [assistant-ui](https://github.com/assistant-ui/assistant-ui), with a small LangGraph agent (`backend/agent.ts`) on Ollama.

José Lima built the first version (chat app and agent). Diana Lara built the sign-in, Overview, review cards, Scan and Data pages and the combined app; Gabriel Marques built the live monitor (RF expert page). Details per file in [team.md](../documentation/team.md).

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

## Sign-in and roles

The first screen (logo only) asks **Who's using Argus?**: a demo sign-in, no account, nothing leaves the computer. The roles come from `data/context/user_profiles.json` (`GET /profiles`), in this order: **Commercial ship** (the entry point the team chose), **Military site survey**, and **RF expert** for technical analysts. RF expert lands on the RF expert page; the others on the Overview.

**Set up for your team** is a short form (`components/sign-in.tsx`): the role as a chip with **Change**, the fields in sections ("Your ship", "Where you are", "Who to call", "Your sensor"...), each marked "(optional)" with a one-line hint saying what it changes, phone fields with a format example, and a live preview of who the review cards will call ("Your cards will call: Officer of the watch → CSO → UKMTO", from `POST /contacts`; a blank phone shows "not set up yet"). **Save and start** keeps the answers; **Skip for now** goes on without them. Answers are saved in this browser (`hooks/use-profile.ts`) and sent only to the local service. Site type and region pick the site profile and frequency list (see [data/context/README.md](../data/context/README.md#what-the-sign-in-answers-change)); phone numbers never go with a live request.

Every role is asked for its **Antenna**: Omnidirectional (the default), Directional (patch / Yagi) or 4-antenna array. It shows in the sensor bar and sets the Overview's direction line (`lib/sensor.ts`).

The **ARGUS** logo opens **Who's using Argus?** again without forgetting anything (the same as **Switch role**): the last role used is highlighted, a role with saved answers goes straight in, and its **Edit** link opens its form. A refresh goes back to the app, still signed in. Only **Sign out** forgets the role and every answer.

`/?fresh=1` starts at sign-in with nothing saved, for a clean demo.

## Navigation

Every page but sign-in has a bar at the top (`components/nav-bar.tsx`): the eagle and **ARGUS** (opens Who's using Argus?), four links with the current one highlighted, then a live status (**Live · HackRF** while the radio receives, **Recording** while replaying, **No sensor** otherwise), the language menu (English, Español, Français) and the role chip (**Edit setup**, **Switch role**, **Sign out**). On a narrow screen the links fold into a menu button. The pages follow the URL:

| Page | URL | What |
|---|---|---|
| **Overview** | `/` | The executive view |
| **RF expert** | `/?view=rf` | Gabriel's live monitor: "Live signals in detail, for technical users." |
| **Direction (sim)** | `/?view=direction` | Juan Maddela's simulation, kept apart from the live pages |
| **Reliability and data** | `/?view=data` (`&set=w5`, `&set=added`) | "Can you trust Argus here, and where did its data come from?" |

On Overview and RF expert, a slim **sensor bar** under the navigation (`components/sensor-bar.tsx`, from `GET /live/device`) reads, for example, "HackRF One · connected · 20 MS/s · Omnidirectional antenna · Listening" (or Idle, or Replay). With no HackRF: "No sensor connected · Replay available". Clicking it opens the device details (serial, firmware, link, sample rate, gain, or why the radio was not found) with a link to **Edit setup** for the antenna.

The chat panel, live polling (`components/live-sync.tsx`) and the auto-explain are shared by every page (`components/app-shell.tsx`).

## Overview

`components/overview.tsx`. A line under the title says where (ship name or site), the sea area or region, the mode, how long Argus has been listening, and how many signals. **Listen live** starts the radio (or Replay, if picked on the RF expert page); **Chat** opens the chat.

Under the summary, the direction line follows the antenna answer: "Direction: not available with an omnidirectional antenna. Rough distance only." (Argus does not work out direction from any antenna yet; it says so for the 4-antenna array too.) Below it, **Show how Argus is thinking** (`components/live-thinking.tsx`, closed at first) brings back the seven stages (`components/pipeline-view.tsx`) with running counts from every live pass (captures, signals, measured, named, checked, not expected, alerts), **What Argus is thinking**, a log that only grows (each new signal type, each flagged signal, and the risk report's lines such as the cautious rule marking an unplaced signal "check soon" to be safe), and **Heard so far** (each signal type, how often, where first heard). It is folded from `GET /live` in `lib/live-thinking.ts`; no scan or scene code.

The report is ordered by risk (`components/site-report.tsx`, from `pipeline/risk.py`): a headline, then **Act now**, **Check soon**, **Log it** and **Normal here** with their counts (an empty level is hidden, except Normal here), over a colour bar of the same counts, and a compact frequency strip (dots only, labels on hover). It is fed live from `GET /live` (`pipeline/live_risk.py`) and updates as signals arrive. Before anything is heard, the page says to press Listen and offers to open a packet sent from the field. Each Act now and Check soon row (identical signals grouped, such as "Possible drone links at 5.78 and 5.92 GHz") has a plain line, the rough distance from signal strength when the radio measured one ("About 8 m"), and the first step of its card; **Next steps** opens the full review card in place (`components/review-card.tsx`, `POST /review`): what Argus detected, numbered steps, what it looks like, who to call with tap-to-call and email links, what to tell them with **Copy report**, and what not to do. Under the summary: "Direction: not yet. Rough distance only, from signal strength." Argus never implies a direction it does not have.

**Authorised devices.** A list of known devices added with **Add data** is the ship's or site's authorised list. A Wi-Fi or Bluetooth device not on it is "Not on the ship's list" (or the site's): Check soon, Act now once it has stayed more than 10 minutes. Wi-Fi counts only when Gabriel's Wi-Fi frame detection confirms it, since the Wi-Fi rule can fire on noise. A network name or maker that matches Starlink or SpaceX adds "It looks like a Starlink router."

**Without the radio.** Pick **Replay** on the RF expert page: Listen then plays saved recordings (`ARGUS_REPLAY_DIR`) through the same classifier and report. That is the backup if the HackRF fails.

On the report, **Add data** takes a known-devices list (`components/added-files.tsx`); the live report uses it from its next update. **Package for HQ** saves a fingerprinted file that starts with the same risk-ordered summary, then the plain-English findings and the scan log (`lib/packet.ts`).

## RF expert

Gabriel's live monitor (`components/monitor/monitor.tsx`), for technical users:

1. **Controls.** Choose **Radio** (the HackRF) or **Replay** (saved recordings), then press **Listen**. The status shows "Listening" or "Replaying" and how long it has run. **Chat** opens the chat.
2. **Banner.** The first critical alert not yet acknowledged, with its frequency, how long ago it started, and why it matters. **Acknowledge** hides it from the banner but keeps it in the list; **Ask Argus** opens the chat with the question.
3. **Around you.** What was heard, as plain device cards.
4. **Spectrum.** All 12 stops side by side, each a 20 MHz slice: the latest trace, a dashed max hold (**Reset hold** clears it), the noise line at 0 dB, a tick per signal heard, and a red shade on slices with an active alert. Click a slice to zoom; **← All** goes back.
5. **Technical details**, folded away: the waterfall (one row per round, newest on top; the service keeps the last 80 rounds), what each frequency hears (the label heard most over the last 5 rounds, how sure the model was, and the rule's reference), the receiver (serial, firmware, sample rate and gain, or why it cannot be found), and **Show example alert** (or **Shift+A**), a made-up alert labelled "Example · simulated" that never reaches the chat.

The alert rules live in `pipeline/live_alerts.py`. An alert never says "hostile": the classifier names a signal type and cannot judge intent.

**Direction (sim).** Juan Maddela's simulation has its own tab, `/?view=direction` (`components/direction-page.tsx`, `GET /direction` every 1.5 s), between RF expert and Reliability and data, so the live pages show live data only. The title reads "Direction" with a "simulation" chip, then the banner "Simulation: Juan Maddela's squad model with emulated sensors and assumed performance. Not live data." and the legend, above the map. The map is top-down in metres, north up (`lib/direction-map.ts`): you at the centre, the squad at their positions with their kit (EW backpack, wearable, handheld direction finder), range rings at 300 m and 1 km, each drone as a dot coloured by distance band (close, medium, far) with its uncertainty ellipse and a trend arrow, the pilot when decoded, and each soldier's line of bearing to it. On the right, **Sensors connected** lists each sensor feeding the picture: callsign, kit (EW backpack, wearable detector, handheld DF, Argus 4-antenna backpack), what it gives (bearing, presence only, decoded drone and pilot), status (connected, last heard N s ago, offline), the strongest drone signal it reports as bars, and battery when reported; each row is tagged *emulated*. Under it: "In the field, this shows the real gear connected to Argus (ATAK sensors or an Argus antenna array)." Then each drone's compass direction, distance, trend, how it was located and the precision note, and its numbered actions. With the simulation off, the tab says "Simulation not running", gives the start command and has a **Retry** button.

**Find the device (ships).** A ship's card for a live device not on the list adds a guided walk: watch the live signal strength (Gabriel's `level_db`, `GET /live`) as you walk; stronger means closer. The card shows the level and how it changed since the walk started. It uses the radio, not the simulation.

## Reliability and data

`components/data-page.tsx`. **Which model and data?** at the top picks one of three sets, kept in the URL (`/?view=data&set=w5`): **Current model (lab + rooms)**, **Earlier model (public datasets)** and **Your added data**. **Air View** stays at the top for all three. It reads the live report: the verdict, the counts, every signal with its band and frequency, what the normal signals are, and the bands to watch here for the signed-in role (`GET /bands`). Then the reliability assessment and data sources check for the classifier the demo uses, Gabriel's room-trained model (`components/backend-view.tsx`, `GET /model-health`): its lab scores clean and with noise and its confidence threshold; per signal type a reliability tier, lab scores with their test counts, results at places it never trained on, what it is most often taken for, and the radio; each place worst first; the radio (HackRF One at 20 MS/s; other radios untested); the data sources (lab recordings and room recordings, real, team-recorded; no cellular IQ is stored); the known gaps; and a short note on the previous model, Odon's wave-5 classifiers. **Download table (CSV)** and **Download full report (JSON)** save it. Every number comes from `scripts/build_classifier_reliability.py`, which reads Gabriel's `models/signal-classifier/meta.json` and the result tables in `finetune/README.md`.

**Earlier model (public datasets)** restores the original view of the wave-5 models (`components/backend-view-w5.tsx`, `GET /model-health?set=w5`, the `*_w5.json` files): per signal type its test recordings, best score, the score of each model with the routed one marked, what it is most confused with, the trained sample rates, real or simulated, its datasets and licences (with the rtl_433 warning: no open licence); the radio picker (HackRF One, RTL-SDR, USRP B205mini); the data sources; Gabriel's known issues with their status; and the CSV and JSON downloads. Not the model the app uses.

**Your added data** (`components/added-data-view.tsx`) lists what you added: known-device lists from **Add data** (checked in the browser) and the saved recordings Replay plays (`GET /added-data`). Each row gives the name, type, size, when it was added, how many entries (devices or samples), and checks: format, privacy (MAC addresses and network names in a list are replaced by a SHA-256 hash before it is kept or sent), phone bands (a recording that covers a mobile phone band is flagged: do not keep or share it), and the licence or source the file states.

## Chat

A panel on the right (`components/chat-panel.tsx`); listening keeps running underneath. The expand button makes it full screen, and Esc closes it; the conversation is kept while it is closed. It answers only from what Argus has heard: `GET /context` (`pipeline/live_context.py` and the risk summary). After the first round of a session it explains by itself (`components/monitor/auto-explain.tsx`).

## Layout

```
app/page.tsx                    the app shell
components/app-shell.tsx        sign-in, navigation bar, the three pages, shared chat and polling
components/nav-bar.tsx          logo (opens role selection), page links, live status, language and role
components/sensor-bar.tsx       the device, antenna and Listening/Idle/Replay under the nav (Overview, RF expert)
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
components/direction-page.tsx  the Direction (sim) tab: Juan Maddela's simulation on a map
components/stop-list.tsx        one row per stop: its spectrum and steadiest label; click to zoom
components/data-page.tsx        Reliability and data: the set picker, Air View, then the chosen set
components/backend-view-w5.tsx  the earlier wave-5 model's reliability view (restored)
components/added-data-view.tsx  Your added data: lists and Replay recordings with their checks
components/live-thinking.tsx    Show how Argus is thinking: stages, growing log, Heard so far
components/pipeline-view.tsx    the seven stages with running counts
components/sign-in.tsx          Who's using Argus? and Set up for your team
components/role-menu.tsx        the role chip: Edit setup, Switch role, Sign out
components/language-menu.tsx    the globe button: English, Spanish, French
components/location-line.tsx    the site's location, with a warning when a signal sits on GPS
components/site-report.tsx      the risk-ordered report, rows with Next steps, scan strip, browse by type
components/review-card.tsx      one review card: steps, contacts, Copy report
components/frequency-strip.tsx  the slim 100 MHz to 6 GHz strip
components/added-files.tsx      Add data (known-devices lists), the shared file list
components/packet.tsx           Package for HQ, Open a packet
components/live-sync.tsx        polls GET /live on every page; tells the service who is listening
components/chat-panel.tsx       chat runtime, side panel, useAsk()
backend/agent.ts                the LangGraph chat agent (port 2024)
app/api/[..._path]/route.ts     proxy to the agent (see Deployment security)
hooks/use-live.ts               the live snapshot, hold, history, zoom, alerts
hooks/use-added-files.ts        the known-devices lists added in the app
hooks/use-current-report.ts     the report the pages show: the live one
hooks/use-profile.ts            the signed-in role and its answers
hooks/use-view.ts               which page, from the URL
hooks/use-live-thinking.ts      folds every live snapshot into the thinking view
hooks/use-chat-panel.ts         chat panel closed, open or expanded, and the unread dot
hooks/use-direction.ts          polls GET /direction
hooks/use-element-size.ts       an element's size, for the charts
lib/view-url.ts                 page <-> URL, &set=, ?fresh=1 (tested)
lib/sensor.ts                   the sensor bar and the antenna answer (tested)
lib/live-thinking.ts            running stage counts, the growing log, Heard so far (tested)
lib/frequency-strip.ts          strip positions and ticks (tested)
lib/risk.ts                     risk levels, headline, log sentences (tested)
lib/added-files.ts              what an added file is, hashing, its checks (tested)
lib/report-types.ts             the report and summary shapes the service sends
lib/backend-view.ts             reliability types and the CSV (tested)
lib/backend-view-w5.ts          the earlier model's types and CSV (tested)
lib/packet.ts                   the packet (tested)
lib/signals.ts, lib/panorama.ts live types and spectrum maths (tested)
lib/summary.ts                  the monitor's verdict and kinds of signal, in plain words (tested)
lib/example-alert.ts            a made-up alert for the demo, never sent to the server
lib/direction.ts                direction types and helpers (tested)
lib/review.ts                   roles and review card types (tested)
lib/pipeline-trace.ts           the seven-stage trace and its timeline (tested)
lib/air-view.ts                 Air View helpers (tested)
lib/level-style.ts              a risk level's colour, likely name and frequency
lib/request-context.ts          the proxy's same-site check
lib/i18n.ts                     English, Spanish and French
```

`npm test` runs `lib/*.test.ts`. `npx oxlint` is what CI runs.

## Deployment security

The bundled proxy rejects browser requests marked same-site or cross-site, so the local app works without exposing `LANGCHAIN_API_KEY` to the client. Request-context checks are not user authentication. Before deploying with a cloud API key, require your application session in `app/api/[..._path]/route.ts` and apply a durable rate limit.

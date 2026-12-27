# Argus

![Argus: plain-language answers about the radio spectrum, running locally](documentation/assets/01-hero.png)

Argus tells you which radio signals are around you, in plain language. It listens with a small USB radio, names each signal (Wi-Fi, Bluetooth, FM radio and others) and points out anything unusual. Everything runs on one computer, with no cloud service.

> **Status:** finished in December 2026.

## The app

![The Argus app saying "All clear", with Bluetooth, cellular, a digital signal and FM radio named, and two signals it could not name](documentation/assets/app.png)

The app puts what needs attention first, and a chat answers questions such as "Is anything unusual?"

## How it works

![How Argus works in four steps: Listen, Name, Check, Explain](documentation/assets/how-it-works.png)

1. **Listen:** a HackRF, a USB radio used here only to receive, visits 12 everyday frequencies in turn.
2. **Name:** a machine learning model names each signal, or says "unknown" when it is not sure.
3. **Check:** simple rules compare each signal with what is expected at that place.
4. **Explain:** a chat model on the same computer answers questions from a summary of what was heard.

Argus names the type of signal. It never reads what the signal says.

## How well it works

![Signals named correctly: 99.0% in the lab. In new places, FM radio 88.6% in a bedroom and 14.7% in a library; LTE 37.2% and 50.0%](documentation/assets/results.png)

In the lab, Argus named 99.0% of test signals correctly. In places it had not trained on, it was weaker on FM radio (88.6% in a bedroom, 14.7% in a library) and LTE, the 4G phone signal (37.2% and 50.0%). The training recordings held only two LTE signals and mostly one FM station, too few to prepare it for new places.

<details>
<summary>Exact numbers</summary>

| Where it was tested | Signal | Test samples | Named correctly |
|---|---|---|---|
| Lab | All | 1,555 | 99.0% |
| Lab, with added noise and distortion | All | 793 | 85.1% |
| New place: bedroom | Bluetooth | 539 | 98.0% |
| New place: bedroom | FM radio | 448 | 88.6% |
| New place: bedroom | LTE | 43 | 37.2% |
| New place: bedroom | Background noise | 1,231 | 72.0% |
| New place: library | FM radio | 34 | 14.7% |
| New place: library | LTE | 20 | 50.0% |
| New place: library | Background noise | 101 | 44.6% |
| New place: classroom | Bluetooth | 19 | 100% |

For each new place, the model was trained without recordings from that place. The correct answers there came from rules based on frequency and signal shape, not from people labelling by hand. Method and limits: [finetune/README.md](finetune/README.md#signal-classifier-radiohound).

</details>

## Who built it

Started at SprintHack@ND and built by Gabriel Marques, Diana Lara, Inez Odon, José Lima, Juan Maddela and Andrew Hans.

Gabriel Marques built:

- the model that names signals, and the lab and room recordings it learned from
- live listening with the HackRF, and its alerts
- the signal monitor page
- signal strength and rough distance
- the training of the first version's signal model, now archived

[Who built what](documentation/team.md) lists everyone's work.

## Run it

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

No HackRF? Download the [demo recordings](https://github.com/Gabriel-smm/argus/releases/tag/demo-replay-2026-12) (108 MB) for Replay, from the repository root:

```bash
curl -L https://github.com/Gabriel-smm/argus/releases/download/demo-replay-2026-12/argus-demo-replay.tar.gz | tar xz -C mod-classifier
```

Then open <http://localhost:3000>, press **Open the demo**, choose **Radio** or **Replay** on the RF expert page, and press **Listen**. `npm run dev` starts the web app, the chat agent and the Argus service together.

## Read more

| Read | For |
|---|---|
| [documentation/reference.md](documentation/reference.md) | The HTTP API, configuration, limits and repository map |
| [documentation/document.md](documentation/document.md) | The hackathon write-up (a snapshot: it describes the earlier Laya version) |
| [documentation/local-setup.md](documentation/local-setup.md) | Step-by-step setup on a new machine, with troubleshooting |
| [frontend/README.md](frontend/README.md) | The app and the chat agent |
| [finetune/README.md](finetune/README.md) | How the signal classifier is trained and tested |
| [mod-classifier/README.md](mod-classifier/README.md) | The IQ classifier research code, the live radio code and the Burst Router page |
| [direction-sim/](direction-sim/README.md) | Juan Maddela's squad direction simulation |
| [pipeline/README.md](pipeline/README.md) | The Argus service, module by module |
| [documentation/team.md](documentation/team.md) | Who built what |

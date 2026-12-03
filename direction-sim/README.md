Built by Juan Maddela.

# Argus: the interpretation layer for a squad's RF gear

Field operators already carry RF sensors that report to ATAK, the map app on
their chest-mounted phone. Argus sits on top of that gear. It reads what the
sensors publish, fuses it, and tells a soldier with no RF training what it
means and what to do, in plain English, on the same phone.

Argus only listens, and it reads and writes only **Cursor on Target (CoT)**,
the open, publicly documented format ATAK uses. That keeps it inside DIU's
"open-source, publicly documented tools" rule and lets it work beside any
sensor that already reports to ATAK.

```
  EW backpack        handheld DF        wearable detectors
  (BEAM/TLS class)   (RfRecon/MOTH)     (Wingman/RfPatrol class)
  bearings, decoded  bearings when      "drone link nearby",
  drone + pilot      pointed            no direction
        \                  |                  /
         CoT over the squad mesh (ATAK multicast 239.2.3.1:6969)
                            |
                          ARGUS  (on each soldier's phone)
          group per drone -> best location -> distance band, trend
          -> numbered actions -> assistant (Gemma 4 E4B, on the phone)
                            |
         its own marker + steps back to ATAK as CoT; console / assistant
```

## Run the squad demo

```bash
pip install numpy
python -m sim.field_demo                    # live; Argus at http://localhost:8080
python -m sim.field_demo --atak             # also broadcast CoT to ATAK phones on this Wi-Fi
python -m sim.field_demo --score 2400       # 40 simulated minutes, as fast as possible
python -m sim.field_demo --ask "What should I do now?"
```

- `/picture`: the fused picture the assistant reads.
- `/detections`: the field console's shape.
- `/ask?q=...`: assistant answer, plus how long it would take on the soldier's phone.

**See it on a real ATAK.** Install ATAK-CIV (the free civilian build) on any
Android phone, join the same Wi-Fi as the laptop, and run with `--atak`. The
squad, their lines of bearing, the decoded drone and pilot, and Argus's own
fused marker (with the steps in its remarks) appear on the map. Run this one
directly with Python, not in Docker: a Docker bridge network doesn't pass
multicast to the Wi-Fi.

The default squad (`SQUAD=backpack,wearable,wearable,handheld`, 80 m apart):
EW-1 carries the EW backpack, RIFLE-2 and RIFLE-3 wear detectors, and DF-4
has a handheld direction finder. **You are RIFLE-2** (`LOCAL_OPERATOR=2`): an
untrained rifleman whose own gear can't give a direction.

## The fielded gear it reads (`sim/fielded.py`)

| Class | Examples | What it publishes |
|---|---|---|
| Wearable detector | MyDefence Wingman, DroneShield RfPatrol | "Drone link on this band, this strong", no direction |
| EW / counter-drone backpack | CACI BEAM 3.0, TLS Manpack | Lines of bearing. For drone links in its threat library, the drone's and pilot's positions |
| Handheld direction finder | DroneShield RfRecon, Heaviside MOTH | A line of bearing while pointed at the signal |

These are **emulators**. Real products' exact CoT messages and accuracies
aren't public, so the emulators use standard CoT and ASSUMED performance
(sensitivity, bearing error, which links can be decoded), all at the top of
`sim/fielded.py`. Supporting a real product means a small adapter that maps
its messages onto the same three events: drone point, line of bearing,
presence alert.

## What Argus does with it (`sim/argus_layer.py`)

1. **Groups** everything heard about the same drone link (band + protocol).
2. **Locates** it with the best evidence available:
   - **decoded:** the EW backpack read the drone's own position from its link;
   - **crossed:** bearings from two or more soldiers cross;
   - **one bearing plus signal strength:** rough distance;
   - **presence only:** a wearable hears it, nobody has a direction.
3. **Guides** the local soldier (`sim/guidance.py`): distance band, getting
   closer or not, and numbered steps. "Take cover" comes from fixed rules,
   never from the language model.
4. **Publishes** its fused marker back to ATAK, and serves the picture to the
   assistant and the console.

### Results (`--score 2400`, 20 drones, two seeds)

| | |
|---|---|
| Decoded by the backpack (about 37–40% of the time) | median error 17–18 m |
| Bearings crossed (about 40–60% of the time) | median error 164–321 m (about 30–35% of distance) |
| One bearing only (about 4–5%) | distance very rough (1–1.6× off) |
| "Take cover" when a drone flies at you inside 1 km | 74–84% of the time |
| False "take cover" for a far, hovering drone | 3–5% |

### Added for the Argus map (December 2026)

A minimal change in `sim/argus_layer.py` so the Argus app's Direction tab can draw the squad and the bearings. Every existing field is unchanged; `/picture` gains:

- `you` and each `squad` member: `east_m`, `north_m` (metres from you, east and north) and `heading_deg`.
- each threat: `bearings`, each soldier's latest line of bearing from the last 10 s: `callsign`, `from` (`east_m`, `north_m` from you), `bearing_deg` (degrees clockwise from north) and `sigma_deg`.
- `sensors`, one row per squad sensor for the tab's "Sensors connected" list: `callsign`, `kit` and `kit_label`, `provides` (bearing, presence only, or decoded drone and pilot), `you`, `status` (`connected` if heard in the last 3 s, `stale` up to 30 s, then `offline`), `last_heard_s`, `drone_rssi_dbm` (its latest drone report, if any in the last 10 s), `battery_pct` (always null: the simulated gear reports no battery) and `emulated: true`.

## The assistant on the phone (`sim/assistant.py`)

The soldiers' phone is typically a Samsung Galaxy S23 Tactical Edition
(Snapdragon 8 Gen 2, 8 GB RAM), shared with Android and ATAK.

- **Model: Gemma 4 E4B** (Google, Apache-2.0, released April 2026). It's built
  for phones, its licence meets the open-source rule, and it comes from a US
  company. If memory is tight it steps down to **Gemma 4 E2B**, the faster
  nested model.
- **Published speed** (Google LiteRT-LM, Galaxy S26 Ultra GPU): E4B reads a
  prompt at 1,293 tokens/s and writes at 22 tokens/s, in a 3.65 GB file. E2B
  writes at 52 tokens/s in 2.58 GB.
- **On an S23** we ASSUME half that speed (`ASSUMED_SPEED_VS_REF=0.5`) and
  that Android plus ATAK keep 4 GB busy (`ASSUMED_RESERVED_MB`). That gives
  about 11 tokens/s: first words in under a second, a full 60–70-word answer
  in 3–7 seconds. Measure the real figure by running the model on an S23 in
  Google AI Edge Gallery.
- **The model only explains.** Steps and "take cover" come from rules and
  show instantly. The prompt is the short fused picture, not raw data. With no
  model running, grounded template answers take over, and that is what this
  simulation shows by default.
- **To run the real model**, start any OpenAI-compatible server with Gemma 4
  E4B (llama.cpp server, LM Studio, Ollama) and set
  `ARGUS_LLM_URL=http://localhost:PORT/v1/chat/completions`. On the phone
  itself the runtime is Google's LiteRT-LM Android library, inside an ATAK
  plugin.

## Going from this demo to a fielded plugin

- **Demo (now):** this Python layer + ATAK-CIV over Wi-Fi multicast. No
  Android code needed.
- **Product:** an ATAK plugin (Java/Kotlin, ATAK-CIV SDK) that runs this logic
  on the phone and shows the console's cards and assistant as a panel beside
  ATAK's own map. Plugins must be signed with a key ATAK trusts, and fielding
  one needs government approval.

---

# Argus's own sensor: the 4-antenna HackRF backpack

If a unit has no RF gear at all, Argus can bring its own: four directional
antennas (front, right, back, left) switched into **one HackRF**, finding
direction from **signal strength only**. That is everything below. Its
localizer serves the same `/detections`, so the console works with either.

## Run the backpack sim

You don't need Docker:

```bash
pip install numpy
python -m sim.demo                 # live; results at http://localhost:8080/detections
python -m sim.demo --score 2880    # 24 minutes of simulated drones, as fast as possible, with accuracy
NUM_OPERATORS=1 python -m sim.demo --score 2880   # same, one operator alone
```

With Docker, each backpack and the localizer run as separate containers that
talk over the network, like the real system would:

```bash
docker compose up --build
```

`/detections` returns the field console's `Detection` shape (the console uses
+y = south, so `y = -north`). `/debug` returns everything, including the
simulation's ground truth and the error.

## How it finds the drone

1. **Signal strength on each antenna.** The HackRF gives 8-bit samples. Their
   power in dBFS is converted to dBm with the gain settings and a one-time
   calibration:
   `dBm = dBFS − (LNA gain + VGA gain) − CAL_DB`.
2. **Bearing.** Each antenna points a different way, so each hears the drone
   at a different level. The localizer fits the antennas' known beam patterns
   to the four readings over 360°. The loudest antenna gives the rough
   direction, and how much louder it is than its neighbor gives the fine
   direction. Four antennas around the pack cover every direction, so there is
   no front/back confusion.
3. **Rough distance.** The classifier says what kind of transmitter it is
   (here a simple stand-in matches band and width). The catalog says how loud
   that kind is allowed to be. Path loss turns "how much quieter it arrived"
   into meters. This is typically 25–45% off, mainly because nobody knows the
   drone's exact power setting.
4. **Crossing bearings.** A teammate a few hundred meters away sees the drone
   from a different angle. Where the two bearing lines cross is the drone.
   Each operator's own walk adds more lines.
5. **Track.** Readings from the same drone are combined over time. Odd single
   readings are dropped rather than treated as a new drone, and a new drone is
   only declared after 3 captures in a row disagree with the current one.

6. **Guidance.** Each detection comes with a distance band (close under 300 m,
   medium, far over 1 km), a trend (getting closer, moving away, steady), and
   numbered actions for the operator. Comparing the drone's loudness with
   itself over 30 seconds cancels its unknown transmit power, so "getting
   closer" is far more reliable than the distance itself. The rules are in
   `sim/guidance.py`:
   - **Getting closer, or close:** take cover, report it, stay put.
   - **Moving away:** report it, keep Argus running.
   - **Holding still, far, and only roughly located:** report it, then an
     optional guided walk ("turn so the drone is on your left, walk straight
     for about 2 minutes"), with progress updates until it's pinned down. A walk
     is never suggested, and any walk in progress stops, if a drone starts
     getting closer.

### Accuracy in testing (`--score 2880`, 13 drones, measured before drones could move)

| | 1 operator | 2 operators, 300 m apart |
|---|---|---|
| Bearing error, median / 90% | 2.1° / 5.6° | 2.1° / 5.6° |
| Signal strength alone | ~425 m (42% of distance) | — |
| First fix | 550 m | 410 m |
| After ~12 s | 332 m (27%) | **159 m (21%)** |
| After ~2 min | 292 m (23%) | 139 m |

With moving drones (half hover, 30% approach, 20% fly past) and one operator,
the guidance said "take cover" for 87–88% of captures of approaching drones,
and falsely for only 2% of captures of far hovering ones.

The two weakest drones (low-power analog video 1.5–1.8 km out) arrive near
the noise floor and are only detected part of the time. That's a real limit
of a 20 MHz HackRF capture, not a bug.

## Where the numbers come from

| Parameter | Value | Source |
|---|---|---|
| HackRF sample rate / sample size | up to 20 MS/s, 8-bit I/Q | Great Scott Gadgets HackRF docs |
| HackRF gain steps | LNA 0–40 dB (8 dB steps), VGA 0–62 dB (2 dB steps) | HackRF FAQ / `hackrf_transfer` |
| DJI-style video, 2.4 GHz | ≤28.5 dBm FCC, ≤20 dBm CE | DJI O3 spec pages |
| DJI-style video, 5.8 GHz | ≤31.5 dBm FCC, ≤14 dBm CE | DJI O3 spec pages |
| Video link bandwidth | up to 40 MHz (sim uses 10 MHz to fit one capture) | DJI transmission specs |
| 900 MHz control (ExpressLRS) | up to 1 W (30 dBm) | RadioMaster Bandit specs |
| Analog FPV video, 5.8 GHz | 25–800 mW (1.6 W max on some) | SpeedyBee TX1600 review |
| Path loss for a drone in the air | close to free space (exponent ~2.1) | Aalborg Univ. UAV measurements |
| Antenna beam pattern shape | 3GPP sector model, 12·(angle/beamwidth)² | 3GPP channel models |
| **ASSUMED:** noise figure 11 dB, patch 8 dBi / 70° / 20 dB front-to-back, 1 dB pattern error, 3 dB shadowing, Rician K = 10 dB | | **Replace with your measurements** |

Your classification datasets (DroneDetect, DroneRF, CardRF, …) are labeled by
drone type, not distance, so they can't give range directly. They feed the
classifier, and the classifier's answer picks the power from the table above.
To use a real recording as the drone's signal, point `EMITTER_IQ_FILE` at a
`hackrf_transfer` capture (`cs8`) or a GNU Radio file (`cf32`), and set its
sample rate and center frequency.

## Calibrating a real HackRF (to get real dBm)

1. **CAL_DB.** Feed a known signal into the HackRF at fixed gains: a signal
   generator through an attenuator, or a transmitter at a known power and
   distance in an open field. Measure the dBFS.
   `CAL_DB = dBFS − dBm − (LNA + VGA)`.
   Do this for each band you care about (900 MHz, 2.4 GHz, 5.8 GHz), because
   HackRF gain varies with frequency.
2. **Noise floor.** Put a 50 Ω terminator on the input and record. That sets
   `NOISE_FIGURE_DB` and tells you the weakest signal you'll detect.
3. **Antenna patterns.** Put a transmitter at a fixed spot and rotate the
   backpack in 10° steps, logging each antenna's dBm. Fit `ANT_HPBW_DEG`,
   `ANT_FBR_DB` and `PATTERN_ERROR_DB` to that, or replace `pattern_db()` with
   your measured table. This is what sets bearing accuracy.

## Building the real thing

- Four directional (patch) antennas facing front, right, back and left.
- One HackRF.
- An RF switch (single-pole, four-throw) that steps through the antennas,
  driven by a small controller.

The switch means the four antennas are heard one after another, not at the
same instant. A drone link that hops frequency can be missed on some
antennas, so dwell long enough on each antenna, or repeat the sweep.

## Settings worth trying

| Setting | What you'll see |
|---|---|
| `NUM_OPERATORS=1` | No crossing; distance stays rough |
| `OPERATOR_SPACING_M=100` | Less crossing angle; fixes get worse for far drones |
| `REG_DOMAIN=CE` | Quieter drones: shorter detection range |
| `CAL_DB=25` on the localizer only | A bad calibration: all distances come out too long |
| `PATTERN_ERROR_DB=3` | Sloppier antennas: bearings get worse |
| `EMITTER_PROFILE=fpv_analog_58` | Only analog FPV video drones |
| `DRONE_MOTION=approach` | Every drone flies at you: watch the "take cover" guidance |
| `DRONE_MOTION=hover` | Every drone holds still: watch the guided walk |

## Files

- `sim/backpack.py`: one operator's backpack (4 antennas, switch, HackRF, AGC).
- `sim/localizer.py`: bearing, distance, crossing, tracking, HTTP output.
- `sim/world.py`: geometry, beam pattern, path loss, the random drone.
- `sim/emitters.py`: drone radio catalog and the stand-in classifier.
- `sim/guidance.py`: distance band, trend, and the step-by-step actions.
- `sim/cot.py`: Cursor on Target messages and ATAK multicast.
- `sim/fielded.py`: emulators for wearable detectors, EW backpacks, handheld DF.
- `sim/argus_layer.py`: Argus as the interpretation layer over that gear.
- `sim/assistant.py`: the on-phone assistant (Gemma 4 E4B profile, grounded answers).
- `sim/field_demo.py`: the squad demo, `--score`, `--ask`, `--atak`.
- `sim/demo.py`: everything in one process, plus the `--score` test.

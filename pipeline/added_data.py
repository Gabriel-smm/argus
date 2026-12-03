"""What the user added for Replay: the saved recordings in the replay folder, with checks.

Read only. For each SigMF pair (`.sigmf-meta` and `.sigmf-data`) in ARGUS_REPLAY_DIR it gives
the name, size, when it was saved, its frequency and four checks for the Reliability and data
page's "Your added data" set:

- format: the meta file reads as SigMF, the data file is there and its size fits the datatype;
- privacy: raw radio samples, so no MAC addresses or network names are stored as text;
- cellular: the recording does not cover a mobile phone band (recordings of phone traffic
  should not be kept or shared);
- licence: the licence, author or description written in the meta file, if any.

Known-device lists added with "Add data" stay in the browser and are checked there
(frontend/lib/added-files.ts).
"""

import json
from datetime import datetime, timezone
from pathlib import Path

#: Mobile phone bands (uplink and downlink, MHz), the main ones in the US and Europe.
CELLULAR_MHZ = (
    ("600 MHz (band 71)", 617, 698),
    ("700 MHz (bands 12, 13, 14, 17, 28)", 699, 803),
    ("850 MHz (band 5)", 824, 894),
    ("900 MHz (band 8, GSM)", 880, 960),
    ("1.5 GHz (bands 11, 21, 32)", 1427, 1518),
    ("AWS / 1800 MHz (bands 3, 4, 66)", 1710, 1880),
    ("PCS 1900 MHz (bands 2, 25)", 1850, 1995),
    ("2100 MHz (bands 1, 4, 66)", 1920, 2200),
    ("2.3 GHz (bands 30, 40)", 2300, 2400),
    ("2.5 GHz (bands 7, 38, 41)", 2496, 2690),
    ("3.5 GHz (n77, n78, CBRS)", 3300, 4200),
)

#: Bytes per complex sample for the SigMF datatypes Argus and the Burst Router read.
SAMPLE_BYTES = {"ci8": 2, "cu8": 2, "ci16_le": 4, "ci16": 4, "cf32_le": 8, "cf32": 8}


def cellular_overlap(center_hz, rate_hz):
    """The phone bands a recording covers (centre ± half the sample rate), by name."""
    if not center_hz:
        return []
    half = (rate_hz or 0) / 2
    low, high = (center_hz - half) / 1e6, (center_hz + half) / 1e6
    return [name for name, lo, hi in CELLULAR_MHZ if low < hi and high > lo]


def _check(ok, text):
    return {"ok": ok, "text": text}


def recording(meta_path):
    """One saved recording and its checks."""
    meta_path = Path(meta_path)
    data_path = meta_path.with_name(meta_path.name.removesuffix(".sigmf-meta") + ".sigmf-data")
    size = data_path.stat().st_size if data_path.is_file() else 0
    saved = datetime.fromtimestamp(meta_path.stat().st_mtime, timezone.utc).isoformat(timespec="seconds")
    entry = {
        "name": meta_path.name.removesuffix(".sigmf-meta"),
        "type": "replay",
        "size_bytes": size + meta_path.stat().st_size,
        "added_at": saved,
        "entries": None,
        "frequency_hz": None,
        "sample_rate_hz": None,
    }
    try:
        meta = json.loads(meta_path.read_text(encoding="utf-8"))
        core = meta["global"]
        datatype = str(core["core:datatype"])
        rate = float(core["core:sample_rate"])
        center = float((meta.get("captures") or [{}])[0]["core:frequency"])
    except (OSError, ValueError, KeyError, TypeError, IndexError) as exc:
        reason = "not readable" if isinstance(exc, (OSError, ValueError)) else f"missing {exc}"
        entry["checks"] = {"format": _check(False, f"The meta file is not SigMF ({reason}).")}
        return entry

    entry.update(frequency_hz=center, sample_rate_hz=rate)
    per = SAMPLE_BYTES.get(datatype)
    if not data_path.is_file():
        form = _check(False, "The .sigmf-data file is missing.")
    elif per is None:
        form = _check(False, f"Datatype {datatype} is not one Argus reads.")
    elif size == 0 or size % per:
        form = _check(False, f"The data file's size does not fit {datatype} samples.")
    else:
        entry["entries"] = size // per  # samples
        form = _check(True, f"SigMF, {datatype}, {size // per:,} samples ({size // per / rate:.2f} s).")

    phone = cellular_overlap(center, rate)
    cellular = (
        _check(False, f"Covers a mobile phone band: {', '.join(phone)}. Do not keep or share it.")
        if phone
        else _check(True, "No mobile phone band in this recording.")
    )
    licence = core.get("core:license") or core.get("argus:license")
    source = " · ".join(str(core[key]) for key in ("core:author", "core:hw", "core:description") if core.get(key))
    entry["checks"] = {
        "format": form,
        "privacy": _check(True, "Raw radio samples: no MAC addresses or network names are stored as text."),
        "cellular": cellular,
        "licence": _check(bool(licence or source), f"Licence: {licence}." if licence else (f"Source: {source}." if source else "No licence or source given.")),
    }
    return entry


def replay_recordings(folder):
    """Every saved recording in the replay folder, newest first; an empty list if there is no folder."""
    folder = Path(folder)
    if not folder.is_dir():
        return []
    found = [recording(path) for path in folder.glob("*.sigmf-meta")]
    return sorted(found, key=lambda entry: entry["added_at"], reverse=True)

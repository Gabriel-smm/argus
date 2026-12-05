"""What the judge reads, all from files already in the repository.

- the classifier's threshold and which modulation each class stands for:
  `models/signal-classifier/meta.json` (`threshold`, `service_of`)
- how far each class is tested: `data/context/model_reliability.json` (`tier`)
- which modulations each band normally carries: `data/context/bands.csv`, as the site
  check loads it (`pipeline.lookup.load_bands`)

Nothing here is a new number: each value is read from those files.
"""

import json
import os
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
MODEL_DIR = Path(os.environ.get("SIGNAL_CLASSIFIER", ROOT / "models" / "signal-classifier"))
RELIABILITY_FILE = ROOT / "data" / "context" / "model_reliability.json"

#: The classifier's own "not sure" label.
UNKNOWN = "unknown"
#: Classes that name a service, so they say which modulation the signal should have. The
#: others (psk, qam, carrier) name only a modulation, which any band may carry, and the
#: band table's modulation names do not cover them (no band lists QAM).
SERVICE_CLASSES = ("wifi", "cellular", "bluetooth", "keyfob_ook", "fm_broadcast")


@lru_cache(maxsize=4)
def model_meta(path=None):
    return json.loads(Path(path or MODEL_DIR / "meta.json").read_text(encoding="utf-8"))


@lru_cache(maxsize=4)
def reliability(path=None):
    return json.loads(Path(path or RELIABILITY_FILE).read_text(encoding="utf-8"))


def threshold(meta=None):
    """The classifier's calibrated confidence threshold (meta.json `threshold`)."""
    return float((meta or model_meta())["threshold"])


def modulations_of(signal_class, meta=None):
    """The modulations a service class stands for, in the band table's names.

    From meta.json `service_of` (fine class -> class), read backwards. A fine class such as
    OFDM_BURST is a burst of OFDM, so the part before "_" is its modulation.
    """
    if signal_class not in SERVICE_CLASSES:
        return set()
    service_of = (meta or model_meta())["service_of"]
    return {fine.split("_")[0].upper() for fine, name in service_of.items() if name == signal_class}


def tier(signal_class, data=None):
    """well_tested, limited or not_tested; None for a class the reliability file does not know."""
    entry = (data or reliability())["classes"].get(signal_class)
    return entry["tier"] if entry else None


def class_name(signal_class, data=None):
    entry = (data or reliability())["classes"].get(signal_class)
    return entry["name"] if entry else signal_class

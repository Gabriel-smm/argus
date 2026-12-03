"""How far to trust the signal classifier, and which radios each signal class works with.

Two files in data/context/, both built by scripts/build_reliability.py from the
mod-classifier runs:

- model_reliability.json: per class, how many real test recordings it was checked
  on, how often each model got it right (recall), where the data came from, and a
  tier: well_tested, limited or not_tested.
- radios.json: three radios, the usual width of each class, and whether each radio
  can capture and classify it.

The rules live here so the build script and the Laya service use the same ones.
"""

import json
from functools import lru_cache
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
RELIABILITY_FILE = ROOT / "data" / "context" / "model_reliability.json"
RADIOS_FILE = ROOT / "data" / "context" / "radios.json"
KNOWN_ISSUES_FILE = ROOT / "data" / "context" / "known_issues.json"
# The previous model, Odon's wave-5 classifiers (mod-classifier/, scripts/build_reliability.py).
RELIABILITY_W5_FILE = ROOT / "data" / "context" / "model_reliability_w5.json"
RADIOS_W5_FILE = ROOT / "data" / "context" / "radios_w5.json"
KNOWN_ISSUES_W5_FILE = ROOT / "data" / "context" / "known_issues_w5.json"

WELL_TESTED = "well_tested"
LIMITED = "limited"
NOT_TESTED = "not_tested"
TIERS = (WELL_TESTED, LIMITED, NOT_TESTED)
WELL_TESTED_MIN_RECORDINGS = 10
WELL_TESTED_MIN_RECALL = 0.85

SUPPORTED = "supported"
PARTIAL = "partial"
NOT_SUPPORTED = "not_supported"
UNKNOWN_CLASS = "unknown"


def tier(test_recordings, recall):
    """well_tested: >=10 real test recordings and recall >=0.85; limited: some; not_tested: none."""
    if not test_recordings:
        return NOT_TESTED
    if test_recordings >= WELL_TESTED_MIN_RECORDINGS and recall is not None and recall >= WELL_TESTED_MIN_RECALL:
        return WELL_TESTED
    return LIMITED


def _ms(hertz):
    return f"{hertz / 1e6:g} MS/s"


def _width(hertz):
    return f"{hertz / 1e6:g} MHz"


def compatibility(name, bandwidth_max_hz, training_min_rate_hz, rate_hz, radio="This radio"):
    """Can a radio sampling at rate_hz capture this class, and was the model trained at that rate?

    supported: the rate covers the signal's widest usual bandwidth, and training includes
    recordings made at this rate or lower. partial: only the bandwidth fits.
    not_supported: the signal is wider than the radio can capture.
    """
    if bandwidth_max_hz > rate_hz:
        return {
            "status": NOT_SUPPORTED,
            "reason": f"{name} can be up to {_width(bandwidth_max_hz)} wide, more than {radio} "
            f"captures at {_ms(rate_hz)}.",
        }
    if training_min_rate_hz is None:
        return {
            "status": PARTIAL,
            "reason": f"{name} fits in {radio}'s {_ms(rate_hz)}, but the model has no training "
            "recordings of it, so results are untested.",
        }
    if training_min_rate_hz > rate_hz:
        return {
            "status": PARTIAL,
            "reason": f"{name} fits in {radio}'s {_ms(rate_hz)}, but every training recording was "
            f"made at {_ms(training_min_rate_hz)} or more, so results at this rate are untested.",
        }
    return {
        "status": SUPPORTED,
        "reason": f"{radio} captures {_ms(rate_hz)}, enough for {name} (up to {_width(bandwidth_max_hz)}), "
        f"and the model was trained on recordings at {_ms(training_min_rate_hz)} or less.",
    }


@lru_cache(maxsize=1)
def _load(reliability_file=RELIABILITY_FILE, radios_file=RADIOS_FILE):
    try:
        reliability = json.loads(Path(reliability_file).read_text(encoding="utf-8"))
        radios = json.loads(Path(radios_file).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None
    return {"reliability": reliability, "radios": radios}


def load():
    """Both files, or None if either is missing or broken (the report then simply leaves this out)."""
    return _load()


def load_w5():
    """The earlier wave-5 models' files (public datasets), the same shape as when they were current."""
    return _load(RELIABILITY_W5_FILE, RADIOS_W5_FILE)


def load_known_issues(path=KNOWN_ISSUES_FILE):
    """Known problems with the classifier's data and how they are being fixed (hand-written,
    from the data audit), or None if the file is missing or broken."""
    try:
        return json.loads(Path(path).read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def radio_for_rate(rate_hz, radios):
    """The known radio sampling at exactly this rate, if any."""
    return next((radio for radio in radios.get("radios", []) if radio["sample_rate_hz"] == rate_hz), None)


def describe(signal_class, sample_rate_hz=None, data=None):
    """Reliability (tier and note) for one classified signal, and radio compatibility if the rate is known.

    None when signal_class is empty. A class the files do not know gets no tier.
    """
    if not signal_class:
        return None
    data = data if data is not None else load()
    result = {"signal_class": signal_class}
    if signal_class == UNKNOWN_CLASS:
        result.update(tier=None, note="The classifier was not sure enough to name this signal.")
        return result
    entry = (data or {}).get("reliability", {}).get("classes", {}).get(signal_class)
    if entry is None:
        result.update(tier=None, note="No reliability record for this class.")
        return result
    result.update(name=entry["name"], tier=entry["tier"], note=entry["note"])
    width = (data or {}).get("radios", {}).get("signal_bandwidth_hz", {}).get(signal_class)
    if isinstance(sample_rate_hz, (int, float)) and sample_rate_hz > 0 and width:
        radio = radio_for_rate(sample_rate_hz, data["radios"])
        check = compatibility(
            entry["name"],
            width["max"],
            entry["training_rate_hz"]["min"],
            sample_rate_hz,
            radio["name"] if radio else f"A radio at {_ms(sample_rate_hz)}",
        )
        result["compatibility"] = {"sample_rate_hz": sample_rate_hz, "radio": radio["id"] if radio else None, **check}
    return result

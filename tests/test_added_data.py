"""The "Your added data" set: saved Replay recordings and their checks (pipeline/added_data.py)."""

import json

import numpy as np
from fastapi.testclient import TestClient

from pipeline import added_data, live_session, server


def save(folder, name, frequency_hz, rate_hz=20e6, samples=1000, **extra):
    meta = {"global": {"core:datatype": "ci8", "core:sample_rate": rate_hz, "core:hw": "HackRF One", **extra},
            "captures": [{"core:sample_start": 0, "core:frequency": frequency_hz}]}
    (folder / f"{name}.sigmf-meta").write_text(json.dumps(meta), encoding="utf-8")
    (folder / f"{name}.sigmf-data").write_bytes(np.zeros(samples * 2, dtype=np.int8).tobytes())


def test_a_wifi_recording_passes_every_check(tmp_path):
    save(tmp_path, "wifi", 2437e6, **{"core:license": "CC-BY-4.0"})
    (found,) = added_data.replay_recordings(tmp_path)
    assert found["name"] == "wifi" and found["type"] == "replay" and found["entries"] == 1000
    assert found["frequency_hz"] == 2437e6 and found["size_bytes"] > 2000
    checks = found["checks"]
    assert all(check["ok"] for check in checks.values()), checks
    assert "CC-BY-4.0" in checks["licence"]["text"]
    assert "no MAC addresses" in checks["privacy"]["text"]


def test_a_cellular_recording_is_flagged(tmp_path):
    save(tmp_path, "aws", 2130e6)
    (found,) = added_data.replay_recordings(tmp_path)
    assert found["checks"]["cellular"]["ok"] is False
    assert "2100 MHz" in found["checks"]["cellular"]["text"]
    # No licence in the file: the source written by the HackRF capture is shown instead.
    assert found["checks"]["licence"]["text"] == "Source: HackRF One."


def test_the_cellular_bands_by_edge():
    assert added_data.cellular_overlap(915e6, 20e6) == ["900 MHz (band 8, GSM)"]
    assert added_data.cellular_overlap(433.92e6, 20e6) == []
    assert added_data.cellular_overlap(2462e6, 20e6) == []


def test_a_broken_pair_fails_the_format_check(tmp_path):
    save(tmp_path, "short", 98e6)
    (tmp_path / "short.sigmf-data").write_bytes(b"\x00")  # one byte: not a whole ci8 sample
    (tmp_path / "junk.sigmf-meta").write_text("{", encoding="utf-8")
    found = {entry["name"]: entry for entry in added_data.replay_recordings(tmp_path)}
    assert found["short"]["checks"]["format"]["ok"] is False
    assert found["junk"]["checks"] == {"format": {"ok": False, "text": "The meta file is not SigMF (not readable)."}}


def test_no_folder_means_nothing_added(tmp_path):
    assert added_data.replay_recordings(tmp_path / "missing") == []


def test_the_route_lists_the_replay_folder(tmp_path, monkeypatch):
    save(tmp_path, "fm", 98e6)
    monkeypatch.setattr(live_session, "replay_dir", lambda: tmp_path)
    found = TestClient(server.app).get("/added-data").json()
    assert found["folder"] == tmp_path.name and [entry["name"] for entry in found["recordings"]] == ["fm"]


def test_model_health_gives_the_earlier_wave5_set():
    client = TestClient(server.app)
    current = client.get("/model-health").json()
    earlier = client.get("/model-health?set=w5").json()
    assert current["set"] == "current" and earlier["set"] == "w5"
    assert current["reliability"]["model"]["path"] == "models/signal-classifier/"
    # The wave-5 file has the per-model recall table and the routed model per class.
    some = next(iter(earlier["reliability"]["classes"].values()))
    assert {"recall", "routed_model", "best_recall"} <= set(some)
    assert {radio["id"] for radio in earlier["radios"]["radios"]} >= {"hackrf_one"}
    assert earlier["known_issues"]["issues"]
    assert client.get("/model-health?set=other").status_code == 400

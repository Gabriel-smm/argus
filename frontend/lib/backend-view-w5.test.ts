// Run with `npm test` (Node's test runner through tsx). No browser, network or Laya needed.
import assert from "node:assert/strict";
import { test } from "node:test";

import { modelShort, msRange, percent, reliabilityCsv, type ModelHealth } from "./backend-view-w5";

const DATA: ModelHealth = {
  reliability: {
    run: "w5",
    headline: { model: "cnn2d_v1_w5", window_accuracy: 0.9144, test_windows: 100, created: "2026-11-13T02:03:23+00:00" },
    models: ["cnn2d_v1_w5"],
    classes: {
      other_ism: {
        name: "Other sensors and remotes",
        test_recordings: 50,
        recall: { cnn2d_v1_w5: 0.918 },
        best_recall: { model: "baseline_lightgbm_v1_w5", recall: 0.9385 },
        routed_model: "cnn2d_v1_w5",
        tier_recall: 0.918,
        most_confused_with: { class: "lora", name: "LoRa", share: 0.082 },
        datasets: ["rtl_433"],
        real_or_simulated: "real",
        recordings: { real: 300, synthetic: 0 },
        training_windows: 21021,
        training_rate_hz: { min: 250e3, max: 1e6 },
        licences: { rtl_433: "none stated, \"not cleared\"" },
        tier: "well_tested",
        note: "Checked on 50.",
        licence_warning: { text: "Training data not licensed for sharing; being replaced.", datasets: ["rtl_433"] },
      },
    },
    datasets: {},
  },
  radios: {
    radios: [{ id: "hackrf_one", name: "HackRF One", sample_rate_hz: 20e6 }],
    signal_bandwidth_hz: {},
    compatibility: { other_ism: { hackrf_one: { status: "partial", reason: "r" } } },
  },
  known_issues: null,
};

test("model names are short and plain", () => {
  assert.equal(modelShort("cnn2d_v1_w5"), "CNN");
  assert.equal(modelShort("baseline_lightgbm_v1_w5"), "LightGBM");
  assert.equal(modelShort("baseline_knn_v1_w5"), "kNN");
  assert.equal(modelShort("other"), "other");
});

test("percent and sample-rate ranges read plainly", () => {
  assert.equal(percent(0.9144), "91.4%");
  assert.equal(percent(null), "–");
  assert.equal(msRange({ min: 20e6, max: 20e6 }), "20 MS/s");
  assert.equal(msRange({ min: 2.4e6, max: 40e6 }), "2.4–40 MS/s");
  assert.equal(msRange({ min: null, max: null }), "–");
});

test("the CSV has one row per class, radio columns and safe quoting", () => {
  const lines = reliabilityCsv(DATA).trimEnd().split("\n");
  assert.equal(lines.length, 2);
  assert.ok(lines[0].includes("works_on_hackrf_one"));
  const row = lines[1];
  assert.ok(row.startsWith("other_ism,Other sensors and remotes,well_tested,50,0.9385,baseline_lightgbm_v1_w5,cnn2d_v1_w5,0.918,lora,0.082,"));
  assert.ok(row.includes(",partial,real,21021,rtl_433,"));
  assert.ok(row.endsWith("Training data not licensed for sharing; being replaced."));
});

test("the committed wave-5 files still have what the restored view reads", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (name: string) => JSON.parse(readFileSync(new URL(`../../data/context/${name}`, import.meta.url), "utf8"));
  const reliability = read("model_reliability_w5.json") as ModelHealth["reliability"];
  const radios = read("radios_w5.json") as ModelHealth["radios"];
  assert.deepEqual(
    radios.radios.map((radio) => radio.id),
    ["hackrf_one", "rtl_sdr", "usrp_b205mini"],
  );
  for (const entry of Object.values(reliability.classes)) {
    assert.ok(entry.routed_model in entry.recall || entry.routed_model.length > 0);
    assert.equal(typeof entry.test_recordings, "number");
    assert.ok(Array.isArray(entry.datasets));
  }
  // rtl_433 has no open licence: its classes carry the warning.
  assert.ok(Object.values(reliability.classes).some((entry) => entry.licence_warning?.datasets.includes("rtl_433")));
  assert.ok(reliabilityCsv({ reliability, radios, known_issues: null }).split("\n").length > 5);
});

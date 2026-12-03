// Run with `npm test` (Node's test runner through tsx). No browser, radio or network needed.
import assert from "node:assert/strict";
import { test } from "node:test";

import { absorbSnapshot, EMPTY_THINKING, hzText } from "./live-thinking";
import type { Signal, Snapshot, StopView } from "./signals";

const signal = (over: Partial<Signal>): Signal => ({
  frequency_hz: 2.437e9,
  bandwidth_hz: 20e6,
  snr_db: 20,
  class: "wifi",
  confidence: 0.9,
  guess: "",
  rule_class: "",
  triage: "expected",
  site_title: "Wi-Fi",
  ...over,
});

const stop = (name: string, updated_at: string, signals: Signal[]): StopView => ({
  name,
  frequency_hz: signals[0]?.frequency_hz ?? 2.437e9,
  band: name,
  span_hz: 20e6,
  spectrum_db: [],
  peak_db: 0,
  hidden: 0,
  updated_at,
  signals,
  seen: [],
});

type Live = Pick<Snapshot, "listening" | "started_at" | "passes" | "stops" | "alerts" | "report">;
const live = (passes: number, stops: StopView[], extra: Partial<Live> = {}): Live => ({
  listening: true,
  started_at: "2026-12-03T10:00:00Z",
  passes,
  stops,
  alerts: [],
  report: null,
  ...extra,
});

test("a live snapshot runs through the seven stages with running counts", () => {
  const first = absorbSnapshot(
    EMPTY_THINKING,
    live(1, [
      stop("Wi-Fi ch 6", "t1", [signal({}), signal({ class: "unknown", triage: "unknown", bandwidth_hz: null })]),
      stop("915 MHz ISM", "t1", [signal({ frequency_hz: 915e6, class: "keyfob_ook", triage: "needs_review" })]),
    ]),
  );
  // listen, detect, measure, classify, check_site, decide, act
  assert.deepEqual(first.counts, [2, 3, 2, 2, 3, 2, 0]);
  assert.deepEqual(first.heard.map((entry) => entry.label), ["keyfob_ook", "wifi"]);
  assert.deepEqual(first.lines.map((line) => line.key), ["think.newType", "think.newType"]);
  assert.equal(first.lines[0].vars.freq, "2.437 GHz");

  // The same pass polled again changes nothing; a new pass adds to the counts but not to the types.
  assert.deepEqual(absorbSnapshot(first, live(1, [stop("Wi-Fi ch 6", "t1", [signal({})])])), { ...first });
  const second = absorbSnapshot(first, live(2, [stop("Wi-Fi ch 6", "t2", [signal({})])]));
  assert.deepEqual(second.counts, [3, 4, 3, 3, 4, 2, 0]);
  assert.equal(second.heard.find((entry) => entry.label === "wifi")?.count, 2);
  assert.equal(second.lines.length, 2);
});

test("the log only grows: flagged signals and the cautious rule, once each", () => {
  const alert = {
    id: "a1",
    kind: "site" as const,
    severity: "warning" as const,
    title: "Possible drone",
    reason: "",
    check_next: "",
    stop: "5.8 GHz",
    frequency_hz: 5.917e9,
    first_seen: "",
    last_seen: "",
    active: true,
  };
  const cautious = { key: "log.cautious", vars: { freq: "3.1 GHz", level: "soon" }, signal: 1 };
  const done = { key: "log.done", vars: { act: 0, soon: 1, log: 0, normal: 2 }, signal: 3 };
  const report = { risk: { log: [cautious, done] } } as unknown as Snapshot["report"];
  const once = absorbSnapshot(EMPTY_THINKING, live(1, [], { alerts: [alert], report }));
  assert.deepEqual(once.lines.map((line) => line.key), ["think.flagged", "log.cautious"]);
  assert.equal(once.counts[6], 1);
  const again = absorbSnapshot(once, live(2, [], { alerts: [alert], report }));
  assert.deepEqual(again.lines, once.lines);
  // Even when a later pass no longer has them, the lines stay.
  assert.deepEqual(absorbSnapshot(again, live(3, [])).lines, once.lines);
});

test("a new listening session starts from zero", () => {
  const first = absorbSnapshot(EMPTY_THINKING, live(1, [stop("Wi-Fi ch 6", "t1", [signal({})])]));
  const fresh = absorbSnapshot(first, live(1, [stop("Wi-Fi ch 6", "u1", [signal({})])], { started_at: "2026-12-03T11:00:00Z" }));
  assert.equal(fresh.counts[0], 1);
  assert.equal(fresh.lines.length, 1);
});

test("frequencies read plainly", () => {
  assert.equal(hzText(2.437e9), "2.437 GHz");
  assert.equal(hzText(433.92e6), "433.9 MHz");
});

test("the restored view sits on the Overview, closed, and brings back no scan code", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");
  const view = read("../components/live-thinking.tsx");
  assert.match(view, /useState\(false\)/); // closed until "Show how Argus is thinking"
  assert.match(read("../components/site-report.tsx"), /reviewable && <LiveThinking \/>/);
  for (const path of ["../components/live-thinking.tsx", "../components/pipeline-view.tsx", "./live-thinking.ts"]) {
    assert.doesNotMatch(read(path), /scan-flow|scan-hero|use-analysis|\/scene/);
  }
});

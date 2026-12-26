// Run with `npm test` (Node's test runner through tsx). No browser, network or Laya needed.
import assert from "node:assert/strict";
import { test } from "node:test";

import { rowText, threatFor, walkReading, type DirectionSummary, type DirectionThreat } from "./direction";

const threat = (band: string, range: [number, number], extra: Partial<DirectionThreat> = {}): DirectionThreat => ({
  band,
  protocol: "DJI-type control/video link",
  direction: "northeast",
  direction_short: "NE",
  bearing_deg: 45,
  distance_text: "about 600 m",
  distance_band: "medium",
  trend: "closer",
  trend_text: "getting closer",
  uncertainty_m: 40,
  how_located: "bearings crossing",
  method: "crossed",
  actions: [],
  first_step: "Take cover, report it, stay put.",
  band_hz: range,
  ...extra,
});

const summary: DirectionSummary = {
  available: true,
  simulated: true,
  source: "direction-sim",
  you: { callsign: "RIFLE-2", kit: "wearable" },
  threats: [threat("5.8 GHz", [5.645e9, 5.945e9]), threat("2.4 GHz", [2.4e9, 2.4835e9], { direction_short: "W" })],
};

test("a drone row matches the simulated threat in its band", () => {
  assert.equal(threatFor([5.78e9], summary)?.band, "5.8 GHz");
  assert.equal(threatFor([null, 2.44e9], summary)?.direction_short, "W");
  assert.equal(threatFor([915e6], summary), null);
  assert.equal(threatFor([5.78e9], { available: false }), null);
  assert.equal(threatFor([5.78e9], null), null);
});

test("the row text reads direction, distance and trend", () => {
  assert.equal(rowText(threat("5.8 GHz", [5.6e9, 5.9e9])), "NE · about 600 m · getting closer");
  const unknown = threat("5.8 GHz", [5.6e9, 5.9e9], {
    direction: "unknown",
    direction_short: null,
    distance_text: "unknown (detection only)",
    trend_text: "still checking",
  });
  assert.equal(rowText(unknown), "unknown (detection only) · still checking");
});

test("the walk reading: stronger is closer, small changes are noise", () => {
  assert.deepEqual(walkReading(-70, -63.5), { change: 6.5, verdict: "closer" });
  assert.deepEqual(walkReading(-60, -66), { change: -6, verdict: "farther" });
  assert.deepEqual(walkReading(-60, -61.5), { change: -1.5, verdict: "same" });
});

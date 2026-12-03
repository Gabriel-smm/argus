// Run with `npm test` (Node's test runner through tsx). No browser or network needed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import type { DirectionSummary, DirectionThreat } from "./direction";
import { bearingEnd, mapExtent, MAX_EXTENT_M, MIN_EXTENT_M, pageState, rotDegrees, toSvg } from "./direction-map";

const threat = (east: number, north: number, a = 50): DirectionThreat => ({
  band: "5.8 GHz",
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
  first_step: null,
  band_hz: [5.645e9, 5.945e9],
  position: { east_m: east, north_m: north },
  ellipse: { a, b: a / 2, rot: 0 },
});

const on = (...threats: DirectionThreat[]): DirectionSummary => ({
  available: true,
  simulated: true,
  source: "direction-sim",
  you: { callsign: "RIFLE-2", kit: "wearable", east_m: 0, north_m: 0 },
  squad: [{ callsign: "DF-4", kit: "handheld direction finder", east_m: 138.6, north_m: -80 }],
  threats,
});

test("the page is loading, off or on", () => {
  assert.equal(pageState(null), "loading");
  assert.equal(pageState({ available: false }), "off");
  assert.equal(pageState(on()), "on");
});

test("north is up and east is right", () => {
  assert.deepEqual(toSvg({ east_m: 100, north_m: 200 }), { x: 100, y: -200 });
  const north = bearingEnd({ east_m: 0, north_m: 0 }, 0, 500);
  const east = bearingEnd({ east_m: 10, north_m: 10 }, 90, 500);
  assert.ok(Math.abs(north.east_m) < 1e-9 && Math.abs(north.north_m - 500) < 1e-9);
  assert.ok(Math.abs(east.east_m - 510) < 1e-9 && Math.abs(east.north_m - 10) < 1e-9);
  assert.equal(rotDegrees(Math.PI / 2), 90);
});

test("the map always shows the 1 km ring and grows to fit far drones, up to a limit", () => {
  assert.equal(mapExtent(null), MIN_EXTENT_M);
  assert.equal(mapExtent({ available: false }), MIN_EXTENT_M);
  assert.equal(mapExtent(on(threat(300, 400))), MIN_EXTENT_M);
  assert.equal(mapExtent(on(threat(1500, 2000, 100))), 3000); // 2.6 km plus 10%, in 500 m steps
  assert.equal(mapExtent(on(threat(20000, 0))), MAX_EXTENT_M);
});

test("the live pages no longer read the direction simulation", () => {
  for (const file of ["components/overview.tsx", "components/site-report.tsx", "components/monitor/monitor.tsx"]) {
    const source = readFileSync(new URL(`../${file}`, import.meta.url), "utf-8");
    assert.ok(!/use-direction|lib\/direction|direction-panel|DirectionPanel/.test(source), file);
  }
});

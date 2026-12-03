// Run with `npm test` (Node's test runner through tsx). No browser, radio or network needed.
import assert from "node:assert/strict";
import { test } from "node:test";

import { antennaOf, deviceDetails, findsDirection, rateText, sensorBar } from "./sensor";
import type { Device } from "./signals";

const hackrf: Device = {
  kind: "radio",
  name: "HackRF One",
  connected: true,
  serial: "0000000000000000457863c8",
  firmware: "2024.02.1",
  link: "USB",
  sample_rate_hz: 20e6,
  lna_db: 16,
  vga_db: 20,
};

test("with a HackRF: name, connected, rate, and Listening or Idle", () => {
  assert.deepEqual(sensorBar({ listening: true, source: "radio" }, hackrf), {
    connected: true,
    state: "listening",
    name: "HackRF One",
    rate: "20 MS/s",
    replay: false,
  });
  assert.equal(sensorBar({ listening: false, source: null }, hackrf).state, "idle");
});

test("with no device: not connected (No sensor connected · Replay available)", () => {
  const missing: Device = { kind: "radio", name: "HackRF One", connected: false, error: "hackrf_info is not installed." };
  assert.deepEqual(sensorBar({ listening: false, source: null }, missing), { connected: false, state: "idle" });
  assert.deepEqual(sensorBar({ listening: false, source: null }, null), { connected: false, state: "idle" });
  // The details panel still says why.
  assert.deepEqual(deviceDetails(missing).map((row) => row.key), ["name", "error"]);
});

test("listening to saved recordings reads Replay", () => {
  const replay: Device = { kind: "replay", name: "Saved recordings", connected: true, folder: "room", recordings: 12 };
  const bar = sensorBar({ listening: true, source: "replay" }, replay);
  assert.equal(bar.state, "replay");
  assert.equal(bar.connected && bar.name, "Saved recordings");
});

test("the device details list only what the device reported", () => {
  assert.deepEqual(deviceDetails(hackrf).map((row) => row.key), ["name", "serial", "firmware", "link", "rate", "gain"]);
  assert.equal(deviceDetails(hackrf).find((row) => row.key === "gain")?.value, "LNA 16 dB · VGA 20 dB");
  assert.equal(rateText(2.4e6), "2.4 MS/s");
  assert.equal(rateText(undefined), null);
});

test("the antenna answer: omnidirectional unless set; only the array finds direction", () => {
  assert.equal(antennaOf(undefined), "omni");
  assert.equal(antennaOf({ antenna: "" }), "omni");
  assert.equal(antennaOf({ antenna: "Omnidirectional" }), "omni");
  assert.equal(antennaOf({ antenna: "Directional (patch / Yagi)" }), "directional");
  assert.equal(antennaOf({ antenna: "4-antenna array" }), "array");
  assert.equal(findsDirection("omni"), false);
  assert.equal(findsDirection("directional"), false);
  assert.equal(findsDirection("array"), true);
});

test("the sensor bar is on Overview and RF expert only", async () => {
  const { readFileSync } = await import("node:fs");
  const shell = readFileSync(new URL("../components/app-shell.tsx", import.meta.url), "utf8");
  assert.match(shell, /\(view === "overview" \|\| view === "rf"\) && <SensorBar \/>/);
});

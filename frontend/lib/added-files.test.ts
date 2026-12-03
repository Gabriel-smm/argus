// Run with `npm test` (Node's test runner through tsx). No browser or network needed.
import assert from "node:assert/strict";
import { test } from "node:test";

import { inspectFile, knownEmitters } from "./added-files";

test("a list of known emitters, as JSON, an object or CSV", () => {
  const list = [{ name: "Gate radio", low_mhz: 462.5, high_mhz: 462.75 }, { name: "Beacon", frequency_mhz: 433.92 }];
  assert.deepEqual(inspectFile(JSON.stringify(list)), { ok: true, role: "emitters", count: 2 });
  assert.deepEqual(inspectFile(JSON.stringify({ emitters: list })), { ok: true, role: "emitters", count: 2 });
  assert.deepEqual(inspectFile("name,frequency_mhz\nGate radio,462.6\n"), { ok: true, role: "emitters", count: 1 });
});

test("recordings and questions files are not taken any more", () => {
  assert.deepEqual(inspectFile('[{"center_frequency_hz": 915e6}]'), { ok: false, reason: "unknown" });
  const line = "2026-11-11, 20:00:00, 88000000, 98000000, 100000.00, 10, -60.1, -59.8, -60.3";
  assert.deepEqual(inspectFile(`${line}\n${line}\n`), { ok: false, reason: "unknown" });
  const questions = { mode: { type: "choice", instructions: "Which?", criteria: { a: "A", b: "B" } } };
  assert.deepEqual(inspectFile(JSON.stringify(questions)), { ok: false, reason: "unknown" });
});

test("anything else says why it cannot be used", () => {
  assert.deepEqual(inspectFile("  "), { ok: false, reason: "empty" });
  assert.equal(inspectFile("{oops").ok, false);
  assert.deepEqual(inspectFile('{"hello": 1}'), { ok: false, reason: "unknown" });
  assert.deepEqual(inspectFile("just some text"), { ok: false, reason: "unknown" });
});

test("only usable, fully read lists are sent", () => {
  const file = (name: string, text: string) => ({ id: name, name, text, check: inspectFile(text) });
  const emitters = file("known.json", '[{"name": "Gate radio", "frequency_mhz": 462.6}]');
  const broken = file("broken.json", "{oops");
  const reading = { id: "r", name: "still-reading.json", text: null, check: null };
  assert.deepEqual(knownEmitters([emitters, broken, reading]), [
    { name: "known.json", text: '[{"name": "Gate radio", "frequency_mhz": 462.6}]' },
  ]);
});

test("MAC addresses and network names are stored hashed, JSON and CSV", async () => {
  const { hashPrivate, hashValue, fileSource, listChecks } = await import("./added-files");
  const json = JSON.stringify({ source: "Site survey 2026-12-01", emitters: [{ name: "AP", frequency_mhz: 2437, bssid: "AA:BB:CC:DD:EE:FF", ssid: "Office" }] });
  const out = await hashPrivate(json);
  assert.equal(out.hashed, 2);
  assert.ok(!out.text.includes("AA:BB:CC") && !out.text.includes("Office"));
  const row = JSON.parse(out.text).emitters[0];
  assert.equal(row.bssid, await hashValue("aa:bb:cc:dd:ee:ff"));
  assert.match(row.ssid, /^sha256:[0-9a-f]{16}$/);
  // Hashing again changes nothing.
  assert.equal((await hashPrivate(out.text)).hashed, 0);

  const csv = "# licence: CC-BY-4.0\nname,frequency_mhz,mac\nTag,915,11:22:33:44:55:66\n";
  const hashedCsv = await hashPrivate(csv);
  assert.equal(hashedCsv.hashed, 1);
  assert.ok(!hashedCsv.text.includes("11:22:33"));
  assert.equal(fileSource(csv), "CC-BY-4.0");
  assert.equal(fileSource(json), "Site survey 2026-12-01");

  const checks = listChecks({ id: "1", name: "a.json", text: out.text, check: { ok: true, role: "emitters", count: 1 }, hashed: 2, source: "x" });
  assert.deepEqual(checks.map((check) => [check.id, check.ok, check.key]), [
    ["format", true, "data.check.formatOk"],
    ["privacy", true, "data.check.hashed"],
    ["cellular", true, "data.check.noIq"],
    ["licence", true, "data.check.source"],
  ]);
});

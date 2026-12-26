// Run with `npm test` (Node's test runner through tsx). No browser or network needed.
import assert from "node:assert/strict";
import { test } from "node:test";

import { firstGroup, groupCount, headline, logText, signalRows, splitTitle, type RiskSummary } from "./risk";

const risk = (urgent: number, soon: number, log: number, normal: number) =>
  ({
    levels: [
      { level: "urgent", count: urgent },
      { level: "soon", count: soon },
      { level: "log", count: log },
      { level: "normal", count: normal },
    ],
  }) as RiskSummary;

test("three cards: to log and normal here need no action", () => {
  assert.equal(groupCount(risk(2, 1, 3, 4), "urgent"), 2);
  assert.equal(groupCount(risk(2, 1, 3, 4), "none"), 7);
  assert.equal(firstGroup(risk(0, 1, 3, 4)), "soon");
  assert.equal(firstGroup(risk(0, 0, 0, 0)), "none");
});

test("the frequency moves out of the title into its own column", () => {
  assert.deepEqual(splitTitle("Possible jamming at 99.66 MHz"), { name: "Possible jamming", frequency: "99.66 MHz" });
  assert.deepEqual(splitTitle("Possible drone links at 5.78 and 5.92 GHz"), {
    name: "Possible drone links",
    frequency: "5.78 and 5.92 GHz",
  });
  assert.deepEqual(splitTitle("Possible jamming across 2.4–2.48 GHz").frequency, "2.4–2.48 GHz");
  assert.deepEqual(splitTitle("Not on the site's list"), { name: "Not on the site's list", frequency: "" });
});

test("table lines: actions keep their card, the rest are named by kind, to log first", () => {
  const item = (id: string, kind: string) => ({ id, title: "Normal here", kind, frequency_hz: 98e6, range: null, line: "Fits." });
  const full = {
    ...risk(2, 0, 1, 1),
    rows: {
      urgent: [{ card_signal: "a", title: "Possible drone links at 5.78 and 5.92 GHz", signals: ["a", "b"], level: "urgent", line: "L" }],
      soon: [],
    },
    log_group: { count: 1, signals: [item("c", "Mystery signals")] },
    normal: { count: 1, kinds: [], signals: [item("d", "Radio stations")] },
  } as unknown as RiskSummary;
  const [action] = signalRows(full, "urgent", "en");
  assert.equal(action.count, 2);
  assert.equal(action.action?.card_signal, "a");
  assert.deepEqual(
    signalRows(full, "none", "en").map((row) => [row.name, row.frequency, row.level]),
    [["Mystery signals", "98 MHz", "log"], ["Radio stations", "98 MHz", "normal"]],
  );
});

test("the headline names what needs doing first", () => {
  assert.equal(headline(risk(3, 1, 0, 4), "en"), "3 signals need action now");
  assert.equal(headline(risk(0, 1, 2, 4), "en"), "Nothing urgent: 1 signal to check soon");
  assert.equal(headline(risk(0, 0, 0, 4), "en"), "Everything here looks normal");
  assert.equal(headline(risk(1, 0, 0, 0), "en", true), "Possible jamming");
});

test("log sentences translate their kinds and levels", () => {
  const most = { key: "log.most", vars: { kind: "Drones", k: 4, n: 17 }, signal: 8 };
  assert.equal(logText(most, "en"), "The largest group looks like Drones: 4 of 17 signals.");
  const cautious = { key: "log.cautious", vars: { freq: "3.1 GHz", level: "soon" }, signal: 14 };
  assert.equal(
    logText(cautious, "es"),
    "La revisión del sitio no pudo ubicar la señal en 3.1 GHz, así que Argus la marca como Revisa pronto por precaución.",
  );
  assert.ok(logText(most, "fr").includes("Drones"));
});

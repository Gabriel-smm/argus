// Run with `npm test` (Node's test runner through tsx). No browser or network needed.
import assert from "node:assert/strict";
import { test } from "node:test";

import { EMPTY_SAVED, filledFields, hostOf, parseSaved, previewText, telHref } from "./review";

test("telHref keeps the plus and the digits", () => {
  assert.equal(telHref("+1 703-313-5900"), "tel:+17033135900");
  assert.equal(telHref("+44 2392 222060"), "tel:+442392222060");
  assert.equal(telHref("(555) 010-0101"), "tel:5550100101");
});

test("telHref refuses text with no number", () => {
  assert.equal(telHref("not set up yet"), null);
  assert.equal(telHref("   "), null);
});

test("parseSaved reads a saved sign-in", () => {
  const saved = parseSaved(
    JSON.stringify({ active: "commercial_ship", fields: { commercial_ship: { region: "Baltic", flag: "USA" } } }),
  );
  assert.deepEqual(saved, { active: "commercial_ship", fields: { commercial_ship: { region: "Baltic", flag: "USA" } } });
});

test("parseSaved keeps the sign-up name, and nothing else it does not know", () => {
  assert.deepEqual(parseSaved(JSON.stringify({ active: "x", fields: {}, name: "Ana", password: "p" })), {
    active: "x",
    fields: {},
    name: "Ana",
  });
});

test("parseSaved treats anything unreadable as signed out", () => {
  assert.deepEqual(parseSaved(null), EMPTY_SAVED);
  assert.deepEqual(parseSaved("{not json"), EMPTY_SAVED);
  assert.deepEqual(parseSaved("[1, 2]"), { active: null, fields: {} });
  assert.deepEqual(parseSaved(JSON.stringify({ active: 3, fields: { a: { x: 1, y: "ok" }, b: "no" } })), {
    active: null,
    fields: { a: { y: "ok" } },
  });
});

test("filledFields drops blank answers", () => {
  assert.deepEqual(filledFields({ region: "Baltic", company_cso_phone: "  ", flag: "" }), { region: "Baltic" });
  assert.deepEqual(filledFields(undefined), {});
});

test("hostOf shows the site name, or the text when it is not a link", () => {
  assert.equal(hostOf("https://www.ukmto.org/reporting-formats/incident-report"), "www.ukmto.org");
  assert.equal(hostOf("ukmto dot org"), "ukmto dot org");
});

const t = (key: "setup.preview" | "setup.notSetUp", vars?: Record<string, string>) =>
  key === "setup.preview" ? `Your cards will call: ${vars?.contacts}` : "not set up yet";
const contact = (short: string, status: "ok" | "not_set_up" | "on_board") => ({ id: short, short, name: short, status });

test("previewText for a military survey, phones blank or set", () => {
  assert.equal(
    previewText([contact("Team leader", "not_set_up"), contact("S6", "not_set_up")], t),
    "Your cards will call: Team leader (not set up yet) → S6 (not set up yet)",
  );
  assert.equal(
    previewText([contact("Team leader", "ok"), contact("S6", "ok")], t),
    "Your cards will call: Team leader → S6",
  );
});

test("previewText for a ship: the officer of the watch needs no phone", () => {
  assert.equal(
    previewText([contact("Officer of the watch", "on_board"), contact("CSO", "not_set_up"), contact("UKMTO", "ok")], t),
    "Your cards will call: Officer of the watch → CSO (not set up yet) → UKMTO",
  );
});

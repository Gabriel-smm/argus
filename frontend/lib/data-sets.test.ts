// Run with `npm test` (Node's test runner through tsx). No browser or network needed.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

import { DATA_SETS } from "./view-url";

const page = readFileSync(new URL("../components/data-page.tsx", import.meta.url), "utf8");

test("the dropdown offers the three sets, each with its own view", () => {
  assert.deepEqual([...DATA_SETS], ["current", "w5", "added"]);
  assert.match(page, /set === "current" && <BackendView \/>/);
  assert.match(page, /set === "w5" && <BackendViewW5 \/>/);
  assert.match(page, /set === "added" && <AddedDataView \/>/);
  // The earlier model reads its own files from the service.
  assert.match(readFileSync(new URL("../components/backend-view-w5.tsx", import.meta.url), "utf8"), /model-health\?set=w5/);
});

test("Air View stays at the top for every set, under the dropdown", () => {
  const picker = page.indexOf('t("data.setLabel")');
  const air = page.indexOf("<AirView report={report} />");
  const sets = page.indexOf('set === "current" &&');
  assert.ok(picker > 0 && picker < air && air < sets);
});

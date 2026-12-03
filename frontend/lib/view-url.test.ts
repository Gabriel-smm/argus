// Run with `npm test` (Node's test runner through tsx). No browser or network needed.
import assert from "node:assert/strict";
import { test } from "node:test";

import { DATA_SETS, dataSetFromSearch, searchForDataSet, searchForView, viewFromSearch, VIEWS, wantsFresh } from "./view-url";

test("each URL opens its page; anything else is the Overview", () => {
  assert.equal(viewFromSearch(""), "overview");
  assert.equal(viewFromSearch("?view=rf"), "rf");
  assert.equal(viewFromSearch("?view=data"), "data");
  assert.equal(viewFromSearch("?view=direction"), "direction");
  assert.equal(viewFromSearch("?view=elsewhere"), "overview");
});

test("the URL for a page keeps other parameters and drops fresh", () => {
  assert.equal(searchForView("overview", "?view=rf"), "");
  assert.equal(searchForView("data", ""), "?view=data");
  assert.equal(searchForView("rf", "?fresh=1&lang=es"), "?lang=es&view=rf");
  assert.equal(searchForView("direction", "?view=rf"), "?view=direction");
});

test("the direction simulation sits between RF expert and Reliability and data", () => {
  assert.deepEqual([...VIEWS], ["overview", "rf", "direction", "data"]);
});

test("fresh=1 asks for a clean start", () => {
  assert.equal(wantsFresh("?fresh=1"), true);
  assert.equal(wantsFresh("?fresh=0"), false);
  assert.equal(wantsFresh(""), false);
});

test("Reliability and data remembers its set in the URL (&set=)", () => {
  assert.deepEqual([...DATA_SETS], ["current", "w5", "added"]);
  assert.equal(dataSetFromSearch("?view=data&set=w5"), "w5");
  assert.equal(dataSetFromSearch("?view=data&set=added"), "added");
  assert.equal(dataSetFromSearch("?view=data"), "current");
  assert.equal(dataSetFromSearch("?view=data&set=nonsense"), "current");
  assert.equal(searchForDataSet("w5", "?view=data"), "?view=data&set=w5");
  assert.equal(searchForDataSet("added", "?view=data&set=w5"), "?view=data&set=added");
  assert.equal(searchForDataSet("current", "?view=data&set=w5"), "?view=data");
  // Leaving the page drops the set; coming back to it keeps whatever is there.
  assert.equal(searchForView("overview", "?view=data&set=w5"), "");
  assert.equal(searchForView("rf", "?view=data&set=w5&lang=es"), "?view=rf&lang=es");
  assert.equal(searchForView("data", "?set=w5"), "?set=w5&view=data");
});

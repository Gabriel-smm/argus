// Run with `npm test` (Node's test runner through tsx). No browser or network needed.
import assert from "node:assert/strict";
import { test } from "node:test";

import { searchForView, viewFromSearch, wantsFresh } from "./view-url";

test("each URL opens its page; anything else is the Overview", () => {
  assert.equal(viewFromSearch(""), "overview");
  assert.equal(viewFromSearch("?view=rf"), "rf");
  assert.equal(viewFromSearch("?view=data"), "data");
  assert.equal(viewFromSearch("?view=elsewhere"), "overview");
});

test("the URL for a page keeps other parameters and drops fresh", () => {
  assert.equal(searchForView("overview", "?view=rf"), "");
  assert.equal(searchForView("data", ""), "?view=data");
  assert.equal(searchForView("rf", "?fresh=1&lang=es"), "?lang=es&view=rf");
});

test("fresh=1 asks for a clean start", () => {
  assert.equal(wantsFresh("?fresh=1"), true);
  assert.equal(wantsFresh("?fresh=0"), false);
  assert.equal(wantsFresh(""), false);
});

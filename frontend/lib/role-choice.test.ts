// Run with `npm test` (Node's test runner through tsx). No browser or network needed.
import assert from "node:assert/strict";
import { test } from "node:test";

import { roleChoices, startingAnswers, type Profile } from "./review";

const PROFILES = [{ id: "commercial_ship" }, { id: "military_site_survey" }, { id: "rf_expert" }];

test("the logo opens role selection with every answer kept", async () => {
  const { useProfile } = await import("../hooks/use-profile");
  const store = useProfile.getState();
  store.choose("commercial_ship", { ship_name: "Ever Given", antenna: "4-antenna array" });
  useProfile.getState().chooseRole(); // what the ARGUS logo (and Switch role) does
  const state = useProfile.getState();
  assert.equal(state.choosing, true);
  assert.equal(state.active, "commercial_ship"); // still signed in: a refresh goes back to the app
  assert.deepEqual(state.fields.commercial_ship, { ship_name: "Ever Given", antenna: "4-antenna array" });

  // The last role is highlighted; roles with saved answers go straight in.
  assert.deepEqual(roleChoices(PROFILES, state), [
    { id: "commercial_ship", lastUsed: true, hasSaved: true },
    { id: "military_site_survey", lastUsed: false, hasSaved: false },
    { id: "rf_expert", lastUsed: false, hasSaved: false },
  ]);

  // Choosing the saved role again keeps its answers and closes role selection.
  useProfile.getState().choose("commercial_ship", state.fields.commercial_ship);
  assert.equal(useProfile.getState().choosing, false);
  assert.equal(useProfile.getState().fields.commercial_ship.ship_name, "Ever Given");

  // Only Sign out forgets.
  useProfile.getState().signOut();
  assert.equal(useProfile.getState().active, null);
  assert.deepEqual(useProfile.getState().fields, {});
});

test("the nav bar's logo calls role selection, not the Overview", async () => {
  const { readFileSync } = await import("node:fs");
  const nav = readFileSync(new URL("../components/nav-bar.tsx", import.meta.url), "utf8");
  assert.match(nav, /<Logo\s+onClick=\{\(\) => \{\s+setMenu\(false\);\s+chooseRole\(\);/);
  const shell = readFileSync(new URL("../components/app-shell.tsx", import.meta.url), "utf8");
  assert.match(shell, /!signedIn \|\| editing \|\| choosing/);
});

test("the setup form starts from saved answers over each field's default", () => {
  const profile = {
    setup_fields: [
      { id: "antenna", label: "Antenna", options: ["Omnidirectional", "4-antenna array"], default: "Omnidirectional" },
      { id: "region", label: "Region", options: ["Europe"] },
    ],
  } as Pick<Profile, "setup_fields">;
  assert.deepEqual(startingAnswers(profile, undefined), { antenna: "Omnidirectional" });
  assert.deepEqual(startingAnswers(profile, { antenna: "4-antenna array", region: "Europe" }), {
    antenna: "4-antenna array",
    region: "Europe",
  });
});

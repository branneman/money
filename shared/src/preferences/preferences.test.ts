import assert from "node:assert/strict";
import { test } from "node:test";

import { defaultAccountOf, parsePreferences, preferencesChangeProblems } from "./preferences.ts";

const mine = { key: "ana", members: ["ana"], accounts: ["bnka-solo", "bnka-solo-savings"] };
const ours = { key: "ana+ben", members: ["ana", "ben"], accounts: ["bnka-shared"] };

test("a document of a version and defaults by lens is read as it is", () => {
  const value = { version: 2, defaultAccounts: { ana: "bnka-solo", "ana+ben": "bnka-shared" } };
  assert.deepEqual(parsePreferences(value), { ok: true, value });
});

test("a document of the wrong shape is refused, with what is wrong", () => {
  assert.equal(parsePreferences([]).ok, false);
  assert.equal(parsePreferences({ version: -1, defaultAccounts: {} }).ok, false);
  assert.equal(parsePreferences({ version: 0, defaultAccounts: [] }).ok, false);
  assert.equal(parsePreferences({ version: 0, defaultAccounts: {}, theme: "dark" }).ok, false);
  assert.equal(parsePreferences({ version: 0, defaultAccounts: { ANA: "bnka-solo" } }).ok, false);
  assert.equal(parsePreferences({ version: 0, defaultAccounts: { ana: 3 } }).ok, false);
  assert.equal(parsePreferences({ version: 0, defaultAccounts: { ana: "Bnka Solo" } }).ok, false);
});

test("a change may name only the person's lenses, each with one of its own accounts", () => {
  const doc = (defaultAccounts: Record<string, string>) => ({ version: 1, defaultAccounts });
  assert.deepEqual(preferencesChangeProblems(doc({ ana: "bnka-solo" }), [mine, ours]), []);
  assert.equal(preferencesChangeProblems(doc({ ben: "bnka-solo" }), [mine, ours]).length, 1);
  assert.equal(preferencesChangeProblems(doc({ ana: "bnka-shared" }), [mine, ours]).length, 1);
});

test("a lens opens on its default, or on every account when there is none or it has gone", () => {
  const preferences = { version: 1, defaultAccounts: { ana: "bnka-solo", "ana+ben": "bnka-gone" } };
  assert.equal(defaultAccountOf(preferences, mine), "bnka-solo");
  assert.equal(defaultAccountOf(preferences, ours), null);
  assert.equal(defaultAccountOf({ version: 0, defaultAccounts: {} }, mine), null);
});

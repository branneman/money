import assert from "node:assert/strict";
import { test } from "node:test";

import { withDefaultAccount } from "./preferences.ts";

const mine = { key: "ana", members: ["ana"], accounts: ["bnka-solo", "bnka-solo-savings"] };
const ours = { key: "ana+ben", members: ["ana", "ben"], accounts: ["bnka-shared"] };

test("one lens's default changes, and the others stay", () => {
  const before = { version: 4, defaultAccounts: { "ana+ben": "bnka-shared" } };
  assert.deepEqual(withDefaultAccount(before, [mine, ours], "ana", "bnka-solo"), {
    version: 4,
    defaultAccounts: { ana: "bnka-solo", "ana+ben": "bnka-shared" },
  });
});

test("choosing every account takes the lens's default away", () => {
  const before = { version: 1, defaultAccounts: { ana: "bnka-solo" } };
  assert.deepEqual(withDefaultAccount(before, [mine, ours], "ana", null), {
    version: 1,
    defaultAccounts: {},
  });
});

test("a default whose account or lens has gone is left out", () => {
  const before = {
    version: 2,
    defaultAccounts: { "ana+ben": "bnka-gone", ana: "bnka-solo", old: "x" },
  };
  assert.deepEqual(withDefaultAccount(before, [mine, ours], "ana", "bnka-solo-savings"), {
    version: 2,
    defaultAccounts: { ana: "bnka-solo-savings" },
  });
});

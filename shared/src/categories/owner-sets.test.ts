import assert from "node:assert/strict";
import { test } from "node:test";

import type { Config } from "../config/config.ts";
import { OWNER_SET_KEY, ownerSetKey, ownerSetsOf, setsOfPerson } from "./owner-sets.ts";

const config: Config = {
  banks: {},
  imports: {},
  accounts: {
    a: { bank: "bnka", owners: ["mila"] },
    b: { bank: "bnka", owners: ["tom", "mila"] },
    c: { bank: "bnka", owners: ["tom", "mila"] },
    d: { bank: "bnka" },
  },
};

test("a key is the sorted owners joined with a plus", () => {
  assert.equal(ownerSetKey(["tom", "mila"]), "mila+tom");
  assert.equal(ownerSetKey(["mila"]), "mila");
});

test("owner sets group accounts by their owners, sorted", () => {
  assert.deepEqual(ownerSetsOf(config), [
    { key: "mila", members: ["mila"], accounts: ["a"] },
    { key: "mila+tom", members: ["mila", "tom"], accounts: ["b", "c"] },
  ]);
});

test("an account with no owners belongs to no set", () => {
  assert.ok(ownerSetsOf(config).every((set) => !set.accounts.includes("d")));
});

test("a person's sets are those they are a member of", () => {
  assert.deepEqual(
    setsOfPerson(config, "tom").map((set) => set.key),
    ["mila+tom"],
  );
});

test("every key made matches the key pattern", () => {
  for (const set of ownerSetsOf(config)) assert.match(set.key, OWNER_SET_KEY);
});

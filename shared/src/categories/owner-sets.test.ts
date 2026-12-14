import assert from "node:assert/strict";
import { test } from "node:test";

import type { Config } from "../config/config.ts";
import {
  OWNER_SET_KEY,
  otherAccountsOf,
  ownerSetKey,
  ownerSetsOf,
  setsOfPerson,
} from "./owner-sets.ts";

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

const crossConfig: Config = {
  banks: {},
  imports: {},
  accounts: {
    "ana-solo": { bank: "bnka", owners: ["ana"], iban: "NL00 BNKA 0000 0000 01" },
    shared: { bank: "bnka", owners: ["ana", "ben"], iban: "NL00BNKA0000000002" },
    "ben-solo": { bank: "bnka", owners: ["ben"], iban: "NL00BNKA0000000003" },
    "ben-card": { bank: "bnka", owners: ["ben"] },
    "cara-solo": { bank: "bnka", owners: ["cara"], iban: "NL00BNKA0000000004" },
    "ben-cara": { bank: "bnka", owners: ["ben", "cara"], iban: "NL00BNKA0000000005" },
  },
};

test("another person's account reaches only someone who shares a set with every owner", () => {
  assert.deepEqual(otherAccountsOf(crossConfig, "ana"), {
    "ben-solo": { owners: ["ben"], number: "NL00BNKA0000000003" },
  });
  assert.deepEqual(otherAccountsOf(crossConfig, "ben"), {
    "ana-solo": { owners: ["ana"], number: "NL00BNKA0000000001" },
    "cara-solo": { owners: ["cara"], number: "NL00BNKA0000000004" },
  });
  assert.deepEqual(otherAccountsOf(crossConfig, "cara"), {
    "ben-solo": { owners: ["ben"], number: "NL00BNKA0000000003" },
  });
});

test("a person who shares no set receives no other account", () => {
  assert.deepEqual(otherAccountsOf(crossConfig, "dan"), {});
});

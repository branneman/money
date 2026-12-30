import assert from "node:assert/strict";
import { test } from "node:test";

import { householdAccountByKey, householdAccountOf, householdOf } from "./household.ts";

const data = {
  lenses: [
    { key: "mila", members: ["mila"], accounts: ["bnka-personal"] },
    { key: "mila+tom", members: ["mila", "tom"], accounts: ["bnka-joint"] },
  ],
  accountNumbers: {
    "bnka-personal": "NL00BNKA0000000001",
    "bnka-joint": "NL00BNKA0000000002",
  },
  savingsAccounts: [],
  closedAccounts: [],
  otherAccounts: { "bnka-tom": { owners: ["tom"], number: "NL00BNKA0000000003" } },
};

test("own accounts are owned by their lens's members, other accounts by theirs", () => {
  const h = householdOf(data);
  assert.deepEqual(householdAccountOf("NL00BNKA0000000002", h), {
    key: "bnka-joint",
    owners: ["mila", "tom"],
    number: "NL00BNKA0000000002",
  });
  assert.deepEqual(householdAccountOf("NL00BNKA0000000003", h)?.owners, ["tom"]);
});

test("a number is found however it is written", () => {
  const h = householdOf(data);
  assert.equal(householdAccountOf("nl00 bnka 0000 0000 03", h)?.key, "bnka-tom");
  assert.equal(householdAccountOf("NL00BNKB0000000099", h), null);
});

test("a key is found in any case", () => {
  const h = householdOf(data);
  assert.equal(householdAccountByKey("BNKA-Tom", h)?.number, "NL00BNKA0000000003");
  assert.equal(householdAccountByKey("bnka-nobody", h), null);
});

test("an own account in no lens is an error", () => {
  const lost = { ...data.accountNumbers, "bnka-lost": "NL00BNKA0000000009" };
  assert.throws(() => householdOf({ ...data, accountNumbers: lost }), /no lens/);
});

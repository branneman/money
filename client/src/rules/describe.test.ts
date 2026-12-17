import assert from "node:assert/strict";
import { test } from "node:test";
import { copy } from "../copy.ts";
import { householdOf } from "../household.ts";
import { describeMatch } from "./describe.ts";

const names = new Map([
  ["c-1", "Groceries"],
  ["uncategorised", "Uncategorised"],
  ["joint", "Joint account"],
]);
// Mila's own accounts, the joint one, and Tom's, which Mila does not own.
const HOUSEHOLD = householdOf({
  lenses: [
    { key: "mila", members: ["mila"], accounts: ["bnka-mila", "bnkb-mila"] },
    { key: "mila+tom", members: ["mila", "tom"], accounts: ["bnka-joint-savings"] },
  ],
  accountNumbers: {
    "bnka-mila": "NL00BNKA0000000011",
    "bnkb-mila": "NL00BNKB0000000011",
    "bnka-joint-savings": "NL00BNKA0000000019",
  },
  savingsAccounts: [],
  otherAccounts: { "bnka-tom": { owners: ["tom"], number: "NL00BNKA0000000013" } },
});

test("describes each condition in words", () => {
  assert.equal(
    describeMatch({ counterparty_contains: ["shop", "lidl"] }, names, HOUSEHOLD),
    'counterparty contains "shop" or "lidl"',
  );
  assert.equal(describeMatch({ direction: "out" }, names, HOUSEHOLD), "money out");
  assert.equal(describeMatch({ direction: "in" }, names, HOUSEHOLD), "money in");
  assert.equal(
    describeMatch({ date_from: "2025-07-12", date_to: "2025-07-20" }, names, HOUSEHOLD),
    "from 12 Jul 2025 to 20 Jul 2025",
  );
  assert.equal(describeMatch({ date_to: "2025-09-01" }, names, HOUSEHOLD), "up to 1 Sep 2025");
  assert.equal(
    describeMatch({ takes_from: ["c-1", "uncategorised"] }, names, HOUSEHOLD),
    "takes over Groceries, Uncategorised",
  );
  assert.equal(
    describeMatch({ accounts: ["joint", "zzz"] }, names, HOUSEHOLD),
    "account Joint account or zzz",
  );
});

test("conditions are joined with semicolons, and an empty match is everything", () => {
  assert.equal(
    describeMatch({ direction: "out", description_contains: ["rent"] }, names, HOUSEHOLD),
    'money out; description contains "rent"',
  );
  assert.equal(describeMatch({}, names, HOUSEHOLD), copy.matchesEverything);
});

test("amounts are shown as money", () => {
  const text = describeMatch({ amount_min: 100, amount_max: 250000 }, names, HOUSEHOLD);
  assert.ok(text.includes("1.00"), text);
  assert.ok(text.includes("2,500.00"), text);
  assert.ok(!text.includes("100;") && !text.includes("at least 100"), text);
});

test("household accounts are named by key under their owners, anyone else's as stored", () => {
  assert.equal(
    describeMatch(
      { counterparty_accounts: ["NL00 BNKA 0000 0000 19", "NL00BNKB0000000002"] },
      names,
      HOUSEHOLD,
    ),
    "counterparty account our bnka-joint-savings or NL00BNKB0000000002",
  );
  assert.equal(
    describeMatch(
      {
        counterparty_accounts: ["NL00BNKA0000000011", "NL00BNKA0000000013", "NL00BNKB0000000011"],
      },
      names,
      HOUSEHOLD,
    ),
    "counterparty account Mila's bnka-mila or bnkb-mila or Tom's bnka-tom",
  );
});

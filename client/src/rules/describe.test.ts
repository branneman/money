import assert from "node:assert/strict";
import { test } from "node:test";
import { copy } from "../copy.ts";
import { describeMatch } from "./describe.ts";

const names = new Map([
  ["c-1", "Groceries"],
  ["uncategorised", "Uncategorised"],
  ["joint", "Joint account"],
]);
// The account numbers of the person's own accounts, by key.
const NUMBERS = { "bnka-joint-savings": "NL00BNKA0000000019" };

test("describes each condition in words", () => {
  assert.equal(
    describeMatch({ counterparty_contains: ["shop", "lidl"] }, names, NUMBERS),
    'counterparty contains "shop" or "lidl"',
  );
  assert.equal(describeMatch({ direction: "out" }, names, NUMBERS), "money out");
  assert.equal(describeMatch({ direction: "in" }, names, NUMBERS), "money in");
  assert.equal(
    describeMatch({ date_from: "2025-07-12", date_to: "2025-07-20" }, names, NUMBERS),
    "from 12 Jul 2025 to 20 Jul 2025",
  );
  assert.equal(describeMatch({ date_to: "2025-09-01" }, names, NUMBERS), "up to 1 Sep 2025");
  assert.equal(
    describeMatch({ takes_from: ["c-1", "uncategorised"] }, names, NUMBERS),
    "takes over Groceries, Uncategorised",
  );
  assert.equal(
    describeMatch({ accounts: ["joint", "zzz"] }, names, NUMBERS),
    "account Joint account or zzz",
  );
});

test("conditions are joined with semicolons, and an empty match is everything", () => {
  assert.equal(
    describeMatch({ direction: "out", description_contains: ["rent"] }, names, NUMBERS),
    'money out; description contains "rent"',
  );
  assert.equal(describeMatch({}, names, NUMBERS), copy.matchesEverything);
});

test("amounts are shown as money", () => {
  const text = describeMatch({ amount_min: 100, amount_max: 250000 }, names, NUMBERS);
  assert.ok(text.includes("1.00"), text);
  assert.ok(text.includes("2,500.00"), text);
  assert.ok(!text.includes("100;") && !text.includes("at least 100"), text);
});

test("a counterparty account that is one of the person's own is named by its key", () => {
  assert.equal(
    describeMatch(
      { counterparty_accounts: ["NL00 BNKA 0000 0000 19", "NL00BNKB0000000002"] },
      names,
      NUMBERS,
    ),
    "counterparty account bnka-joint-savings or NL00BNKB0000000002",
  );
});

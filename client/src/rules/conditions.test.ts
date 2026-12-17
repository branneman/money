import assert from "node:assert/strict";
import { test } from "node:test";

import { householdOf } from "../household.ts";
import { CONDITION_ORDER, conditionsOf } from "./conditions.ts";

const names = new Map([
  ["c-1", "Groceries"],
  ["uncategorised", "Uncategorised"],
]);
// Mila's own account, and the joint one she shares with Tom.
const HOUSEHOLD = householdOf({
  lenses: [
    { key: "mila", members: ["mila"], accounts: ["bnka-mila"] },
    { key: "mila+tom", members: ["mila", "tom"], accounts: ["bnka-joint"] },
  ],
  accountNumbers: {
    "bnka-mila": "NL00BNKA0000000011",
    "bnka-joint": "NL00BNKA0000000019",
  },
  savingsAccounts: [],
  otherAccounts: {},
});

test("the conditions are in the editor's order", () => {
  assert.deepEqual(CONDITION_ORDER, [
    "counterparty",
    "description",
    "direction",
    "counterpartyAccounts",
    "accounts",
    "amount",
    "dates",
    "takesFrom",
  ]);
});

test("a rule with phrases, a household account and an amount reads as rows in that order", () => {
  const rows = conditionsOf(
    {
      amount_min: 1000,
      counterparty_accounts: ["NL00BNKA0000000011", "NL00 BNKA 0000 0000 19"],
      description_contains: ["rent", "huur"],
      counterparty_contains: ["landlord"],
    },
    names,
    HOUSEHOLD,
  );
  assert.deepEqual(rows, [
    { condition: "counterparty", label: "Counterparty contains", value: '"landlord"' },
    { condition: "description", label: "Description contains", value: '"rent" or "huur"' },
    {
      condition: "counterpartyAccounts",
      label: "Counterparty account",
      value: "Mila's bnka-mila or our bnka-joint",
    },
    { condition: "amount", label: "Amount", value: "At least €10.00" },
  ]);
});

test("each other condition reads as a label and a value", () => {
  assert.deepEqual(
    conditionsOf(
      {
        counterparty_name: "^shop",
        description: "rent \\d+",
        direction: "in",
        accounts: ["bnka-mila"],
        amount_min: 100,
        amount_max: 250000,
        date_from: "2025-07-12",
        date_to: "2025-07-20",
        takes_from: ["c-1", "uncategorised"],
      },
      names,
      HOUSEHOLD,
    ),
    [
      { condition: "counterparty", label: "Counterparty matches", value: '"^shop"' },
      { condition: "description", label: "Description matches", value: '"rent \\d+"' },
      { condition: "direction", label: "Money in or out", value: "Money in" },
      { condition: "accounts", label: "Accounts", value: "bnka-mila" },
      { condition: "amount", label: "Amount", value: "€1.00 to €2,500.00" },
      { condition: "dates", label: "Dates", value: "12 Jul 2025 to 20 Jul 2025" },
      { condition: "takesFrom", label: "Takes over", value: "Groceries, Uncategorised" },
    ],
  );
});

test("one end of an amount or of the dates reads as that end", () => {
  const value = (match: Parameters<typeof conditionsOf>[0]) =>
    conditionsOf(match, names, HOUSEHOLD).map((row) => row.value);
  assert.deepEqual(value({ amount_max: 5000, direction: "out" }), ["Money out", "At most €50.00"]);
  assert.deepEqual(value({ date_from: "2025-07-12" }), ["From 12 Jul 2025"]);
  assert.deepEqual(value({ date_to: "2025-09-01" }), ["Up to 1 Sep 2025"]);
});

test("phrases and a pattern on the same text are both read", () => {
  assert.deepEqual(
    conditionsOf({ counterparty_contains: ["shop"], counterparty_name: "^shop" }, names, HOUSEHOLD),
    [
      { condition: "counterparty", label: "Counterparty contains", value: '"shop"' },
      { condition: "counterparty", label: "Counterparty matches", value: '"^shop"' },
    ],
  );
});

test("a rule that matches everything has no conditions to read", () => {
  assert.deepEqual(conditionsOf({}, names, HOUSEHOLD), []);
});

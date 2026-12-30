import assert from "node:assert/strict";
import { test } from "node:test";
import type { Rule, Transaction } from "@money/shared";

import type { Data } from "../api.ts";
import { ownNumbersOf, storeOf } from "../data/store.ts";
import { rowsOf } from "../data/rows.ts";
import { householdOf } from "../household.ts";
import { builtInReadingOf, builtInTitleOf, isBuiltIn, OWN_RULE_ID } from "./built-in.ts";

test("the built-in rule has an id, and a stored rule's id is not built in", () => {
  assert.equal(OWN_RULE_ID, "own-accounts");
  assert.equal(isBuiltIn(OWN_RULE_ID), true);
  assert.equal(isBuiltIn("r-1"), false);
});

test("the rule chip names the built-in rule by its title", () => {
  assert.equal(builtInTitleOf(OWN_RULE_ID), "Between own accounts");
  assert.equal(builtInTitleOf("r-1"), null);
});

const PERSONAL = "NL00BNKA0000000001";
const SAVINGS = "NL00BNKA0000000002";
const lens = { key: "mila", members: ["mila"], accounts: ["bnka-personal", "bnka-savings"] };

const tx = (id: string, date: string, counterparty: string | null): Transaction => ({
  account: "bnka-personal",
  source: "api",
  id,
  date,
  value_date: null,
  amount: -1000,
  currency: "EUR",
  counterparty_name: "Someone",
  counterparty_account: counterparty,
  description: "",
  code: null,
  original_amount: null,
  original_currency: null,
  first_seen: date,
  revised: false,
});

const shop: Rule = { id: "r-shop", category: "c-aaaaaaaa", match: {} };

const dataWith = (transactions: Transaction[], accounts: Record<string, string>): Data => ({
  person: "mila",
  lenses: [lens],
  transactions,
  categories: {
    version: 1,
    categories: [{ id: "c-aaaaaaaa", name: "Groceries", description: "", group: "day-to-day" }],
  },
  rules: { mila: { version: 1, rules: [shop] } },
  overrides: {},
  oneOffs: {},
  trips: {},
  recurring: {},
  pots: {},
  savingsMovements: {},
  accountNumbers: accounts,
  savingsAccounts: [],
  closedAccounts: [],
  otherAccounts: {},
  preferences: { version: 0, defaultAccounts: {} },
});

const readingOver = (data: Data) => {
  const store = storeOf(data);
  const names = new Map([["c-aaaaaaaa", "Groceries"]]);
  return builtInReadingOf(rowsOf(store, lens), ownNumbersOf(data, lens), names, householdOf(data));
};

test("the built-in rule takes the lens's transfers between own accounts, and only those", () => {
  const data = dataWith(
    [
      tx("1", "2026-01-01", SAVINGS),
      tx("2", "2026-01-03", SAVINGS),
      tx("3", "2026-01-02", null),
      tx("4", "2026-01-05", SAVINGS),
      tx("5", "2026-01-04", "NL00BNKA0000000099"),
      tx("6", "2026-01-07", SAVINGS),
      tx("7", "2026-01-06", SAVINGS),
    ],
    { "bnka-personal": PERSONAL, "bnka-savings": SAVINGS },
  );
  const reading = readingOver(data);
  assert.equal(reading.takes, 5);
  // The four newest of them, newest first.
  assert.deepEqual(
    reading.latest.map((t) => t.id),
    ["6", "7", "4", "2"],
  );
  assert.equal(reading.place, "Between us · built in, checked before every rule");
  assert.equal(reading.title, "Between own accounts");
  assert.equal(
    reading.line,
    "Built in. It follows the accounts and their owners in the configuration, so it has no Edit and cannot be deleted.",
  );
  assert.equal(reading.category, "None: neither spending nor income");
  assert.deepEqual(reading.conditions, [
    {
      condition: "counterpartyAccounts",
      label: "Counterparty account",
      value: "Another account with the same owners",
    },
    {
      condition: "accounts",
      label: "These accounts",
      value: "Mila's bnka-personal or bnka-savings",
    },
  ]);
});

test("a lens with no transfers between its own accounts: the built-in rule takes none", () => {
  const data = dataWith([tx("1", "2026-01-01", null)], { "bnka-personal": PERSONAL });
  const reading = readingOver(data);
  assert.equal(reading.takes, 0);
  assert.deepEqual(reading.latest, []);
  assert.deepEqual(reading.conditions[1], {
    condition: "accounts",
    label: "These accounts",
    value: "Mila's bnka-personal",
  });
});

test("a lens whose accounts have no numbers: the built-in rule names no accounts", () => {
  const data = dataWith([tx("1", "2026-01-01", null)], {});
  const reading = readingOver(data);
  assert.equal(reading.takes, 0);
  assert.deepEqual(reading.conditions, [
    {
      condition: "counterpartyAccounts",
      label: "Counterparty account",
      value: "Another account with the same owners",
    },
  ]);
});

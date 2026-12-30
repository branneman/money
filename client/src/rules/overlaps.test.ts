import assert from "node:assert/strict";
import { test } from "node:test";
import { identityOf } from "@money/shared";
import type { Categorised, Rule, Transaction } from "@money/shared";

import type { Data } from "../api.ts";
import { storeOf, withOverrides } from "../data/store.ts";
import { householdOf } from "../household.ts";
import type { Row } from "../transactions/query.ts";
import { commonOverlaps, overlapsAfter, overlapsOfRule } from "./overlaps.ts";

const lens = { key: "mila", members: ["mila"], accounts: ["bnka-personal", "bnka-savings"] };
const SAVINGS = "NL00BNKA0000000002";

const tx = (id: string): Transaction => ({
  account: "bnka-personal",
  source: "api",
  id,
  date: "2026-01-05",
  value_date: null,
  amount: -1000,
  currency: "EUR",
  counterparty_name: "Shop",
  counterparty_account: null,
  description: "",
  code: null,
  original_amount: null,
  original_currency: null,
  first_seen: "2026-01-05",
  revised: false,
});

const rule = (id: string, match: Rule["match"]): Rule => ({ id, category: "c-aaaaaaaa", match });
const shop = { counterparty_contains: ["shop"] };

// To the set's own savings account, under a name the Common rules match by text.
const toSavings = (id: string): Transaction => ({ ...tx(id), counterparty_account: SAVINGS });
const none: Categorised = { own: false, category: null, why: { kind: "none" } };
const rowOf = (transaction: Transaction, categorised: Categorised = none): Row => ({
  oneOff: null,
  transaction,
  categorised,
});

const storeWith = (rules: Rule[], transactions: Transaction[] = [tx("1")]) => {
  const data: Data = {
    person: "mila",
    lenses: [lens],
    transactions,
    categories: { version: 0, categories: [] },
    rules: { mila: { version: 1, rules } },
    overrides: {},
    oneOffs: {},
    trips: {},
    recurring: {},
    pots: {},
    savingsMovements: {},
    accountNumbers: { "bnka-personal": "NL00BNKA0000000001", "bnka-savings": SAVINGS },
    savingsAccounts: [],
    closedAccounts: [],
    otherAccounts: {},
    preferences: { version: 0, defaultAccounts: {} },
  };
  return storeOf(data);
};

test("only Common rules are compared", () => {
  const own = { counterparty_accounts: ["NL00BNKA0000000001"], ...shop };
  const betweenUs = storeWith([rule("r-1", own), rule("r-2", shop)]);
  assert.deepEqual(commonOverlaps(betweenUs, lens), []);
  const dated = storeWith([
    rule("r-1", { ...shop, date_from: "2026-01-01" }),
    rule("r-2", { ...shop, date_from: "2026-01-01" }),
  ]);
  assert.deepEqual(commonOverlaps(dated, lens), []);
});

test("a transaction set by hand still counts", () => {
  const store = withOverrides(storeWith([rule("r-1", shop), rule("r-2", shop)]), lens, {
    version: 1,
    overrides: [
      {
        transaction: { account: "bnka-personal", source: "api", id: "1" },
        category: "c-aaaaaaaa",
        by: "mila",
        at: "2026-01-06T10:00:00Z",
      },
    ],
  });
  const overlaps = commonOverlaps(store, lens);
  assert.equal(overlaps.length, 1);
  assert.deepEqual(
    overlaps[0].transactions.map((t) => t.id),
    ["1"],
  );
});

test("the same store and lens give the same answer", () => {
  const store = storeWith([rule("r-1", shop), rule("r-2", shop)]);
  assert.equal(commonOverlaps(store, lens), commonOverlaps(store, lens));
});

test("a rule's overlaps say which keeps them", () => {
  const overlaps = commonOverlaps(storeWith([rule("r-1", shop), rule("r-2", shop)]), lens);
  assert.deepEqual(
    overlapsOfRule(overlaps, "r-1").map(({ other, keeps }) => ({ other, keeps })),
    [{ other: "r-2", keeps: true }],
  );
  assert.deepEqual(
    overlapsOfRule(overlaps, "r-2").map(({ other, keeps }) => ({ other, keeps })),
    [{ other: "r-1", keeps: false }],
  );
  assert.deepEqual(overlapsOfRule(overlaps, "r-9"), []);
});

test("a rule that would match what another Common rule takes is warned of, with the one that keeps them", () => {
  const household = householdOf({
    lenses: [lens],
    accountNumbers: { "bnka-personal": "NL00BNKA0000000001", "bnka-savings": SAVINGS },
    savingsAccounts: [],
    otherAccounts: {},
  });
  const groceries = rule("r-1", shop);
  const lunch = rule("r-2", { counterparty_contains: ["shop"], direction: "out" });
  const apart = rule("r-3", { counterparty_contains: ["bakery"] });
  const after = [groceries, lunch, apart];
  const said = (ruleId: string) =>
    overlapsAfter(after, [rowOf(tx("1"))], household, ruleId).map(
      ({ other, keeps, transactions }) => ({
        other,
        keeps,
        transactions: transactions.map((t) => t.id),
      }),
    );
  assert.deepEqual(said("r-2"), [{ other: "r-1", keeps: false, transactions: ["1"] }]);
  assert.deepEqual(said("r-1"), [{ other: "r-2", keeps: true, transactions: ["1"] }]);
  assert.deepEqual(said("r-3"), []);
  // Only Common rules are warned of: a rule about one of the household's accounts, or with
  // dates, shares with none.
  const ours = rule("r-4", { ...shop, counterparty_accounts: ["NL00BNKA0000000001"] });
  const trip = rule("r-5", { ...shop, date_from: "2026-01-01" });
  const mixed = [groceries, ours, trip];
  assert.deepEqual(overlapsAfter(mixed, [rowOf(tx("1"))], household, "r-4"), []);
  assert.deepEqual(overlapsAfter(mixed, [rowOf(tx("1"))], household, "r-5"), []);
  assert.deepEqual(overlapsAfter(mixed, [rowOf(tx("1"))], household, "r-1"), []);
  // A rule the edit took away shares with none.
  assert.deepEqual(overlapsAfter([groceries], [rowOf(tx("1"))], household, "r-2"), []);
});

test("two Common rules that share only a transfer between own accounts do not overlap", () => {
  const store = storeWith([rule("r-1", shop), rule("r-2", shop)], [toSavings("2")]);
  assert.equal(store.categorised.get(identityOf(toSavings("2")))?.own, true);
  assert.deepEqual(commonOverlaps(store, lens), []);
});

test("an overlap leaves out a transfer between own accounts that both rules match", () => {
  const store = storeWith([rule("r-1", shop), rule("r-2", shop)], [tx("1"), toSavings("2")]);
  const overlaps = commonOverlaps(store, lens);
  assert.equal(overlaps.length, 1);
  assert.deepEqual(
    overlaps[0].transactions.map((t) => t.id),
    ["1"],
  );
});

test("a rule an edit would make shares no transfer between own accounts", () => {
  const household = householdOf({
    lenses: [lens],
    accountNumbers: { "bnka-personal": "NL00BNKA0000000001", "bnka-savings": SAVINGS },
    savingsAccounts: [],
    otherAccounts: {},
  });
  const after = [rule("r-1", shop), rule("r-2", shop)];
  const own = rowOf(toSavings("2"), { own: true });
  assert.deepEqual(overlapsAfter(after, [own], household, "r-2"), []);
  assert.deepEqual(
    overlapsAfter(after, [rowOf(tx("1")), own], household, "r-2").map((o) =>
      o.transactions.map((t) => t.id),
    ),
    [["1"]],
  );
});

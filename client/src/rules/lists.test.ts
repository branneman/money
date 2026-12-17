import assert from "node:assert/strict";
import { test } from "node:test";
import type { Categorised, Rule, Transaction } from "@money/shared";

import { householdOf } from "../household.ts";
import type { Row } from "../transactions/query.ts";
import { OWN_RULE_ID, withBuiltIn } from "./built-in.ts";
import {
  commonView,
  dateRangeWords,
  latestTaken,
  newestFirst,
  ruleRead,
  rulesOfTab,
} from "./lists.ts";
import type { CommonSort } from "./lists.ts";

const HOUSEHOLD = householdOf({
  lenses: [{ key: "mila", members: ["mila"], accounts: ["bnka-mila"] }],
  accountNumbers: { "bnka-mila": "NL00BNKA0000000011" },
  savingsAccounts: [],
  otherAccounts: {},
});

const rule = (id: string, match: Rule["match"], extra: Partial<Rule> = {}): Rule => ({
  id,
  category: "c-1",
  match,
  ...extra,
});

const ids = (rules: readonly Rule[]): string[] => rules.map((r) => r.id);

test("each tab has its own rules, in the order they are stored", () => {
  const rules = [
    rule("r-common-1", { counterparty_contains: ["shop"] }),
    rule("r-dated", { date_from: "2025-07-01" }),
    rule("r-ours", { counterparty_accounts: ["NL00BNKA0000000011"] }),
    rule("r-common-2", { description_contains: ["rent"] }),
  ];
  assert.deepEqual(ids(rulesOfTab(rules, "common", HOUSEHOLD)), ["r-common-1", "r-common-2"]);
  assert.deepEqual(ids(rulesOfTab(rules, "between-us", HOUSEHOLD)), ["r-ours"]);
  assert.deepEqual(ids(rulesOfTab(rules, "date-ranges", HOUSEHOLD)), ["r-dated"]);
});

// Three Common rules: their names, words, categories and what they take, as the screen
// would look them up.
const lunch = rule("r-lunch", { counterparty_contains: ["sandwich bar"] }, { category: "c-food" });
const shop = rule("r-shop", { counterparty_name: "^corner shop" }, { name: "Corner shop" });
const rent = rule("r-rent", { description_contains: ["rent"] }, { category: "c-home" });
const CATEGORY_NAMES = new Map([
  ["c-1", "Groceries"],
  ["c-food", "Eating out"],
  ["c-home", "Housing"],
]);
const TAKES = new Map([
  ["r-lunch", 12],
  ["r-shop", 40],
  ["r-rent", 12],
]);
const categoryNameOf = (r: Rule): string => {
  const name = CATEGORY_NAMES.get(r.category);
  if (name === undefined) throw new Error("a category without a name");
  return name;
};
const look = {
  nameOf: (r: Rule): string => r.name ?? categoryNameOf(r),
  wordsOf: (r: Rule): string => JSON.stringify(r.match),
  categoryNameOf,
  takesOf: (r: Rule): number => {
    const takes = TAKES.get(r.id);
    if (takes === undefined) throw new Error("a rule without its count");
    return takes;
  },
};
const view = (query: string, sort: CommonSort = "category"): string[] =>
  ids(commonView([lunch, shop, rent], query, sort, look));

test("the search finds a rule by its name, its words or its category's name, in any case", () => {
  assert.deepEqual(view("CORNER"), ["r-shop"]);
  assert.deepEqual(view("sandwich"), ["r-lunch"]);
  assert.deepEqual(view("housing"), ["r-rent"]);
  assert.deepEqual(view("  eating Out "), ["r-lunch"]);
  assert.deepEqual(view("nothing like it"), []);
  assert.deepEqual(view(""), ["r-lunch", "r-shop", "r-rent"]);
});

test("sorted by category: the category's name, then the rule's name", () => {
  const other = rule("r-bakery", { counterparty_contains: ["bakery"] }, { name: "Bakery" });
  assert.deepEqual(ids(commonView([lunch, shop, rent, other], "", "category", look)), [
    "r-lunch",
    "r-bakery",
    "r-shop",
    "r-rent",
  ]);
});

// A pattern sorts by its words, not by the ^ that anchors it.
test("sorted by counterparty: the first phrase or pattern, and rules with none last", () => {
  const both = rule("r-both", { counterparty_contains: ["bakery", "zz"] });
  assert.deepEqual(ids(commonView([rent, lunch, shop, both], "", "counterparty", look)), [
    "r-both",
    "r-shop",
    "r-lunch",
    "r-rent",
  ]);
});

test("sorted by what it takes: the most first, ties as stored", () => {
  assert.deepEqual(view("", "takes"), ["r-shop", "r-lunch", "r-rent"]);
});

test("date ranges are newest first, by their from date or else their to date", () => {
  const rules = [
    rule("r-2024", { date_from: "2024-05-01", date_to: "2024-05-08" }),
    rule("r-2025", { date_from: "2025-06-01", date_to: "2025-06-08" }),
    rule("r-until", { date_to: "2024-12-31" }),
    rule("r-2025-too", { date_from: "2025-06-01" }),
  ];
  assert.deepEqual(ids(newestFirst(rules)), ["r-2025", "r-2025-too", "r-until", "r-2024"]);
  assert.deepEqual(ids(rules), ["r-2024", "r-2025", "r-until", "r-2025-too"]);
});

const row = (id: string, date: string, categorised: Categorised): Row => ({
  oneOff: null,
  transaction: {
    account: "bnka-mila",
    source: "api",
    id,
    date,
    amount: -100,
    counterparty_name: null,
    description: "",
  } as Transaction,
  categorised,
});
const byRule = (ruleId: string): Categorised => ({
  own: false,
  category: "c-1",
  why: { kind: "rule", ruleId, index: 0 },
});

test("the latest a rule takes: its newest rows, newest first", () => {
  const rows = [
    row("a", "2025-01-01", byRule("r-1")),
    row("b", "2025-03-01", byRule("r-1")),
    row("c", "2025-06-01", byRule("r-2")),
    row("d", "2025-05-01", {
      own: false,
      category: "c-1",
      why: { kind: "hand", by: "mila", at: "t" },
    }),
    row("e", "2025-02-01", byRule("r-1")),
    row("f", "2025-04-01", byRule("r-1")),
    row("g", "2024-12-01", byRule("r-1")),
  ];
  assert.deepEqual(
    latestTaken(rows, "r-1", 4).map((r) => r.transaction.id),
    ["f", "b", "e", "a"],
  );
  assert.deepEqual(latestTaken(rows, "r-3", 4), []);
});

test("on a laptop the rule chosen is read, or the tab's first shown when none is", () => {
  const first = rule("r-first", { counterparty_contains: ["bakery"] });
  const second = rule("r-second", { counterparty_contains: ["butcher"] });
  assert.equal(ruleRead(second, [first, second], true, false), second);
  assert.equal(ruleRead(null, [first, second], true, false), first);
  assert.equal(ruleRead(null, [], true, false), null);
  // A chosen rule the search hides from the list is still read.
  assert.equal(ruleRead(second, [first], true, false), second);
});

test("in Between us the built-in rule leads, and is read on a laptop when none is chosen", () => {
  const ours = rule("r-ours", { counterparty_accounts: ["NL00BNKA0000000011"] });
  assert.equal(ruleRead(null, withBuiltIn("between-us", [ours]), true, false), OWN_RULE_ID);
  // With no stored rules, still.
  assert.equal(ruleRead(null, withBuiltIn("between-us", []), true, false), OWN_RULE_ID);
  assert.equal(ruleRead(ours, withBuiltIn("between-us", [ours]), true, false), ours);
  // Chosen on a phone, it is read in its sheet.
  assert.equal(ruleRead(OWN_RULE_ID, withBuiltIn("between-us", [ours]), false, true), OWN_RULE_ID);
  // Only Between us has it.
  const shop = rule("r-shop", { counterparty_contains: ["shop"] });
  assert.equal(ruleRead(null, withBuiltIn("common", [shop]), true, false), shop);
  assert.equal(ruleRead(null, withBuiltIn("date-ranges", []), true, false), null);
});

test("on a phone the rule chosen is read while its sheet is open, and nothing else", () => {
  const first = rule("r-first", { counterparty_contains: ["bakery"] });
  assert.equal(ruleRead(first, [first], false, true), first);
  assert.equal(ruleRead(first, [first], false, false), null);
  assert.equal(ruleRead(null, [first], false, true), null);
});

test("nothing is read before the width is known", () => {
  const first = rule("r-first", { counterparty_contains: ["bakery"] });
  assert.equal(ruleRead(first, [first], null, true), null);
  assert.equal(ruleRead(null, [first], null, false), null);
});

test("a Date range's words start with its dates, then any other condition", () => {
  const wordsOf = (match: Rule["match"]): string => Object.keys(match).join(" and ");
  assert.equal(
    dateRangeWords({ date_from: "2025-07-01", date_to: "2025-07-14" }, wordsOf),
    "1 Jul 2025 to 14 Jul 2025",
  );
  assert.equal(
    dateRangeWords(
      { date_from: "2025-07-01", counterparty_contains: ["hotel"], amount_max: -10 },
      wordsOf,
    ),
    "From 1 Jul 2025; counterparty_contains and amount_max",
  );
  assert.equal(dateRangeWords({ date_to: "2024-12-31" }, wordsOf), "Up to 31 Dec 2024");
});

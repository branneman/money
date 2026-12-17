import assert from "node:assert/strict";
import { test } from "node:test";
import type { Category, Rule, Transaction } from "@money/shared";

import { householdOf } from "../household.ts";
import type { Row } from "../transactions/query.ts";
import { overlapTitleOf, readingOf, titleOf } from "./reading.ts";
import type { ReadingLens } from "./reading.ts";
import type { RuleStats } from "./stats.ts";

const HOUSEHOLD = householdOf({
  lenses: [{ key: "mila", members: ["mila"], accounts: ["bnka-mila"] }],
  accountNumbers: { "bnka-mila": "NL00BNKA0000000011" },
  savingsAccounts: [],
  otherAccounts: {},
});
const OURS = { counterparty_accounts: ["NL00BNKA0000000011"] };

const categories: Category[] = [
  { id: "c-food", name: "Groceries", description: "", group: "day-to-day" },
  { id: "c-move", name: "Transfer", description: "", group: "not-spending" },
];
const names = new Map(categories.map((c) => [c.id, c.name]));

const rule = (id: string, match: Rule["match"], extra: Partial<Rule> = {}): Rule => ({
  id,
  category: "c-food",
  match,
  ...extra,
});

const tx = (id: string, date: string): Transaction =>
  ({
    account: "bnka-mila",
    source: "api",
    id,
    date,
    amount: -100,
    counterparty_name: "Shop",
    counterparty_account: null,
    description: "",
  }) as Transaction;

const counts = (id: string, takes: number, shadowedBy: string | null = null): RuleStats => ({
  id,
  takes,
  byHand: 0,
  ownOnly: false,
  tripOnly: false,
  shadowedBy,
});

const lensOf = (rules: Rule[], extra: Partial<ReadingLens> = {}): ReadingLens => ({
  rules,
  rows: [],
  stats: rules.map((r) => counts(r.id, 1)),
  overlaps: [],
  categories,
  names,
  household: HOUSEHOLD,
  ...extra,
});

test("a rule's title is its name, or its category's, or a rule's when that is not there", () => {
  assert.equal(titleOf(rule("r-1", {}, { name: "Corner shop" }), categories), "Corner shop");
  assert.equal(titleOf(rule("r-1", {}, { name: "" }), categories), "Groceries");
  assert.equal(titleOf(rule("r-1", {}, { category: "c-gone" }), categories), "A rule");
});

test("a rule says its tab, and in Between us where it is checked", () => {
  const first = rule("r-1", OURS, { category: "c-move" });
  const second = rule("r-2", { ...OURS, direction: "in" }, { category: "c-move" });
  const third = rule("r-3", { ...OURS, direction: "out" }, { category: "c-move" });
  const shop = rule("r-4", { counterparty_contains: ["shop"] });
  const trip = rule("r-5", { date_from: "2025-07-01" });
  const lens = lensOf([trip, first, second, third, shop]);
  assert.equal(readingOf(second, lens).place, "Between us · checked second of three");
  assert.equal(readingOf(shop, lens).place, "Common");
  assert.equal(readingOf(trip, lens).place, "Date ranges");
  assert.deepEqual(readingOf(second, lens).conditions, [
    { condition: "direction", label: "Money in or out", value: "Money in" },
    { condition: "counterpartyAccounts", label: "Counterparty account", value: "Mila's bnka-mila" },
  ]);
});

test("in Common, the overlap says why a rule takes none, and the other's name is its title", () => {
  const first = rule("r-1", { counterparty_contains: ["shop"] }, { name: "Corner shop" });
  const second = rule("r-2", { counterparty_contains: ["shop"] });
  const shared = [tx("b", "2025-01-01"), tx("a", "2025-03-01")];
  const lens = lensOf([first, second], {
    stats: [counts("r-1", 2), counts("r-2", 0, "r-1")],
    overlaps: [{ first: "r-1", second: "r-2", transactions: shared }],
  });
  const reading = readingOf(second, lens);
  assert.equal(reading.shadowedBy, null);
  assert.deepEqual(
    reading.shared.map((s) => ({ ...s, transactions: s.transactions.map((t) => t.id) })),
    [{ other: "r-1", title: "Corner shop", keeps: false, transactions: ["a", "b"] }],
  );
  assert.equal(readingOf(first, lens).shared[0]?.keeps, true);
  // The unnamed one is named by its category and its first phrase.
  assert.equal(readingOf(first, lens).shared[0]?.title, "Groceries (shop)");
});

test("in an overlap's words an unnamed rule adds its first phrase to its category", () => {
  // Two unnamed Groceries rules, as "Always" makes them, read apart.
  const always = rule("r-1", { counterparty_contains: ["albert heijn", "ah to go"] });
  assert.equal(overlapTitleOf(always, categories), "Groceries (albert heijn)");
  assert.equal(
    overlapTitleOf(rule("r-2", { description_contains: ["market"] }), categories),
    "Groceries (market)",
  );
  // A name says it all, and a rule with no phrase has only its category.
  assert.equal(
    overlapTitleOf(
      rule("r-3", { counterparty_contains: ["shop"] }, { name: "Corner" }),
      categories,
    ),
    "Corner",
  );
  assert.equal(
    overlapTitleOf(rule("r-4", { counterparty_name: "^Shop" }), categories),
    "Groceries",
  );
  // Elsewhere the title stays the category's.
  assert.equal(titleOf(always, categories), "Groceries");
});

test("elsewhere, a rule that takes none names the rule that catches what it matches", () => {
  const earlier = rule("r-1", OURS, { name: "Between our own accounts" });
  const later = rule("r-2", { ...OURS, direction: "in" });
  const caught = rule("r-3", { counterparty_contains: ["shop"] });
  const lens = lensOf([earlier, later, caught], {
    stats: [counts("r-1", 3), counts("r-2", 0, "r-1"), counts("r-3", 0, "r-1")],
  });
  assert.equal(readingOf(later, lens).shadowedBy, "Between our own accounts");
  // A Common rule caught by a rule of another tab: no overlap says it, so the line does.
  assert.equal(readingOf(caught, lens).shadowedBy, "Between our own accounts");
  assert.deepEqual(readingOf(caught, lens).shared, []);
});

test("a rule that matches only transfers between own accounts says so", () => {
  const savings = rule("r-1", OURS, { category: "c-move" });
  const lens = lensOf([savings], { stats: [{ ...counts("r-1", 0), ownOnly: true }] });
  assert.equal(readingOf(savings, lens).ownOnly, true);
  assert.equal(readingOf(savings, lens).shadowedBy, null);
  assert.equal(readingOf(savings, lensOf([savings])).ownOnly, false);
});

test("the latest it takes are its four newest", () => {
  const shop = rule("r-1", { counterparty_contains: ["shop"] });
  const byShop = (t: Transaction): Row => ({
    oneOff: null,
    transaction: t,
    categorised: { own: false, category: "c-food", why: { kind: "rule", ruleId: "r-1", index: 0 } },
  });
  const rows = ["01", "05", "03", "02", "04"].map((day) => byShop(tx(day, `2025-06-${day}`)));
  const reading = readingOf(shop, lensOf([shop], { rows }));
  assert.deepEqual(
    reading.latest.map((t) => t.id),
    ["05", "04", "03", "02"],
  );
});

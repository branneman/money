import assert from "node:assert/strict";
import { test } from "node:test";
import type { Categorised, Category, Rule, Transaction } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import { ruleStats } from "./stats.ts";

const cats: Category[] = [
  { id: "c-1", name: "A", description: "", group: "day-to-day" },
  { id: "c-2", name: "B", description: "", group: "day-to-day" },
];
const row = (id: string, description: string, categorised: Categorised): Row => ({
  oneOff: null,
  transaction: {
    account: "joint",
    source: "api",
    id,
    date: "2025-07-01",
    amount: -100,
    counterparty_name: null,
    description,
  } as Transaction,
  categorised,
});
const rule = (id: string, category: string, word: string): Rule => ({
  id,
  category,
  match: { description_contains: [word] },
});
const byRule = (ruleId: string, category: string, index: number): Categorised => ({
  own: false,
  category,
  why: { kind: "rule", ruleId, index },
});

test("takes, byHand and shadowedBy", () => {
  const rules = [rule("r-1", "c-1", "shop"), rule("r-2", "c-2", "shop"), rule("r-3", "c-2", "bar")];
  const rows = [
    row("a", "shop", byRule("r-1", "c-1", 0)),
    row("b", "shop", { own: false, category: "c-2", why: { kind: "hand", by: "x", at: "t" } }),
    row("c", "bar", byRule("r-3", "c-2", 2)),
    row("d", "other", { own: false, category: null, why: { kind: "none" } }),
  ];
  assert.deepEqual(ruleStats(rules, rows, cats, []), [
    { id: "r-1", takes: 1, byHand: 1, ownOnly: false, tripOnly: false, shadowedBy: null },
    { id: "r-2", takes: 0, byHand: 0, ownOnly: false, tripOnly: false, shadowedBy: "r-1" },
    { id: "r-3", takes: 1, byHand: 0, ownOnly: false, tripOnly: false, shadowedBy: null },
  ]);
});

test("a hand-set payment that a trip would take counts for no rule", () => {
  const rules = [rule("r-1", "c-1", "shop")];
  const hand: Categorised = {
    own: false,
    category: "c-2",
    why: { kind: "hand", by: "x", at: "t" },
  };
  const rows = [row("a", "shop", hand)];
  const trip = {
    id: "t-away0001",
    name: "Away",
    from: "2025-07-01",
    to: "2025-07-10",
    category: "c-2",
    takes_from: ["c-1"],
    payments: [],
  };
  assert.equal(ruleStats(rules, rows, cats, [])[0]?.byHand, 1);
  assert.equal(ruleStats(rules, rows, cats, [trip])[0]?.byHand, 0);
});

test("a rule that matches nothing is not shadowed", () => {
  const rules = [rule("r-1", "c-1", "shop"), rule("r-2", "c-2", "zzz")];
  const rows = [row("a", "shop", byRule("r-1", "c-1", 0))];
  assert.equal(ruleStats(rules, rows, cats, [])[1]?.shadowedBy, null);
});

test("a dated takes_from rule above an ordinary rule", () => {
  const dated: Rule = {
    id: "r-d",
    category: "c-2",
    match: { date_from: "2025-07-01", date_to: "2025-07-31", takes_from: ["c-1"] },
  };
  const rules = [dated, rule("r-1", "c-1", "shop")];
  const rows = [
    row("a", "shop", byRule("r-d", "c-2", 0)),
    row("b", "bar", { own: false, category: null, why: { kind: "none" } }),
  ];
  assert.deepEqual(ruleStats(rules, rows, cats, []), [
    { id: "r-d", takes: 1, byHand: 0, ownOnly: false, tripOnly: false, shadowedBy: null },
    { id: "r-1", takes: 0, byHand: 0, ownOnly: false, tripOnly: false, shadowedBy: "r-d" },
  ]);
});

// Between own accounts: the set's own savings account, as the counterparty.
const SAVINGS = "NL00BNKA0000000022";
const own: Categorised = { own: true };
const transfer = (id: string, counterparty: string): Row => {
  const { transaction } = row(id, "transfer", own);
  return {
    transaction: { ...transaction, counterparty_account: counterparty },
    categorised: own,
    oneOff: null,
  };
};
const toSavings = (id: string, category = "c-1"): Rule => ({
  id,
  category,
  match: { counterparty_accounts: [SAVINGS] },
});

test("a rule that matches only transfers between own accounts takes none, and says so", () => {
  const rows = [transfer("a", SAVINGS), transfer("b", SAVINGS)];
  assert.deepEqual(ruleStats([toSavings("r-1")], rows, cats, []), [
    { id: "r-1", takes: 0, byHand: 0, ownOnly: true, tripOnly: false, shadowedBy: null },
  ]);
});

test("below a rule that matches the same transfers, it is still only own, not shadowed", () => {
  const rows = [transfer("a", SAVINGS), transfer("b", SAVINGS)];
  assert.deepEqual(ruleStats([toSavings("r-1"), toSavings("r-2", "c-2")], rows, cats, []), [
    { id: "r-1", takes: 0, byHand: 0, ownOnly: true, tripOnly: false, shadowedBy: null },
    { id: "r-2", takes: 0, byHand: 0, ownOnly: true, tripOnly: false, shadowedBy: null },
  ]);
});

test("a rule that matches a transfer between own accounts and another is not only own", () => {
  // The word matches the transfer to savings and a payment to someone else.
  const rows = [transfer("a", SAVINGS), row("b", "transfer", byRule("r-1", "c-1", 0))];
  assert.deepEqual(ruleStats([rule("r-1", "c-1", "transfer")], rows, cats, []), [
    { id: "r-1", takes: 1, byHand: 0, ownOnly: false, tripOnly: false, shadowedBy: null },
  ]);
});

test("a transfer between own accounts does not keep a rule from being shadowed", () => {
  // r-2 matches the shop and the transfer; r-1 takes the shop, and no rule sees the transfer.
  const shopOrSavings: Rule = {
    id: "r-2",
    category: "c-2",
    match: { description_contains: ["shop", "transfer"] },
  };
  const rows = [row("a", "shop", byRule("r-1", "c-1", 0)), transfer("b", SAVINGS)];
  assert.deepEqual(ruleStats([rule("r-1", "c-1", "shop"), shopOrSavings], rows, cats, []), [
    { id: "r-1", takes: 1, byHand: 0, ownOnly: false, tripOnly: false, shadowedBy: null },
    { id: "r-2", takes: 0, byHand: 0, ownOnly: false, tripOnly: false, shadowedBy: "r-1" },
  ]);
});

const byTrip: Categorised = {
  own: false,
  category: "c-2",
  why: { kind: "trip", tripId: "t-away0001", added: false, below: null },
};
const away = {
  id: "t-away0001",
  name: "Away",
  from: "2025-07-01",
  to: "2025-07-10",
  category: "c-2",
  takes_from: ["c-1"],
  payments: [],
};

test("a rule whose matches a trip took says so, and is not shadowed by an earlier rule", () => {
  const rules = [rule("r-1", "c-1", "shop"), rule("r-2", "c-2", "shop")];
  const rows = [row("a", "shop", byTrip)];
  assert.deepEqual(ruleStats(rules, rows, cats, [away]), [
    { id: "r-1", takes: 0, byHand: 0, ownOnly: false, tripOnly: true, shadowedBy: null },
    { id: "r-2", takes: 0, byHand: 0, ownOnly: false, tripOnly: true, shadowedBy: null },
  ]);
});

test("rows a trip took are left out when an earlier rule is looked for", () => {
  // r-1 takes the shop row; the bar row went to the trip, which r-1 does not match.
  const two: Rule = {
    id: "r-2",
    category: "c-2",
    match: { description_contains: ["shop", "bar"] },
  };
  const rules = [rule("r-1", "c-1", "shop"), two];
  const rows = [row("a", "shop", byRule("r-1", "c-1", 0)), row("b", "bar", byTrip)];
  const stats = ruleStats(rules, rows, cats, [away]);
  assert.equal(stats[1]?.shadowedBy, "r-1");
  assert.equal(stats[1]?.tripOnly, false);
});

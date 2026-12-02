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
  category,
  why: { kind: "rule", ruleId, index },
});

test("takes, byHand and shadowedBy", () => {
  const rules = [rule("r-1", "c-1", "shop"), rule("r-2", "c-2", "shop"), rule("r-3", "c-2", "bar")];
  const rows = [
    row("a", "shop", byRule("r-1", "c-1", 0)),
    row("b", "shop", { category: "c-2", why: { kind: "hand", by: "x", at: "t" } }),
    row("c", "bar", byRule("r-3", "c-2", 2)),
    row("d", "other", { category: null, why: { kind: "none" } }),
  ];
  assert.deepEqual(ruleStats(rules, rows, cats), [
    { id: "r-1", takes: 1, byHand: 1, shadowedBy: null },
    { id: "r-2", takes: 0, byHand: 0, shadowedBy: "r-1" },
    { id: "r-3", takes: 1, byHand: 0, shadowedBy: null },
  ]);
});

test("a rule that matches nothing is not shadowed", () => {
  const rules = [rule("r-1", "c-1", "shop"), rule("r-2", "c-2", "zzz")];
  const rows = [row("a", "shop", byRule("r-1", "c-1", 0))];
  assert.equal(ruleStats(rules, rows, cats)[1]?.shadowedBy, null);
});

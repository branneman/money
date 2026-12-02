import assert from "node:assert/strict";
import { test } from "node:test";
import type { Categorised, Category, Rule, Transaction } from "@money/shared";
import type { Row } from "./query.ts";
import { explain } from "./why.ts";

const category = (id: string): Category => ({
  id,
  name: id,
  description: "",
  group: "day-to-day",
});
const categories = [category("c-groceries"), category("c-holidays")];
const rules: Rule[] = [
  { id: "r-rent", category: "c-holidays", match: { description_contains: ["rent"] } },
  { id: "r-shop", category: "c-groceries", match: { counterparty_contains: ["shop"] } },
];
const transaction = {
  account: "joint",
  source: "api",
  id: "1",
  date: "2025-07-14",
  amount: -1250,
  currency: "EUR",
  counterparty_name: "Corner Shop",
  description: "card payment",
} as Transaction;
const row = (categorised: Categorised): Row => ({ transaction, categorised });

test("by hand: who, the day, and what the rules would give without it", () => {
  const why = explain(
    row({
      category: "c-holidays",
      why: { kind: "hand", by: "mila", at: "2026-12-02T20:14:05Z" },
    }),
    rules,
    categories,
  );
  assert.deepEqual(why, {
    kind: "hand",
    by: "mila",
    day: "2026-12-02",
    without: { category: "c-groceries", why: { kind: "rule", ruleId: "r-shop", index: 1 } },
  });
});

test("by hand, with no rule that would take it", () => {
  const why = explain(
    row({ category: "c-holidays", why: { kind: "hand", by: "tom", at: "2026-01-05T08:00:00Z" } }),
    [],
    categories,
  );
  assert.deepEqual(why, {
    kind: "hand",
    by: "tom",
    day: "2026-01-05",
    without: { category: null, why: { kind: "none" } },
  });
});

test("by a rule: its place, counted from one, and the rule itself", () => {
  const why = explain(
    row({ category: "c-groceries", why: { kind: "rule", ruleId: "r-shop", index: 1 } }),
    rules,
    categories,
  );
  assert.deepEqual(why, { kind: "rule", position: 2, rule: rules[1] });
});

test("a rule that is not where the categorising said is a bug", () => {
  assert.throws(() =>
    explain(
      row({ category: "c-groceries", why: { kind: "rule", ruleId: "r-shop", index: 0 } }),
      rules,
      categories,
    ),
  );
});

test("nothing matched", () => {
  assert.deepEqual(explain(row({ category: null, why: { kind: "none" } }), rules, categories), {
    kind: "none",
  });
});

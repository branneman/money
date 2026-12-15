import assert from "node:assert/strict";
import { test } from "node:test";
import { UNCATEGORISED, identityOf } from "@money/shared";
import type { Categorised, Category, Transaction } from "@money/shared";
import { groupsOf, retiredOf, takesSections, thisYear, yearTotals } from "./totals.ts";

const cat = (id: string, name: string, extra: Partial<Category> = {}): Category => ({
  id,
  name,
  description: "",
  group: "day-to-day",
  ...extra,
});
const tx = (id: string, date: string, amount: number, currency = "EUR"): Transaction => ({
  account: "NL00A",
  source: "api",
  id,
  date,
  value_date: null,
  amount,
  currency,
  counterparty_name: null,
  counterparty_account: null,
  description: "",
  code: null,
  original_amount: null,
  original_currency: null,
  first_seen: date,
  revised: false,
});
const into = (rows: [Transaction, string | null][]): Map<string, Categorised> =>
  new Map(
    rows.map(([t, category]) => [identityOf(t), { own: false, category, why: { kind: "none" } }]),
  );

test("the year is today's, read from the clock's own text", () => {
  assert.equal(thisYear(new Date("2026-12-03T10:00:00Z")), "2026");
});

test("a category's total is the signed sum of this year's transactions in it", () => {
  const a = tx("1", "2026-01-02", -1000);
  const b = tx("2", "2026-12-31", 250);
  const old = tx("3", "2025-12-31", -999);
  const none = tx("4", "2026-03-03", -5);
  const other = tx("5", "2026-03-03", -7);
  const totals = yearTotals(
    [a, b, old, none, other],
    into([
      [a, "c-food0001"],
      [b, "c-food0001"],
      [old, "c-food0001"],
      [none, null],
      [other, "c-fun00001"],
    ]),
    "2026",
  );
  assert.deepEqual(totals.get("c-food0001"), { amount: -750, currency: "EUR" });
  assert.deepEqual(totals.get("c-fun00001"), { amount: -7, currency: "EUR" });
  assert.equal(totals.has("c-none0001"), false);
});

test("a total over several currencies has no currency to show", () => {
  const a = tx("1", "2026-01-02", -1000);
  const b = tx("2", "2026-01-03", -500, "USD");
  const totals = yearTotals(
    [a, b],
    into([
      [a, "c-food0001"],
      [b, "c-food0001"],
    ]),
    "2026",
  );
  assert.deepEqual(totals.get("c-food0001"), { amount: -1500, currency: null });
});

test("the list is grouped in the fixed order, by name, with only categories in use", () => {
  const groups = groupsOf([
    cat("c-aaaaaaaa", "Salary", { group: "income" }),
    cat("c-bbbbbbbb", "Rent", { group: "fixed-costs" }),
    cat("c-cccccccc", "Zoo"),
    cat("c-dddddddd", "Bakery"),
    cat("c-eeeeeeee", "Old", { deleted: true }),
    cat("c-ffffffff", "Food", { merged_into: "c-dddddddd" }),
  ]);
  assert.deepEqual(
    groups.map((g) => [g.group, g.categories.map((c) => c.name)]),
    [
      ["fixed-costs", ["Rent"]],
      ["day-to-day", ["Bakery", "Zoo"]],
      ["income", ["Salary"]],
    ],
  );
});

test("between-us is listed after irregular and before not-spending", () => {
  const groups = groupsOf([
    cat("c-aaaaaaaa", "Pay", { group: "income" }),
    cat("c-bbbbbbbb", "Own", { group: "not-spending" }),
    cat("c-cccccccc", "Us", { group: "between-us" }),
    cat("c-dddddddd", "Gifts", { group: "irregular" }),
  ]);
  assert.deepEqual(
    groups.map((g) => g.group),
    ["irregular", "between-us", "not-spending", "income"],
  );
});

test("the folded section holds the deleted and the merged, by name", () => {
  const retired = retiredOf([
    cat("c-aaaaaaaa", "Live"),
    cat("c-bbbbbbbb", "Zed", { deleted: true }),
    cat("c-cccccccc", "Ant", { merged_into: "c-aaaaaaaa" }),
  ]);
  assert.deepEqual(
    retired.map((c) => c.name),
    ["Ant", "Zed"],
  );
});

test("a takes-over list offers Uncategorised first, then each group in order, by name", () => {
  const sections = takesSections([
    cat("c-aaaaaaaa", "Salary", { group: "income" }),
    cat("c-cccccccc", "Zoo"),
    cat("c-dddddddd", "Bakery"),
    cat("c-eeeeeeee", "Old", { deleted: true }),
  ]);
  assert.deepEqual(
    sections.map((s) => [s.group, s.options]),
    [
      [null, [UNCATEGORISED]],
      ["day-to-day", ["c-dddddddd", "c-cccccccc"]],
      ["income", ["c-aaaaaaaa"]],
    ],
  );
});

test("a transfer between own accounts adds to no category", () => {
  const shop = tx("1", "2026-01-02", -1000);
  const transfer = tx("2", "2026-01-03", -5000);
  const categorised = new Map<string, Categorised>([
    ...into([[shop, "c-food0001"]]),
    [identityOf(transfer), { own: true }],
  ]);
  const totals = yearTotals([shop, transfer], categorised, "2026");
  assert.deepEqual([...totals], [["c-food0001", { amount: -1000, currency: "EUR" }]]);
});

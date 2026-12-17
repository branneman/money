import assert from "node:assert/strict";
import { test } from "node:test";
import type { Categorised, Category, Group, Transaction } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import { totalsTable } from "./table.ts";
import { formatWholeEuros } from "../format.ts";
import type { Line, TotalsTable } from "./table.ts";

const category = (id: string, group: Group, extra: Partial<Category> = {}): Category => ({
  id,
  name: id,
  description: "",
  group,
  ...extra,
});
const categories: Category[] = [
  category("rent", "fixed-costs"),
  category("groceries", "day-to-day"),
  category("fuel", "day-to-day"),
  category("holiday", "irregular"),
  category("shared", "between-us"),
  category("tax", "not-spending"),
  category("salary", "income"),
  category("old", "day-to-day", { deleted: true }),
];

let counter = 0;
const row = (
  date: string,
  amount: number,
  categorised: Categorised | string | null,
  currency = "EUR",
): Row => ({
  oneOff: null,
  transaction: {
    account: "joint",
    source: "api",
    id: `t${++counter}`,
    date,
    amount,
    currency,
    counterparty_name: null,
    counterparty_account: null,
    description: "",
  } as Transaction,
  categorised:
    typeof categorised === "string" || categorised === null
      ? { own: false, category: categorised, why: { kind: "none" } }
      : categorised,
});

const columns = ["2026-10", "2026-11", "2026-12"];
const build = (rows: Row[], extra: Partial<Parameters<typeof totalsTable>[0]> = {}): TotalsTable =>
  totalsTable({
    rows,
    categories,
    columns,
    averaged: columns,
    earliest: "2026-10",
    leaveOutOneOffs: false,
    ...extra,
  });
const line = (t: TotalsTable, kind: string, key?: string): Line => {
  const found = t.lines.find((l) => l.kind === kind && (key === undefined || l.key === key));
  assert.ok(found, `no line ${kind} ${key}`);
  return found;
};

test("a refund nets against spending, and a net refund is negative spending", () => {
  const t = build([
    row("2026-11-03", -6000, "groceries"),
    row("2026-11-10", -4000, "groceries"),
    row("2026-11-12", 1500, "groceries"),
    row("2026-12-01", 3000, "groceries"),
    row("2026-12-02", -1000, "groceries"),
  ]);
  assert.deepEqual(line(t, "category", "groceries").cells, [0, 8500, -2000]);
  assert.deepEqual(line(t, "spending").cells, [0, 8500, -2000]);
  assert.deepEqual(line(t, "group", "day-to-day").cells, [0, 8500, -2000]);
  assert.equal(line(t, "category", "groceries").total, 6500);
  assert.equal(line(t, "category", "groceries").perMonth, 2167);
});

test("income is positive and shown as money in", () => {
  const t = build([row("2026-10-25", 300000, "salary")]);
  const salary = line(t, "category", "salary");
  assert.deepEqual(salary.cells, [300000, 0, 0]);
  assert.equal(salary.moneyIn, true);
  assert.equal(line(t, "group", "income").moneyIn, true);
  assert.equal(line(t, "category", "salary").opens?.direction, null);
});

test("between us splits into in and out", () => {
  const t = build([row("2026-10-05", 160000, "shared"), row("2026-10-06", -50000, "shared")]);
  assert.equal(line(t, "in").cells[0], 160000);
  assert.equal(line(t, "out").cells[0], 50000);
  assert.deepEqual(line(t, "in").opens, { categories: ["shared"], direction: "in" });
  assert.deepEqual(line(t, "out").opens, { categories: ["shared"], direction: "out" });
  assert.equal(line(t, "in").moneyIn, true);
  assert.equal(line(t, "out").moneyIn, false);
  assert.deepEqual(line(t, "between-heading").cells, [0, 0, 0]);
  assert.equal(line(t, "between-heading").opens, null);
});

test("kept is income plus in less spending less out, in every column and in total", () => {
  const t = build([
    row("2026-10-25", 300000, "salary"),
    row("2026-10-01", -90000, "rent"),
    row("2026-10-02", -4000, "groceries"),
    row("2026-11-05", 160000, "shared"),
    row("2026-11-06", -50000, "shared"),
    row("2026-12-06", -1234, "holiday"),
  ]);
  const kept = line(t, "kept");
  assert.deepEqual(kept.cells, [300000 - 94000, 160000 - 50000, -1234]);
  assert.equal(kept.total, 206000 + 110000 - 1234);
  assert.equal(kept.perMonth, Math.round(kept.total / 3));
  assert.equal(kept.opens, null);
});

test("own transfers and not-spending rows change nothing", () => {
  const plain = build([row("2026-10-02", -4000, "groceries")]);
  const noisy = build([
    row("2026-10-02", -4000, "groceries"),
    row("2026-10-03", -99900, { own: true }),
    row("2026-10-04", -77700, "tax"),
    row("2026-10-04", -100, "tax", "GBP"),
  ]);
  assert.deepEqual(noisy, plain);
});

test("an uncategorised row is spending-signed in its own line", () => {
  const t = build([row("2026-11-02", -2120, null)]);
  assert.deepEqual(line(t, "uncategorised").cells, [0, 2120, 0]);
  assert.deepEqual(line(t, "uncategorised").opens, { categories: [null], direction: null });
  assert.equal(t.hasUncategorised, true);
  assert.equal(build([]).hasUncategorised, false);
});

test("a foreign-currency row is in no cell and is counted", () => {
  const t = build([row("2026-11-02", -5000, "groceries", "GBP")]);
  assert.equal(t.otherCurrencies, 1);
  assert.equal(
    t.lines.some((l) => l.kind === "category"),
    false,
  );
  assert.deepEqual(line(t, "spending").cells, [0, 0, 0]);
});

test("months before the lens's history are null, and perMonth averages the rest", () => {
  const averaged = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`);
  const t = totalsTable({
    rows: [row("2026-04-10", -9000, "rent"), row("2026-12-10", -9000, "rent")],
    categories,
    columns: ["2026-01", "2026-02", "2026-03", "2026-04"],
    averaged,
    earliest: "2026-04",
    leaveOutOneOffs: false,
  });
  const rent = line(t, "category", "rent");
  assert.deepEqual(rent.cells, [null, null, null, 9000]);
  assert.equal(rent.total, 18000);
  assert.equal(rent.perMonth, 2000);
  const empty = totalsTable({
    rows: [],
    categories,
    columns,
    averaged: columns,
    earliest: null,
    leaveOutOneOffs: false,
  });
  assert.deepEqual(line(empty, "spending").cells, [null, null, null]);
  assert.equal(line(empty, "spending").total, null);
  assert.equal(line(empty, "kept").perMonth, null);
});

test("perMonth rounds half away from zero", () => {
  const t = build([row("2026-10-02", -5, "groceries")], { averaged: ["2026-10", "2026-11"] });
  assert.equal(line(t, "category", "groceries").perMonth, 3);
  const refund = build([row("2026-10-02", 5, "groceries")], { averaged: ["2026-10", "2026-11"] });
  assert.equal(line(refund, "category", "groceries").perMonth, -3);
});

test("a category with rows only in the averaged months still has a line", () => {
  const t = totalsTable({
    rows: [row("2026-09-02", -3000, "fuel")],
    categories,
    columns: ["2026-12"],
    averaged: ["2026-09", "2026-10", "2026-11", "2026-12"],
    earliest: "2026-09",
    leaveOutOneOffs: false,
  });
  const fuel = line(t, "category", "fuel");
  assert.deepEqual(fuel.cells, [0]);
  assert.equal(fuel.total, 3000);
});

test("a deleted category with no rows is never a line, and a row of one throws", () => {
  const t = build([row("2026-10-02", -4000, "groceries")]);
  assert.equal(
    t.lines.some((l) => l.key === "old"),
    false,
  );
  assert.throws(() => build([row("2026-10-02", -1, "old")]));
  assert.throws(() => build([row("2026-10-02", -1, "nonesuch")]));
});

test("lines come in the spec's order, with groups only when they have categories", () => {
  const t = build([
    row("2026-10-25", 100, "salary"),
    row("2026-10-01", -1, "rent"),
    row("2026-10-02", -1, "groceries"),
    row("2026-10-02", -1, "fuel"),
    row("2026-10-03", -1, "holiday"),
    row("2026-10-03", 1, "shared"),
  ]);
  assert.deepEqual(
    t.lines.map((l) => `${l.kind}:${l.key}`),
    [
      "group:income",
      "category:salary",
      "group:fixed-costs",
      "category:rent",
      "group:day-to-day",
      "category:fuel",
      "category:groceries",
      "group:irregular",
      "category:holiday",
      "spending:spending",
      "between-heading:between-heading",
      "in:in",
      "out:out",
      "uncategorised:uncategorised",
      "kept:kept",
    ],
  );
  const bare = build([]);
  assert.deepEqual(
    bare.lines.map((l) => l.kind),
    ["spending", "between-heading", "in", "out", "uncategorised", "kept"],
  );
  assert.equal(line(bare, "in").opens, null);
});

test("opens lists the ids of a group's category lines, and spending all three groups'", () => {
  const t = build([
    row("2026-10-02", -1, "groceries"),
    row("2026-10-02", -1, "fuel"),
    row("2026-10-01", -1, "rent"),
    row("2026-10-03", -1, "holiday"),
  ]);
  assert.deepEqual(line(t, "group", "day-to-day").opens, {
    categories: ["fuel", "groceries"],
    direction: null,
  });
  assert.deepEqual(line(t, "spending").opens?.categories, ["rent", "fuel", "groceries", "holiday"]);
  assert.deepEqual(line(t, "category", "rent").opens, { categories: ["rent"], direction: null });
});

test("per month is rounded once, from the exact quotient, to whole euros", () => {
  const months = Array.from({ length: 12 }, (_, i) => `2026-${String(i + 1).padStart(2, "0")}`);
  const t = totalsTable({
    rows: [row("2026-03-02", -143399, "groceries")],
    categories,
    columns: months,
    averaged: months,
    earliest: "2026-01",
    leaveOutOneOffs: false,
  });
  const groceries = line(t, "category", "groceries");
  assert.equal(groceries.perMonth, 11950);
  assert.equal(formatWholeEuros(groceries.exactPerMonth ?? NaN), "119");
  assert.equal(formatWholeEuros(-(groceries.exactPerMonth ?? NaN)), "−119");
});

test("perMonth is never negative zero", () => {
  const t = build([row("2026-10-02", 1, "groceries")], {
    averaged: ["2026-10", "2026-11", "2026-12"],
  });
  assert.ok(Object.is(line(t, "category", "groceries").perMonth, 0));
  const income = build([row("2026-10-02", 1, "salary")], {
    averaged: ["2026-10", "2026-11", "2026-12"],
  });
  assert.ok(Object.is(line(income, "category", "salary").perMonth, 0));
});

test("rows outside the columns and the averaged months are left out altogether", () => {
  const t = build(
    [
      row("2026-05-02", -1000, "fuel"),
      row("2026-05-03", -1000, "groceries", "GBP"),
      row("2026-05-04", -1000, null),
    ],
    { averaged: ["2026-10", "2026-11"] },
  );
  assert.equal(
    t.lines.some((l) => l.key === "fuel"),
    false,
  );
  assert.equal(t.otherCurrencies, 0);
  assert.equal(t.hasUncategorised, false);
});

const MARK = {
  transaction: { account: "joint", source: "api" as const, id: "x" },
  by: "mila",
  at: "x",
};
const marked = (r: Row): Row => ({ ...r, oneOff: MARK });

test("with the switch off a one-off counts, and the table says how many the months hold", () => {
  const t = build([
    row("2026-11-03", -6000, "groceries"),
    marked(row("2026-11-10", -4000, "groceries")),
  ]);
  assert.equal(line(t, "category", "groceries").cells[1], 10000);
  assert.equal(t.oneOffs, 1);
});

test("with the switch on every number leaves the one-offs out", () => {
  const t = build(
    [row("2026-11-03", -6000, "groceries"), marked(row("2026-11-10", -4000, "groceries"))],
    { leaveOutOneOffs: true },
  );
  assert.equal(line(t, "category", "groceries").cells[1], 6000);
  assert.equal(line(t, "spending").cells[1], 6000);
  assert.equal(line(t, "spending").total, 6000);
  assert.equal(line(t, "spending").perMonth, 2000);
  assert.equal(line(t, "kept").cells[1], -6000);
  assert.equal(t.oneOffs, 1);
});

test("a one-off the table would not count is not counted", () => {
  const own: Categorised = { own: true };
  const t = build([
    marked(row("2026-11-03", -100, own)),
    marked(row("2026-11-03", -100, "tax")),
    marked(row("2026-11-03", -100, "groceries", "GBP")),
    marked(row("2026-02-03", -100, "groceries")),
  ]);
  assert.equal(t.oneOffs, 0);
  assert.equal(build([marked(row("2026-11-03", -100, null))]).oneOffs, 1);
});

test("a category with only one-offs has no line with the switch on", () => {
  const rows = [marked(row("2026-11-03", -4000, "groceries")), row("2026-11-04", -500, "fuel")];
  const off = build(rows, { leaveOutOneOffs: true });
  assert.equal(
    off.lines.some((l) => l.kind === "category" && l.key === "groceries"),
    false,
  );
  assert.ok(line(off, "category", "fuel"));
  assert.ok(line(build(rows), "category", "groceries"));
});

test("with the switch on, uncategorised one-offs leave no uncategorised note", () => {
  const rows = [marked(row("2026-11-03", -100, null)), row("2026-11-04", -100, "groceries")];
  assert.equal(build(rows, { leaveOutOneOffs: true }).hasUncategorised, false);
  assert.equal(build(rows).hasUncategorised, true);
  assert.equal(
    build([...rows, row("2026-11-05", -100, null)], { leaveOutOneOffs: true }).hasUncategorised,
    true,
  );
});

const SAVINGS = { numbers: new Set(["NL00BNKA0000000009"]), accounts: new Set(["savings"]) };
const toSavings = (date: string, amount: number): Row => ({
  ...row(date, amount, { own: true }),
  transaction: {
    ...row(date, amount, { own: true }).transaction,
    counterparty_account: "NL00BNKA0000000009",
  },
});

test("a lens without a savings account has no Savings lines", () => {
  const t = build([toSavings("2026-10-05", -20000)]);
  assert.equal(
    t.lines.some((l) => l.kind === "savings-heading"),
    false,
  );
  assert.equal(t.hasSavings, false);
  assert.equal(build([toSavings("2026-10-05", -20000)], { savings: null }).hasSavings, false);
});

test("Savings holds into, out and the difference, after Between us and before Uncategorised", () => {
  const t = build(
    [
      toSavings("2026-10-05", -20000),
      toSavings("2026-11-05", 5000),
      toSavings("2026-11-06", -1000),
    ],
    { savings: SAVINGS },
  );
  assert.equal(t.hasSavings, true);
  assert.deepEqual(t.lines.map((l) => l.kind).slice(-7), [
    "out",
    "savings-heading",
    "into-savings",
    "out-of-savings",
    "moved-to-savings",
    "uncategorised",
    "kept",
  ]);
  assert.deepEqual(line(t, "into-savings").cells, [20000, 1000, 0]);
  assert.deepEqual(line(t, "out-of-savings").cells, [0, 5000, 0]);
  assert.deepEqual(line(t, "moved-to-savings").cells, [20000, -4000, 0]);
  assert.equal(line(t, "moved-to-savings").total, 16000);
  assert.equal(line(t, "into-savings").total, 21000);
  assert.equal(line(t, "into-savings").perMonth, 7000);
  assert.equal(line(t, "savings-heading").opens, null);
});

test("each Savings cell opens its own direction, and Moved to savings both", () => {
  const t = build([toSavings("2026-10-05", -20000)], { savings: SAVINGS });
  assert.deepEqual(line(t, "into-savings").opens, {
    categories: [],
    direction: null,
    savings: "into",
  });
  assert.equal(line(t, "out-of-savings").opens?.savings, "out");
  assert.equal(line(t, "moved-to-savings").opens?.savings, "both");
});

test("savings is in neither Spending nor Kept", () => {
  const rows = [row("2026-10-25", 300000, "salary"), toSavings("2026-10-05", -20000)];
  const t = build(rows, { savings: SAVINGS });
  assert.deepEqual(line(t, "kept").cells, line(build(rows), "kept").cells);
  assert.deepEqual(line(t, "spending").cells, [0, 0, 0]);
});

test("a transfer to savings is not in the one-offs count or the other currencies", () => {
  const t = build([toSavings("2026-10-05", -20000)], { savings: SAVINGS });
  assert.equal(t.oneOffs, 0);
  assert.equal(t.otherCurrencies, 0);
});

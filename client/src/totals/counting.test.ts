import assert from "node:assert/strict";
import { test } from "node:test";
import type { Categorised, Category, Group, Transaction } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import { countedRows, monthlySums } from "./counting.ts";
import { totalsTable } from "./table.ts";
import type { Line } from "./table.ts";

const category = (id: string, group: Group): Category => ({ id, name: id, description: "", group });
const categories: Category[] = [
  category("rent", "fixed-costs"),
  category("groceries", "day-to-day"),
  category("shared", "between-us"),
  category("tax", "not-spending"),
  category("salary", "income"),
];

const MARK = {
  transaction: { account: "joint", source: "api" as const, id: "x" },
  by: "mila",
  at: "x",
};

let counter = 0;
const row = (
  date: string,
  amount: number,
  categorised: Categorised | string | null,
  extra: { currency?: string; oneOff?: boolean } = {},
): Row => ({
  oneOff: extra.oneOff === true ? MARK : null,
  transaction: {
    account: "joint",
    source: "api",
    id: `t${++counter}`,
    date,
    amount,
    currency: extra.currency ?? "EUR",
    counterparty_name: null,
    counterparty_account: null,
    description: "",
  } as Transaction,
  categorised:
    typeof categorised === "string" || categorised === null
      ? { own: false, category: categorised, why: { kind: "none" } }
      : categorised,
});
const own = (date: string, amount: number, extra: { oneOff?: boolean } = {}): Row =>
  row(date, amount, { own: true }, extra);

const months = ["2026-10", "2026-11", "2026-12"];

const rows = (marked: boolean): Row[] => [
  row("2026-10-25", 300000, "salary"),
  row("2026-11-25", 300000, "salary"),
  row("2026-12-25", 310000, "salary"),
  row("2026-10-03", -6000, "groceries"),
  row("2026-11-04", -4000, "groceries", { oneOff: marked }),
  row("2026-11-12", 1500, "groceries"),
  row("2026-10-01", -90000, "rent"),
  row("2026-11-01", -90000, "rent"),
  row("2026-12-01", -90000, "rent"),
  row("2026-10-09", 5000, "shared"),
  row("2026-11-09", -2000, "shared"),
  row("2026-12-09", -3000, "shared"),
  row("2026-12-10", -50000, "tax"),
  own("2026-11-15", -20000),
  row("2026-12-11", -700, null),
  row("2026-12-12", -900, "groceries", { currency: "GBP" }),
];

const cell = (lines: Line[], kind: string, key?: string): number[] => {
  const found = lines.find((l) => l.kind === kind && (key === undefined || l.key === key));
  assert.ok(found, `no line ${kind}`);
  return found.cells.map((c) => c ?? 0);
};

for (const leaveOutOneOffs of [false, true]) {
  test(`the sums per month are the totals' own lines (one-offs left out: ${leaveOutOneOffs})`, () => {
    const input = rows(true);
    const table = totalsTable({
      rows: input,
      categories,
      columns: months,
      averaged: months,
      earliest: "2026-10",
      leaveOutOneOffs,
    });
    const monthly = monthlySums({ rows: input, categories, months, leaveOutOneOffs });
    assert.deepEqual(
      monthly.months.map((m) => m.income),
      cell(table.lines, "group", "income"),
    );
    assert.deepEqual(
      monthly.months.map((m) => m.spending),
      cell(table.lines, "spending"),
    );
    assert.deepEqual(
      monthly.months.map((m) => m.moneyIn),
      cell(table.lines, "in"),
    );
    assert.deepEqual(
      monthly.months.map((m) => m.moneyOut),
      cell(table.lines, "out"),
    );
    assert.deepEqual(
      monthly.months.map((m) => m.month),
      months,
    );
    assert.equal(monthly.otherCurrencies, 1);
    assert.equal(monthly.hasUncategorised, true);
    assert.equal(monthly.oneOffs.length, 1);
  });
}

test("a month with nothing is all zeros, in the order given", () => {
  const monthly = monthlySums({
    rows: [row("2026-10-25", 300000, "salary")],
    categories,
    months: ["2026-09", "2026-10"],
    leaveOutOneOffs: false,
  });
  assert.deepEqual(monthly.months[0], {
    month: "2026-09",
    income: 0,
    spending: 0,
    moneyIn: 0,
    moneyOut: 0,
  });
  assert.equal(monthly.months[1]?.income, 300000);
});

test("the one-offs are listed whether or not they are left out, and only those a total would count", () => {
  const input: Row[] = [
    row("2026-11-04", -4000, "groceries", { oneOff: true }),
    row("2026-11-05", 50000, "salary", { oneOff: true }),
    row("2026-11-06", -300, null, { oneOff: true }),
    own("2026-11-07", -1000, { oneOff: true }),
    row("2026-11-08", -2000, "tax", { oneOff: true }),
    row("2026-11-09", -500, "groceries", { oneOff: true, currency: "GBP" }),
    row("2026-09-09", -500, "groceries", { oneOff: true }),
  ];
  for (const leaveOutOneOffs of [false, true]) {
    const counted = countedRows({
      rows: input,
      categories,
      months: new Set(["2026-11"]),
      leaveOutOneOffs,
    });
    assert.deepEqual(
      counted.oneOffs.map((c) => [c.key, c.group]),
      [
        ["groceries", "day-to-day"],
        ["salary", "income"],
        ["uncategorised", null],
      ],
    );
    assert.equal(
      counted.counted.some((c) => c.key === "groceries"),
      !leaveOutOneOffs,
    );
  }
});

test("between us carries its direction", () => {
  const counted = countedRows({
    rows: [
      row("2026-11-01", 5000, "shared"),
      row("2026-11-02", -2000, "shared"),
      row("2026-11-03", -100, "groceries"),
    ],
    categories,
    months: new Set(["2026-11"]),
    leaveOutOneOffs: false,
  });
  assert.deepEqual(
    counted.counted.map((c) => c.direction),
    ["in", "out", null],
  );
});

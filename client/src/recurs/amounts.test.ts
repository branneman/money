import assert from "node:assert/strict";
import { test } from "node:test";
import type { Category, Transaction } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import { transactionKey } from "@money/shared";
import { categoryYears, lastTwelve } from "./amounts.ts";

const categories: Category[] = [{ id: "home", name: "Home", description: "", group: "irregular" }];
const NOW = new Date(2026, 11, 29);

let counter = 0;
const row = (
  date: string,
  amount: number,
  extra: { oneOff?: boolean; category?: string } = {},
): Row => ({
  oneOff:
    extra.oneOff === true
      ? { transaction: { account: "joint", source: "api", id: "x" }, by: "mila", at: "x" }
      : null,
  transaction: {
    account: "joint",
    source: "api",
    id: `t${String(++counter).padStart(4, "0")}`,
    date,
    amount,
    currency: "EUR",
    counterparty_name: "Shop",
    counterparty_account: null,
    description: "",
  } as Transaction,
  categorised: {
    own: false,
    category: extra.category ?? "home",
    why: { kind: "none" },
  },
});
const years = (rows: Row[], leaveOut = new Set<string>()) =>
  categoryYears({ rows, categories, category: "home", leaveOut, now: NOW });

const anchor = (rows: Row[]) => new Set(rows.map((r) => transactionKey(r.transaction)));

test("the average of 2023 to 2025 leaves a one-off out", () => {
  const rows = [
    row("2023-01-10", -30000),
    row("2024-02-10", -60000),
    row("2025-03-10", -90000),
    row("2025-04-10", -500000, { oneOff: true }),
  ];
  const result = years(rows);
  assert.deepEqual(result.basisYears, [2025, 2024, 2023]);
  assert.equal(result.average, 60000);
  assert.equal(result.leftOutOneOffs.length, 1);
  assert.equal(result.leftOutOneOffs[0]?.transaction.amount, -500000);
  assert.equal(result.fallback, false);
  assert.deepEqual(
    result.years.map((y) => [y.year, y.cents, y.count]),
    [
      [2025, 90000, 1],
      [2024, 60000, 1],
      [2023, 30000, 1],
    ],
  );
});

test("a set starting in March 2023 averages 2024 and 2025 only", () => {
  const rows = [row("2023-03-10", -99900), row("2024-05-10", -20000), row("2025-05-10", -40000)];
  const result = years(rows);
  assert.deepEqual(result.basisYears, [2025, 2024]);
  assert.equal(result.average, 30000);
});

test("a set starting in 2026 falls back to the last 12 months and says so", () => {
  const rows = [row("2026-02-10", -12000), row("2026-11-10", -24000), row("2026-12-05", -99900)];
  const result = years(rows);
  assert.equal(result.fallback, true);
  assert.deepEqual(result.basisYears, []);
  assert.equal(result.average, 36000);
  assert.equal(lastTwelve(rows, NOW), 36000);
});

test("a payment of a series on the list is left out of its category", () => {
  const payments = [row("2024-02-10", -10000), row("2025-02-10", -10000)];
  const rows = [row("2024-01-05", -50000), ...payments];
  const result = years(rows, anchor(payments));
  assert.equal(result.average, 25000);
  assert.equal(result.leftOutSeries, 2);
});

test("the months are those holding a fifth or more, empty for a spread category", () => {
  const lumpy = [
    row("2024-02-10", -50000),
    row("2024-07-10", -50000),
    row("2025-02-10", -50000),
    row("2025-07-10", -50000),
    row("2025-09-10", -2000),
  ];
  assert.deepEqual(years(lumpy).months, ["02", "07"]);
  const spread = Array.from({ length: 12 }, (_, i) =>
    row(`2025-${String(i + 1).padStart(2, "0")}-10`, -1000),
  );
  assert.deepEqual(years([row("2024-01-02", -1000), ...spread]).months, []);
});

test("the last twelve leaves out this month and one-offs", () => {
  const rows = [
    row("2025-11-30", -999),
    row("2025-12-01", -1000),
    row("2026-11-30", -2000),
    row("2026-12-02", -4000),
    row("2026-06-01", -8000, { oneOff: true }),
    row("2026-05-01", 500),
  ];
  assert.equal(lastTwelve(rows, NOW), 2500);
});

test("the year so far is kept out of the average and carries its own rows", () => {
  const rows = [
    row("2024-02-10", -60000),
    row("2025-03-10", -90000),
    row("2026-03-10", -20000),
    row("2026-11-10", -30000),
    row("2026-02-10", -9000, { oneOff: true }),
  ];
  const result = years(rows);
  assert.deepEqual(
    result.soFar && [result.soFar.year, result.soFar.cents, result.soFar.count],
    [2026, 50000, 2],
  );
  assert.equal(result.soFar?.rows.length, 2);
  assert.equal(
    result.years.some((y) => y.year === 2026),
    false,
  );
  assert.equal(years([row("2025-03-10", -90000)]).soFar, null);
});

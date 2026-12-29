import assert from "node:assert/strict";
import { test } from "node:test";
import type { Category, Group, Transaction } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import { findSeries, perYear, rhythmMonths } from "./series.ts";

const category = (id: string, group: Group, extra: Partial<Category> = {}): Category => ({
  id,
  name: id,
  description: "",
  group,
  ...extra,
});
const categories: Category[] = [
  category("home", "fixed-costs"),
  category("old-home", "fixed-costs", { merged_into: "home" }),
  category("salary", "income"),
  category("shared", "between-us"),
  category("tax", "not-spending"),
  category("old-tax", "fixed-costs", { merged_into: "tax" }),
];
const NOW = new Date(Date.UTC(2026, 11, 29));

let counter = 0;
const row = (
  date: string,
  amount: number,
  extra: {
    who?: string | null;
    category?: string | null;
    own?: boolean;
    oneOff?: boolean;
    currency?: string;
  } = {},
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
    currency: extra.currency ?? "EUR",
    counterparty_name: extra.who === undefined ? "Acme Ltd" : extra.who,
    counterparty_account: null,
    description: "",
  } as Transaction,
  categorised: {
    own: extra.own === true,
    category: extra.category === undefined ? null : extra.category,
    why: { kind: "none" },
  },
});
const find = (rows: Row[]) => findSeries({ rows, categories, now: NOW });
const dates = (...d: string[]) => d;
const monthly = (n: number, amount = -1000, extra = {}): Row[] =>
  Array.from({ length: n }, (_, i) =>
    row(`2026-${String(i + 1).padStart(2, "0")}-01`, amount, extra),
  );

test("a monthly series on the 1st, weekends moved to Monday, is one monthly series", () => {
  const rows = dates(
    "2026-06-01",
    "2026-07-01",
    "2026-08-03",
    "2026-09-01",
    "2026-10-01",
    "2026-11-02",
  ).map((d) => row(d, -1000));
  const found = find(rows);
  assert.equal(found.length, 1);
  assert.equal(found[0].rhythm, "monthly");
  assert.equal(found[0].payments.length, 6);
  assert.equal(found[0].next, "2026-12");
  assert.equal(found[0].name, "Acme Ltd");
});

test("yearly payments 364 and 367 days apart are yearly", () => {
  const found = find(dates("2023-01-10", "2024-01-09", "2025-01-10").map((d) => row(d, -50000)));
  assert.deepEqual(
    found.map((s) => s.rhythm),
    ["yearly"],
  );
});

test("a one-off of a similar amount between yearly payments is left out", () => {
  const rows = [
    row("2022-03-01", -50000),
    row("2022-09-15", -51000),
    row("2023-03-01", -50000),
    row("2024-03-01", -50000),
    row("2025-03-01", -50000),
  ];
  const found = find(rows);
  assert.equal(found.length, 1);
  assert.equal(found[0].payments.length, 4);
  assert.ok(!found[0].payments.includes(rows[1]));
});

test("two yearly costs at one counterparty at 310 and 780 are two series", () => {
  const rows = [2023, 2024, 2025].flatMap((y) => [
    row(`${y}-02-01`, -31000),
    row(`${y}-02-03`, -78000),
  ]);
  const found = find(rows);
  assert.equal(found.length, 2);
  assert.deepEqual(
    found.map((s) => s.latest.transaction.amount).sort((a, b) => a - b),
    [-78000, -31000],
  );
});

test("a price rising 4% a year for 7 years stays one series and change names the latest rise", () => {
  const rows = Array.from({ length: 7 }, (_, i) =>
    row(`${2019 + i}-05-01`, -Math.round(10000 * 1.04 ** i)),
  );
  const found = find(rows);
  assert.equal(found.length, 1);
  assert.equal(found[0].rhythm, "yearly");
  const change = found[0].change!;
  assert.equal(change.at, rows[6]);
  assert.equal(change.before, -rows[5].transaction.amount);
});

test("change is null when the amount never changed", () => {
  assert.equal(find(monthly(5))[0].change, null);
});

test("weekly groceries at one shop are no series", () => {
  const rows = Array.from({ length: 30 }, (_, i) => {
    const d = new Date(Date.UTC(2026, 0, 1 + i * 7)).toISOString().slice(0, 10);
    return row(d, -4000);
  });
  assert.deepEqual(find(rows), []);
});

test("a yearly pair at a shop visited often, with other amounts between, is no series", () => {
  const rows = [
    row("2024-03-10", -11900),
    row("2024-06-02", -2500),
    row("2024-09-14", -4200),
    row("2024-12-01", -800),
    row("2025-03-12", -11900),
  ];
  assert.deepEqual(find(rows), []);
});

test("two yearly costs at one counterparty are two series although each lies between the other's", () => {
  const rows = [2022, 2023, 2024, 2025].flatMap((y) => [
    row(`${y}-02-01`, -31000),
    row(`${y}-08-03`, -78000),
  ]);
  assert.equal(find(rows).length, 2);
});

test("a long yearly chain with one unrelated payment between is still one series", () => {
  const rows = [
    row("2021-03-01", -50000),
    row("2022-03-01", -50000),
    row("2022-09-15", -1500),
    row("2023-03-01", -50000),
    row("2024-03-01", -50000),
  ];
  const found = find(rows);
  assert.equal(found.length, 1);
  assert.equal(found[0].payments.length, 4);
});

test("a four-payment yearly chain with two other-amount payments between is no series", () => {
  const rows = [
    row("2021-03-01", -50000),
    row("2022-03-01", -50000),
    row("2022-06-15", -1500),
    row("2022-09-15", -2500),
    row("2023-03-01", -50000),
    row("2024-03-01", -50000),
  ];
  assert.deepEqual(find(rows), []);
});

test("a monthly series is never also read as quarterly or yearly", () => {
  assert.deepEqual(
    find(monthly(12)).map((s) => s.rhythm),
    ["monthly"],
  );
});

test("3 monthly payments are not a series, 4 are", () => {
  assert.equal(find(monthly(3)).length, 0);
  assert.equal(find(monthly(4)).length, 1);
});

test("1 yearly payment is not a series, 2 are", () => {
  assert.equal(find([row("2025-01-01", -5000)]).length, 0);
  assert.equal(find([row("2025-01-01", -5000), row("2026-01-01", -5000)]).length, 1);
});

test("a monthly series whose last payment is four months ago has ended", () => {
  const found = find(
    dates("2026-05-01", "2026-06-01", "2026-07-01", "2026-08-03").map((d) => row(d, -1000)),
  );
  assert.equal(found[0].ended, true);
  assert.equal(found[0].next, "2026-09");
  assert.equal(find(monthly(12))[0].ended, false);
});

test("ended is read against half the rhythm after the next month starts", () => {
  const quarterly = dates("2026-01-05", "2026-04-05", "2026-07-05").map((d) => row(d, -9000));
  // next 2026-10; deadline 2026-11-16
  assert.equal(
    findSeries({ rows: quarterly, categories, now: new Date(Date.UTC(2026, 10, 16)) })[0].ended,
    false,
  );
  assert.equal(
    findSeries({ rows: quarterly, categories, now: new Date(Date.UTC(2026, 10, 17)) })[0].ended,
    true,
  );
});

test("what is not read", () => {
  const rows = [
    ...monthly(5, -1000, { category: "salary" }),
    ...monthly(5, -1000, { category: "shared" }),
    ...monthly(5, -1000, { category: "tax" }),
    ...monthly(5, -1000, { category: "old-tax" }),
    ...monthly(5, 1000),
    ...monthly(5, -1000, { currency: "USD" }),
    ...monthly(5, -1000, { own: true }),
    ...monthly(5, -1000, { oneOff: true }),
    ...monthly(5, -1000, { who: null }),
    ...monthly(5, -1000, { who: "  " }),
  ];
  assert.deepEqual(find(rows), []);
});

test("a merged category is read as its group, and uncategorised is read", () => {
  assert.equal(find(monthly(5, -1000, { category: "old-home" })).length, 1);
  assert.equal(find(monthly(5, -1000, { category: null })).length, 1);
});

test("anchors hold the newest 12, newest first, and new payments keep the old anchors", () => {
  const dateOf = (i: number) => {
    const y = 2024 + Math.floor(i / 12);
    return `${y}-${String((i % 12) + 1).padStart(2, "0")}-01`;
  };
  const rows = Array.from({ length: 15 }, (_, i) => row(dateOf(i), -1000));
  const before = find(rows.slice(0, 14))[0];
  const after = find(rows)[0];
  assert.equal(after.anchors.length, 12);
  assert.equal(after.anchors[0].id, rows[14].transaction.id);
  assert.equal(after.anchors[11].id, rows[3].transaction.id);
  const ids = new Set(after.anchors.map((a) => a.id));
  assert.ok(before.anchors.slice(0, 11).every((a) => ids.has(a.id)));
});

test("series are ordered by latest payment, newest first", () => {
  const a = monthly(5, -1000, { who: "Alpha" });
  const b = dates("2026-01-01", "2026-02-01", "2026-03-01", "2026-04-01").map((d) =>
    row(d, -2000, { who: "Beta" }),
  );
  assert.deepEqual(
    find([...b, ...a]).map((s) => s.name),
    ["Alpha", "Beta"],
  );
});

test("perYear and rhythmMonths", () => {
  assert.deepEqual(
    ["monthly", "quarterly", "half-yearly", "yearly"].map((r) => perYear(r as never)),
    [12, 4, 2, 1],
  );
  assert.deepEqual(
    ["monthly", "quarterly", "half-yearly", "yearly"].map((r) => rhythmMonths(r as never)),
    [1, 3, 6, 12],
  );
});

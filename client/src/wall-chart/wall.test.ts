import assert from "node:assert/strict";
import { test } from "node:test";
import type { Transaction } from "@money/shared";
import type { CountedRow } from "../totals/counting.ts";
import { totalsKeptOf } from "../totals/kept.ts";
import { monthsBetween } from "../totals/months.ts";
import {
  totalsForYear,
  wallAll,
  wallAverages,
  wallFinding,
  wallKey,
  wallMonths,
  wallOneOffs,
  wallYears,
  readoutOneOffs,
} from "./wall.ts";
import type { WallMonth } from "./wall.ts";

const series = (from: string, cameIn: number[], wentOut: number[]): WallMonth[] =>
  monthsBetween(from, `2025-${String(cameIn.length).padStart(2, "0")}`).map((month, i) => ({
    month,
    cameIn: cameIn[i],
    wentOut: wentOut[i],
  }));

test("came in is income and money in from the other lenses; went out is spending and money out", () => {
  const monthly = {
    months: [
      { month: "2025-01", income: 300000, spending: 210000, moneyIn: 20000, moneyOut: 5000 },
    ],
    oneOffs: [],
    otherCurrencies: 0,
    hasUncategorised: false,
  };
  assert.deepEqual(wallMonths(monthly), [{ month: "2025-01", cameIn: 320000, wentOut: 215000 }]);
});

test("the averages start at the twelfth month, and fewer than twelve have none", () => {
  const flat = (n: number): WallMonth[] =>
    monthsBetween("2025-01", "2025-12")
      .slice(0, n)
      .map((month) => ({ month, cameIn: 1, wentOut: 2 }));
  assert.equal(wallAverages(flat(11)), null);
  const twelve = wallAverages(flat(12));
  assert.deepEqual(twelve?.cameIn, [...new Array<null>(11).fill(null), 1]);
  assert.deepEqual(twelve?.wentOut, [...new Array<null>(11).fill(null), 2]);
  const thirteen = monthsBetween("2025-01", "2026-01").map((month, i) => ({
    month,
    cameIn: (i + 1) * 100,
    wentOut: 0,
  }));
  assert.equal(wallAverages(thirteen)?.cameIn[12], 750);
});

test("the finding is the run of months up to the latest", () => {
  const six = (a: number[], b: number[]) => series("2025-01", a, b);
  let m = six([5, 5, 1, 6, 6, 6], [4, 4, 4, 3, 3, 3]);
  assert.deepEqual(wallFinding(m, null), { averaged: false, more: "in", since: "2025-04" });
  m = six([5, 1, 1], [4, 4, 4]);
  assert.deepEqual(wallFinding(m, null), { averaged: false, more: "out", since: "2025-02" });
  m = six([4, 4], [3, 4]);
  assert.equal(wallFinding(m, null).more, "in");
  m = six([0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(wallFinding(m, null), { averaged: false, more: "in", since: null });

  m = six([0, 0, 0, 0, 0, 0], [0, 0, 0, 0, 0, 0]);
  assert.deepEqual(
    wallFinding(m, {
      cameIn: [null, null, 5, 1, 6, 6],
      wentOut: [null, null, 4, 4, 3, 3],
    }),
    { averaged: true, more: "in", since: "2025-05" },
  );
  m = six([0, 0, 0], [0, 0, 0]);
  assert.equal(wallFinding(m, { cameIn: [null, 5, 6], wentOut: [null, 4, 4] }).since, null);
  const year = monthsBetween("2025-01", "2025-12").map((month) => ({
    month,
    cameIn: 2,
    wentOut: 1,
  }));
  assert.deepEqual(wallFinding(year, wallAverages(year)), {
    averaged: true,
    more: "in",
    since: null,
  });
  assert.throws(() => wallFinding([], null));
});

let counter = 0;
const counted = (
  month: string,
  amount: number,
  group: CountedRow["group"],
  extra: { note?: string; name?: string | null; direction?: "in" | "out" } = {},
): CountedRow => ({
  month,
  key: group ?? "uncategorised",
  group,
  direction: extra.direction ?? null,
  row: {
    transaction: {
      account: "joint",
      source: "api",
      id: `t${++counter}`,
      date: `${month}-10`,
      amount,
      currency: "EUR",
      counterparty_name: extra.name ?? null,
      counterparty_account: null,
      description: "",
    } as Transaction,
    categorised: { own: false, category: null, why: { kind: "none" } },
    oneOff: {
      transaction: { account: "joint", source: "api", id: "x" },
      by: "mila",
      at: "x",
      ...(extra.note === undefined ? {} : { note: extra.note }),
    },
  },
});

test("a one-off is on the line its money is in, and uncategorised is on none", () => {
  const months = ["2025-01", "2025-02"];
  const found = wallOneOffs(
    [
      counted("2025-01", -89000, "day-to-day", { note: "New washing machine" }),
      counted("2025-01", 50000, "income", { name: "Example Employer" }),
      counted("2025-02", -1000, "between-us", { direction: "out" }),
      counted("2025-02", -700, null),
    ],
    months,
  );
  assert.deepEqual(
    found.map((o) => [o.index, o.line, o.name, o.cents]),
    [
      [0, "out", "New washing machine", 89000],
      [0, "in", "Example Employer", 50000],
      [1, "out", null, 1000],
    ],
  );
  const five = wallOneOffs(
    [10, 50, 30, 20, 40].map((n) => counted("2025-01", -n, "irregular")),
    months,
  );
  const readout = readoutOneOffs(five, 0);
  assert.equal(readout.shown.length, 3);
  assert.equal(readout.more, 2);
  assert.deepEqual(
    readout.shown.map((o) => o.cents),
    [50, 40, 30],
  );
});

test("the years: a part year names its months, the current one is so far, and All counts every month", () => {
  const months = monthsBetween("2023-08", "2026-11").map((month, i) => ({
    month,
    cameIn: 1000 + i,
    wentOut: 900,
  }));
  const years = wallYears(months, "2026-12");
  assert.deepEqual(
    years.map((y) => [y.year, y.count, y.soFar]),
    [
      ["2023", 5, false],
      ["2024", 12, false],
      ["2025", 12, false],
      ["2026", 11, true],
    ],
  );
  assert.equal(years[0].first, "2023-08");
  assert.equal(years[0].last, "2023-12");
  assert.equal(years[0].kept, years[0].cameIn - years[0].wentOut);
  assert.equal(years[0].keptPerMonth, years[0].kept / 5);
  assert.equal(wallAll(months).count, 40);
});

test("a year's key opens Totals on that year, as Totals can keep it", () => {
  const cases = [
    [totalsForYear("2025", "2026-11", true, true), { end: "2025-12", month: null, leaveOut: true }],
    [
      totalsForYear("2026", "2026-11", false, false),
      { end: "2026-11", month: "2026-11", leaveOut: false },
    ],
    [
      totalsForYear("2023", "2026-11", true, false),
      { end: "2023-12", month: null, leaveOut: false },
    ],
  ] as const;
  for (const [value, expected] of cases) {
    assert.deepEqual(value, expected);
    assert.deepEqual(totalsKeptOf(value, "2026-11", "2023-08"), value);
  }
  assert.equal(wallKey("ours"), "money.wall-chart.ours");
});

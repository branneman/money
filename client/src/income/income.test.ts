import assert from "node:assert/strict";
import { test } from "node:test";
import type { Category, Transaction } from "@money/shared";
import { householdOf } from "../household.ts";
import type { CountedRow } from "../totals/counting.ts";
import { monthsBetween } from "../totals/months.ts";
import type { Row } from "../transactions/query.ts";
import {
  averageOf,
  calendarAverages,
  highestMonth,
  incomeCategories,
  incomeKey,
  incomeKind,
  incomeMonths,
  incomeOneOffs,
  incomeYears,
  lowestMonth,
  paymentsIn,
  paymentsView,
} from "./income.ts";
import type { IncomeMonth } from "./income.ts";

const months = (from: string, cents: number[]): IncomeMonth[] => {
  const [year, month] = from.split("-").map(Number);
  const last = new Date(Date.UTC(year, month - 1 + cents.length - 1, 1)).toISOString().slice(0, 7);
  return monthsBetween(from, last).map((m, i) => ({ month: m, cents: cents[i], oneOff: false }));
};
const kind = (cents: number[]) => incomeKind(cents);

test("a salary with holiday pay and a bonus month is steady", () => {
  const cents = new Array<number>(12).fill(300000);
  cents[4] = 576000;
  cents[11] = 418000;
  assert.equal(kind(cents), "steady");
});

test("a freelance income is flexible", () => {
  assert.equal(
    kind([
      210000, 380000, 290000, 450000, 330000, 215000, 400000, 360000, 250000, 300000, 420000,
      280000,
    ]),
    "flexible",
  );
});

test("only the last twelve months decide", () => {
  const freelance = [
    210000, 380000, 290000, 450000, 330000, 215000, 400000, 360000, 250000, 300000, 420000, 280000,
  ];
  const salary = new Array<number>(12).fill(300000);
  assert.equal(kind([...freelance, ...salary]), "steady");
  assert.equal(kind([...salary, ...freelance]), "flexible");
});

test("three quarters is enough, and 5% is within", () => {
  assert.equal(kind([...new Array<number>(6).fill(300000), 100000, 100000]), "steady");
  assert.equal(kind([300000, 300000, 315000]), "steady");
  assert.equal(kind([300000, 300000, 315001, 100000]), "flexible");
});

test("with fewer than three months it is neither, and no income at all is steady", () => {
  assert.equal(kind([300000, 120000]), "too-few");
  assert.equal(kind(new Array<number>(12).fill(0)), "steady");
});

test("the lowest month is the latest of a tie, and a month at €0 counts", () => {
  const shown = months("2025-01", [300000, 0, 215000, 0, 400000]);
  assert.deepEqual(lowestMonth(shown), { month: "2025-04", cents: 0, oneOff: false });
  assert.equal(highestMonth(shown).month, "2025-05");
  assert.equal(lowestMonth(months("2025-01", [0, -12000, 5])).month, "2025-02");
  assert.throws(() => lowestMonth([]));
  assert.throws(() => highestMonth([]));
});

test("the average is over every month shown", () => {
  assert.equal(averageOf(months("2025-01", [300000, 0, 300000])), 200000);
  assert.throws(() => averageOf([]));
});

const tx = (id: string, date: string, extra: Partial<Transaction> = {}): Transaction =>
  ({
    account: "joint",
    source: "api",
    id,
    date,
    amount: 100000,
    currency: "EUR",
    counterparty_name: null,
    counterparty_account: null,
    description: "",
    ...extra,
  }) as Transaction;
const row = (t: Transaction, category: string, marked = false): Row => ({
  transaction: t,
  categorised: { own: false, category, why: { kind: "none" } },
  oneOff: marked
    ? { transaction: { account: "joint", source: "api", id: t.id }, by: "mila", at: "x" }
    : null,
});

test("a month's payments are what Transactions would show", () => {
  const rows = [
    row(tx("a", "2025-08-25"), "salary"),
    row(tx("b", "2025-08-31", { currency: "GBP" }), "salary"),
    row(tx("c", "2025-07-25"), "salary"),
    row(tx("d", "2025-08-02", { amount: -90000 }), "rent"),
    row(tx("e", "2025-08-12"), "salary", true),
  ];
  const household = householdOf({ lenses: [], accountNumbers: {}, otherAccounts: {} });
  const view = paymentsView(["salary"], "2025-08", false);
  assert.equal(paymentsIn(rows, view, household), 3);
  const without = paymentsView(["salary"], "2025-08", true);
  assert.equal(paymentsIn(rows, without, household), 2);
  assert.deepEqual(without.filters.categories, ["salary"]);
  assert.equal(without.filters.from, "2025-08-01");
  assert.equal(without.filters.to, "2025-08-31");
  assert.equal(without.filters.oneOffs, "without");
  assert.equal(view.filters.oneOffs, null);
});

test("the income group's categories in use", () => {
  const category = (id: string, group: Category["group"], extra: Partial<Category> = {}) =>
    ({ id, name: id, group, ...extra }) as Category;
  assert.deepEqual(
    incomeCategories([
      category("salary", "income"),
      category("interest", "income"),
      category("old", "income", { deleted: true }),
      category("rent", "fixed-costs"),
    ]),
    ["interest", "salary"],
  );
  assert.deepEqual(incomeCategories([category("rent", "fixed-costs")]), []);
});

const oneOff = (month: string, group: CountedRow["group"]): CountedRow => ({
  month,
  key: group ?? "uncategorised",
  group,
  direction: null,
  row: row(tx("o", `${month}-10`), "salary", true),
});

test("an income one-off marks its month, and only income one-offs are counted", () => {
  const monthly = {
    months: [
      { month: "2025-07", income: 1, spending: 0, moneyIn: 0, moneyOut: 0 },
      { month: "2025-08", income: 2, spending: 0, moneyIn: 0, moneyOut: 0 },
    ],
    oneOffs: [oneOff("2025-08", "income"), oneOff("2025-08", "day-to-day")],
    otherCurrencies: 0,
    hasUncategorised: false,
  };
  assert.deepEqual(incomeMonths(monthly), [
    { month: "2025-07", cents: 1, oneOff: false },
    { month: "2025-08", cents: 2, oneOff: true },
  ]);
  assert.equal(incomeOneOffs(monthly), 1);
});

test("the years table: dashes outside the history, so far for this year, and an average per calendar month", () => {
  const shown = months("2023-08", new Array<number>(40).fill(0)).map((m, i) => ({
    ...m,
    cents: (i + 1) * 100,
  }));
  assert.equal(shown[shown.length - 1].month, "2026-11");
  const years = incomeYears(shown, "2026-12");
  assert.deepEqual(
    years.map((y) => y.year),
    ["2023", "2024", "2025", "2026"],
  );
  assert.deepEqual(
    years[0].cells.slice(0, 8).map((c) => c === null),
    [true, true, true, true, true, true, true, false],
  );
  assert.equal(years[3].cells[10]?.month, "2026-11");
  assert.equal(years[3].cells[11], null);
  assert.equal(years[3].soFar, true);
  assert.equal(years[2].soFar, false);
  assert.equal(years[3].lowest.month, "2026-01");
  assert.equal(years[3].highest.month, "2026-11");
  assert.equal(
    years[2].average,
    (years[2].cells as IncomeMonth[]).reduce((s, c) => s + c.cents, 0) / 12,
  );
  const mean = (ms: string[]) =>
    ms.reduce((s, m) => s + (shown.find((x) => x.month === m)?.cents ?? 0), 0) / ms.length;
  const averages = calendarAverages(shown);
  assert.equal(averages[7], mean(["2023-08", "2024-08", "2025-08", "2026-08"]));
  assert.equal(averages[11], mean(["2023-12", "2024-12", "2025-12"]));
  assert.equal(calendarAverages(months("2025-01", [5]))[1], null);
});

test("the key is the lens's", () => {
  assert.equal(incomeKey("mila"), "money.income.mila");
});

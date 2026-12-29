import assert from "node:assert/strict";
import { test } from "node:test";
import type { Category, RecurringCost, RecurringDocument, Transaction } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import { defaultTick, recurList } from "./list.ts";

const categories: Category[] = [
  { id: "home", name: "Home", description: "", group: "irregular" },
  { id: "gone", name: "Gone", description: "", group: "irregular", deleted: true },
  { id: "old", name: "Old", description: "", group: "irregular", merged_into: "home" },
  { id: "fun", name: "Fun", description: "", group: "irregular" },
];
const NOW = new Date(2026, 11, 29);

let counter = 0;
const row = (
  date: string,
  amount: number,
  who: string | null = "Acme Ltd",
  category: string | null = null,
): Row => ({
  oneOff: null,
  transaction: {
    account: "joint",
    source: "api",
    id: `t${String(++counter).padStart(4, "0")}`,
    date,
    amount,
    currency: "EUR",
    counterparty_name: who,
    counterparty_account: null,
    description: "",
  } as Transaction,
  categorised: { own: false, category, why: { kind: "none" } },
});
const refOf = (r: Row) => ({
  account: r.transaction.account,
  source: r.transaction.source,
  id: r.transaction.id,
});
const monthly = (who: string, amount: number, from = 1, to = 12, category: string | null = null) =>
  Array.from({ length: to - from + 1 }, (_, i) =>
    row(`2026-${String(from + i).padStart(2, "0")}-01`, amount, who, category),
  );
const yearly = (who: string, amount: number, years: number[], category: string | null = null) =>
  years.map((y) => row(`${y}-03-05`, amount, who, category));

const doc = (
  costs: RecurringCost[] = [],
  dismissed: RecurringDocument["dismissed"] = [],
): RecurringDocument => ({ version: 1, costs, dismissed });
const cost = (
  id: string,
  of: RecurringCost["of"],
  basis: RecurringCost["basis"] = "latest",
  extra: Partial<RecurringCost> = {},
): RecurringCost => ({ id, name: id, of, basis, save: true, ...extra });
const seriesCost = (id: string, rows: Row[], basis: RecurringCost["basis"] = "latest") =>
  cost(id, { series: rows.slice(-12).reverse().map(refOf) }, basis);
const list = (rows: Row[], d: RecurringDocument) =>
  recurList({ rows, categories, doc: d, now: NOW });

test("a series not answered is found; after a Yes, new payments add nothing to found", () => {
  const nov = (y: number) => row(`${y}-11-05`, -12000);
  const old = [nov(2024), nov(2025)];
  assert.equal(list(old, doc()).found.length, 1);
  const answered = doc([seriesCost("rc-aaaaaaaa", old)]);
  const rows = [...old, nov(2026)];
  const result = list(rows, answered);
  assert.deepEqual(result.found, []);
  assert.equal(result.saved.length, 1);
  assert.equal(result.saved[0].series?.payments.length, 3);
  assert.equal(result.saved[0].year, 12000);
});

test("a series split by a price jump: the part with most anchors is the cost's, the other nowhere", () => {
  const before = monthly("Acme Ltd", -1000, 1, 8);
  const after = monthly("Acme Ltd", -2000, 9, 12);
  const stored = cost("rc-aaaaaaaa", {
    series: [...after.slice(-2), ...before.slice(-6)].reverse().map(refOf),
  });
  const result = list([...before, ...after], doc([stored]));
  assert.equal(result.saved[0].series?.latest.transaction.amount, -1000);
  assert.deepEqual(result.found, []);
});

test("one series holding a cost's and a dismissal's anchors goes to the cost", () => {
  const rows = monthly("Acme Ltd", -1000, 1, 12);
  const d = doc(
    [cost("rc-aaaaaaaa", { series: [refOf(rows[11])] })],
    [{ id: "rd-aaaaaaaa", of: { series: [refOf(rows[10])] } }],
  );
  const result = list(rows, d);
  assert.equal(result.saved[0].state, "counts");
  assert.deepEqual(result.found, []);
});

test("an ended series counts nothing on latest and last-12, and counts on own", () => {
  const rows = monthly("Acme Ltd", -1000, 1, 5);
  const latest = list(rows, doc([seriesCost("rc-aaaaaaaa", rows, "latest")]));
  assert.equal(latest.saved[0].state, "ended");
  assert.equal(latest.saved[0].year, null);
  assert.equal(latest.counting, 0);
  assert.equal(latest.total, 1);
  assert.equal(latest.savedMonth, 0);
  const last12 = list(rows, doc([seriesCost("rc-aaaaaaaa", rows, "last-12")]));
  assert.equal(last12.saved[0].state, "ended");
  const own = cost("rc-aaaaaaaa", { series: rows.map(refOf) }, "own", {
    own: { amount: 5000, rhythm: "quarterly" },
  });
  const result = list(rows, doc([own]));
  assert.equal(result.saved[0].state, "counts");
  assert.equal(result.saved[0].year, 20000);
  assert.equal(result.counting, 1);
  assert.deepEqual(list(rows, doc()).found, []);
});

test("a cost whose series is gone is not found; a deleted category too, a merged one is followed", () => {
  const ghost = row("2025-01-01", -1000);
  const rows = [row("2025-05-05", -40000, "Shop", "home")];
  const result = list(
    rows,
    doc([
      cost("rc-aaaaaaaa", { series: [refOf(ghost)] }),
      cost("rc-bbbbbbbb", { category: "gone" }, "average"),
      cost("rc-cccccccc", { category: "old" }, "last-12"),
    ]),
  );
  const states = Object.fromEntries(
    result.saved.concat(result.notSaved).map((l) => [l.cost.id, l]),
  );
  assert.equal(states["rc-aaaaaaaa"].state, "not-found");
  assert.equal(states["rc-bbbbbbbb"].state, "not-found");
  assert.equal(states["rc-cccccccc"].state, "counts");
  assert.equal(result.counting, 1);
});

test("a series on the list leaves its category's year, and the category is found otherwise", () => {
  const insurance = yearly("Insurer", -30000, [2023, 2024, 2025], "home");
  const other = [row("2023-01-06", -60000, "Shop", "home")];
  const rows = [...insurance, ...other];
  const found = list(rows, doc());
  const category = found.found.find((f) => f.kind === "category");
  assert.equal(category?.kind === "category" && category.years.average, 50000);
  const answered = list(rows, doc([seriesCost("rc-aaaaaaaa", insurance)]));
  const again = answered.found.find((f) => f.kind === "category");
  assert.equal(again?.kind === "category" && again.years.average, 20000);
  assert.equal(again?.kind === "category" && again.years.leftOutSeries, 3);
});

test("found lists series by newest payment, then categories by name; answered ones are not found", () => {
  const a = monthly("Aaa", -1000, 1, 12);
  const b = monthly("Bbb", -2000, 1, 12).map((r) => ({
    ...r,
    transaction: { ...r.transaction, date: r.transaction.date.replace("-01", "-10") },
  }));
  const fun = [row("2024-02-02", -3000, "S", "fun"), row("2025-02-02", -3000, "S", "fun")];
  const home = [row("2024-02-02", -3000, "S", "home"), row("2025-02-02", -3000, "S", "home")];
  const rows = [...a, ...b, ...fun, ...home];
  const result = list(rows, doc([], [{ id: "rd-aaaaaaaa", of: { category: "fun" } }]));
  const found = result.found.map((f) => (f.kind === "series" ? f.series.name : f.category.name));
  assert.deepEqual(found, ["Bbb", "Aaa", "Home"]);
  assert.equal(result.dismissed.length, 1);
});

test("the spec's figures: eight saved costs make 8,114 a year and 676 a month", () => {
  // Years in cents, summing to 811,400; the months are summed unrounded.
  const amounts = [250000, 180000, 120000, 90000, 70000, 50000, 30000, 21400];
  const groups = amounts.map((a, i) => yearly(`Payee ${i}`, -a, [2025, 2026]));
  const rows = groups.flat();
  const costs = groups.map((g, i) => seriesCost(`rc-${String(i).padStart(8, "a")}`, g));
  const result = list(rows, doc(costs));
  assert.equal(result.counting, 8);
  assert.equal(result.savedYear, 811400);
  assert.ok(Math.abs(result.savedMonth - 811400 / 12) < 1e-6);
  assert.equal(Math.round(result.savedMonth / 100), 676);
  assert.deepEqual(
    result.saved.map((l) => l.year),
    amounts,
  );
});

test("the tick defaults to yes unless the rhythm is monthly", () => {
  assert.equal(defaultTick("monthly"), false);
  assert.equal(defaultTick("quarterly"), true);
  assert.equal(defaultTick("half-yearly"), true);
  assert.equal(defaultTick("yearly"), true);
  assert.equal(defaultTick(null), true);
});

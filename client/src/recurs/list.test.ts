import assert from "node:assert/strict";
import { test } from "node:test";
import type { Category, RecurringCost, RecurringDocument, Transaction } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import { parseRecurring } from "@money/shared";
import { costTicked } from "./editing.ts";
import { answeredCategoryIds, defaultTick, recurList } from "./list.ts";
import { reapplyRecurringChange } from "./save.ts";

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

test("two costs whose categories were merged count the spending once: the first, the other says so", () => {
  const rows = [2023, 2024, 2025].flatMap((y) => [
    row(`${y}-01-01`, -1, "x", "home"),
    row(`${y}-05-05`, -120000, "Shop", "home"),
  ]);
  const first = cost("rc-aaaaaaaa", { category: "home" }, "average");
  const second = cost("rc-bbbbbbbb", { category: "old" }, "average");
  const result = list(rows, doc([first, second]));
  const lines = Object.fromEntries(result.saved.map((l) => [l.cost.id, l]));
  assert.equal(lines["rc-aaaaaaaa"].state, "counts");
  assert.equal(lines["rc-aaaaaaaa"].year, 120001);
  assert.equal(lines["rc-bbbbbbbb"].state, "merged");
  assert.equal(lines["rc-bbbbbbbb"].year, null);
  assert.equal(lines["rc-bbbbbbbb"].under, "Home");
  assert.equal(result.savedYear, 120001);
  assert.equal(result.counting, 1);
  assert.equal(result.total, 2);
  // Whichever is first in the document counts.
  const flipped = list(rows, doc([second, first]));
  assert.equal(flipped.saved.find((l) => l.cost.id === "rc-bbbbbbbb")?.state, "counts");
  assert.equal(flipped.saved.find((l) => l.cost.id === "rc-aaaaaaaa")?.state, "merged");
});

test("the categories answered are those the stored ids resolve to, merges followed", () => {
  const answered = answeredCategoryIds(
    doc(
      [cost("rc-aaaaaaaa", { category: "old" }, "average")],
      [{ id: "rd-aaaaaaaa", of: { category: "fun" } }],
    ),
    categories,
  );
  assert.deepEqual([...answered].sort(), ["fun", "home"]);
});

const gymSeries = (rows: Row[]) => rows.slice(-12).reverse().map(refOf);

test("a cost and a dismissal on one series: a tick writes anchors the document accepts and keeps the cost", () => {
  const rows = monthly("Acme Ltd", -1500, 1, 12);
  const stored = cost("rc-aaaaaaaa", { series: rows.slice(6).reverse().map(refOf) }, "latest", {
    save: false,
  });
  const d = doc([stored], [{ id: "rd-bbbbbbbb", of: { series: rows.slice(0, 3).map(refOf) } }]);
  const line = list(rows, d).notSaved[0];
  const ticked = costTicked(line.cost, line.series, d);
  assert.equal(parseRecurring({ ...d, costs: [ticked] }).ok, true);
  const mine = { version: 1, put: [ticked], remove: [], dismiss: [], restore: [] };
  const result = reapplyRecurringChange(mine, d, { ...d, version: 2 });
  assert.ok("change" in result && result.change !== null);
  assert.deepEqual(result.dropped, []);
});

test("a dismissed monthly series stays hidden when payments resume after a gap", () => {
  const before = monthly("Gym", -1500, 1, 6).map((r) => r);
  const resumed = ["2026-09", "2026-10", "2026-11", "2026-12"].map((m) =>
    row(`${m}-01`, -1500, "Gym"),
  );
  const d = doc([], [{ id: "rd-aaaaaaaa", of: { series: gymSeries(before) } }]);
  assert.equal(list(before, d).found.length, 0);
  const result = list([...before, ...resumed], d);
  assert.deepEqual(result.found, []);
});

test("a confirmed yearly series keeps counting, at the new amount, after a rise of over 25%", () => {
  const before = yearly("Club", -10000, [2021, 2022, 2023, 2024]);
  const after = yearly("Club", -13000, [2025, 2026]);
  const d = doc([seriesCost("rc-aaaaaaaa", before)]);
  const result = list([...before, ...after], d);
  assert.deepEqual(result.found, []);
  assert.equal(result.saved[0].state, "counts");
  assert.equal(result.saved[0].year, 13000);
  assert.equal(result.saved[0].series?.payments.length, 2);
});

test("a series at the same counterparty in another rhythm is not taken over", () => {
  const before = yearly("Insurer", -30000, [2021, 2022, 2023]);
  const after = monthly("Insurer", -3000, 5, 12);
  const d = doc([], [{ id: "rd-aaaaaaaa", of: { series: gymSeries(before) } }]);
  const result = list([...before, ...after], d);
  assert.equal(result.found.length, 1);
  assert.equal(result.found[0].kind === "series" && result.found[0].series.rhythm, "monthly");
});

test("an entry with no series found at all is not extended to a later series", () => {
  const ghost = row("2025-01-01", -1000, "Gym");
  const rows = monthly("Gym", -1000, 5, 12);
  const result = list(rows, doc([], [{ id: "rd-aaaaaaaa", of: { series: [refOf(ghost)] } }]));
  assert.equal(result.found.length, 1);
});

test("an own month already past is not the next due: a hand cost steps on by its rhythm, a series falls back", () => {
  const hand = (from: string, rhythm: "yearly" | "quarterly") =>
    cost("rc-aaaaaaaa", { hand: true }, "own", { own: { amount: 1000, rhythm, from } });
  const next = (from: string, rhythm: "yearly" | "quarterly") =>
    list([], doc([hand(from, rhythm)])).saved[0].next;
  assert.deepEqual(next("2027-02", "yearly"), { month: "2027-02" });
  assert.deepEqual(next("2026-03", "yearly"), { month: "2027-03" });
  assert.deepEqual(next("2026-03", "quarterly"), { month: "2026-12" });
  const rows = yearly("Club", -10000, [2025, 2026]);
  const own = cost("rc-bbbbbbbb", { series: rows.map(refOf) }, "own", {
    own: { amount: 1000, rhythm: "quarterly", from: "2026-03" },
  });
  assert.deepEqual(list(rows, doc([own])).saved[0].next, { month: "2026-12" });
});

const homeCategory = [
  ...categories,
  { id: "hm", name: "Hm", description: "", group: "irregular" } as Category,
];
const homeRows = (rows: Row[]) => {
  const lumps = [
    row("2022-01-03", -1, "Shop", "hm"),
    row("2023-05-05", -50000, "Shop", "hm"),
    row("2024-08-17", -20000, "Shop", "hm"),
    row("2025-02-11", -90000, "Shop", "hm"),
  ];
  return [
    ...lumps,
    ...rows.map((r) => ({ ...r, categorised: { ...r.categorised, category: "hm" } })),
  ];
};
const homeCost = cost("rc-cccccccc", { category: "hm" }, "average");
const homeLine = (rows: Row[], d: RecurringDocument) =>
  recurList({ rows, categories: homeCategory, doc: d, now: NOW }).saved.find(
    (l) => l.cost.id === "rc-cccccccc",
  );

test("a dismissal of a series that resumed after a gap leaves its category's year whole", () => {
  const gap = (y: number, m: number, n: number) =>
    Array.from({ length: n }, (_, i) => {
      const k = y * 12 + m - 1 + i;
      return row(`${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}-01`, -1500, "Gym");
    });
  const first = gap(2023, 1, 12);
  const rows = homeRows([...first, ...gap(2024, 6, 31)]);
  const plain = homeLine(rows, doc([homeCost]));
  const dismissed = homeLine(
    rows,
    doc([homeCost], [{ id: "rd-aaaaaaaa", of: { series: first.slice(-12).map(refOf) } }]),
  );
  assert.equal(dismissed?.year, plain?.year);
  assert.equal(dismissed?.years?.leftOutSeries, plain?.years?.leftOutSeries);
  const found = recurList({
    rows,
    categories: homeCategory,
    doc: doc([homeCost], [{ id: "rd-aaaaaaaa", of: { series: first.slice(-12).map(refOf) } }]),
    now: NOW,
  }).found;
  assert.equal(found.filter((f) => f.kind === "series").length, 0);
});

test("a cost that took over a continuation, ticked, leaves its category as it was", () => {
  const before = yearly("Club", -10000, [2021, 2022, 2023, 2024]);
  const after = yearly("Club", -13000, [2025, 2026]);
  const rows = homeRows([...before, ...after]);
  const club = seriesCost("rc-aaaaaaaa", before);
  const d1 = doc([club, homeCost]);
  const first = recurList({ rows, categories: homeCategory, doc: d1, now: NOW });
  const line = first.saved.find((l) => l.cost.id === "rc-aaaaaaaa");
  assert.ok(line);
  const ticked = costTicked(line.cost, line.series, d1);
  const second = homeLine(rows, doc([ticked, homeCost]));
  const was = first.saved.find((l) => l.cost.id === "rc-cccccccc");
  assert.equal(second?.year, was?.year);
  assert.equal(second?.years?.leftOutSeries, was?.years?.leftOutSeries);
});

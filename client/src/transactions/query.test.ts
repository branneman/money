import assert from "node:assert/strict";
import { test } from "node:test";
import { UNCATEGORISED } from "@money/shared";
import type { Categorised, Transaction } from "@money/shared";
import { EMPTY_FILTERS, PAGE, groupRows, query, shownCount } from "./query.ts";
import type { Row } from "./query.ts";

const none: Categorised = { category: null, why: { kind: "none" } };
const row = (
  id: string,
  date: string,
  amount: number,
  extra: Partial<Transaction> = {},
  categorised: Categorised = none,
): Row => ({
  transaction: {
    account: "joint",
    source: "api",
    id,
    date,
    amount,
    counterparty_name: null,
    description: "",
    ...extra,
  } as Transaction,
  categorised,
});
const ids = (rows: readonly Row[]) => rows.map((r) => r.transaction.id);
const sort = { by: "date", descending: false } as const;

test("search finds a word in the description, ignoring case", () => {
  const rows = [
    row("a", "2025-07-01", -1, { description: "Weekly GROCERIES run" }),
    row("b", "2025-07-02", -1, { description: "rent" }),
  ];
  assert.deepEqual(ids(query(rows, { ...EMPTY_FILTERS, search: "groceries" }, sort)), ["a"]);
  assert.deepEqual(ids(query(rows, { ...EMPTY_FILTERS, search: "" }, sort)), ["a", "b"]);
});

test("search finds the counterparty name", () => {
  const rows = [row("a", "2025-07-01", -1, { counterparty_name: "Lidl" })];
  assert.deepEqual(ids(query(rows, { ...EMPTY_FILTERS, search: "LID" }, sort)), ["a"]);
});

test("search folds NFKC forms", () => {
  const rows = [
    row("a", "2025-07-01", -1, { description: "CAFE\u0301 stop" }),
    row("b", "2025-07-02", -1, { description: "other" }),
  ];
  const q = (search: string) => ids(query(rows, { ...EMPTY_FILTERS, search }, sort));
  assert.deepEqual(q("caf\u00e9"), ["a"]);
  assert.deepEqual(q("\uff53\uff54\uff4f\uff50"), ["a"]);
});

test("counterparty sort puts nulls last, descending too", () => {
  const rows = [
    row("n", "2025-07-01", -1, { counterparty_name: null }),
    row("a", "2025-07-01", -1, { counterparty_name: "alpha" }),
    row("z", "2025-07-01", -1, { counterparty_name: "Zed" }),
  ];
  assert.deepEqual(ids(query(rows, EMPTY_FILTERS, { by: "counterparty", descending: true })), [
    "z",
    "a",
    "n",
  ]);
});

test("groups with equal absolute totals are ordered by key", () => {
  const rows = [
    row("a", "2025-07-01", -100, { account: "b-acc" }),
    row("b", "2025-07-01", 100, { account: "a-acc" }),
  ];
  assert.deepEqual(
    groupRows(rows, "account").map((g) => g.key),
    ["a-acc", "b-acc"],
  );
});

test("date filter is inclusive and independent of the timezone", () => {
  const rows = [
    row("jun30", "2025-06-30", -1),
    row("jul1", "2025-07-01", -1),
    row("jul31", "2025-07-31", -1),
    row("aug1", "2025-08-01", -1),
  ];
  const filters = { ...EMPTY_FILTERS, from: "2025-07-01", to: "2025-07-31" };
  const was = process.env.TZ;
  try {
    for (const tz of ["Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
      process.env.TZ = tz;
      assert.deepEqual(ids(query(rows, filters, sort)), ["jul1", "jul31"], tz);
    }
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
});

test("account, category, how, direction and amount filters", () => {
  const hand: Categorised = { category: "c-1", why: { kind: "hand", by: "x", at: "t" } };
  const byRule: Categorised = { category: "c-2", why: { kind: "rule", ruleId: "r-1", index: 0 } };
  const rows = [
    row("a", "2025-07-01", -500, { account: "joint" }, hand),
    row("b", "2025-07-02", 1000, { account: "own" }, byRule),
    row("c", "2025-07-03", -50, { account: "own" }),
  ];
  const q = (f: Partial<typeof EMPTY_FILTERS>) =>
    ids(query(rows, { ...EMPTY_FILTERS, ...f }, sort));
  assert.deepEqual(q({ accounts: ["own"] }), ["b", "c"]);
  assert.deepEqual(q({ categories: ["c-1", null] }), ["a", "c"]);
  assert.deepEqual(q({ how: ["rule", "none"] }), ["b", "c"]);
  assert.deepEqual(q({ direction: "out" }), ["a", "c"]);
  assert.deepEqual(q({ direction: "in" }), ["b"]);
  assert.deepEqual(q({ amountMin: 500, amountMax: 500 }), ["a"]);
  assert.deepEqual(q({ amountMin: 100 }), ["a", "b"]);
});

test("sorting: ties are stable by identity, descending flips the primary key only", () => {
  const rows = [
    row("b", "2025-07-01", -1, { counterparty_name: "Zed" }),
    row("a", "2025-07-01", -1, { counterparty_name: "alpha" }),
    row("c", "2025-07-02", 5, { counterparty_name: null }),
  ];
  assert.deepEqual(ids(query(rows, EMPTY_FILTERS, sort)), ["a", "b", "c"]);
  assert.deepEqual(ids(query(rows, EMPTY_FILTERS, { by: "date", descending: true })), [
    "c",
    "a",
    "b",
  ]);
  assert.deepEqual(ids(query(rows, EMPTY_FILTERS, { by: "amount", descending: false })), [
    "a",
    "b",
    "c",
  ]);
  assert.deepEqual(ids(query(rows, EMPTY_FILTERS, { by: "counterparty", descending: false })), [
    "a",
    "b",
    "c",
  ]);
});

test("groups: keys, totals, and order", () => {
  const cat = (c: string | null): Categorised => ({ category: c, why: { kind: "none" } });
  const rows = [
    row("a", "2025-06-30", -100, { counterparty_name: "X" }, cat("c-1")),
    row("b", "2025-07-01", -300, { account: "own" }, cat(null)),
    row("c", "2025-07-02", 50, { counterparty_name: "X" }, cat("c-1")),
  ];
  const months = groupRows(rows, "month");
  assert.deepEqual(
    months.map((g) => g.key),
    ["2025-07", "2025-06"],
  );
  assert.deepEqual(
    months.map((g) => g.total),
    [-250, -100],
  );
  assert.deepEqual(
    groupRows(rows, "year").map((g) => [g.key, g.count]),
    [["2025", 3]],
  );
  assert.deepEqual(
    groupRows(rows, "category").map((g) => g.key),
    [UNCATEGORISED, "c-1"],
  );
  assert.deepEqual(
    groupRows(rows, "counterparty").map((g) => g.key),
    ["", "X"],
  );
  assert.deepEqual(
    groupRows(rows, "account").map((g) => g.key),
    ["own", "joint"],
  );
  const all = groupRows(rows, "none");
  assert.equal(all.length, 1);
  assert.equal(all[0]?.key, "");
  assert.equal(all[0]?.total, -350);
  assert.deepEqual(ids(all[0]?.rows ?? []), ["a", "b", "c"]);
  for (const by of ["month", "category", "account"] as const) {
    const g = groupRows(rows, by);
    assert.equal(
      g.reduce((s, x) => s + x.total, 0),
      -350,
    );
    assert.equal(
      g.reduce((s, x) => s + x.count, 0),
      3,
    );
  }
});

test("a group carries the one currency of all its rows, or null when they differ", () => {
  const rows = [
    row("a", "2025-07-01", -100, { currency: "EUR" }),
    row("b", "2025-07-02", -200, { currency: "EUR" }),
    row("c", "2025-06-01", -300, { currency: "EUR" }),
    row("d", "2025-06-02", -400, { currency: "GBP" }),
  ];
  assert.deepEqual(
    groupRows(rows, "month").map((g) => [g.key, g.currency]),
    [
      ["2025-07", "EUR"],
      ["2025-06", null],
    ],
  );
});

test("shownCount pages", () => {
  assert.equal(PAGE, 200);
  assert.equal(shownCount(0, 450), 200);
  assert.equal(shownCount(200, 450), 400);
  assert.equal(shownCount(400, 450), 450);
});

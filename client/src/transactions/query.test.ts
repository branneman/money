import assert from "node:assert/strict";
import { test } from "node:test";
import { UNCATEGORISED } from "@money/shared";
import type { Categorised, Transaction } from "@money/shared";
import { householdOf } from "../household.ts";
import type { Household } from "../household.ts";
import { OWN_RULE_ID } from "../rules/built-in.ts";
import {
  EMPTY_FILTERS,
  OWN_ACCOUNTS,
  PAGE,
  categoryKeyOf,
  groupRows,
  query,
  shownCount,
} from "./query.ts";
import type { Filters, Row } from "./query.ts";

const none: Categorised = { own: false, category: null, why: { kind: "none" } };
const row = (
  id: string,
  date: string,
  amount: number,
  extra: Partial<Transaction> = {},
  categorised: Categorised = none,
): Row => ({
  oneOff: null,
  transaction: {
    account: "joint",
    source: "api",
    id,
    date,
    amount,
    counterparty_name: null,
    counterparty_account: null,
    description: "",
    ...extra,
  } as Transaction,
  categorised,
});
const ids = (rows: readonly Row[]) => rows.map((r) => r.transaction.id);
const sort = { by: "date", descending: false } as const;
// A household of no accounts, where a test is not about them.
const noOwn: Household = householdOf({
  lenses: [],
  accountNumbers: {},
  savingsAccounts: [],
  otherAccounts: {},
});

test("search finds a word in the description, ignoring case", () => {
  const rows = [
    row("a", "2025-07-01", -1, { description: "Weekly GROCERIES run" }),
    row("b", "2025-07-02", -1, { description: "rent" }),
  ];
  assert.deepEqual(ids(query(rows, { ...EMPTY_FILTERS, search: "groceries" }, sort, noOwn)), ["a"]);
  assert.deepEqual(ids(query(rows, { ...EMPTY_FILTERS, search: "" }, sort, noOwn)), ["a", "b"]);
});

test("search finds the counterparty name", () => {
  const rows = [row("a", "2025-07-01", -1, { counterparty_name: "Lidl" })];
  assert.deepEqual(ids(query(rows, { ...EMPTY_FILTERS, search: "LID" }, sort, noOwn)), ["a"]);
});

test("search folds NFKC forms", () => {
  const rows = [
    row("a", "2025-07-01", -1, { description: "CAFE\u0301 stop" }),
    row("b", "2025-07-02", -1, { description: "other" }),
  ];
  const q = (search: string) => ids(query(rows, { ...EMPTY_FILTERS, search }, sort, noOwn));
  assert.deepEqual(q("caf\u00e9"), ["a"]);
  assert.deepEqual(q("\uff53\uff54\uff4f\uff50"), ["a"]);
});

test("search finds another of the person's own accounts by its key, as the table names it", () => {
  const own = householdOf({
    lenses: [
      { key: "mila", members: ["mila"], accounts: ["bnka-mila"] },
      { key: "mila+tom", members: ["mila", "tom"], accounts: ["bnka-joint"] },
    ],
    accountNumbers: { "bnka-joint": "NL00BNKA0000000001", "bnka-mila": "NL00BNKA0000000002" },
    savingsAccounts: [],
    otherAccounts: {},
  });
  const transfer = (id: string, date: string, account: string, theirs: string): Row =>
    row(id, date, -50, {
      account,
      counterparty_name: "M. Example",
      counterparty_account: theirs,
    });
  const rows = [
    transfer("mila-to-joint", "2025-07-01", "bnka-mila", "NL00 BNKA 0000 0000 01"),
    transfer("mila-to-joint-again", "2025-07-02", "bnka-mila", "nl00bnka0000000001"),
    transfer("joint-to-mila", "2025-07-03", "bnka-joint", "NL00BNKA0000000002"),
    transfer("joint-to-someone", "2025-07-04", "bnka-joint", "NL00BNKA0000000009"),
  ];
  const q = (search: string, accounts: string[] = []) =>
    ids(query(rows, { ...EMPTY_FILTERS, search, accounts }, sort, own));
  // The counterparty's key, not the account a transaction is booked on.
  assert.deepEqual(q("bnka-joint"), ["mila-to-joint", "mila-to-joint-again"]);
  assert.deepEqual(q("BNKA-MILA"), ["joint-to-mila"]);
  // With one account shown, another's key finds the transfers between the two.
  assert.deepEqual(q("bnka-joint", ["bnka-mila"]), ["mila-to-joint", "mila-to-joint-again"]);
  assert.deepEqual(q("joint", ["bnka-joint"]), []);
  // An account number that is none of the person's own has no key to find.
  assert.deepEqual(q("bnka"), ["mila-to-joint", "mila-to-joint-again", "joint-to-mila"]);
  // Without the person's accounts, only the name and the description are searched.
  assert.deepEqual(ids(query(rows, { ...EMPTY_FILTERS, search: "bnka" }, sort, noOwn)), []);
});

test("search finds the other person's account by its key", () => {
  const household = householdOf({
    lenses: [{ key: "mila", members: ["mila"], accounts: ["bnka-mila"] }],
    accountNumbers: { "bnka-mila": "NL00BNKA0000000002" },
    savingsAccounts: [],
    otherAccounts: { "bnka-tom": { owners: ["tom"], number: "NL00BNKA0000000003" } },
  });
  const rows = [
    row("to-tom", "2025-07-01", -50, {
      account: "bnka-mila",
      counterparty_name: "M. Example",
      counterparty_account: "NL00 BNKA 0000 0000 03",
    }),
    row("to-nobody", "2025-07-02", -50, {
      account: "bnka-mila",
      counterparty_name: "M. Example",
      counterparty_account: "NL00BNKA0000000009",
    }),
  ];
  const q = (search: string) => ids(query(rows, { ...EMPTY_FILTERS, search }, sort, household));
  assert.deepEqual(q("BNKA-TOM"), ["to-tom"]);
  assert.deepEqual(q("bnka"), ["to-tom"]);
});

test("counterparty sort puts nulls last, descending too", () => {
  const rows = [
    row("n", "2025-07-01", -1, { counterparty_name: null }),
    row("a", "2025-07-01", -1, { counterparty_name: "alpha" }),
    row("z", "2025-07-01", -1, { counterparty_name: "Zed" }),
  ];
  assert.deepEqual(
    ids(query(rows, EMPTY_FILTERS, { by: "counterparty", descending: true }, noOwn)),
    ["z", "a", "n"],
  );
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
      assert.deepEqual(ids(query(rows, filters, sort, noOwn)), ["jul1", "jul31"], tz);
    }
  } finally {
    if (was === undefined) delete process.env.TZ;
    else process.env.TZ = was;
  }
});

test("account, category, how, direction and amount filters", () => {
  const hand: Categorised = {
    own: false,
    category: "c-1",
    why: { kind: "hand", by: "x", at: "t" },
  };
  const byRule: Categorised = {
    own: false,
    category: "c-2",
    why: { kind: "rule", ruleId: "r-1", index: 0 },
  };
  const rows = [
    row("a", "2025-07-01", -500, { account: "joint" }, hand),
    row("b", "2025-07-02", 1000, { account: "own" }, byRule),
    row("c", "2025-07-03", -50, { account: "own" }),
  ];
  const q = (f: Partial<typeof EMPTY_FILTERS>) =>
    ids(query(rows, { ...EMPTY_FILTERS, ...f }, sort, noOwn));
  assert.deepEqual(q({ accounts: ["own"] }), ["b", "c"]);
  assert.deepEqual(q({ categories: ["c-1", null] }), ["a", "c"]);
  assert.deepEqual(q({ how: ["rule", "none"] }), ["b", "c"]);
  assert.deepEqual(q({ direction: "out" }), ["a", "c"]);
  assert.deepEqual(q({ direction: "in" }), ["b"]);
  assert.deepEqual(q({ amountMin: 500, amountMax: 500 }), ["a"]);
  assert.deepEqual(q({ amountMin: 100 }), ["a", "b"]);
});

test("a rule filter keeps what that rule categorised", () => {
  const hand: Categorised = {
    own: false,
    category: "c-1",
    why: { kind: "hand", by: "x", at: "t" },
  };
  const byRule = (ruleId: string): Categorised => ({
    own: false,
    category: "c-2",
    why: { kind: "rule", ruleId, index: 0 },
  });
  const rows = [
    row("a", "2025-07-01", -500, {}, byRule("r-1")),
    row("b", "2025-07-02", -500, {}, byRule("r-2")),
    row("c", "2025-07-03", -500, {}, hand),
    row("d", "2025-07-04", -500),
    row("e", "2025-07-05", -500, {}, byRule("r-1")),
  ];
  const q = (f: Partial<typeof EMPTY_FILTERS>) =>
    ids(query(rows, { ...EMPTY_FILTERS, ...f }, sort, noOwn));
  assert.equal(EMPTY_FILTERS.rule, null);
  assert.deepEqual(q({ rule: "r-1" }), ["a", "e"]);
  assert.deepEqual(q({ rule: "r-9" }), []);
  assert.deepEqual(q({}), ["a", "b", "c", "d", "e"]);
});

test("the built-in rule filter keeps exactly the rows between own accounts", () => {
  const own: Categorised = { own: true };
  const byRule: Categorised = {
    own: false,
    category: "c-2",
    why: { kind: "rule", ruleId: "r-1", index: 0 },
  };
  const rows = [
    row("a", "2025-07-01", -500, {}, own),
    row("b", "2025-07-02", -500, {}, byRule),
    row("c", "2025-07-03", -500),
  ];
  const q = (rule: string) => ids(query(rows, { ...EMPTY_FILTERS, rule }, sort, noOwn));
  assert.deepEqual(q(OWN_RULE_ID), ["a"]);
  assert.deepEqual(q("r-1"), ["b"]);
});

test("sorting: ties are stable by identity, descending flips the primary key only", () => {
  const rows = [
    row("b", "2025-07-01", -1, { counterparty_name: "Zed" }),
    row("a", "2025-07-01", -1, { counterparty_name: "alpha" }),
    row("c", "2025-07-02", 5, { counterparty_name: null }),
  ];
  assert.deepEqual(ids(query(rows, EMPTY_FILTERS, sort, noOwn)), ["a", "b", "c"]);
  assert.deepEqual(ids(query(rows, EMPTY_FILTERS, { by: "date", descending: true }, noOwn)), [
    "c",
    "a",
    "b",
  ]);
  assert.deepEqual(ids(query(rows, EMPTY_FILTERS, { by: "amount", descending: false }, noOwn)), [
    "a",
    "b",
    "c",
  ]);
  assert.deepEqual(
    ids(query(rows, EMPTY_FILTERS, { by: "counterparty", descending: false }, noOwn)),
    ["a", "b", "c"],
  );
});

test("groups: keys, totals, and order", () => {
  const cat = (c: string | null): Categorised => ({
    own: false,
    category: c,
    why: { kind: "none" },
  });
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
  assert.equal(PAGE, 50);
  assert.equal(shownCount(0, 120), 50);
  assert.equal(shownCount(50, 120), 100);
  assert.equal(shownCount(100, 120), 120);
});

test("a transfer between own accounts is its own key: the category filter, how and the groups", () => {
  const byRule: Categorised = {
    own: false,
    category: "c-1",
    why: { kind: "rule", ruleId: "r-1", index: 0 },
  };
  const rows = [
    row("a", "2025-07-01", -500, {}, { own: true }),
    row("b", "2025-07-02", -100, {}, byRule),
    row("c", "2025-07-03", -50),
  ];
  const q = (f: Partial<typeof EMPTY_FILTERS>) =>
    ids(query(rows, { ...EMPTY_FILTERS, ...f }, sort, noOwn));
  assert.deepEqual(q({ categories: [OWN_ACCOUNTS] }), ["a"]);
  assert.deepEqual(q({ categories: [null] }), ["c"]);
  assert.deepEqual(q({ how: ["hand", "rule", "none"] }), ["b", "c"]);
  assert.deepEqual(q({ rule: "r-1" }), ["b"]);
  assert.deepEqual(
    groupRows(rows, "category").map((g) => [g.key, ids(g.rows)]),
    [
      [OWN_ACCOUNTS, ["a"]],
      ["c-1", ["b"]],
      [UNCATEGORISED, ["c"]],
    ],
  );
  assert.equal(categoryKeyOf({ own: true }), OWN_ACCOUNTS);
  assert.equal(categoryKeyOf(byRule), "c-1");
});

test("Only one-offs keeps the marked rows, and Leave out one-offs the rest", () => {
  const marked: Row = {
    ...row("marked", "2025-07-01", -80000),
    oneOff: {
      transaction: { account: "joint", source: "api", id: "marked" },
      by: "mila",
      at: "2025-07-02T09:00:00.000Z",
    },
  };
  const rows = [
    marked,
    row("plain", "2025-07-02", -500),
    row("own", "2025-07-03", -900, {}, { own: true }),
  ];
  const q = (oneOffs: "only" | "without" | null) =>
    ids(query(rows, { ...EMPTY_FILTERS, oneOffs }, sort, noOwn));
  assert.deepEqual(q("only"), ["marked"]);
  assert.deepEqual(q("without"), ["plain", "own"]);
  assert.deepEqual(q(null), ["marked", "plain", "own"]);
});

test("a trip filter keeps exactly the rows whose why names the trip, added or on its days", () => {
  const inTrip = (tripId: string, added: boolean): Categorised => ({
    own: false,
    category: "c-holidays",
    why: { kind: "trip", tripId, added, below: null },
  });
  const hand: Categorised = {
    own: false,
    category: "c-holidays",
    why: { kind: "hand", by: "x", at: "t" },
  };
  const rows = [
    row("a", "2025-07-01", -500, {}, inTrip("t-spain2019", true)),
    row("b", "2025-07-02", -500, {}, inTrip("t-italy2021", false)),
    row("c", "2025-07-03", -500, {}, inTrip("t-spain2019", false)),
    row("d", "2025-07-04", -500, {}, hand),
    row("e", "2025-07-05", -500, { account: "mine" }, { own: true }),
  ];
  const q = (f: Partial<typeof EMPTY_FILTERS>) =>
    ids(query(rows, { ...EMPTY_FILTERS, ...f }, sort, noOwn));
  assert.equal(EMPTY_FILTERS.trip, null);
  assert.deepEqual(q({ trip: "t-spain2019" }), ["a", "c"]);
  assert.deepEqual(q({ trip: "t-gone0000" }), []);
});

test("the way it was set can be a trip", () => {
  const byTrip: Categorised = {
    own: false,
    category: "c-holidays",
    why: { kind: "trip", tripId: "t-spain2019", added: false, below: null },
  };
  const rows = [row("a", "2025-07-01", -500, {}, byTrip), row("b", "2025-07-02", -500)];
  const q = (how: ("hand" | "rule" | "trip" | "none")[]) =>
    ids(query(rows, { ...EMPTY_FILTERS, how }, sort, noOwn));
  assert.deepEqual(q(["trip"]), ["a"]);
  assert.deepEqual(q(["trip", "none"]), ["a", "b"]);
  assert.deepEqual(q(["none"]), ["b"]);
});

test("a savings filter keeps the transfers moved into, out of, or either way", () => {
  const household = householdOf({
    lenses: [{ key: "mila", members: ["mila"], accounts: ["joint", "savings"] }],
    accountNumbers: { joint: "NL00BNKA0000000001", savings: "NL00BNKA0000000009" },
    savingsAccounts: ["savings"],
    otherAccounts: {},
  });
  const own: Categorised = { own: true };
  const toSavings = { counterparty_account: "NL00BNKA0000000009" };
  const rows = [
    row("into", "2025-07-01", -500, { account: "joint", ...toSavings }, own),
    row("out", "2025-07-02", 300, { account: "joint", ...toSavings }, own),
    // The savings account's own side of the first transfer, and interest.
    row(
      "side",
      "2025-07-01",
      500,
      { account: "savings", counterparty_account: "NL00BNKA0000000001" },
      own,
    ),
    row("interest", "2025-07-03", 5, { account: "joint", ...toSavings }),
  ];
  const q = (savings: Filters["savings"]) =>
    ids(query(rows, { ...EMPTY_FILTERS, savings }, sort, household));
  assert.deepEqual(q("into"), ["into"]);
  assert.deepEqual(q("out"), ["out"]);
  assert.deepEqual(q("both"), ["into", "out"]);
  assert.deepEqual(q(null), ["into", "side", "out", "interest"]);
});

test("a payment to another lens's savings account is not moved to savings", () => {
  // Mila's current account pays the joint savings: not between her own accounts, so the
  // categoriser marks it `own: false`, and neither side of the filter counts it.
  const household = householdOf({
    lenses: [
      { key: "mila", members: ["mila"], accounts: ["current", "personal-savings"] },
      { key: "mila+tom", members: ["mila", "tom"], accounts: ["joint-savings"] },
    ],
    accountNumbers: {
      current: "NL00BNKA0000000001",
      "personal-savings": "NL00BNKA0000000003",
      "joint-savings": "NL00BNKA0000000004",
    },
    savingsAccounts: ["personal-savings", "joint-savings"],
    otherAccounts: {},
  });
  const rows = [
    row(
      "cross",
      "2025-07-01",
      -500,
      { account: "current", counterparty_account: "NL00BNKA0000000004" },
      { own: false, category: "c-1", why: { kind: "none" } },
    ),
  ];
  for (const savings of ["into", "out", "both"] as const)
    assert.deepEqual(ids(query(rows, { ...EMPTY_FILTERS, savings }, sort, household)), []);
});

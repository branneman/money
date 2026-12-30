import assert from "node:assert/strict";
import { test } from "node:test";

import { EMPTY_POTS } from "@money/shared";
import type {
  Category,
  PotsDocument,
  RecurringCost,
  SavingsMovement,
  Transaction,
} from "@money/shared";
import { recurList } from "../recurs/list.ts";
import type { Row } from "../transactions/query.ts";
import { potsState } from "./holds.ts";
import { paidSinceLastOut, suggestion } from "./suggest.ts";

const IRR = "pt-irregular1";
const NOW = new Date(2026, 11, 30);
const TODAY = "2026-12-30";

const categories: Category[] = [
  { id: "home", name: "Home", description: "", group: "irregular" },
  { id: "cover", name: "Cover", description: "", group: "irregular" },
  { id: "fun", name: "Fun", description: "", group: "irregular" },
  { id: "house", name: "House", description: "", group: "irregular", merged_into: "home" },
];

let counter = 0;
const row = (
  date: string,
  amount: number,
  who: string,
  category: string,
  extra: { account?: string; oneOff?: boolean } = {},
): Row => {
  const transaction = {
    account: extra.account ?? "joint",
    source: "api",
    id: `t${String(++counter).padStart(4, "0")}`,
    date,
    amount,
    currency: "EUR",
    counterparty_name: who,
    counterparty_account: null,
    description: "",
  } as Transaction;
  return {
    transaction,
    categorised: { own: false, category, why: { kind: "none" } },
    oneOff:
      extra.oneOff === true
        ? {
            transaction: { account: transaction.account, source: "api", id: transaction.id },
            by: "ana",
            at: "2026-11-02T10:00:00Z",
          }
        : null,
  };
};

const insurance = [2023, 2024, 2025, 2026].map((year) =>
  row(`${year}-10-20`, -12000, "Insurer", "cover"),
);
const rows: Row[] = [
  ...insurance,
  row("2026-09-15", -9000, "Hardware", "home"),
  row("2026-10-25", -15000, "Hardware", "home"),
  row("2026-10-28", 2000, "Hardware", "home"),
  // Not counted: on the savings account, on an account outside the lens, and an unticked cost.
  row("2026-10-26", -1000, "Hardware", "home", { account: "save" }),
  row("2026-10-26", -1000, "Hardware", "home", { account: "elsewhere" }),
  row("2026-10-27", -7000, "Fair", "fun"),
  // A one-off still counts.
  row("2026-11-02", -4000, "Hardware", "home", { oneOff: true }),
  row("2026-12-05", -3000, "Hardware", "home"),
];

const cost = (id: string, name: string, of: RecurringCost["of"], save = true): RecurringCost => ({
  id,
  name,
  of,
  basis: "average",
  save,
});
const recurring = {
  version: 1,
  costs: [
    {
      ...cost("rc-insure", "Insurance", {
        series: insurance.map(({ transaction: t }) => ({
          account: t.account,
          source: t.source,
          id: t.id,
        })),
      }),
      basis: "latest" as const,
    },
    // Stored under a category since merged into Home.
    cost("rc-home", "Home repairs", { category: "house" }),
    cost("rc-fun", "Fun", { category: "fun" }, false),
  ],
  dismissed: [],
};
const listed0 = recurList({ rows, categories, doc: recurring, now: NOW });
const ticked = listed0.saved;

const m = (date: string, amount: number, id: string): SavingsMovement => ({
  date,
  amount,
  ref: { account: "joint", source: "api", id },
  other: "joint",
});
const out1 = m("2026-10-30", -30000, "o1");
const out2 = m("2026-11-10", -5000, "o2");
const out3 = m("2026-11-12", -1000, "o3");
const movements = {
  save: [m("2026-09-01", 300000, "s0"), out1, out2, out3],
};
const savings = { all: ["save"], open: ["save"] };
const lensAccounts = ["joint", "save"];

const doc: PotsDocument = {
  ...EMPTY_POTS,
  version: 1,
  start: { date: "2026-10-01", holds: [{ pot: IRR, amount: 100000 }] },
  pots: [{ id: IRR, name: "Irregular costs", kind: "irregular" }],
};
const state = potsState({ doc, movements, savings, today: TODAY });
const common = {
  state,
  doc,
  ticked,
  leaveOut: listed0.leaveOut,
  rows,
  categories,
  lensAccounts,
  savings,
};

test("the ticked costs are found as What recurs lists them", () => {
  assert.deepEqual(
    ticked.map((line) => [line.cost.id, line.series !== null]).sort(),
    [
      ["rc-home", false],
      ["rc-insure", true],
    ].sort(),
  );
});

test("the first transfer out is suggested to Irregular costs from what its costs paid since the start", () => {
  assert.deepEqual(suggestion({ ...common, movement: out1 }), {
    pot: IRR,
    since: "2026-10-01",
    fromStart: true,
    // The category's spending less what came back, and the series' payment.
    total: 13000 + 12000,
    parts: [
      { name: "Home repairs", amount: 13000 },
      { name: "Insurance", amount: 12000 },
    ],
    accounts: ["joint"],
  });
});

test("a later one counts from the transfer out before it, one-offs included", () => {
  assert.deepEqual(suggestion({ ...common, movement: out2 }), {
    pot: IRR,
    since: "2026-10-30",
    fromStart: false,
    total: 4000,
    parts: [{ name: "Home repairs", amount: 4000 }],
    accounts: ["joint"],
  });
});

test("with nothing paid since the one before there is no suggestion", () => {
  assert.equal(suggestion({ ...common, movement: out3 }), null);
});

test("with no Irregular costs pot, or no start, there is no suggestion", () => {
  const own: PotsDocument = { ...doc, pots: [{ id: IRR, name: "Buffer", kind: "own" }] };
  assert.equal(suggestion({ ...common, doc: own, movement: out1 }), null);
  const closed: PotsDocument = {
    ...doc,
    pots: [{ id: IRR, name: "Irregular costs", kind: "irregular", closed: "2026-10-15" }],
  };
  assert.equal(suggestion({ ...common, doc: closed, movement: out1 }), null);
  const none = potsState({ doc: EMPTY_POTS, movements, savings, today: TODAY });
  assert.equal(suggestion({ ...common, state: none, doc: EMPTY_POTS, movement: out1 }), null);
});

test("what the costs paid since the last transfer out, to today", () => {
  assert.deepEqual(paidSinceLastOut({ ...common, today: TODAY }), {
    since: "2026-11-12",
    total: 3000,
  });
  const noneOut = potsState({ doc, movements: { save: [] }, savings, today: TODAY });
  assert.deepEqual(paidSinceLastOut({ ...common, state: noneOut, today: TODAY }), {
    since: "2026-10-01",
    total: 13000 + 12000 + 4000 + 3000,
  });
  const none = potsState({ doc: EMPTY_POTS, movements, savings, today: TODAY });
  assert.equal(paidSinceLastOut({ ...common, state: none, doc: EMPTY_POTS, today: TODAY }), null);
});

test("the payments of every series cost on the list are left out of a category, as What recurs leaves them", () => {
  // A series of Home's that is on the list but not ticked: What recurs counts its payments
  // under neither Home repairs nor the series, so the suggestion does not either.
  const gutters = [2024, 2025, 2026].map((year) => row(`${year}-10-29`, -6000, "Gutters", "home"));
  const withGutters = [...rows, ...gutters];
  const listed = {
    ...recurring,
    costs: [
      ...recurring.costs,
      {
        ...cost(
          "rc-gutter",
          "Gutters",
          {
            series: gutters.map(({ transaction: t }) => ({
              account: t.account,
              source: t.source,
              id: t.id,
            })),
          },
          false,
        ),
        basis: "latest" as const,
      },
    ],
  };
  const list = recurList({ rows: withGutters, categories, doc: listed, now: NOW });
  assert.equal(
    list.saved.find((l) => l.cost.id === "rc-gutter"),
    undefined,
  );
  const found = suggestion({
    ...common,
    rows: withGutters,
    ticked: list.saved,
    leaveOut: list.leaveOut,
    movement: out1,
  });
  assert.deepEqual(found?.parts, [
    { name: "Home repairs", amount: 13000 },
    { name: "Insurance", amount: 12000 },
  ]);
});

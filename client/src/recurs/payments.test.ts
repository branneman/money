import assert from "node:assert/strict";
import { test } from "node:test";
import type { Category, RecurringCost, Transaction } from "@money/shared";
import { householdOf } from "../household.ts";
import { EMPTY_FILTERS, query } from "../transactions/query.ts";
import type { Row } from "../transactions/query.ts";
import { recurList } from "./list.ts";
import { recursRows, withinRecurs } from "./payments.ts";

const categories: Category[] = [{ id: "home", name: "Home", description: "", group: "irregular" }];
const NOW = new Date(2026, 11, 29);
const household = householdOf({
  lenses: [],
  accountNumbers: {},
  savingsAccounts: [],
  otherAccounts: {},
});

let counter = 0;
const row = (
  date: string,
  amount: number,
  who: string,
  extra: { oneOff?: boolean; category?: string | null } = {},
): Row => ({
  oneOff:
    extra.oneOff === true
      ? { transaction: { account: "joint", source: "api", id: "x" }, by: "mila", at: "x" }
      : null,
  transaction: {
    account: "joint",
    source: "api",
    id: `p${String(++counter).padStart(4, "0")}`,
    date,
    amount,
    currency: "EUR",
    counterparty_name: who,
    counterparty_account: null,
    description: "",
  } as Transaction,
  categorised: { own: false, category: extra.category ?? null, why: { kind: "none" } },
});
const refOf = (r: Row) => ({
  account: r.transaction.account,
  source: r.transaction.source,
  id: r.transaction.id,
});
const cost = (id: string, of: RecurringCost["of"], basis: RecurringCost["basis"]) =>
  ({ id, name: id, of, basis, save: true }) as RecurringCost;

// The insurer's yearly payments sit in the category, which also has other spending, a one-off
// and a payment at a shop.
const insurance = [2023, 2024, 2025].map((y) =>
  row(`${y}-03-05`, -30000, "Insurer", { category: "home" }),
);
const others = [
  row("2023-01-06", -60000, "Shop", { category: "home" }),
  row("2024-02-06", -10000, "Shop", { category: "home" }),
  row("2024-06-06", -89000, "Washer", { category: "home", oneOff: true }),
  row("2025-02-06", -20000, "Shop", { category: "home" }),
  row("2025-09-06", -5000, "Elsewhere", { category: null }),
];
const rows = [...insurance, ...others];
const lines = (costs: RecurringCost[]) => {
  const list = recurList({
    rows,
    categories,
    doc: { version: 1, costs, dismissed: [] },
    now: NOW,
  });
  return [...list.saved, ...list.notSaved];
};
const shown = (scope: readonly Row[] | null) =>
  query(withinRecurs(rows, scope), EMPTY_FILTERS, { by: "date", descending: false }, household);
const sum = (rs: readonly Row[]) => rs.reduce((total, r) => total - r.transaction.amount, 0);

test("a series cost shows exactly the payments of its series", () => {
  const all = lines([cost("rc-aaaaaaaa", { series: insurance.map(refOf) }, "latest")]);
  const scope = recursRows(all, { cost: "rc-aaaaaaaa" });
  assert.deepEqual(
    shown(scope).map((r) => r.transaction.id),
    insurance.map((r) => r.transaction.id),
  );
});

test("a category's year shows what the year's figure is the sum of, a one-off and a listed series' payment left out", () => {
  const all = lines([
    cost("rc-aaaaaaaa", { series: insurance.map(refOf) }, "latest"),
    cost("rc-bbbbbbbb", { category: "home" }, "average"),
  ]);
  const line = all.find((l) => l.cost.id === "rc-bbbbbbbb");
  assert.ok(line?.years);
  for (const { year, cents, count } of line.years.years) {
    const filtered = shown(recursRows(all, { cost: "rc-bbbbbbbb", year }));
    assert.equal(sum(filtered), cents);
    assert.equal(filtered.length, count);
  }
  const y2024 = shown(recursRows(all, { cost: "rc-bbbbbbbb", year: 2024 }));
  assert.deepEqual(
    y2024.map((r) => r.transaction.counterparty_name),
    ["Shop"],
  );
  // The whole category cost shows every counted row of its years.
  assert.equal(sum(shown(recursRows(all, { cost: "rc-bbbbbbbb" }))), line.years.average * 3);
});

test("a category on last-12 shows the rows its figure counts", () => {
  const recent = [
    row("2026-02-06", -7000, "Shop", { category: "home" }),
    row("2026-05-06", -3000, "Shop", { category: "home" }),
    row("2026-06-06", -90000, "Washer", { category: "home", oneOff: true }),
  ];
  rows.push(...recent);
  try {
    const all = lines([cost("rc-bbbbbbbb", { category: "home" }, "last-12")]);
    assert.equal(all[0]?.year, 10000);
    assert.equal(sum(shown(recursRows(all, { cost: "rc-bbbbbbbb" }))), 10000);
  } finally {
    rows.length -= recent.length;
  }
});

test("a cost that is not on the list names no rows", () => {
  assert.equal(recursRows(lines([]), { cost: "rc-zzzzzzzz" }), null);
  assert.deepEqual(withinRecurs(rows, null), rows);
});

test("the year so far shows its own rows, and a last-12 or fallback cost shows all its rows", () => {
  const recent = [
    row("2026-02-06", -7000, "Shop", { category: "home" }),
    row("2026-12-02", -3000, "Shop", { category: "home" }),
  ];
  rows.push(...recent);
  try {
    const average = lines([cost("rc-bbbbbbbb", { category: "home" }, "average")]);
    const line = average[0];
    assert.equal(line.years?.soFar?.cents, 10000);
    assert.equal(sum(shown(recursRows(average, { cost: "rc-bbbbbbbb", year: 2026 }))), 10000);
    const last12 = lines([cost("rc-cccccccc", { category: "home" }, "last-12")]);
    const all = recursRows(last12, { cost: "rc-cccccccc" });
    assert.equal(all?.length, last12[0].shown.length);
    assert.ok((all?.length ?? 0) > 0);
  } finally {
    rows.length -= recent.length;
  }
});

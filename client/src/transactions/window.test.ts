import assert from "node:assert/strict";
import { test } from "node:test";
import type { Categorised, Transaction } from "@money/shared";
import type { Group, Row } from "./query.ts";
import { drawnGroups } from "./window.ts";

const none: Categorised = { own: false, category: null, why: { kind: "none" } };
const row = (id: string, amount: number): Row => ({
  oneOff: null,
  transaction: { account: "joint", source: "api", id, date: "2025-07-01", amount } as Transaction,
  categorised: none,
});
const group = (key: string, rows: Row[]): Group => ({
  key,
  count: rows.length,
  total: rows.reduce((sum, r) => sum + r.transaction.amount, 0),
  currency: "EUR",
  rows,
});
const ids = (groups: readonly Group[]) => groups.map((g) => g.rows.map((r) => r.transaction.id));

const a = group("a", [row("a1", -1), row("a2", -2), row("a3", -3)]);
const b = group("b", [row("b1", -10), row("b2", -20)]);

test("draws rows across groups, in order, up to the count", () => {
  assert.deepEqual(ids(drawnGroups([a, b], 4)), [["a1", "a2", "a3"], ["b1"]]);
  assert.deepEqual(ids(drawnGroups([a, b], 2)), [["a1", "a2"]]);
  assert.deepEqual(ids(drawnGroups([a, b], 100)), [
    ["a1", "a2", "a3"],
    ["b1", "b2"],
  ]);
  assert.deepEqual(drawnGroups([a, b], 0), []);
});

test("a group drawn in part keeps the count and total of the whole group", () => {
  const [first, second] = drawnGroups([a, b], 4);
  assert.equal(first?.count, 3);
  assert.equal(second?.count, 2);
  assert.equal(second?.total, -30);
  assert.equal(second?.key, "b");
});

test("a group drawn in part keeps the currency of the whole group", () => {
  const mixed: Group = { ...a, currency: null };
  const [drawn] = drawnGroups([mixed], 1);
  assert.equal(drawn?.currency, null);
  assert.equal(drawnGroups([a], 1)[0]?.currency, "EUR");
});

test("the groups it was given are left alone", () => {
  drawnGroups([a, b], 1);
  assert.equal(a.rows.length, 3);
});

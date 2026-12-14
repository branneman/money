import assert from "node:assert/strict";
import { test } from "node:test";

import { aTransaction } from "../../testing/index.ts";
import { identityOf } from "../archive/record.ts";
import type { Categorised } from "./categorise.ts";
import { preview } from "./preview.ts";

const none: Categorised = { own: false, category: null, why: { kind: "none" } };
const byRule = (category: string, ruleId = "r1"): Categorised => ({
  own: false,
  category,
  why: { kind: "rule", ruleId, index: 0 },
});

test("groups changed transactions by from and to, largest group first", () => {
  const ts = ["a", "b", "c", "d"].map((id) => aTransaction({ id }));
  const [a, b, c, d] = ts.map(identityOf) as [string, string, string, string];
  const before = new Map([
    [a, none],
    [b, none],
    [c, none],
    [d, byRule("eating-out")],
  ]);
  const after = new Map([
    [a, byRule("g")],
    [b, byRule("g")],
    [c, byRule("g")],
    [d, byRule("g")],
  ]);
  const moves = preview(ts, before, after);
  assert.deepEqual(
    moves.map((m) => [m.from, m.to, m.transactions.length]),
    [
      [null, "g", 3],
      ["eating-out", "g", 1],
    ],
  );
  assert.deepEqual(moves[0]?.transactions, ts.slice(0, 3));
});

test("the larger group comes first even when it sorts later and was met later", () => {
  const small = aTransaction({ id: "s" });
  const big = ["a", "b", "c"].map((id) => aTransaction({ id }));
  const ts = [small, ...big];
  const before = new Map([
    [identityOf(small), none],
    ...big.map((t): [string, Categorised] => [identityOf(t), byRule("eating-out")]),
  ]);
  const after = new Map(ts.map((t): [string, Categorised] => [identityOf(t), byRule("g")]));
  assert.deepEqual(
    preview(ts, before, after).map((m) => [m.from, m.transactions.length]),
    [
      ["eating-out", 3],
      [null, 1],
    ],
  );
});

test("equal size and equal from are ordered by to", () => {
  const y = aTransaction({ id: "y" });
  const x = aTransaction({ id: "x" });
  const before = new Map([
    [identityOf(y), byRule("a")],
    [identityOf(x), byRule("a")],
  ]);
  const after = new Map([
    [identityOf(y), byRule("y")],
    [identityOf(x), byRule("x")],
  ]);
  assert.deepEqual(
    preview([y, x], before, after).map((m) => m.to),
    ["x", "y"],
  );
});

test("an unchanged ruleset gives no moves", () => {
  const t = aTransaction();
  const same = new Map([[identityOf(t), byRule("g")]]);
  assert.deepEqual(preview([t], same, same), []);
});

test("a deletion moves its transactions to the next rule's category", () => {
  const t = aTransaction();
  const moves = preview(
    [t],
    new Map([[identityOf(t), byRule("g", "r1")]]),
    new Map([[identityOf(t), byRule("fun", "r2")]]),
  );
  assert.deepEqual(moves, [{ from: "g", to: "fun", transactions: [t] }]);
});

test("a transaction absent from either map is ignored", () => {
  const t = aTransaction();
  assert.deepEqual(preview([t], new Map(), new Map([[identityOf(t), byRule("g")]])), []);
  assert.deepEqual(preview([t], new Map([[identityOf(t), none]]), new Map()), []);
});

test("equal-sized groups are ordered by from then to, null first", () => {
  const ts = ["a", "b", "c"].map((id) => aTransaction({ id }));
  const [a, b, c] = ts.map(identityOf) as [string, string, string];
  const before = new Map([
    [a, byRule("z")],
    [b, none],
    [c, byRule("a")],
  ]);
  const after = new Map([
    [a, byRule("x")],
    [b, byRule("x")],
    [c, byRule("x")],
  ]);
  assert.deepEqual(
    preview(ts, before, after).map((m) => m.from),
    [null, "a", "z"],
  );
});

test("a transfer between own accounts is no move", () => {
  const t = aTransaction();
  const own = new Map<string, Categorised>([[identityOf(t), { own: true }]]);
  assert.deepEqual(preview([t], own, own), []);
  assert.deepEqual(preview([t], own, new Map([[identityOf(t), byRule("g")]])), []);
  assert.deepEqual(preview([t], new Map([[identityOf(t), none]]), own), []);
});

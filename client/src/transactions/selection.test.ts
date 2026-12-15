import assert from "node:assert/strict";
import { test } from "node:test";
import { identityOf } from "@money/shared";
import type { Categorised, Transaction } from "@money/shared";
import type { Row } from "./query.ts";
import {
  backToRules,
  currencyOf,
  handCount,
  ownCount,
  rangeToggled,
  selectedRows,
  setByHand,
  toggled,
  totalOf,
} from "./selection.ts";

const byRule: Categorised = {
  own: false,
  category: "c-a",
  why: { kind: "rule", ruleId: "r-1", index: 0 },
};
const byHand: Categorised = {
  own: false,
  category: "c-b",
  why: { kind: "hand", by: "mila", at: "2026-12-02T20:14:05Z" },
};
const row = (id: string, amount: number, categorised: Categorised, currency = "EUR"): Row => ({
  oneOff: null,
  transaction: {
    account: "joint",
    source: "api",
    id,
    date: "2025-07-01",
    amount,
    currency,
    counterparty_name: "Shop",
    description: "a description",
  } as Transaction,
  categorised,
});

const one = row("1", -100, byRule);
const two = row("2", -250, byHand);
const three = row("3", 500, byHand);

test("the selected rows are those of the result whose identity is chosen", () => {
  const chosen = new Set([identityOf(two.transaction), identityOf(three.transaction), "gone"]);
  assert.deepEqual(selectedRows([one, two, three], chosen), [two, three]);
  assert.deepEqual(selectedRows([one], chosen), []);
});

test("toggling adds an identity that is not chosen and removes one that is", () => {
  const chosen = new Set(["a", "b"]);
  assert.deepEqual(toggled(chosen, "c"), new Set(["a", "b", "c"]));
  assert.deepEqual(toggled(chosen, "a"), new Set(["b"]));
  assert.deepEqual(chosen, new Set(["a", "b"]));
});

test("a tick with shift adds every row between the anchor and the ticked row", () => {
  const order = Array.from({ length: 40 }, (_, i) => String(i));
  const span = (a: number, b: number) => order.slice(a, b + 1);
  // 5 to 15 chosen, 25 ticked, then 35 with shift: both ranges.
  const first = new Set([...span(5, 15), "25"]);
  assert.deepEqual(
    rangeToggled(order, first, "25", "35"),
    new Set([...span(5, 15), ...span(25, 35)]),
  );
  // Upwards as well as downwards.
  assert.deepEqual(rangeToggled(order, new Set(["35"]), "35", "25"), new Set(span(25, 35)));
  // Rows already chosen inside the range stay chosen.
  assert.deepEqual(
    rangeToggled(order, new Set(["10", "15", "16"]), "10", "20"),
    new Set(span(10, 20)),
  );
  assert.deepEqual(first, new Set([...span(5, 15), "25"]));
});

test("a tick with shift on a chosen row lets the whole range go", () => {
  const order = ["a", "b", "c", "d", "e"];
  assert.deepEqual(
    rangeToggled(order, new Set(["a", "b", "c", "d", "e"]), "b", "d"),
    new Set(["a", "e"]),
  );
});

test("without an anchor among the rows shown, a tick with shift ticks one row", () => {
  const order = ["a", "b", "c"];
  assert.deepEqual(rangeToggled(order, new Set(["a"]), null, "c"), new Set(["a", "c"]));
  assert.deepEqual(rangeToggled(order, new Set(["a"]), "gone", "c"), new Set(["a", "c"]));
  assert.deepEqual(rangeToggled(order, new Set(["a", "c"]), null, "c"), new Set(["a"]));
});

test("the total of rows, and their one currency", () => {
  assert.equal(totalOf([one, two, three]), 150);
  assert.equal(totalOf([]), 0);
  assert.equal(currencyOf([one, two]), "EUR");
  assert.equal(currencyOf([one, row("4", -1, byRule, "GBP")]), null);
  assert.equal(currencyOf([]), null);
});

test("setting by hand is a set entry per row, naming the transaction only", () => {
  assert.deepEqual(setByHand([one, two], 7, "c-z"), {
    version: 7,
    set: [
      { transaction: { account: "joint", source: "api", id: "1" }, category: "c-z" },
      { transaction: { account: "joint", source: "api", id: "2" }, category: "c-z" },
    ],
    clear: [],
  });
});

test("setting by hand leaves out the rows between own accounts, and counts them", () => {
  const own: Categorised = { own: true };
  const rows = [row("5", -100, own), one, row("6", 100, own)];
  assert.deepEqual(setByHand(rows, 7, "c-z"), {
    version: 7,
    set: [{ transaction: { account: "joint", source: "api", id: "1" }, category: "c-z" }],
    clear: [],
  });
  assert.equal(ownCount(rows), 2);
  assert.equal(ownCount([one, two]), 0);
});

test("back to the rules clears only the rows set by hand", () => {
  assert.deepEqual(backToRules([one, two, three], 3), {
    version: 3,
    set: [],
    clear: [
      { account: "joint", source: "api", id: "2" },
      { account: "joint", source: "api", id: "3" },
    ],
  });
  assert.equal(handCount([one, two, three]), 2);
  assert.equal(handCount([one]), 0);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { identityOf } from "@money/shared";
import type { Categorised, Transaction } from "@money/shared";
import type { Row } from "./query.ts";
import {
  backToRules,
  currencyOf,
  handCount,
  selectedRows,
  setByHand,
  toggled,
  totalOf,
} from "./selection.ts";

const byRule: Categorised = { category: "c-a", why: { kind: "rule", ruleId: "r-1", index: 0 } };
const byHand: Categorised = {
  category: "c-b",
  why: { kind: "hand", by: "mila", at: "2026-12-02T20:14:05Z" },
};
const row = (id: string, amount: number, categorised: Categorised, currency = "EUR"): Row => ({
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

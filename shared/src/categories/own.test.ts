import assert from "node:assert/strict";
import { test } from "node:test";

import type { Transaction } from "../archive/normalise.ts";
import { isBetweenOwn, ownNumbers } from "./own.ts";
import type { OwnNumbers } from "./own.ts";

const transaction = (counterpartyAccount: string | null): Transaction => ({
  account: "a",
  source: "api",
  id: "t1",
  date: "2026-01-01",
  value_date: null,
  amount: -10,
  currency: "EUR",
  counterparty_name: null,
  counterparty_account: counterpartyAccount,
  description: "",
  code: null,
  original_amount: null,
  original_currency: null,
  first_seen: "2026-01-01T00:00:00Z",
  revised: false,
});

test("a set's own numbers are the plain numbers of its accounts, those without one adding none", () => {
  const own = ownNumbers(["a", "b", "c"], {
    a: "NL00 BNKA 0000 0000 01",
    b: "nl00bnka0000000002",
  });
  assert.deepEqual([...own].sort(), [
    ["NL00BNKA0000000001", "a"],
    ["NL00BNKA0000000002", "b"],
  ]);
});

const own: OwnNumbers = new Map([
  ["NL00BNKA0000000001", "a"],
  ["NL00BNKA0000000002", "b"],
]);

test("a counterparty account is recognised however it is written", () => {
  assert.equal(isBetweenOwn(transaction("NL00 BNKA 0000 0000 02"), own), true);
  assert.equal(isBetweenOwn(transaction("nl00bnka0000000002"), own), true);
});

test("no counterparty account, or another set's number, is not between own accounts", () => {
  assert.equal(isBetweenOwn(transaction(null), own), false);
  assert.equal(isBetweenOwn(transaction("NL00BNKA0000000009"), own), false);
});

test("a booking against the account's own number is not between own accounts", () => {
  assert.equal(isBetweenOwn(transaction("NL00BNKA0000000001"), own), false);
  assert.equal(isBetweenOwn(transaction("NL00 BNKA 0000 0000 01"), own), false);
  assert.equal(isBetweenOwn(transaction("nl00bnka0000000001"), own), false);
});

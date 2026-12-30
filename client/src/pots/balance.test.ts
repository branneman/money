import assert from "node:assert/strict";
import { test } from "node:test";

import type { Check, SavingsMovement } from "@money/shared";
import { accountBalance, corrections, lensSavingsOf } from "./balance.ts";

const movement = (date: string, amount: number, id: string): SavingsMovement => ({
  date,
  amount,
  ref: { account: "save", source: "api", id },
  other: "joint",
});

const check = (id: string, date: string, balance: number, account = "save"): Check => ({
  id,
  account,
  date,
  balance,
});

const movements = [
  movement("2026-10-01", 50000, "a"),
  movement("2026-10-10", -20000, "b"),
  movement("2026-11-01", 30000, "c"),
];

test("the savings of a lens are its accounts that are savings accounts, the closed ones not open", () => {
  assert.deepEqual(
    lensSavingsOf(["joint", "save", "old"], ["save", "old", "elsewhere"], new Set(["old"])),
    { all: ["save", "old"], open: ["save"] },
  );
  assert.deepEqual(lensSavingsOf(["joint"], ["save"], new Set()), { all: [], open: [] });
});

test("with no check the balance is the sum of the movements to the day", () => {
  assert.deepEqual(corrections(movements, [], "save"), []);
  assert.equal(accountBalance(movements, [], "2026-09-30"), 0);
  assert.equal(accountBalance(movements, [], "2026-10-10"), 30000);
  assert.equal(accountBalance(movements, [], "2026-12-30"), 60000);
});

test("a check is a correction of the difference on its day", () => {
  const checks = [check("pc-aaaaaaaa", "2026-10-15", 31000)];
  const found = corrections(movements, checks, "save");
  assert.deepEqual(found, [{ check: checks[0], date: "2026-10-15", amount: 1000 }]);
  assert.equal(accountBalance(movements, found, "2026-10-14"), 30000);
  assert.equal(accountBalance(movements, found, "2026-10-15"), 31000);
  assert.equal(accountBalance(movements, found, "2026-12-30"), 61000);
});

test("two checks: each is held against the balance with the corrections before it", () => {
  const first = check("pc-bbbbbbbb", "2026-10-15", 31000);
  const second = check("pc-aaaaaaaa", "2026-11-02", 60500);
  // Given out of order: they are taken in date order.
  const found = corrections(movements, [second, first], "save");
  assert.deepEqual(found, [
    { check: first, date: "2026-10-15", amount: 1000 },
    // 30000 + 30000 + the first correction's 1000 is 61000; the bank showed 60500.
    { check: second, date: "2026-11-02", amount: -500 },
  ]);
  assert.equal(accountBalance(movements, found, "2026-11-02"), 60500);
});

test("a check of another account is not this account's", () => {
  assert.deepEqual(
    corrections(movements, [check("pc-aaaaaaaa", "2026-10-15", 0, "other")], "save"),
    [],
  );
});

test("a check that agrees is a correction of nothing", () => {
  const checks = [check("pc-aaaaaaaa", "2026-10-10", 30000)];
  assert.deepEqual(corrections(movements, checks, "save"), [
    { check: checks[0], date: "2026-10-10", amount: 0 },
  ]);
});

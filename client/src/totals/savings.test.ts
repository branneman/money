import assert from "node:assert/strict";
import { test } from "node:test";
import type { Transaction } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import { lensSavings, savingsByMonth } from "./savings.ts";

const SAVINGS_NUMBER = "NL00BNKA0000000009";
const OTHER_SAVINGS_NUMBER = "NL00BNKA0000000008";
const numbers = new Set([SAVINGS_NUMBER, OTHER_SAVINGS_NUMBER]);
const accounts = new Set(["savings", "other-savings"]);
const months = ["2026-10", "2026-11"];

const MARK = { transaction: { account: "x", source: "api" as const, id: "x" }, by: "m", at: "x" };

let counter = 0;
const transfer = (
  account: string,
  counterparty: string | null,
  date: string,
  amount: number,
  extra: { own?: boolean; currency?: string; oneOff?: boolean } = {},
): Row => ({
  oneOff: extra.oneOff === true ? MARK : null,
  transaction: {
    account,
    source: "api",
    id: `t${++counter}`,
    date,
    amount,
    currency: extra.currency ?? "EUR",
    counterparty_name: null,
    counterparty_account: counterparty,
    description: "",
  } as Transaction,
  categorised:
    extra.own === false ? { own: false, category: null, why: { kind: "none" } } : { own: true },
});

const run = (rows: Row[], leaveOut = false) =>
  savingsByMonth(rows, numbers, accounts, months, leaveOut);

test("money out of a current account to a savings account is into savings, and in is out", () => {
  const result = run([
    transfer("joint", SAVINGS_NUMBER, "2026-10-05", -20000),
    transfer("joint", SAVINGS_NUMBER, "2026-10-20", -5000),
    transfer("joint", SAVINGS_NUMBER, "2026-11-02", 7000),
  ]);
  assert.deepEqual(result.get("2026-10"), { into: 25000, out: 0 });
  assert.deepEqual(result.get("2026-11"), { into: 0, out: 7000 });
});

test("every month asked for has an entry, empty when nothing moved", () => {
  assert.deepEqual(
    [...run([]).entries()],
    [
      ["2026-10", { into: 0, out: 0 }],
      ["2026-11", { into: 0, out: 0 }],
    ],
  );
});

test("a row on the savings side is never counted, so a transfer in both sides counts once", () => {
  const result = run([
    transfer("joint", SAVINGS_NUMBER, "2026-10-05", -20000),
    // The same transfer, as the savings account's own file holds it.
    transfer("savings", "NL00BNKA0000000001", "2026-10-05", 20000),
  ]);
  assert.deepEqual(result.get("2026-10"), { into: 20000, out: 0 });
});

test("a transfer between two savings accounts is not counted", () => {
  const result = run([
    transfer("savings", OTHER_SAVINGS_NUMBER, "2026-10-05", -20000),
    transfer("other-savings", SAVINGS_NUMBER, "2026-10-05", 20000),
  ]);
  assert.deepEqual(result.get("2026-10"), { into: 0, out: 0 });
});

test("a transfer between two current accounts is not counted", () => {
  const result = run([transfer("joint", "NL00BNKA0000000001", "2026-10-05", -20000)]);
  assert.deepEqual(result.get("2026-10"), { into: 0, out: 0 });
});

test("interest is not between own accounts, so it is not moved", () => {
  const result = run([transfer("joint", SAVINGS_NUMBER, "2026-10-31", 300, { own: false })]);
  assert.deepEqual(result.get("2026-10"), { into: 0, out: 0 });
});

test("other currencies and other months are left out", () => {
  const result = run([
    transfer("joint", SAVINGS_NUMBER, "2026-10-05", -20000, { currency: "USD" }),
    transfer("joint", SAVINGS_NUMBER, "2026-09-05", -20000),
  ]);
  assert.deepEqual(result.get("2026-10"), { into: 0, out: 0 });
  assert.equal(result.has("2026-09"), false);
});

test("a one-off is counted, and left out only when asked", () => {
  const rows = [transfer("joint", SAVINGS_NUMBER, "2026-10-05", -20000, { oneOff: true })];
  assert.deepEqual(run(rows, false).get("2026-10"), { into: 20000, out: 0 });
  assert.deepEqual(run(rows, true).get("2026-10"), { into: 0, out: 0 });
});

test("a lens has savings when one of its accounts is a savings account", () => {
  const numbers = { joint: "NL00BNKA0000000001", savings: "NL00 BNKA 0000 0000 09" };
  assert.deepEqual(lensSavings(["joint", "savings"], ["savings", "elsewhere"], numbers), {
    accounts: new Set(["savings"]),
    numbers: new Set(["NL00BNKA0000000009"]),
  });
  assert.equal(lensSavings(["joint"], ["savings"], numbers), null);
});

test("a payment to another lens's savings account is not counted", () => {
  const result = run([transfer("joint", SAVINGS_NUMBER, "2026-10-05", -20000, { own: false })]);
  assert.deepEqual(result.get("2026-10"), { into: 0, out: 0 });
});

test("a lens savings account with no number has no numbers, so its lines show zeros", () => {
  const found = lensSavings(["joint", "savings"], ["savings"], { joint: "NL00BNKA0000000001" });
  assert.deepEqual(found, { accounts: new Set(["savings"]), numbers: new Set() });
});

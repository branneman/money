import assert from "node:assert/strict";
import { test } from "node:test";
import { identityOf } from "@money/shared";
import type { Transaction } from "@money/shared";
import type { Data } from "../api.ts";
import { rowsOf } from "./rows.ts";
import { storeOf } from "./store.ts";

const tx = (account: string, id: string): Transaction => ({
  account,
  source: "api",
  id,
  date: "2026-01-05",
  value_date: null,
  amount: -1000,
  currency: "EUR",
  counterparty_name: "Shop",
  counterparty_account: null,
  description: "",
  code: null,
  original_amount: null,
  original_currency: null,
  first_seen: "2026-01-05",
  revised: false,
});

const data: Data = {
  person: "ana",
  lenses: [
    { key: "ana", members: ["ana"], accounts: ["NL00A"] },
    { key: "ana+bo", members: ["ana", "bo"], accounts: ["NL00J"] },
  ],
  transactions: [tx("NL00A", "1"), tx("NL00J", "2"), tx("NL00A", "3")],
  categories: { version: 0, categories: [] },
  rules: {},
  overrides: {},
  oneOffs: {},
  trips: {},
  recurring: {},
  pots: {},
  savingsMovements: {},
  accountNumbers: {},
  savingsAccounts: [],
  closedAccounts: [],
  otherAccounts: {},
  preferences: { version: 0, defaultAccounts: {} },
};

test("rowsOf: the lens's transactions, each with its own categorisation", () => {
  const store = storeOf(data);
  const rows = rowsOf(store, data.lenses[0]);
  assert.deepEqual(
    rows.map((r) => r.transaction.id),
    ["1", "3"],
  );
  for (const r of rows) {
    assert.equal(r.categorised, store.categorised.get(identityOf(r.transaction)));
  }
});

test("rowsOf: another lens gets its own rows", () => {
  const rows = rowsOf(storeOf(data), data.lenses[1]);
  assert.deepEqual(
    rows.map((r) => r.transaction.id),
    ["2"],
  );
});

test("rowsOf: a transaction the store did not categorise is an error, not a guess", () => {
  const store = storeOf(data);
  store.categorised.delete(identityOf(data.transactions[0]));
  assert.throws(() => rowsOf(store, data.lenses[0]));
});

const markOf = (t: Transaction, by = "ana") => ({
  transaction: { account: t.account, source: t.source, id: t.id },
  by,
  at: "2026-01-06T00:00:00Z",
});

test("a row carries its lens's mark, and a transfer between own accounts never does", () => {
  const savings = { ...tx("NL00A", "4"), counterparty_account: "NL00BNKA0000000002" };
  const marked = {
    ...data,
    transactions: [tx("NL00A", "1"), tx("NL00A", "3"), savings],
    accountNumbers: { a: "NL00BNKA0000000001", s: "NL00BNKA0000000002" },
    lenses: [{ key: "ana", members: ["ana"], accounts: ["NL00A", "s"] }, data.lenses[1]],
    oneOffs: {
      ana: { version: 1, one_offs: [markOf(data.transactions[0]), markOf(savings)] },
    },
  };
  const rows = rowsOf(storeOf(marked), marked.lenses[0]);
  const byId = (id: string) => rows.find((r) => r.transaction.id === id);
  assert.deepEqual(byId("1")?.oneOff, markOf(data.transactions[0]));
  assert.equal(byId("3")?.oneOff, null);
  assert.equal(byId("4")?.categorised.own, true);
  assert.equal(byId("4")?.oneOff, null);
});

test("another set's marks are never read", () => {
  const other = {
    ...data,
    oneOffs: { "ana+bo": { version: 1, one_offs: [markOf(data.transactions[0])] } },
  };
  const rows = rowsOf(storeOf(other), other.lenses[0]);
  assert.ok(rows.every((r) => r.oneOff === null));
});

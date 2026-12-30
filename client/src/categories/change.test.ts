import assert from "node:assert/strict";
import { test } from "node:test";
import type { Category, Transaction } from "@money/shared";
import type { Data } from "../api.ts";
import { storeOf } from "../data/store.ts";
import { categoryPreview } from "./change.ts";

const cat = (id: string, name: string): Category => ({
  id,
  name,
  description: "",
  group: "day-to-day",
});
const tx = (id: string, name: string): Transaction => ({
  account: "NL00A",
  source: "api",
  id,
  date: "2026-01-05",
  value_date: null,
  amount: -100,
  currency: "EUR",
  counterparty_name: name,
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
  lenses: [{ key: "ana", members: ["ana"], accounts: ["NL00A"] }],
  transactions: [tx("1", "corner shop"), tx("2", "corner shop"), tx("3", "bakery")],
  categories: { version: 7, categories: [cat("c-food0001", "Food"), cat("c-shop0001", "Shops")] },
  rules: {
    ana: {
      version: 1,
      rules: [
        { id: "r-aaaaaaaa", category: "c-food0001", match: { counterparty_contains: ["shop"] } },
        { id: "r-bbbbbbbb", category: "c-shop0001", match: { counterparty_contains: ["bakery"] } },
      ],
    },
  },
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
const store = storeOf(data);

test("deleting a category previews where its transactions go, over every transaction", () => {
  const result = categoryPreview(store, { kind: "delete", id: "c-food0001" });
  assert.equal(result.kind, "change");
  if (result.kind !== "change") return;
  assert.deepEqual(
    result.moves.map((m) => [m.from, m.to, m.transactions.length]),
    [["c-food0001", null, 2]],
  );
  assert.equal(result.document.version, 7);
  assert.equal(result.document.categories[0]?.deleted, true);
});

test("merging previews the move into the other category", () => {
  const result = categoryPreview(store, { kind: "merge", id: "c-food0001", into: "c-shop0001" });
  assert.equal(result.kind, "change");
  if (result.kind !== "change") return;
  assert.deepEqual(
    result.moves.map((m) => [m.from, m.to, m.transactions.length]),
    [["c-food0001", "c-shop0001", 2]],
  );
});

test("an edit that does not apply is refused with its reason", () => {
  assert.deepEqual(categoryPreview(store, { kind: "delete", id: "c-nothing1" }), {
    kind: "refused",
    reason: "gone",
  });
});

test("a rename moves nothing", () => {
  const result = categoryPreview(store, {
    kind: "update",
    id: "c-food0001",
    name: "Groceries",
    description: "",
    group: "day-to-day",
  });
  assert.equal(result.kind === "change" && result.moves.length, 0);
});

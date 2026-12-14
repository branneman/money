import assert from "node:assert/strict";
import { test } from "node:test";
import type { Rule, Transaction } from "@money/shared";

import type { Data } from "../api.ts";
import { storeOf, withOverrides } from "../data/store.ts";
import { commonOverlaps, overlapsOfRule } from "./overlaps.ts";

const lens = { key: "mila", members: ["mila"], accounts: ["bnka-personal"] };

const tx = (id: string): Transaction => ({
  account: "bnka-personal",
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

const rule = (id: string, match: Rule["match"]): Rule => ({ id, category: "c-aaaaaaaa", match });
const shop = { counterparty_contains: ["shop"] };

const storeWith = (rules: Rule[]) => {
  const data: Data = {
    person: "mila",
    lenses: [lens],
    transactions: [tx("1")],
    categories: { version: 0, categories: [] },
    rules: { mila: { version: 1, rules } },
    overrides: {},
    accountNumbers: { "bnka-personal": "NL00BNKA0000000001" },
    otherAccounts: {},
    preferences: { version: 0, defaultAccounts: {} },
  };
  return storeOf(data);
};

test("only Common rules are compared", () => {
  const own = { counterparty_accounts: ["NL00BNKA0000000001"], ...shop };
  const betweenUs = storeWith([rule("r-1", own), rule("r-2", shop)]);
  assert.deepEqual(commonOverlaps(betweenUs, lens), []);
  const dated = storeWith([
    rule("r-1", { ...shop, date_from: "2026-01-01" }),
    rule("r-2", { ...shop, date_from: "2026-01-01" }),
  ]);
  assert.deepEqual(commonOverlaps(dated, lens), []);
});

test("a transaction set by hand still counts", () => {
  const store = withOverrides(storeWith([rule("r-1", shop), rule("r-2", shop)]), lens, {
    version: 1,
    overrides: [
      {
        transaction: { account: "bnka-personal", source: "api", id: "1" },
        category: "c-aaaaaaaa",
        by: "mila",
        at: "2026-01-06T10:00:00Z",
      },
    ],
  });
  const overlaps = commonOverlaps(store, lens);
  assert.equal(overlaps.length, 1);
  assert.deepEqual(
    overlaps[0].transactions.map((t) => t.id),
    ["1"],
  );
});

test("the same store and lens give the same answer", () => {
  const store = storeWith([rule("r-1", shop), rule("r-2", shop)]);
  assert.equal(commonOverlaps(store, lens), commonOverlaps(store, lens));
});

test("a rule's overlaps say which keeps them", () => {
  const overlaps = commonOverlaps(storeWith([rule("r-1", shop), rule("r-2", shop)]), lens);
  assert.deepEqual(
    overlapsOfRule(overlaps, "r-1").map(({ other, keeps }) => ({ other, keeps })),
    [{ other: "r-2", keeps: true }],
  );
  assert.deepEqual(
    overlapsOfRule(overlaps, "r-2").map(({ other, keeps }) => ({ other, keeps })),
    [{ other: "r-1", keeps: false }],
  );
  assert.deepEqual(overlapsOfRule(overlaps, "r-9"), []);
});

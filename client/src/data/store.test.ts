import assert from "node:assert/strict";
import { test } from "node:test";
import { CATEGORY_ID, RULE_ID, identityOf, type Transaction } from "@money/shared";
import type { Data } from "../api.ts";
import {
  newId,
  storeOf,
  withCategories,
  withOverrides,
  withRules,
  withSavedRules,
} from "./store.ts";

const tx = (account: string, id: string, name: string): Transaction => ({
  account,
  source: "api",
  id,
  date: "2026-01-05",
  value_date: null,
  amount: -1000,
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

const category = (id: string, name: string) => ({
  id,
  name,
  description: "",
  group: "day-to-day" as const,
});

const data: Data = {
  person: "ana",
  lenses: [
    { key: "ana", members: ["ana"], accounts: ["NL00A"] },
    { key: "ana+bo", members: ["ana", "bo"], accounts: ["NL00J"] },
  ],
  transactions: [tx("NL00A", "1", "Shop"), tx("NL00J", "2", "Shop")],
  categories: {
    version: 1,
    categories: [category("c-aaaaaaaa", "Food"), category("c-bbbbbbbb", "Fun")],
  },
  rules: {
    ana: {
      version: 1,
      rules: [
        { id: "r-aaaaaaaa", category: "c-aaaaaaaa", match: { counterparty_contains: ["shop"] } },
      ],
    },
  },
  overrides: {},
  accountNumbers: {},
  otherAccounts: {},
  preferences: { version: 0, defaultAccounts: {} },
};
const first = data.transactions[0];
const second = data.transactions[1];

test("storeOf categorises each set's transactions with that set's rules", () => {
  const store = storeOf(data);
  assert.equal(store.categorised.get(identityOf(first))?.category, "c-aaaaaaaa");
  assert.equal(store.categorised.get(identityOf(second))?.category, null);
});

test("withRules recategorises only that set", () => {
  const store = storeOf(data);
  const next = withRules(store, data.lenses[1], {
    version: 1,
    rules: [
      { id: "r-cccccccc", category: "c-bbbbbbbb", match: { counterparty_contains: ["shop"] } },
    ],
  });
  assert.equal(next.categorised.get(identityOf(second))?.category, "c-bbbbbbbb");
  assert.equal(next.categorised.get(identityOf(first)), store.categorised.get(identityOf(first)));
  assert.equal(next.data.rules["ana+bo"]?.version, 1);
  assert.equal(store.data.rules["ana+bo"], undefined);
});

const shopRules = [
  { id: "r-cccccccc", category: "c-bbbbbbbb", match: { counterparty_contains: ["shop"] } },
];
const planFor = (store: ReturnType<typeof storeOf>) => ({
  rules: shopRules,
  categorised: withRules(store, data.lenses[1], { version: 0, rules: shopRules }).categorised,
});

test("withSavedRules takes the planned categorising when the saved rules are the planned ones", () => {
  const store = storeOf(data);
  const planned = planFor(store);
  const next = withSavedRules(
    store,
    data.lenses[1],
    { version: 1, rules: [...shopRules] },
    planned,
  );
  assert.equal(
    next.categorised.get(identityOf(second)),
    planned.categorised.get(identityOf(second)),
  );
  assert.equal(next.categorised.get(identityOf(second))?.category, "c-bbbbbbbb");
  assert.equal(next.categorised.get(identityOf(first)), store.categorised.get(identityOf(first)));
  assert.equal(next.data.rules["ana+bo"]?.version, 1);
});

test("withSavedRules works the set out again when the saved rules are not the planned ones", () => {
  const store = storeOf(data);
  const theirs = [{ ...shopRules[0], category: "c-aaaaaaaa" }];
  const next = withSavedRules(store, data.lenses[1], { version: 2, rules: theirs }, planFor(store));
  assert.equal(next.categorised.get(identityOf(second))?.category, "c-aaaaaaaa");
  const unplanned = withSavedRules(store, data.lenses[1], { version: 2, rules: theirs }, null);
  assert.equal(unplanned.categorised.get(identityOf(second))?.category, "c-aaaaaaaa");
});

test("withOverrides applies a hand choice to that set only", () => {
  const store = storeOf(data);
  const next = withOverrides(store, data.lenses[0], {
    version: 1,
    overrides: [
      {
        transaction: { account: first.account, source: first.source, id: first.id },
        category: "c-bbbbbbbb",
        by: "ana",
        at: "2026-01-06T00:00:00Z",
      },
    ],
  });
  assert.equal(next.categorised.get(identityOf(first))?.category, "c-bbbbbbbb");
  assert.equal(next.categorised.get(identityOf(second)), store.categorised.get(identityOf(second)));
});

test("withCategories recategorises every set", () => {
  const store = storeOf(data);
  const next = withCategories(store, {
    version: 2,
    categories: [
      { ...category("c-aaaaaaaa", "Food"), deleted: true },
      category("c-bbbbbbbb", "Fun"),
    ],
  });
  assert.equal(next.categorised.get(identityOf(first))?.category, null);
  assert.equal(next.data.categories.version, 2);
});

test("newId makes ids the documents accept", () => {
  assert.match(
    newId("c", (b) => crypto.getRandomValues(b)),
    CATEGORY_ID,
  );
  assert.match(
    newId("r", (b) => crypto.getRandomValues(b)),
    RULE_ID,
  );
});

test("newId skips bytes of 252 and over, and refills", () => {
  let calls = 0;
  const id = newId("c", (b) => {
    // First fill: every byte biased, so nothing is taken. Second: byte i is i.
    b.fill(calls === 0 ? 255 : 0);
    if (calls > 0) for (let i = 0; i < b.length; i++) b[i] = i;
    calls++;
  });
  assert.ok(calls >= 2);
  assert.match(id, CATEGORY_ID);
  assert.equal(id.length, 14);
  assert.equal(id.slice(2), "abcdefghijkl");
});

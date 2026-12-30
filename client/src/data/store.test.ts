import assert from "node:assert/strict";
import { test } from "node:test";
import {
  CATEGORY_ID,
  CHECK_ID,
  EMPTY_POTS,
  MOVE_ID,
  POT_ID,
  RULE_ID,
  identityOf,
  type Categorised,
  type Transaction,
} from "@money/shared";
import type { Data } from "../api.ts";
import {
  newId,
  ownNumbersOf,
  storeOf,
  withCategories,
  withOneOffs,
  withOverrides,
  withRules,
  withSavedRules,
  withPots,
  withRecurring,
  withTrips,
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
// What a transaction was given, which a test here expects to be a category or uncategorised.
const categoryOf = (c: Categorised | undefined): string | null => {
  assert.ok(c !== undefined && !c.own, "expected a category or uncategorised");
  return c.category;
};
const first = data.transactions[0];
const second = data.transactions[1];

test("storeOf categorises each set's transactions with that set's rules", () => {
  const store = storeOf(data);
  assert.equal(categoryOf(store.categorised.get(identityOf(first))), "c-aaaaaaaa");
  assert.equal(categoryOf(store.categorised.get(identityOf(second))), null);
});

test("withRules recategorises only that set", () => {
  const store = storeOf(data);
  const next = withRules(store, data.lenses[1], {
    version: 1,
    rules: [
      { id: "r-cccccccc", category: "c-bbbbbbbb", match: { counterparty_contains: ["shop"] } },
    ],
  });
  assert.equal(categoryOf(next.categorised.get(identityOf(second))), "c-bbbbbbbb");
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
  assert.equal(categoryOf(next.categorised.get(identityOf(second))), "c-bbbbbbbb");
  assert.equal(next.categorised.get(identityOf(first)), store.categorised.get(identityOf(first)));
  assert.equal(next.data.rules["ana+bo"]?.version, 1);
});

test("withSavedRules works the set out again when the saved rules are not the planned ones", () => {
  const store = storeOf(data);
  const theirs = [{ ...shopRules[0], category: "c-aaaaaaaa" }];
  const next = withSavedRules(store, data.lenses[1], { version: 2, rules: theirs }, planFor(store));
  assert.equal(categoryOf(next.categorised.get(identityOf(second))), "c-aaaaaaaa");
  const unplanned = withSavedRules(store, data.lenses[1], { version: 2, rules: theirs }, null);
  assert.equal(categoryOf(unplanned.categorised.get(identityOf(second))), "c-aaaaaaaa");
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
  assert.equal(categoryOf(next.categorised.get(identityOf(first))), "c-bbbbbbbb");
  assert.equal(next.categorised.get(identityOf(second)), store.categorised.get(identityOf(second)));
});

test("withTrips recategorises only its set", () => {
  const store = storeOf(data);
  const doc = {
    version: 1,
    trips: [
      {
        id: "t-aaaaaaaa",
        name: "A week away",
        from: "2026-01-01",
        to: "2026-01-10",
        category: "c-bbbbbbbb",
        takes_from: ["uncategorised"],
        payments: [],
      },
    ],
  };
  const next = withTrips(store, data.lenses[1], doc);
  assert.deepEqual(next.categorised.get(identityOf(second)), {
    own: false,
    category: "c-bbbbbbbb",
    why: { kind: "trip", tripId: "t-aaaaaaaa", added: false, below: null },
  });
  assert.equal(next.categorised.get(identityOf(first)), store.categorised.get(identityOf(first)));
  assert.equal(next.data.trips["ana+bo"], doc);
  assert.equal(store.data.trips["ana+bo"], undefined);
});

test("withRecurring puts the lens's document in and categorises nothing again", () => {
  const store = storeOf(data);
  const doc = { version: 1, costs: [], dismissed: [] };
  const next = withRecurring(store, data.lenses[1], doc);
  assert.equal(next.data.recurring["ana+bo"], doc);
  assert.equal(store.data.recurring["ana+bo"], undefined);
  assert.equal(next.categorised, store.categorised);
});

test("withPots puts the lens's document in and categorises nothing again", () => {
  const store = storeOf(data);
  const doc = { ...EMPTY_POTS, version: 1 };
  const next = withPots(store, data.lenses[1], doc);
  assert.equal(next.data.pots["ana+bo"], doc);
  assert.equal(store.data.pots["ana+bo"], undefined);
  assert.equal(next.categorised, store.categorised);
});

test("withOneOffs puts the lens's document in and categorises nothing again", () => {
  const store = storeOf(data);
  const doc = {
    version: 1,
    one_offs: [
      {
        transaction: { account: first.account, source: first.source, id: first.id },
        by: "ana",
        at: "2026-01-06T00:00:00Z",
      },
    ],
  };
  const next = withOneOffs(store, data.lenses[0], doc);
  assert.equal(next.data.oneOffs["ana"], doc);
  assert.equal(next.categorised, store.categorised);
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
  assert.equal(categoryOf(next.categorised.get(identityOf(first))), null);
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
  assert.match(
    newId("pt", (b) => crypto.getRandomValues(b)),
    POT_ID,
  );
  assert.match(
    newId("pm", (b) => crypto.getRandomValues(b)),
    MOVE_ID,
  );
  assert.match(
    newId("pc", (b) => crypto.getRandomValues(b)),
    CHECK_ID,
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

test("a transfer between a set's own accounts is own; one to another set's account is not, in either set", () => {
  const numbers = {
    "ana-current": "NL00BNKA0000000001",
    "ana-savings": "NL00BNKA0000000002",
    "ana-bo-joint": "NL00BNKA0000000003",
  };
  const ana = { key: "ana", members: ["ana"], accounts: ["ana-current", "ana-savings"] };
  const joint = { key: "ana+bo", members: ["ana", "bo"], accounts: ["ana-bo-joint"] };
  const toSavings = {
    ...tx("ana-current", "s", "Savings"),
    counterparty_account: "nl00 bnka 0000 0000 02",
  };
  const toJoint = {
    ...tx("ana-current", "j", "Shop"),
    counterparty_account: numbers["ana-bo-joint"],
  };
  const fromAna = {
    ...tx("ana-bo-joint", "a", "Shop"),
    amount: 1000,
    counterparty_account: numbers["ana-current"],
  };
  const store = storeOf({
    ...data,
    lenses: [ana, joint],
    transactions: [toSavings, toJoint, fromAna],
    accountNumbers: numbers,
  });
  assert.deepEqual([...ownNumbersOf(store.data, ana).keys()].sort(), [
    numbers["ana-current"],
    numbers["ana-savings"],
  ]);
  assert.deepEqual([...ownNumbersOf(store.data, joint).keys()], [numbers["ana-bo-joint"]]);
  assert.deepEqual(store.categorised.get(identityOf(toSavings)), { own: true });
  // The contribution to the shared account keeps its category in the private set, and is
  // uncategorised in the shared one: neither set holds the other's numbers.
  assert.deepEqual(store.categorised.get(identityOf(toJoint)), {
    own: false,
    category: "c-aaaaaaaa",
    why: { kind: "rule", ruleId: "r-aaaaaaaa", index: 0 },
  });
  assert.deepEqual(store.categorised.get(identityOf(fromAna)), {
    own: false,
    category: null,
    why: { kind: "none" },
  });
});

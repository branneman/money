import assert from "node:assert/strict";
import { test } from "node:test";
import { identityOf } from "@money/shared";
import type { Categorised, Category, Rule, Transaction } from "@money/shared";
import type { Data } from "../api.ts";
import { storeOf } from "../data/store.ts";
import { alwaysPlan, confirmWords } from "./always.ts";
import { alwaysRule } from "./queue.ts";

const cat = (id: string): Category => ({ id, name: id, description: "", group: "irregular" });
const tx = (id: string, date: string, name: string): Transaction => ({
  account: "NL00A",
  source: "api",
  id,
  date,
  value_date: null,
  amount: -100,
  currency: "EUR",
  counterparty_name: name,
  counterparty_account: null,
  description: "",
  code: null,
  original_amount: null,
  original_currency: null,
  first_seen: date,
  revised: false,
});

// What a transaction was given, which a test here expects to be a category or uncategorised.
const categoryOf = (c: Categorised | undefined): string | null => {
  assert.ok(c !== undefined && !c.own, "expected a category or uncategorised");
  return c.category;
};
const lens = { key: "ana", members: ["ana"], accounts: ["NL00A"] };
const onHoliday = tx("1", "2025-07-15", "Webshop Example");
const atHome = tx("2", "2025-09-01", "Webshop Example");
const elsewhere = tx("3", "2025-09-02", "Bakery");
// A takes-over rule for the summer: it takes the groceries and the uncategorised of its days.
const holiday: Rule = {
  id: "r-holiday001",
  category: "c-holidays01",
  match: {
    date_from: "2025-07-12",
    date_to: "2025-07-20",
    takes_from: ["c-groceries1", "uncategorised"],
  },
};
const dataWith = (rules: Rule[]): Data => ({
  person: "ana",
  lenses: [lens],
  transactions: [onHoliday, atHome, elsewhere],
  categories: {
    version: 1,
    categories: [cat("c-holidays01"), cat("c-groceries1"), cat("c-clothes001")],
  },
  rules: { ana: { version: 3, rules } },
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
});
const webshop = alwaysRule({
  id: "r-always0001",
  phrase: "webshop example",
  category: "c-clothes001",
});

test("Always over plain rules takes only the uncategorised", () => {
  const store = storeOf(dataWith([]));
  const plan = alwaysPlan(store, lens, webshop);
  assert.ok(plan !== null);
  assert.deepEqual(plan.rules, [webshop]);
  assert.deepEqual(plan.unseen, []);
  assert.equal(plan.taken, 2);
  assert.equal(categoryOf(plan.categorised.get(identityOf(atHome))), "c-clothes001");
  assert.equal(categoryOf(plan.categorised.get(identityOf(elsewhere))), null);
});

test("Always under a takes-over rule that lists uncategorised shows what it moves from it", () => {
  const store = storeOf(dataWith([holiday]));
  assert.equal(categoryOf(store.categorised.get(identityOf(onHoliday))), "c-holidays01");
  const plan = alwaysPlan(store, lens, webshop);
  assert.ok(plan !== null);
  // The summer's rule no longer sees the holiday purchase as uncategorised, so lets it go.
  assert.deepEqual(
    plan.unseen.map((m) => [m.from, m.to, m.transactions.map((t) => t.id)]),
    [["c-holidays01", "c-clothes001", ["1"]]],
  );
  assert.equal(plan.moves.length, 2);
  assert.equal(plan.taken, 1);
  // The list is in band order, so the confirmation says how the rule above leads to the move.
  assert.equal(plan.alsoInOrder, false);
  assert.match(confirmWords(plan), /a rule above it takes what is left uncategorised/);
});

test("Always that is already there plans nothing", () => {
  const store = storeOf(dataWith([webshop]));
  assert.equal(alwaysPlan(store, lens, webshop), null);
});

test("a first save on an older list shows the moves of putting it in order", () => {
  // The Common rule sits above the Date range, as lists written before the bands do.
  const groceries: Rule = {
    id: "r-grocer001",
    category: "c-groceries1",
    match: { counterparty_contains: ["webshop"] },
  };
  const store = storeOf(dataWith([groceries, holiday]));
  assert.equal(categoryOf(store.categorised.get(identityOf(onHoliday))), "c-groceries1");
  const bakery = alwaysRule({
    id: "r-always0002",
    phrase: "bakery",
    category: "c-clothes001",
  });
  const plan = alwaysPlan(store, lens, bakery);
  assert.ok(plan !== null);
  assert.deepEqual(
    plan.rules.map((r) => r.id),
    ["r-holiday001", "r-grocer001", "r-always0002"],
  );
  assert.deepEqual(
    plan.unseen.map((m) => [m.from, m.to, m.transactions.map((t) => t.id)]),
    [["c-groceries1", "c-holidays01", ["1"]]],
  );
  // That move is the reordering's, not the new rule's: the confirmation says the save also
  // puts the rules in order, in place of the rule above that takes what is left uncategorised.
  assert.equal(plan.alsoInOrder, true);
  assert.equal(
    confirmWords(plan),
    "Saving also puts the rules in the order the tabs describe, which moves these. “Put in order” on Rules does only that, on its own.",
  );
});

test("Always moves nothing between own accounts", () => {
  const savings = "NL00BNKA0000000002";
  const ownLens = { ...lens, accounts: ["NL00A", "NL00S"] };
  // The new rule's phrase matches the transfer, as a shop named like the savings might.
  const transfer = { ...tx("4", "2025-09-03", "Webshop Example"), counterparty_account: savings };
  const store = storeOf({
    ...dataWith([]),
    lenses: [ownLens],
    transactions: [onHoliday, atHome, elsewhere, transfer],
    accountNumbers: { NL00A: "NL00BNKA0000000001", NL00S: savings },
  });
  const plan = alwaysPlan(store, ownLens, webshop);
  assert.ok(plan !== null);
  assert.deepEqual(
    plan.moves.flatMap((m) => m.transactions.map((t) => t.id)),
    ["1", "2"],
  );
  assert.equal(plan.taken, 2);
  assert.deepEqual(plan.categorised.get(identityOf(transfer)), { own: true });
});

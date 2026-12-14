import assert from "node:assert/strict";
import { test } from "node:test";
import { identityOf } from "@money/shared";
import type { Category, Rule, Transaction } from "@money/shared";
import type { Data } from "../api.ts";
import { storeOf } from "../data/store.ts";
import { alwaysPlan } from "./always.ts";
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
  accountNumbers: {},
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
  assert.equal(plan.categorised.get(identityOf(atHome))?.category, "c-clothes001");
  assert.equal(plan.categorised.get(identityOf(elsewhere))?.category, null);
});

test("Always under a takes-over rule that lists uncategorised shows what it moves from it", () => {
  const store = storeOf(dataWith([holiday]));
  assert.equal(store.categorised.get(identityOf(onHoliday))?.category, "c-holidays01");
  const plan = alwaysPlan(store, lens, webshop);
  assert.ok(plan !== null);
  // The summer's rule no longer sees the holiday purchase as uncategorised, so lets it go.
  assert.deepEqual(
    plan.unseen.map((m) => [m.from, m.to, m.transactions.map((t) => t.id)]),
    [["c-holidays01", "c-clothes001", ["1"]]],
  );
  assert.equal(plan.moves.length, 2);
  assert.equal(plan.taken, 1);
});

test("Always that is already there plans nothing", () => {
  const store = storeOf(dataWith([webshop]));
  assert.equal(alwaysPlan(store, lens, webshop), null);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { counterpartyKey, identityOf } from "@money/shared";
import type { Categorised, Category } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import {
  alwaysRule,
  endOfQueue,
  inUse,
  orderOf,
  phraseProblem,
  sameCounterparty,
  uncategorisedCount,
  uncategorisedQueue,
  wouldTake,
} from "./queue.ts";

const none: Categorised = { own: false, category: null, why: { kind: "none" } };
const by = (category: string): Categorised => ({
  own: false,
  category,
  why: { kind: "hand", by: "ana", at: "2026-01-01T00:00:00Z" },
});
const row = (
  id: string,
  date: string,
  name: string | null,
  categorised: Categorised = none,
  amount = -1000,
): Row => ({
  oneOff: null,
  transaction: {
    account: "NL00A",
    source: "api",
    id,
    date,
    value_date: null,
    amount,
    currency: "EUR",
    counterparty_name: name,
    counterparty_account: null,
    description: "",
    code: null,
    original_amount: null,
    original_currency: null,
    first_seen: date,
    revised: false,
  },
  categorised,
});
const ids = (rows: readonly Row[]) => rows.map((r) => r.transaction.id);

test("the queue is the uncategorised rows, newest first", () => {
  const rows = [
    row("a", "2026-01-01", "Shop"),
    row("b", "2026-03-01", "Shop"),
    row("c", "2026-02-01", "Shop", by("c-groceries")),
    row("d", "2026-02-15", "Shop"),
  ];
  assert.deepEqual(ids(uncategorisedQueue(rows, new Set())), ["b", "d", "a"]);
});

test("the queue leaves out what was skipped", () => {
  const rows = [row("a", "2026-01-01", "Shop"), row("b", "2026-03-01", "Shop")];
  const skipped = new Set([identityOf(rows[1].transaction)]);
  assert.deepEqual(ids(uncategorisedQueue(rows, skipped)), ["a"]);
});

test("the same date keeps a stable order", () => {
  const rows = [row("b", "2026-01-01", "Shop"), row("a", "2026-01-01", "Shop")];
  assert.deepEqual(ids(uncategorisedQueue(rows, new Set())), ["a", "b"]);
});

test("largest first orders by the size of the amount, in or out, then newest first", () => {
  const rows = [
    row("a", "2026-01-01", "Shop", none, -500),
    row("b", "2026-03-01", "Shop", none, 2000),
    row("c", "2026-02-01", "Shop", none, -3000),
    row("d", "2026-02-15", "Shop", none, -500),
    row("e", "2026-02-20", "Shop", by("c-x"), -9000),
  ];
  assert.deepEqual(ids(uncategorisedQueue(rows, new Set(), "largest")), ["c", "b", "d", "a"]);
});

test("by counterparty puts the one with the most waiting first, each one newest first", () => {
  const rows = [
    row("a1", "2026-01-01", "Shop A 12"),
    row("b1", "2026-03-01", "Shop B"),
    row("a2", "2026-02-01", "SHOP-A, 99"),
    row("c1", "2026-04-01", "Shop C"),
    row("a3", "2026-01-15", "Shop A"),
    row("b2", "2026-01-20", "Shop B"),
    row("x", "2026-05-01", "Shop A", by("c-x")),
    row("n1", "2026-06-01", null),
    row("n2", "2026-06-02", null),
  ];
  // A has three; B two; C and the two without a name one each, newest first.
  assert.deepEqual(ids(uncategorisedQueue(rows, new Set(), "counterparty")), [
    "a2",
    "a3",
    "a1",
    "b1",
    "b2",
    "n2",
    "n1",
    "c1",
  ]);
  const skipped = new Set([identityOf(rows[0].transaction), identityOf(rows[2].transaction)]);
  assert.deepEqual(ids(uncategorisedQueue(rows, skipped, "counterparty")), [
    "b1",
    "b2",
    "n2",
    "n1",
    "c1",
    "a3",
  ]);
});

test("the same counterparty is counted by its key, and a row without one is alone", () => {
  const queue = [
    row("a", "2026-01-01", "Shop A 1"),
    row("b", "2026-01-02", "SHOP A"),
    row("c", "2026-01-03", "Shop B"),
  ];
  const nameless = row("n", "2026-01-04", null);
  assert.equal(sameCounterparty(queue, queue[0]), 2);
  assert.equal(sameCounterparty(queue, queue[2]), 1);
  assert.equal(sameCounterparty([...queue, nameless, row("m", "2026-01-05", null)], nameless), 1);
});

test("a kept order is read back, and anything else is newest first", () => {
  assert.equal(orderOf("counterparty"), "counterparty");
  assert.equal(orderOf("largest"), "largest");
  for (const other of [null, "oldest", "shop", 3, ["counterparty"]])
    assert.equal(orderOf(other), "newest");
});

test("uncategorisedCount", () => {
  assert.equal(
    uncategorisedCount([row("a", "2026-01-01", "S"), row("b", "2026-01-01", "S", by("c-x"))]),
    1,
  );
});

// The bar and the inbox screen both show uncategorisedCount over the lens's rows: a skip
// takes a row out of this visit's queue, but it is still left to categorise.
test("a skip leaves the queue, not the count of what is left", () => {
  const rows = [row("a", "2026-01-01", "Shop"), row("b", "2026-03-01", "Shop")];
  const skipped = new Set([identityOf(rows[1].transaction)]);
  assert.equal(uncategorisedQueue(rows, skipped).length, 1);
  assert.equal(uncategorisedCount(rows), 2);
});

// What the inbox says once its queue is empty: the rows still waiting are whatever is
// uncategorised, which is what was skipped and has not been categorised since.
test("an empty queue with nothing skipped is done", () => {
  const rows = [row("a", "2026-01-01", "Shop", by("c-x"))];
  assert.equal(uncategorisedQueue(rows, new Set()).length, 0);
  assert.deepEqual(endOfQueue(rows), { kind: "done" });
});

test("an empty queue with skipped rows still uncategorised says how many wait", () => {
  const rows = [row("a", "2026-01-01", "Shop"), row("b", "2026-03-01", "Shop", by("c-x"))];
  const skipped = new Set([identityOf(rows[0].transaction)]);
  assert.equal(uncategorisedQueue(rows, skipped).length, 0);
  assert.deepEqual(endOfQueue(rows), { kind: "waiting", waiting: 1 });
});

test("a skipped row a rule categorised since does not wait", () => {
  // A skipped, then "Always" on b from the same counterparty: the new rule takes a as well.
  const a = row("a", "2026-01-01", "Shop", {
    own: false,
    category: "c-x",
    why: { kind: "rule", ruleId: "r-1", index: 0 },
  });
  const b = row("b", "2026-03-01", "Shop", by("c-x"));
  const skipped = new Set([identityOf(a.transaction)]);
  assert.equal(uncategorisedQueue([a, b], skipped).length, 0);
  assert.deepEqual(endOfQueue([a, b]), { kind: "done" });
});

test("alwaysRule: one phrase, no direction, the category", () => {
  const rule = alwaysRule({ id: "r-abcdefgh", phrase: "shop", category: "c-groceries" });
  assert.deepEqual(rule, {
    id: "r-abcdefgh",
    category: "c-groceries",
    match: { counterparty_contains: ["shop"] },
  });
  assert.equal("direction" in rule.match, false);
});

test("wouldTake counts uncategorised rows whose name holds the phrase as whole words", () => {
  const rows = [
    row("a", "2026-01-01", "Coffee Shop Central"),
    row("b", "2026-01-01", "SHOP-8563, Utrecht"),
    row("c", "2026-01-01", "Shop 1411", by("c-x")),
    row("d", "2026-01-01", "Workshop"),
    row("e", "2026-01-01", null),
  ];
  assert.equal(wouldTake("shop", rows), 2);
  assert.equal(wouldTake("shop utrecht", rows), 1);
  assert.equal(wouldTake("1234", rows), 0);
  assert.equal(wouldTake("", rows), 0);
});

test("a counterparty that cleans to nothing has no key, so no phrase", () => {
  const t = row("a", "2026-01-01", "1234 / 56").transaction;
  assert.equal(counterpartyKey(t), null);
  assert.equal(phraseProblem("", t), "empty");
  assert.equal(phraseProblem("12 34", t), "empty");
});

test("phraseProblem: a phrase has to be in this transaction's own name", () => {
  const t = row("a", "2026-01-01", "Shop 1411 Utrecht").transaction;
  assert.equal(phraseProblem("shop", t), null);
  assert.equal(phraseProblem("Shop Utrecht", t), null);
  assert.equal(phraseProblem("bakery", t), "not-in-name");
  assert.equal(phraseProblem("hop", t), "not-in-name");
});

const cat = (id: string, name: string, extra: object = {}): Category => ({
  id,
  name,
  description: "",
  group: "day-to-day",
  ...extra,
});

test("inUse: not deleted and not merged", () => {
  assert.equal(inUse(cat("c-a", "A")), true);
  assert.equal(inUse(cat("c-b", "B", { deleted: true })), false);
  assert.equal(inUse(cat("c-c", "C", { merged_into: "c-a" })), false);
});

test("a transfer between own accounts is neither in the queue nor in its count", () => {
  const rows = [row("a", "2026-01-01", "Savings", { own: true }), row("b", "2026-01-02", "Shop")];
  assert.deepEqual(ids(uncategorisedQueue(rows, new Set())), ["b"]);
  assert.equal(uncategorisedCount(rows), 1);
  assert.equal(wouldTake("savings", rows), 0);
  assert.deepEqual(endOfQueue([rows[0]]), { kind: "done" });
});

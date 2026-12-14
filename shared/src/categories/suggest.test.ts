import assert from "node:assert/strict";
import { test } from "node:test";

import { aTransaction } from "../../testing/index.ts";
import type { Transaction } from "../archive/normalise.ts";
import { identityOf } from "../archive/record.ts";
import type { Categorised } from "./categorise.ts";
import { suggest } from "./suggest.ts";
import { counterpartyKey } from "./text.ts";

const hand: Categorised = {
  own: false,
  category: "g",
  why: { kind: "hand", by: "alex", at: "2026-01-01T00:00:00Z" },
};
const rule = (category: string): Categorised => ({
  own: false,
  category,
  why: { kind: "rule", ruleId: "r1", index: 0 },
});
const shop = (id: string, date = "2026-01-01", name = "Corner Shop"): Transaction =>
  aTransaction({ id, date, counterparty_name: name });
const world = (entries: [Transaction, Categorised][]) => ({
  transactions: entries.map(([t]) => t),
  categorised: new Map(entries.map(([t, c]) => [identityOf(t), c])),
});

test("twelve hand-set from the same shop suggest that category by hand", () => {
  const entries = Array.from({ length: 12 }, (_, i): [Transaction, Categorised] => [
    shop(`h${i}`),
    hand,
  ]);
  const subject = shop("new");
  const { transactions, categorised } = world(entries);
  assert.deepEqual(suggest(subject, [...transactions, subject], categorised), {
    category: "g",
    count: 12,
    how: "hand",
  });
});

test("two by hand and one by rule is by hand; exactly half is by rule", () => {
  const majority = world([
    [shop("a"), hand],
    [shop("b"), hand],
    [shop("c"), rule("g")],
  ]);
  assert.equal(suggest(shop("s"), majority.transactions, majority.categorised)?.how, "hand");
  const half = world([
    [shop("a"), hand],
    [shop("b"), rule("g")],
  ]);
  assert.equal(suggest(shop("s"), half.transactions, half.categorised)?.how, "rule");
});

test("hand-set transactions in a losing category do not change the winner's how", () => {
  const handFun: Categorised = { own: false, category: "fun", why: hand.why };
  const { transactions, categorised } = world([
    [shop("a"), rule("g")],
    [shop("b"), rule("g")],
    [shop("c"), rule("g")],
    [shop("d"), handFun],
    [shop("e"), handFun],
  ]);
  assert.deepEqual(suggest(shop("s"), transactions, categorised), {
    category: "g",
    count: 3,
    how: "rule",
  });
});

test("the transaction itself is not counted", () => {
  const subject = shop("s");
  const { transactions, categorised } = world([[subject, hand]]);
  assert.equal(suggest(subject, transactions, categorised), null);
});

test("null without a key, and for a key nobody else has", () => {
  const keyless = aTransaction({ counterparty_name: null });
  assert.equal(counterpartyKey(keyless), null);
  const { transactions, categorised } = world([[shop("o"), hand]]);
  assert.equal(suggest(keyless, transactions, categorised), null);
  assert.equal(suggest(shop("x", "2026-01-01", "Elsewhere"), transactions, categorised), null);
});

test("uncategorised and unknown transactions are not counted", () => {
  const { transactions, categorised } = world([
    [shop("a"), { own: false, category: null, why: { kind: "none" } }],
  ]);
  assert.equal(suggest(shop("s"), [...transactions, shop("b")], categorised), null);
});

test("the most common category wins; a tie goes to the most recent", () => {
  const entries: [Transaction, Categorised][] = [
    [shop("a", "2026-01-01"), rule("g")],
    [shop("b", "2026-01-02"), rule("g")],
    [shop("c", "2026-01-03"), rule("fun")],
  ];
  const all = world(entries);
  assert.equal(suggest(shop("s"), all.transactions, all.categorised)?.category, "g");
  const tied = world([entries[0], entries[2]] as [Transaction, Categorised][]);
  assert.equal(suggest(shop("s"), tied.transactions, tied.categorised)?.category, "fun");
});

test("how is rule unless most of the winner's are by hand", () => {
  const { transactions, categorised } = world([
    [shop("a"), hand],
    [shop("b"), rule("g")],
    [shop("c"), rule("g")],
  ]);
  assert.deepEqual(suggest(shop("s"), transactions, categorised), {
    category: "g",
    count: 3,
    how: "rule",
  });
});

test("transfers between own accounts are not counted", () => {
  const { transactions, categorised } = world([
    [shop("a"), { own: true }],
    [shop("b"), { own: true }],
    [shop("c"), rule("g")],
  ]);
  assert.deepEqual(suggest(shop("s"), transactions, categorised), {
    category: "g",
    count: 1,
    how: "rule",
  });
});

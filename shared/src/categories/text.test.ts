import assert from "node:assert/strict";
import { test } from "node:test";

import { KNOWN_COUNTERPARTIES } from "../../../fixtures/counterparties.ts";
import type { Transaction } from "../archive/normalise.ts";
import { cleanText, counterpartyKey, phraseMatches } from "./text.ts";

const named = (counterparty_name: string | null): Transaction => ({
  account: "a",
  source: "api",
  id: "t1",
  date: "2026-01-01",
  value_date: null,
  amount: -100,
  currency: "EUR",
  counterparty_name,
  counterparty_account: null,
  description: "",
  code: null,
  original_amount: null,
  original_currency: null,
  first_seen: "2026-01-01",
  revised: false,
});

test("cleanText removes digits and punctuation, lowercases and trims", () => {
  assert.equal(cleanText("Shop 1411 Utrecht"), "shop utrecht");
  assert.equal(cleanText("SHOP-8563, Utrecht"), "shop utrecht");
});

test("phraseMatches matches whole words only", () => {
  assert.equal(phraseMatches("shop", "Coffee Shop Central"), true);
  assert.equal(phraseMatches("hop", "Coffee Shop Central"), false);
});

test("phraseMatches keeps accented letters", () => {
  assert.equal(phraseMatches("cafe\u0301", "CAFÉ DE HOEK"), true);
  assert.equal(phraseMatches("café", "CAFE\u0301 DE HOEK"), true);
  assert.equal(phraseMatches("café", "CAFÉ DE HOEK"), true);
});

test("combining marks stay inside their word", () => {
  assert.equal(cleanText("İstanbul"), "i\u0307stanbul");
  assert.equal(cleanText("x\u0323\u0301y z"), "x\u0323\u0301y z");
});

test("phrases match at the start, the end and across words", () => {
  assert.equal(phraseMatches("coffee", "Coffee Shop Central"), true);
  assert.equal(phraseMatches("central", "Coffee Shop Central"), true);
  assert.equal(phraseMatches("coffee shop", "Coffee Shop Central"), true);
  assert.equal(phraseMatches("shop central", "Coffee Shop Central"), true);
  assert.equal(phraseMatches("coffee central", "Coffee Shop Central"), false);
});

test("a phrase that cleans to nothing never matches", () => {
  assert.equal(phraseMatches("123", "anything 123"), false);
  assert.equal(phraseMatches("", ""), false);
});

test("counterpartyKey is null when nothing is left", () => {
  assert.equal(counterpartyKey(named("12345")), null);
  assert.equal(counterpartyKey(named("-")), null);
  assert.equal(counterpartyKey(named(null)), null);
});

test("every fixture counterparty has a key that matches its own name", () => {
  const names = KNOWN_COUNTERPARTIES.filter((x): x is string => typeof x === "string");
  assert.notEqual(names.length, 0);
  for (const name of names) {
    const key = counterpartyKey(named(name));
    assert.notEqual(key, null, name);
    assert.equal(phraseMatches(key ?? "", name), true, name);
  }
});

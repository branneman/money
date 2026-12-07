import assert from "node:assert/strict";
import { test } from "node:test";
import { formatAmount, formatDate, formatMonth, formatShortDate } from "./format.ts";

test("a euro amount in the British form, minus sign first", () => {
  assert.equal(formatAmount(124050, "EUR"), "€1,240.50");
  assert.equal(formatAmount(-8420, "EUR"), "−€84.20");
  assert.equal(formatAmount(-8420, "EUR", { symbol: false }), "−84.20");
  assert.equal(formatAmount(7900, "EUR", { symbol: false, sign: "always" }), "+79.00");
  assert.equal(formatAmount(0, "EUR", { sign: "always" }), "€0.00");
});

test("a currency without minor units is not divided", () => {
  assert.equal(formatAmount(500, "JPY", { symbol: false }), "500");
});

test("dates in the British form, with September as Sep", () => {
  assert.equal(formatDate("2026-09-04"), "4 Sep 2026");
  assert.equal(formatShortDate("2026-11-24", 2026), "24 Nov");
  assert.equal(formatShortDate("2025-11-24", 2026), "24 Nov 2025");
  assert.equal(formatMonth("2026-11"), "Nov 2026");
});

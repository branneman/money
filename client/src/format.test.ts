import assert from "node:assert/strict";
import { test } from "node:test";
import { formatAmount } from "./format.ts";

test("a negative euro amount shows its digits and a minus", () => {
  const text = formatAmount(-4612, "EUR");
  assert.match(text, /46,12/);
  assert.match(text, /[-−]/);
});

test("a currency without decimals is not divided", () => {
  assert.match(formatAmount(500, "JPY"), /500/);
});

import assert from "node:assert/strict";
import { test } from "node:test";

import { DEFAULT_COUNTERPARTY_PATTERN, fromDescription, patternProblem } from "./counterparty.ts";

const LINE = "Shop Name   >CITY 1.2.2026 rest";

test("the default takes the text up to the first run of two or more spaces", () => {
  assert.equal(fromDescription(true, LINE), "Shop Name");
});

test("the default leaves a line without that run alone", () => {
  assert.equal(fromDescription(true, "Verrekening vorig overzicht"), null);
});

test("a pattern of its own captures its one group, with whitespace collapsed", () => {
  const fallback = { pattern: "^(.+?) \\d{1,2}\\.\\d{1,2}\\.\\d{4} " };
  assert.equal(fromDescription(fallback, LINE), "Shop Name >CITY");
});

test("only the first line is read", () => {
  assert.equal(fromDescription(true, "no shape here\nShop   X"), null);
});

test("a capture of whitespace alone is no counterparty", () => {
  assert.equal(fromDescription({ pattern: "^(\\s*)x" }, "   x"), null);
});

test("without a fallback there is never a counterparty", () => {
  assert.equal(fromDescription(undefined, LINE), null);
});

test("an empty description gives none", () => {
  assert.equal(fromDescription(true, ""), null);
});

test("patternProblem refuses what does not compile and anything but one group", () => {
  assert.equal(patternProblem("("), "does not compile");
  // A trailing backslash would escape anything appended to count the groups.
  assert.equal(patternProblem("(a?)|\\"), "does not compile");
  assert.equal(patternProblem("(a)\\"), "does not compile");
  assert.equal(patternProblem("^.+$"), "must have exactly one capturing group");
  assert.equal(patternProblem("^(a)(b)"), "must have exactly one capturing group");
  assert.equal(patternProblem("^(?:a)(b)"), null);
  assert.equal(patternProblem(DEFAULT_COUNTERPARTY_PATTERN), null);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { builtInTitleOf, isBuiltIn, OWN_RULE_ID } from "./built-in.ts";

test("the built-in rule has an id, and a stored rule's id is not built in", () => {
  assert.equal(OWN_RULE_ID, "own-accounts");
  assert.equal(isBuiltIn(OWN_RULE_ID), true);
  assert.equal(isBuiltIn("r-1"), false);
});

test("the rule chip names the built-in rule by its title", () => {
  assert.equal(builtInTitleOf(OWN_RULE_ID), "Between own accounts");
  assert.equal(builtInTitleOf("r-1"), null);
});

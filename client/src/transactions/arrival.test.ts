import assert from "node:assert/strict";
import { test } from "node:test";
import type { Rule } from "@money/shared";
import { OWN_RULE_ID } from "../rules/built-in.ts";
import { arrivalOf } from "./arrival.ts";

const rule = (id: string): Rule => ({ id }) as Rule;
const lenses = [
  { key: "mila", rules: [rule("r-1")] },
  { key: "mila+tom", rules: [rule("r-2"), rule("r-3")] },
];

test("a rule of the lens shown is here", () => {
  assert.deepEqual(arrivalOf("r-2", "mila+tom", lenses), { kind: "here" });
});

test("a rule of another of the person's lenses shows that lens", () => {
  assert.deepEqual(arrivalOf("r-1", "mila+tom", lenses), { kind: "lens", key: "mila" });
});

test("a rule in no lens is dropped", () => {
  assert.deepEqual(arrivalOf("r-9", "mila", lenses), { kind: "none" });
});

test("the built-in rule is in every lens, and in none that is not the person's", () => {
  assert.deepEqual(arrivalOf(OWN_RULE_ID, "mila", lenses), { kind: "here" });
  assert.deepEqual(arrivalOf(OWN_RULE_ID, "mila+tom", [{ key: "mila+tom", rules: [] }]), {
    kind: "here",
  });
  assert.deepEqual(arrivalOf(OWN_RULE_ID, "tom", lenses), { kind: "none" });
});

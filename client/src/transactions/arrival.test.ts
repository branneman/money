import assert from "node:assert/strict";
import { test } from "node:test";
import type { Rule } from "@money/shared";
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

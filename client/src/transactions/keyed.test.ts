import assert from "node:assert/strict";
import { test } from "node:test";
import { forKey } from "./keyed.ts";

test("state under the same query is kept, the very same object", () => {
  const state = { key: "a", value: new Set(["x"]) };
  assert.equal(forKey(state, "a", new Set()), state);
});

test("under another query it starts again from what it is given", () => {
  const fresh = new Set<string>();
  assert.deepEqual(forKey({ key: "a", value: new Set(["x"]) }, "b", fresh), {
    key: "b",
    value: fresh,
  });
});

test("going back to an earlier query does not bring its old state back", () => {
  const fresh = new Set<string>();
  const first = { key: "a", value: new Set(["x"]) };
  const second = forKey(first, "b", fresh);
  const third = forKey(second, "a", fresh);
  assert.equal(third.value, fresh);
  assert.equal(third.key, "a");
});

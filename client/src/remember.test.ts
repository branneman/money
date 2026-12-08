import assert from "node:assert/strict";
import { test } from "node:test";
import { pageMemory } from "./remember.ts";

test("what is kept is recalled under its key, and nothing kept is null", () => {
  const memory = pageMemory();
  assert.equal(memory.recall("x"), null);
  memory.keep("x", { a: 1 });
  memory.keep("y", "shop");
  assert.deepEqual(memory.recall("x"), { a: 1 });
  assert.equal(memory.recall("y"), "shop");
  memory.keep("x", 2);
  assert.equal(memory.recall("x"), 2);
});

test("each page memory is its own", () => {
  const one = pageMemory();
  one.keep("x", 1);
  assert.equal(pageMemory().recall("x"), null);
});

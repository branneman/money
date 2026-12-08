import assert from "node:assert/strict";
import { test } from "node:test";
import { pathOf, screenOf, type Screen } from "./router.ts";

test("known paths are their screens, anything else the inbox", () => {
  assert.equal(screenOf("/rules"), "rules");
  assert.equal(screenOf("/transactions"), "transactions");
  assert.equal(screenOf("/categories"), "categories");
  assert.equal(screenOf("/settings"), "settings");
  assert.equal(screenOf("/"), "inbox");
  assert.equal(pathOf("inbox"), "/inbox");
  assert.equal(screenOf("/inbox"), "inbox");
  assert.equal(screenOf("/nope"), "inbox");
});

test("every screen's path leads back to it", () => {
  const screens: Screen[] = ["inbox", "transactions", "rules", "categories", "settings"];
  for (const screen of screens) assert.equal(screenOf(pathOf(screen)), screen);
});

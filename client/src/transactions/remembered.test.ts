import assert from "node:assert/strict";
import { test } from "node:test";
import { freshView, keptView, viewKey, viewOf } from "./remembered.ts";
import type { View } from "./remembered.ts";

const lensAccounts = ["joint", "mine", "card"];

const view: View = {
  filters: {
    search: "shop",
    accounts: ["joint", "card"],
    categories: ["c-a", null],
    how: ["hand", "none"],
    direction: "out",
    from: "2025-01-01",
    to: "2025-12-31",
    amountMin: null,
    amountMax: null,
  },
  amountText: { min: "10", max: "abc" },
  sort: "amount-asc",
  groupBy: "counterparty",
};

// What the page's memory holds is unknown to the screen until it has been checked.
const stored = (value: unknown): unknown => structuredClone(value);

test("a view kept is the view read back, under a key per lens", () => {
  assert.equal(viewKey("mila+tom"), "money.transactions.mila+tom");
  assert.deepEqual(viewOf(stored(keptView(view, ["joint"])), lensAccounts, ["joint"]), view);
  assert.deepEqual(viewOf(stored(keptView(freshView([]), [])), lensAccounts, []), freshView([]));
});

test("a view kept under other opening accounts is not used", () => {
  assert.equal(viewOf(stored(keptView(view, ["joint"])), lensAccounts, ["mine"]), null);
  assert.equal(viewOf(stored(keptView(view, [])), lensAccounts, ["joint"]), null);
});

test("a view naming an account outside the lens is not used", () => {
  assert.equal(viewOf(stored(keptView(view, [])), ["joint"], []), null);
});

test("anything not whole or not recognised is not used", () => {
  const kept = stored(keptView(view, [])) as Record<string, unknown>;
  const filters = kept.filters as Record<string, unknown>;
  const broken: unknown[] = [
    null,
    "text",
    [],
    { ...kept, opening: undefined },
    { ...kept, sort: "size" },
    { ...kept, sort: "toString" },
    { ...kept, groupBy: "week" },
    { ...kept, amountText: { min: 1, max: "" } },
    { ...kept, filters: { ...filters, search: 3 } },
    { ...kept, filters: { ...filters, how: ["guess"] } },
    { ...kept, filters: { ...filters, direction: "sideways" } },
    { ...kept, filters: { ...filters, from: "2025-02-30" } },
    { ...kept, filters: { ...filters, categories: [1] } },
    { ...kept, filters: { ...filters, accounts: "joint" } },
  ];
  for (const value of broken) assert.equal(viewOf(value, lensAccounts, []), null);
});

test("the amounts in force are never read back; they come from the text", () => {
  const kept = stored(keptView(view, [])) as Record<string, unknown>;
  const filters = { ...(kept.filters as Record<string, unknown>), amountMin: 500 };
  assert.equal(viewOf({ ...kept, filters }, lensAccounts, [])?.filters.amountMin, null);
});

test("a fresh view opens on the opening accounts, newest first, ungrouped", () => {
  const fresh = freshView(["joint"]);
  assert.deepEqual(fresh.filters.accounts, ["joint"]);
  assert.equal(fresh.sort, "date-desc");
  assert.equal(fresh.groupBy, "none");
});

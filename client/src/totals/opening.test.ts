import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_FILTERS } from "../transactions/query.ts";
import { viewOf } from "../transactions/remembered.ts";
import { keptForCell, viewForCell } from "./opening.ts";

test("a cell opens every account, newest first, with its categories and dates", () => {
  const view = viewForCell({ categories: ["c-1"], direction: null }, "2026-11-01", "2026-11-30");
  assert.deepEqual(view.filters, {
    ...EMPTY_FILTERS,
    categories: ["c-1"],
    direction: null,
    from: "2026-11-01",
    to: "2026-11-30",
  });
  assert.deepEqual(view.filters.accounts, []);
  assert.equal(view.sort, "date-desc");
  assert.equal(view.groupBy, "none");
});

test("a cell on a direction sets it", () => {
  const view = viewForCell({ categories: [null], direction: "in" }, "2026-11-01", "2026-11-30");
  assert.equal(view.filters.direction, "in");
});

test("the kept view comes back whole, uncategorised included", () => {
  for (const categories of [["c-1", "c-2"], [null]]) {
    const view = viewForCell({ categories, direction: "out" }, "2026-01-01", "2026-01-31");
    assert.deepEqual(viewOf(keptForCell(view, ["acct"]), ["acct"], ["acct"]), view);
  }
});

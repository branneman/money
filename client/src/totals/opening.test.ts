import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_FILTERS } from "../transactions/query.ts";
import { viewOf } from "../transactions/remembered.ts";
import { keptForCell, viewForCell } from "./opening.ts";

test("a cell opens every account, newest first, with its categories and dates", () => {
  const view = viewForCell(
    { categories: ["c-1"], direction: null },
    "2026-11-01",
    "2026-11-30",
    false,
  );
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
  const view = viewForCell(
    { categories: [null], direction: "in" },
    "2026-11-01",
    "2026-11-30",
    false,
  );
  assert.equal(view.filters.direction, "in");
});

test("the kept view comes back whole, uncategorised included", () => {
  for (const categories of [["c-1", "c-2"], [null]]) {
    const view = viewForCell({ categories, direction: "out" }, "2026-01-01", "2026-01-31", false);
    assert.deepEqual(viewOf(keptForCell(view, ["acct"]), ["acct"], ["acct"]), view);
  }
});

test("a cell opens leaving the one-offs out when the switch is in force", () => {
  const opens = { categories: ["c-1"], direction: null };
  assert.equal(viewForCell(opens, "2026-11-01", "2026-11-30", true).filters.oneOffs, "without");
  assert.equal(viewForCell(opens, "2026-11-01", "2026-11-30", false).filters.oneOffs, null);
  const view = viewForCell(opens, "2026-11-01", "2026-11-30", true);
  assert.deepEqual(viewOf(keptForCell(view, ["acct"]), ["acct"], ["acct"]), view);
});

test("a savings cell sets the savings filter and no category", () => {
  const view = viewForCell(
    { categories: [], direction: null, savings: "into" },
    "2026-11-01",
    "2026-11-30",
    false,
  );
  assert.deepEqual(view.filters, {
    ...EMPTY_FILTERS,
    savings: "into",
    from: "2026-11-01",
    to: "2026-11-30",
  });
});

test("a cell that is not a savings cell leaves the savings filter off", () => {
  const view = viewForCell(
    { categories: ["c-1"], direction: null },
    "2026-11-01",
    "2026-11-30",
    false,
  );
  assert.equal(view.filters.savings, null);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_FILTERS } from "./query.ts";
import { OWN_RULE_ID } from "../rules/built-in.ts";
import {
  freshView,
  keptView,
  recursKept,
  ruleKept,
  tripKept,
  viewForRecurs,
  viewForRule,
  viewForTrip,
  viewKey,
  viewOf,
} from "./remembered.ts";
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
    rule: null,
    trip: null,
    savings: null,
    recurs: null,
    amountMin: null,
    amountMax: null,
    oneOffs: null,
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

test("a view with a rule is kept and read back", () => {
  const withRule: View = { ...view, filters: { ...view.filters, rule: "r-1" } };
  assert.deepEqual(viewOf(stored(keptView(withRule, [])), lensAccounts, []), withRule);
});

test("a rule that is not a name, or is missing, is not read back", () => {
  const kept = stored(keptView(view, [])) as Record<string, unknown>;
  const filters = kept.filters as Record<string, unknown>;
  assert.equal(viewOf({ ...kept, filters: { ...filters, rule: 3 } }, lensAccounts, []), null);
  assert.equal(
    viewOf({ ...kept, filters: { ...filters, rule: undefined } }, lensAccounts, []),
    null,
  );
});

test("a remembered rule of a rule now gone is dropped, and the rest of the view stays", () => {
  const withRule: View = { ...view, filters: { ...view.filters, rule: "r-1" } };
  assert.deepEqual(ruleKept(withRule, ["r-1", "r-2"]), withRule);
  assert.deepEqual(ruleKept(withRule, ["r-2"]), view);
  assert.equal(ruleKept(view, []), view);
});

test("arriving with a rule replaces the view: every account, no other filter, the chip", () => {
  const arrived = viewForRule("r-1");
  assert.deepEqual(arrived.filters, { ...EMPTY_FILTERS, rule: "r-1" });
  assert.deepEqual(arrived.amountText, { min: "", max: "" });
  assert.equal(arrived.sort, "date-desc");
  assert.equal(arrived.groupBy, "none");
});

test("a remembered built-in rule stays in a lens with no stored rules", () => {
  const own: View = { ...view, filters: { ...view.filters, rule: OWN_RULE_ID } };
  assert.equal(ruleKept(own, []), own);
});

test("a kept view keeps its one-offs filter", () => {
  const withOneOffs: View = { ...view, filters: { ...view.filters, oneOffs: "only" } };
  assert.deepEqual(viewOf(stored(keptView(withOneOffs, [])), lensAccounts, []), withOneOffs);
  const kept = stored(keptView(view, [])) as Record<string, unknown>;
  const filters = kept.filters as Record<string, unknown>;
  assert.equal(
    viewOf({ ...kept, filters: { ...filters, oneOffs: "sometimes" } }, lensAccounts, []),
    null,
  );
  assert.equal(
    viewOf({ ...kept, filters: { ...filters, oneOffs: undefined } }, lensAccounts, []),
    null,
  );
});

test("a view with a trip is kept and read back", () => {
  const withTrip: View = { ...view, filters: { ...view.filters, trip: "t-spain2019" } };
  assert.deepEqual(viewOf(stored(keptView(withTrip, [])), lensAccounts, []), withTrip);
});

test("a trip that is not a name is not read back", () => {
  const kept = stored(keptView(view, [])) as { filters: object };
  assert.equal(viewOf({ ...kept, filters: { ...kept.filters, trip: 3 } }, lensAccounts, []), null);
  assert.equal(
    viewOf({ ...kept, filters: { ...kept.filters, trip: undefined } }, lensAccounts, []),
    null,
  );
});

test("a remembered trip now gone is dropped, and the rest of the view stays", () => {
  const withTrip: View = { ...view, filters: { ...view.filters, trip: "t-spain2019" } };
  assert.deepEqual(tripKept(withTrip, ["t-spain2019", "t-italy2021"]), withTrip);
  assert.deepEqual(tripKept(withTrip, ["t-italy2021"]), view);
  assert.equal(tripKept(view, []), view);
});

test("arriving with a trip replaces the view: every account, no other filter, the chip", () => {
  const arrived = viewForTrip("t-spain2019");
  assert.deepEqual(arrived.filters, { ...EMPTY_FILTERS, trip: "t-spain2019" });
  assert.deepEqual(arrived.amountText, { min: "", max: "" });
  assert.equal(arrived.sort, "date-desc");
  assert.equal(arrived.groupBy, "none");
});

test("a kept view keeps its savings filter, and one that is not a direction is not read back", () => {
  const withSavings: View = { ...view, filters: { ...view.filters, savings: "both" } };
  assert.deepEqual(viewOf(stored(keptView(withSavings, [])), lensAccounts, []), withSavings);
  const kept = stored(keptView(view, [])) as Record<string, unknown>;
  const filters = kept.filters as Record<string, unknown>;
  assert.equal(viewOf({ ...kept, filters: { ...filters, savings: "up" } }, lensAccounts, []), null);
});

test("arriving with a cost of What recurs replaces the view with that cost's, whole or a year", () => {
  const arrived = viewForRecurs({ cost: "rc-abcdefgh", year: 2024 });
  assert.deepEqual(arrived.filters, {
    ...EMPTY_FILTERS,
    recurs: { cost: "rc-abcdefgh", year: 2024 },
  });
  assert.deepEqual(arrived.filters.accounts, []);
  assert.deepEqual(viewForRecurs({ cost: "rc-a" }).filters.recurs, { cost: "rc-a" });
});

test("a kept view keeps its What recurs filter, and one that is malformed is not read back", () => {
  const on: View = { ...view, filters: { ...view.filters, recurs: { cost: "rc-a", year: 2024 } } };
  assert.deepEqual(viewOf(stored(keptView(on, [])), lensAccounts, []), on);
  const kept = stored(keptView(view, [])) as Record<string, unknown>;
  const filters = kept.filters as Record<string, unknown>;
  for (const recurs of [{ cost: 1 }, { cost: "rc-a", year: "2024" }, "rc-a"])
    assert.equal(viewOf({ ...kept, filters: { ...filters, recurs } }, lensAccounts, []), null);
});

test("a What recurs filter whose cost is gone is dropped, the rest of the view stays", () => {
  const on: View = { ...view, filters: { ...view.filters, recurs: { cost: "rc-a" } } };
  assert.equal(recursKept(on, ["rc-a"]), on);
  assert.deepEqual(recursKept(on, ["rc-b"]), view);
  assert.equal(recursKept(view, []), view);
});

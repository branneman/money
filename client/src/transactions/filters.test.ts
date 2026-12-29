import assert from "node:assert/strict";
import { test } from "node:test";
import type { Categorised, Transaction } from "@money/shared";
import {
  accountGroupOffered,
  activeFilters,
  dateFilter,
  monthRange,
  monthsOf,
  parseAmountText,
  placeAfterClear,
  openingAccounts,
  periodOf,
  tickedAccounts,
  withoutFilter,
  yearRange,
  yearsOf,
} from "./filters.ts";
import { tableCopy } from "../copy.ts";
import { EMPTY_FILTERS } from "./query.ts";
import type { Row } from "./query.ts";

const none: Categorised = { own: false, category: null, why: { kind: "none" } };
const row = (date: string): Row => ({
  oneOff: null,
  transaction: { account: "joint", source: "api", id: date, date, amount: -1 } as Transaction,
  categorised: none,
});

test("no filter is active on the empty filters, and search is not one of them", () => {
  assert.deepEqual(activeFilters(EMPTY_FILTERS, []), []);
  assert.deepEqual(activeFilters({ ...EMPTY_FILTERS, search: "shop" }, []), []);
});

test("each filter that is set is active, in a fixed order", () => {
  const filters = {
    ...EMPTY_FILTERS,
    amountMax: 500,
    from: "2025-07-01",
    direction: "out" as const,
    how: ["hand" as const],
    categories: [null],
    accounts: ["joint"],
  };
  assert.deepEqual(activeFilters(filters, []), [
    "accounts",
    "categories",
    "how",
    "direction",
    "dates",
    "amount",
  ]);
  assert.deepEqual(activeFilters({ ...EMPTY_FILTERS, to: "2025-07-31" }, []), ["dates"]);
  assert.deepEqual(activeFilters({ ...EMPTY_FILTERS, amountMin: 0 }, []), ["amount"]);
});

test("clearing a filter clears only that one, and both ends of a range", () => {
  const filters = {
    ...EMPTY_FILTERS,
    search: "shop",
    accounts: ["joint"],
    from: "2025-07-01",
    to: "2025-07-31",
    amountMin: 100,
    amountMax: 500,
  };
  assert.deepEqual(withoutFilter(filters, "dates", []), {
    ...filters,
    from: null,
    to: null,
  });
  assert.deepEqual(withoutFilter(filters, "amount", []), {
    ...filters,
    amountMin: null,
    amountMax: null,
  });
  assert.deepEqual(withoutFilter(filters, "accounts", []), { ...filters, accounts: [] });
  assert.deepEqual(
    withoutFilter({ ...EMPTY_FILTERS, direction: "in" }, "direction", []),
    EMPTY_FILTERS,
  );
  assert.deepEqual(withoutFilter({ ...EMPTY_FILTERS, how: ["rule"] }, "how", []), EMPTY_FILTERS);
  assert.deepEqual(
    withoutFilter({ ...EMPTY_FILTERS, categories: ["c-a"] }, "categories", []),
    EMPTY_FILTERS,
  );
});

test("a month runs from its first day to its last, leap years included", () => {
  assert.deepEqual(monthRange("2025-07"), { from: "2025-07-01", to: "2025-07-31" });
  assert.deepEqual(monthRange("2025-04"), { from: "2025-04-01", to: "2025-04-30" });
  assert.deepEqual(monthRange("2025-02"), { from: "2025-02-01", to: "2025-02-28" });
  assert.deepEqual(monthRange("2024-02"), { from: "2024-02-01", to: "2024-02-29" });
  assert.deepEqual(monthRange("1900-02"), { from: "1900-02-01", to: "1900-02-28" });
  assert.deepEqual(monthRange("2000-02"), { from: "2000-02-01", to: "2000-02-29" });
  assert.deepEqual(monthRange("2025-12"), { from: "2025-12-01", to: "2025-12-31" });
});

test("a malformed month is a bug", () => {
  assert.throws(() => monthRange("2025-13"));
  assert.throws(() => monthRange("2025-7"));
});

test("a year runs from the first of January to the last of December", () => {
  assert.deepEqual(yearRange("2025"), { from: "2025-01-01", to: "2025-12-31" });
  assert.throws(() => yearRange("25"));
});

test("a range reads as a month or a year when it is exactly one", () => {
  assert.deepEqual(periodOf("2025-07-01", "2025-07-31"), { kind: "month", month: "2025-07" });
  assert.deepEqual(periodOf("2024-02-01", "2024-02-29"), { kind: "month", month: "2024-02" });
  assert.deepEqual(periodOf("2025-01-01", "2025-12-31"), { kind: "year", year: "2025" });
  assert.deepEqual(periodOf("2025-07-12", "2025-07-20"), {
    kind: "range",
    from: "2025-07-12",
    to: "2025-07-20",
  });
  assert.deepEqual(periodOf("2025-02-01", "2025-02-29"), {
    kind: "range",
    from: "2025-02-01",
    to: "2025-02-29",
  });
  assert.deepEqual(periodOf("2025-07-12", null), { kind: "range", from: "2025-07-12", to: null });
  assert.deepEqual(periodOf(null, null), null);
});

test("the months and years of the rows, newest first, each once", () => {
  const rows = [row("2025-07-14"), row("2024-12-01"), row("2025-07-01"), row("2025-01-31")];
  assert.deepEqual(monthsOf(rows), ["2025-07", "2025-01", "2024-12"]);
  assert.deepEqual(yearsOf(rows), ["2025", "2024"]);
  assert.deepEqual(monthsOf([]), []);
});

test("parseAmountText reads both habits", () => {
  assert.equal(parseAmountText(""), null);
  assert.equal(parseAmountText("  "), null);
  const cases: [string, number][] = [
    ["12", 1200],
    ["12.5", 1250],
    ["12,50", 1250],
    ["12.50", 1250],
    ["1,24", 124],
    ["1,240", 124000],
    ["1.240", 124000],
    ["1,240.50", 124050],
    ["1.240,50", 124050],
    ["1,240,000", 124000000],
    ["1234,5", 123450],
    [" 0,07 ", 7],
    ["0", 0],
  ];
  for (const [text, minor] of cases) assert.equal(parseAmountText(text), minor, text);
});

test("anything else typed as an amount is invalid, never a guess", () => {
  for (const text of [
    "abc",
    "12.345.67",
    "1,2345",
    "12.",
    "-5",
    "€12",
    "1,240,50",
    ",5",
    "1e3",
    "12 50",
    "1,234.567",
  ])
    assert.equal(parseAmountText(text), "invalid", text);
});

test("a date field's value is a filter only when it is a calendar date", () => {
  assert.equal(dateFilter("2026-11-04"), "2026-11-04");
  assert.equal(dateFilter(""), null);
  assert.equal(dateFilter("20261-11-04"), null);
  assert.equal(dateFilter("2026-02-30"), null);
});

test("the accounts the screen opened on are no filter, and clearing goes back to them", () => {
  const opening = openingAccounts("bnka-personal");
  assert.deepEqual(opening, ["bnka-personal"]);
  assert.deepEqual(openingAccounts(null), []);
  const opened = { ...EMPTY_FILTERS, accounts: ["bnka-personal"] };
  assert.deepEqual(activeFilters(opened, opening), []);
  assert.deepEqual(
    activeFilters(EMPTY_FILTERS, opening),
    ["accounts"],
    "every account is a choice",
  );
  const two = { ...EMPTY_FILTERS, accounts: ["bnka-joint", "bnka-personal"] };
  assert.deepEqual(activeFilters(two, opening), ["accounts"]);
  assert.deepEqual(
    activeFilters({ ...two, accounts: ["bnka-personal", "bnka-joint"] }, [
      "bnka-joint",
      "bnka-personal",
    ]),
    [],
  );
  assert.deepEqual(withoutFilter(two, "accounts", opening), opened);
});

test("a tick adds or takes away an account, in the lens's order, and Any account clears them", () => {
  const lens = ["a", "b", "c"];
  assert.deepEqual(tickedAccounts(["c"], "a", lens), ["a", "c"]);
  assert.deepEqual(tickedAccounts(["a", "c"], "a", lens), ["c"]);
  assert.deepEqual(tickedAccounts(["c"], "c", lens), [], "the last one away is every account");
  assert.deepEqual(tickedAccounts(["a", "c"], null, lens), []);
  assert.deepEqual(tickedAccounts([], "b", lens), ["b"]);
});

test("grouping by account is offered only when more than one account is shown", () => {
  assert.equal(accountGroupOffered(["a"], ["a", "b"]), false);
  assert.equal(accountGroupOffered(["a", "b"], ["a", "b"]), true);
  assert.equal(accountGroupOffered([], ["a", "b"]), true);
  assert.equal(accountGroupOffered([], ["a"]), false);
});

test("the one-offs filter is a chip, cleared to Any", () => {
  const filters = { ...EMPTY_FILTERS, oneOffs: "without" as const };
  assert.deepEqual(activeFilters(filters, []), ["oneOffs"]);
  assert.equal(withoutFilter(filters, "oneOffs", []).oneOffs, null);
  assert.deepEqual(activeFilters({ ...EMPTY_FILTERS, how: ["hand"], oneOffs: "only" }, []), [
    "how",
    "oneOffs",
  ]);
});

test("a trip filter is active, and clearing it clears only it", () => {
  const filters = { ...EMPTY_FILTERS, trip: "t-spain2019", categories: ["c-a"] };
  assert.deepEqual(activeFilters(filters, []), ["trip", "categories"]);
  assert.deepEqual(withoutFilter(filters, "trip", []), { ...filters, trip: null });
});

test("clearing the chip of a rule or a trip a link brought clears it from the address too", () => {
  const bare = { screen: "transactions", rule: null } as const;
  assert.deepEqual(placeAfterClear("rule", { screen: "transactions", rule: "r-1" }), bare);
  assert.deepEqual(
    placeAfterClear("trip", { screen: "transactions", rule: null, trip: "t-spain2019" }),
    bare,
  );
  // Another chip, or nothing named, leaves the address alone.
  assert.equal(placeAfterClear("trip", bare), null);
  assert.equal(placeAfterClear("rule", { screen: "transactions", rule: null, trip: "t-a" }), null);
  assert.equal(placeAfterClear("dates", { screen: "transactions", rule: "r-1" }), null);
  assert.equal(placeAfterClear("trip", { screen: "trips" }), null);
});

test("the savings filter is on when set, and cleared in one tap", () => {
  const filters = { ...EMPTY_FILTERS, savings: "into" as const };
  assert.deepEqual(activeFilters(filters, []), ["savings"]);
  assert.equal(withoutFilter(filters, "savings", []).savings, null);
});

test("clearing the savings chip leaves the address as it is", () => {
  assert.equal(placeAfterClear("savings", { screen: "transactions", rule: null }), null);
});

test("the What recurs filter is on when set, reads as its chip and clears in one tap", () => {
  const whole = { ...EMPTY_FILTERS, recurs: { cost: "rc-abcdefgh" } };
  assert.deepEqual(activeFilters(whole, []), ["recurs"]);
  assert.equal(withoutFilter(whole, "recurs", []).recurs, null);
  assert.equal(tableCopy.chipRecurs("Roadside", null), "What recurs: Roadside");
  assert.equal(tableCopy.chipRecurs("Home", 2024), "What recurs: Home, 2024");
});

test("clearing the What recurs chip a link brought clears it from the address too", () => {
  const bare = { screen: "transactions", rule: null } as const;
  assert.deepEqual(
    placeAfterClear("recurs", { screen: "transactions", rule: null, recurs: { cost: "rc-a" } }),
    bare,
  );
  assert.equal(placeAfterClear("recurs", bare), null);
});

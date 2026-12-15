import assert from "node:assert/strict";
import { test } from "node:test";
import {
  averagedFor,
  leavesOutOneOffs,
  monthOpens,
  monthSteps,
  openingMonth,
  spanSteps,
  steppedEnd,
  totalsKey,
  totalsKeptOf,
} from "./kept.ts";
import { spanEnding } from "./months.ts";
import type { Row } from "../transactions/query.ts";

const LATEST = "2026-11";
const EARLIEST = "2024-03";

test("the totals are kept per lens, apart from the transactions' view", () => {
  assert.equal(totalsKey("ours"), "money.totals.ours");
  assert.notEqual(totalsKey("ours"), totalsKey("mila"));
});

test("a kept span and month come back as they were", () => {
  assert.deepEqual(
    totalsKeptOf({ end: "2025-11", month: null, leaveOut: true }, LATEST, EARLIEST),
    {
      end: "2025-11",
      month: null,
      leaveOut: true,
    },
  );
  assert.deepEqual(
    totalsKeptOf({ end: LATEST, month: "2026-12", leaveOut: false }, LATEST, EARLIEST),
    {
      end: LATEST,
      month: "2026-12",
      leaveOut: false,
    },
  );
  assert.deepEqual(
    totalsKeptOf({ end: EARLIEST, month: EARLIEST, leaveOut: false }, LATEST, EARLIEST),
    {
      end: EARLIEST,
      month: EARLIEST,
      leaveOut: false,
    },
  );
  // A lens with no transactions has no earliest month to hold them to.
  assert.deepEqual(totalsKeptOf({ end: "2001-01", month: null, leaveOut: false }, LATEST, null), {
    end: "2001-01",
    month: null,
    leaveOut: false,
  });
});

test("anything else kept is left unused", () => {
  const refused: unknown[] = [
    null,
    undefined,
    "2025-11",
    [],
    {},
    // The switch is missing, or not a boolean.
    { end: "2025-11", month: null },
    { end: "2025-11", month: null, leaveOut: "yes" },
    { end: "2025-11" },
    { month: null },
    { end: "2025-13", month: null, leaveOut: false },
    { end: "2025-1", month: null, leaveOut: false },
    { end: "2025-11-01", month: null, leaveOut: false },
    { end: 202511, month: null, leaveOut: false },
    { end: "2025-11", month: "November", leaveOut: false },
    { end: "2025-11", month: 3, leaveOut: false },
    // After the last complete month.
    { end: "2026-12", month: null, leaveOut: false },
    // After the current month.
    { end: LATEST, month: "2027-01", leaveOut: false },
    // Before the lens's earliest month.
    { end: "2024-02", month: null, leaveOut: false },
    { end: LATEST, month: "2024-02", leaveOut: false },
  ];
  for (const value of refused) {
    assert.equal(totalsKeptOf(value, LATEST, EARLIEST), null, JSON.stringify(value));
  }
});

test("the span steps a year at a time, and never past the last complete month", () => {
  assert.equal(steppedEnd("2026-11", -12, LATEST), "2025-11");
  assert.equal(steppedEnd("2025-11", 12, LATEST), LATEST);
  // A span kept before a month ended is a year back from a later latest: Later stops there.
  assert.equal(steppedEnd("2025-11", 12, "2026-12"), "2026-11");
  assert.equal(steppedEnd("2026-11", 12, "2026-12"), "2026-12");
});

test("Earlier stops at the span holding the earliest month, Later at the latest span", () => {
  assert.deepEqual(spanSteps(LATEST, LATEST, EARLIEST), { earlier: true, later: false });
  assert.deepEqual(spanSteps("2025-11", LATEST, EARLIEST), { earlier: true, later: true });
  // Dec 2024 to Nov 2025 starts after March 2024; Dec 2023 to Nov 2024 holds it.
  assert.deepEqual(spanSteps("2024-11", LATEST, EARLIEST), { earlier: false, later: true });
  assert.deepEqual(spanSteps("2025-03", LATEST, "2024-04"), { earlier: false, later: true });
  assert.deepEqual(spanSteps("2025-03", LATEST, "2024-03"), { earlier: true, later: true });
  // Nothing to step through without history.
  assert.deepEqual(spanSteps(LATEST, LATEST, null), { earlier: false, later: false });
  // A lens of thirteen to twenty-four months: one step, then none.
  assert.deepEqual(spanSteps("2025-11", LATEST, "2025-06"), { earlier: false, later: true });
});

test("one month steps back to the earliest month and on to the current one", () => {
  assert.deepEqual(monthSteps(LATEST, LATEST, EARLIEST), { previous: true, next: true });
  // The current month, so far: nothing after it.
  assert.deepEqual(monthSteps("2026-12", LATEST, EARLIEST), { previous: true, next: false });
  assert.deepEqual(monthSteps(EARLIEST, LATEST, EARLIEST), { previous: false, next: true });
  // A lens whose history starts this month: that month alone.
  assert.deepEqual(monthSteps("2026-12", LATEST, "2026-12"), { previous: false, next: false });
});

test("one month opens on the month kept, or the last complete one", () => {
  assert.equal(openingMonth("2025-04", LATEST, EARLIEST), "2025-04");
  assert.equal(openingMonth(null, LATEST, EARLIEST), LATEST);
  assert.equal(openingMonth(null, LATEST, null), LATEST);
  // A lens whose history starts this month opens on this month, so far.
  assert.equal(openingMonth(null, LATEST, "2026-12"), "2026-12");
});

test("a month opens on its own only from the lens's earliest month", () => {
  // The span holding the earliest month starts before it: those months stay text.
  assert.equal(monthOpens("2023-12", EARLIEST), false);
  assert.equal(monthOpens("2024-02", EARLIEST), false);
  assert.equal(monthOpens(EARLIEST, EARLIEST), true);
  assert.equal(monthOpens("2026-12", EARLIEST), true);
  // Without history nothing opens.
  assert.equal(monthOpens(LATEST, null), false);
});

test("one month averages the latest twelve, whatever span was kept", () => {
  assert.deepEqual(averagedFor(true, "2025-06", LATEST), spanEnding(LATEST, 12));
  assert.deepEqual(averagedFor(false, "2025-06", LATEST), spanEnding("2025-06", 12));
  assert.equal(averagedFor(true, "2025-06", LATEST).at(-1), LATEST);
});

test("the switch is in force only when the lens has a one-off", () => {
  const row = (oneOff: Row["oneOff"]): Row => ({ oneOff }) as Row;
  const mark = { transaction: { account: "a", source: "api" as const, id: "x" }, by: "m", at: "x" };
  assert.equal(leavesOutOneOffs(true, [row(null)]), false);
  assert.equal(leavesOutOneOffs(true, [row(null), row(mark)]), true);
  assert.equal(leavesOutOneOffs(false, [row(mark)]), false);
});

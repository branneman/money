import assert from "node:assert/strict";
import { test } from "node:test";
import { totalsKey, totalsKeptOf } from "./kept.ts";

const LATEST = "2026-11";
const EARLIEST = "2024-03";

test("the totals are kept per lens, apart from the transactions' view", () => {
  assert.equal(totalsKey("ours"), "money.totals.ours");
  assert.notEqual(totalsKey("ours"), totalsKey("mila"));
});

test("a kept span and month come back as they were", () => {
  assert.deepEqual(totalsKeptOf({ end: "2025-11", month: null }, LATEST, EARLIEST), {
    end: "2025-11",
    month: null,
  });
  assert.deepEqual(totalsKeptOf({ end: LATEST, month: "2026-12" }, LATEST, EARLIEST), {
    end: LATEST,
    month: "2026-12",
  });
  assert.deepEqual(totalsKeptOf({ end: EARLIEST, month: EARLIEST }, LATEST, EARLIEST), {
    end: EARLIEST,
    month: EARLIEST,
  });
  // A lens with no transactions has no earliest month to hold them to.
  assert.deepEqual(totalsKeptOf({ end: "2001-01", month: null }, LATEST, null), {
    end: "2001-01",
    month: null,
  });
});

test("anything else kept is left unused", () => {
  const refused: unknown[] = [
    null,
    undefined,
    "2025-11",
    [],
    {},
    { end: "2025-11" },
    { month: null },
    { end: "2025-13", month: null },
    { end: "2025-1", month: null },
    { end: "2025-11-01", month: null },
    { end: 202511, month: null },
    { end: "2025-11", month: "November" },
    { end: "2025-11", month: 3 },
    // After the last complete month.
    { end: "2026-12", month: null },
    // After the current month.
    { end: LATEST, month: "2027-01" },
    // Before the lens's earliest month.
    { end: "2024-02", month: null },
    { end: LATEST, month: "2024-02" },
  ];
  for (const value of refused) {
    assert.equal(totalsKeptOf(value, LATEST, EARLIEST), null, JSON.stringify(value));
  }
});

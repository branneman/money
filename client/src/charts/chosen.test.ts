import assert from "node:assert/strict";
import { test } from "node:test";
import { monthsBetween } from "../totals/months.ts";
import { chartKeptOf, chosenAfterKey } from "./chosen.ts";

test("the arrows move a month, and Home and End go to the ends", () => {
  assert.equal(chosenAfterKey("ArrowLeft", 5, 40), 4);
  assert.equal(chosenAfterKey("ArrowLeft", 0, 40), 0);
  assert.equal(chosenAfterKey("ArrowRight", 39, 40), 39);
  assert.equal(chosenAfterKey("Home", 17, 40), 0);
  assert.equal(chosenAfterKey("End", 0, 40), 39);
  assert.equal(chosenAfterKey("Enter", 3, 40), null);
});

test("what was kept is used only while its month is shown", () => {
  const months = monthsBetween("2025-01", "2026-11");
  assert.deepEqual(chartKeptOf({ leaveOut: true, month: "2026-03" }, months), {
    leaveOut: true,
    month: "2026-03",
  });
  assert.equal(chartKeptOf({ leaveOut: true, month: "2026-12" }, months), null);
  assert.equal(chartKeptOf({ leaveOut: false, month: "2024-12" }, months), null);
  assert.equal(chartKeptOf({ leaveOut: false, month: null }, months), null);
  assert.equal(chartKeptOf({ leaveOut: "yes", month: "2026-03" }, months), null);
  assert.equal(chartKeptOf(null, months), null);
  assert.equal(chartKeptOf("x", months), null);
});

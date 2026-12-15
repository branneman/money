import assert from "node:assert/strict";
import { test } from "node:test";
import {
  addMonths,
  calendarMonth,
  earliestMonth,
  lastComplete,
  monthBounds,
  monthsBetween,
  spanEnding,
  todayOf,
} from "./months.ts";

test("a date's calendar month, and a string that is no date throws", () => {
  assert.equal(calendarMonth("2026-11-24"), "2026-11");
  assert.throws(() => calendarMonth("2026-13-01"));
  assert.throws(() => calendarMonth("yesterday"));
});

test("today is the local calendar date", () => {
  assert.equal(todayOf(new Date(2026, 11, 15, 23, 30)), "2026-12-15");
  assert.equal(todayOf(new Date(2026, 0, 1, 0, 5)), "2026-01-01");
});

test("months are added across years, forwards and back", () => {
  assert.equal(addMonths("2026-01", -1), "2025-12");
  assert.equal(addMonths("2025-11", 14), "2027-01");
  assert.equal(addMonths("2026-11", 0), "2026-11");
  assert.equal(addMonths("2026-12", 1), "2027-01");
});

test("the last complete month is the one before today's", () => {
  assert.equal(lastComplete("2026-12-15"), "2026-11");
  assert.equal(lastComplete("2026-01-01"), "2025-12");
});

test("a span of months, oldest first", () => {
  const span = spanEnding("2026-11", 12);
  assert.equal(span.length, 12);
  assert.equal(span[0], "2025-12");
  assert.equal(span[11], "2026-11");
  assert.deepEqual(spanEnding("2026-02", 1), ["2026-02"]);
});

test("a month's first and last day, leap years right", () => {
  assert.deepEqual(monthBounds("2024-02"), { from: "2024-02-01", to: "2024-02-29" });
  assert.deepEqual(monthBounds("2025-02"), { from: "2025-02-01", to: "2025-02-28" });
  assert.deepEqual(monthBounds("2026-11"), { from: "2026-11-01", to: "2026-11-30" });
  assert.deepEqual(monthBounds("2026-12"), { from: "2026-12-01", to: "2026-12-31" });
});

test("the earliest month of some dates, or null for none", () => {
  assert.equal(earliestMonth([]), null);
  assert.equal(earliestMonth(["2026-03-02", "2025-11-30", "2026-01-01"]), "2025-11");
});

test("monthsBetween runs over a year's end, and is empty when the order is wrong", () => {
  assert.deepEqual(monthsBetween("2025-11", "2026-02"), [
    "2025-11",
    "2025-12",
    "2026-01",
    "2026-02",
  ]);
  assert.deepEqual(monthsBetween("2026-03", "2026-03"), ["2026-03"]);
  assert.deepEqual(monthsBetween("2026-12", "2026-11"), []);
});

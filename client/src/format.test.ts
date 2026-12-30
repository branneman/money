import assert from "node:assert/strict";
import { test } from "node:test";
import {
  formatAmount,
  formatCount,
  formatColumnAmount,
  formatDate,
  formatDateRange,
  formatDateTime,
  formatDayLong,
  formatOrdinal,
  formatTripDays,
  formatMonth,
  formatMonthLong,
  formatMonthName,
  formatMonthShort,
  formatShortDate,
  formatWholeEuros,
} from "./format.ts";

test("a euro amount in the British form, minus sign first", () => {
  assert.equal(formatAmount(124050, "EUR"), "€1,240.50");
  assert.equal(formatAmount(-8420, "EUR"), "−€84.20");
  assert.equal(formatAmount(-8420, "EUR", { symbol: false }), "−84.20");
  assert.equal(formatAmount(7900, "EUR", { symbol: false, sign: "always" }), "+79.00");
  assert.equal(formatAmount(0, "EUR", { sign: "always" }), "€0.00");
});

test("in a shared column, euros drop the sign the column carries, other currencies keep theirs", () => {
  assert.equal(formatColumnAmount(7900, "EUR"), "+79.00");
  assert.equal(formatColumnAmount(-124050, "EUR"), "−1,240.50");
  assert.equal(formatColumnAmount(1200, "USD"), "+$12.00");
  assert.equal(formatColumnAmount(-500, "JPY"), "−¥500");
});

test("a currency without minor units is not divided", () => {
  assert.equal(formatAmount(500, "JPY", { symbol: false }), "500");
});

test("dates in the British form, with September as Sep", () => {
  assert.equal(formatDate("2026-09-04"), "4 Sep 2026");
  assert.equal(formatShortDate("2026-11-24", 2026), "24 Nov");
  assert.equal(formatShortDate("2025-11-24", 2026), "24 Nov 2025");
  assert.equal(formatMonth("2026-11"), "Nov 2026");
});

test("a date or month that is not one is refused, not printed", () => {
  assert.throws(() => formatDate("2026-13-04"), /not a month/);
  assert.throws(() => formatDate("2026-00-04"), /not a month/);
  assert.throws(() => formatDate("24 Nov 2026"), /not a date/);
  assert.throws(() => formatDate(""), /not a date/);
  assert.throws(() => formatMonth("2026-13"), /not a month/);
  assert.throws(() => formatMonth("2026"), /not a month/);
});

test("a UTC time on the clock of the tests' time zone, in 24 hours", () => {
  assert.equal(formatDateTime("2026-11-24T02:10:00Z"), "24 Nov 2026, 03:10");
  assert.equal(formatDateTime("2026-07-31T22:30:00Z"), "1 Aug 2026, 00:30");
  assert.throws(() => formatDateTime("yesterday"));
});

test("a count in the British form, grouped in thousands", () => {
  assert.equal(formatCount(0), "0");
  assert.equal(formatCount(446), "446");
  assert.equal(formatCount(1240), "1,240");
  assert.equal(formatCount(1234567), "1,234,567");
});

test("whole euros, rounded half away from zero", () => {
  assert.equal(formatWholeEuros(65449), "654");
  assert.equal(formatWholeEuros(-7450), "−75");
  assert.equal(formatWholeEuros(50), "1");
  assert.equal(formatWholeEuros(-50), "−1");
  assert.equal(formatWholeEuros(143100, { symbol: true }), "€1,431");
  assert.equal(formatWholeEuros(-143100, { symbol: true }), "−€1,431");
  assert.equal(formatWholeEuros(0), "0");
});

test("a month by its short, long and bare name", () => {
  assert.equal(formatMonthShort("2026-11"), "Nov");
  assert.equal(formatMonthLong("2026-11"), "November 2026");
  assert.equal(formatMonthName("2026-11"), "November");
  assert.equal(formatMonthName("2026-05"), "May");
  assert.throws(() => formatMonthShort("2026"), /not a month/);
  assert.throws(() => formatMonthLong("2026-13"), /not a month/);
  assert.throws(() => formatMonthName("nov"), /not a month/);
});

test("a trip's days are short within a month and a year, and in full across a New Year", () => {
  assert.equal(formatDateRange("2025-10-11", "2025-10-18"), "11 – 18 Oct");
  assert.equal(formatDateRange("2026-07-18", "2026-08-01"), "18 Jul – 1 Aug");
  assert.equal(formatDateRange("2025-12-28", "2026-01-03"), "28 Dec 2025 – 3 Jan 2026");
  assert.equal(formatDateRange("2025-10-11", "2025-10-11"), "11 Oct");
});

test("a trip's days as pieces: the year once when both days share it", () => {
  assert.deepEqual(formatTripDays("2019-07-20", "2019-08-02"), {
    first: "20 Jul",
    last: "2 Aug 2019",
    single: false,
  });
  assert.deepEqual(formatTripDays("2025-12-28", "2026-01-03"), {
    first: "28 Dec 2025",
    last: "3 Jan 2026",
    single: false,
  });
  assert.deepEqual(formatTripDays("2025-10-11", "2025-10-11"), {
    first: "11 Oct",
    last: "11 Oct 2025",
    single: true,
  });
});

test("a day with its month in full, the year only when it is another", () => {
  assert.equal(formatDayLong("2026-12-01", 2026), "1 December");
  assert.equal(formatDayLong("2026-09-30", 2026), "30 September");
  assert.equal(formatDayLong("2025-12-12", 2026), "12 December 2025");
  assert.throws(() => formatDayLong("2026-13-01", 2026));
});

test("a place in an order, in figures", () => {
  assert.deepEqual([1, 2, 3, 4, 10, 11, 12, 13, 21, 22, 23, 101, 111].map(formatOrdinal), [
    "1st",
    "2nd",
    "3rd",
    "4th",
    "10th",
    "11th",
    "12th",
    "13th",
    "21st",
    "22nd",
    "23rd",
    "101st",
    "111th",
  ]);
});

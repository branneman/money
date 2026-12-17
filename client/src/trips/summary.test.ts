import assert from "node:assert/strict";
import { test } from "node:test";
import { identityOf, UNCATEGORISED } from "@money/shared";
import type { Categorised, Category, Transaction, Trip } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import { keptCategoryOf, tripCategory, tripHeadline, tripTotals, tripYears } from "./summary.ts";

let counter = 0;
const transaction = (date: string, amount: number, currency = "EUR"): Transaction =>
  ({
    account: "joint",
    source: "api",
    id: `t${++counter}`,
    date,
    amount,
    currency,
    counterparty_name: null,
    counterparty_account: null,
    description: "",
  }) as Transaction;

const inTrip = (tripId: string, added: boolean, below: string | null = null): Categorised => ({
  own: false,
  category: "holiday",
  why: { kind: "trip", tripId, added, below },
});
const plain = (category: string | null): Categorised => ({
  own: false,
  category,
  why: { kind: "none" },
});
const byHand: Categorised = {
  own: false,
  category: "other",
  why: { kind: "hand", by: "mila", at: "2026-01-01T00:00:00Z" },
};

const row = (t: Transaction, categorised: Categorised): Row => ({
  transaction: t,
  categorised,
  oneOff: null,
});
const mapOf = (rows: Row[]): Map<string, Categorised> =>
  new Map(rows.map((r) => [identityOf(r.transaction), r.categorised]));
const ref = (t: Transaction) => ({ account: t.account, source: t.source, id: t.id });

const trip = (id: string, from: string, to: string, payments: Transaction[] = []): Trip => ({
  id,
  name: id,
  from,
  to,
  category: "holiday",
  takes_from: [],
  payments: payments.map(ref),
});

const totals = (rows: Row[], trips: Trip[]) => tripTotals(rows, trips, mapOf(rows));
const years = (rows: Row[], trips: Trip[], categories: ReadonlySet<string> | "all" = "all") =>
  tripYears(rows, trips, mapOf(rows), categories, []);
const now = new Date("2026-12-17T12:00:00Z");

test("a trip's total is what went out less what came in, in cents, and counts its rows", () => {
  const booking = transaction("2026-03-01", -50000);
  const day = transaction("2026-07-20", -12000);
  const refund = transaction("2026-07-25", 2000);
  const rows = [
    row(booking, inTrip("t-aaaaaaaa", true)),
    row(day, inTrip("t-aaaaaaaa", false, "groceries")),
    row(refund, inTrip("t-aaaaaaaa", false, "groceries")),
  ];
  const [result] = totals(rows, [trip("t-aaaaaaaa", "2026-07-18", "2026-08-01", [booking])]);
  assert.equal(result.cents, 60000);
  assert.equal(result.count, 3);
  assert.equal(result.leftOut, 0);
});

test("a total in another currency is left out and counted", () => {
  const euro = transaction("2026-07-20", -1000);
  const dollar = transaction("2026-07-21", -9999, "USD");
  const rows = [row(euro, inTrip("t-aaaaaaaa", false)), row(dollar, inTrip("t-aaaaaaaa", false))];
  const [result] = totals(rows, [trip("t-aaaaaaaa", "2026-07-18", "2026-08-01")]);
  assert.equal(result.cents, 1000);
  assert.equal(result.count, 1);
  assert.equal(result.leftOut, 1);
});

test("the total per category says what the trip took from each, and what was added by hand", () => {
  const booking = transaction("2026-03-01", -50000);
  const shop = transaction("2026-07-20", -3000);
  const shop2 = transaction("2026-07-21", -2000);
  const loose = transaction("2026-07-22", -700);
  const rows = [
    row(booking, inTrip("t-aaaaaaaa", true)),
    row(shop, inTrip("t-aaaaaaaa", false, "groceries")),
    row(shop2, inTrip("t-aaaaaaaa", false, "groceries")),
    row(loose, inTrip("t-aaaaaaaa", false, null)),
  ];
  const [result] = totals(rows, [trip("t-aaaaaaaa", "2026-07-18", "2026-08-01", [booking])]);
  assert.deepEqual(result.byCategory, [
    { category: "groceries", cents: 5000 },
    { category: UNCATEGORISED, cents: 700 },
    { category: "added", cents: 50000 },
  ]);
});

test("a payment set by hand is left out of the total and listed", () => {
  const booking = transaction("2026-03-01", -50000);
  const handSet = transaction("2026-04-01", -8000);
  const rows = [row(booking, inTrip("t-aaaaaaaa", true)), row(handSet, byHand)];
  const [result] = totals(rows, [
    trip("t-aaaaaaaa", "2026-07-18", "2026-08-01", [booking, handSet]),
  ]);
  assert.equal(result.cents, 50000);
  assert.deepEqual(result.handSet, [ref(handSet)]);
});

test("a trip with an October booking in January is counted in January's year and says so", () => {
  const booking = transaction("2025-10-05", -90000);
  const day = transaction("2026-01-10", -4000);
  const rows = [row(booking, inTrip("t-aaaaaaaa", true)), row(day, inTrip("t-aaaaaaaa", false))];
  const t = trip("t-aaaaaaaa", "2026-01-08", "2026-01-15", [booking]);
  const [result] = totals(rows, [t]);
  assert.equal(result.otherYear, true);
  const [only] = years(rows, [t]);
  assert.equal(only.year, 2026);
  assert.equal(only.cents, 94000);
  assert.equal(years(rows, [t]).length, 1);
});

test("a trip with everything in its own year does not say so", () => {
  const day = transaction("2026-07-20", -4000);
  const rows = [row(day, inTrip("t-aaaaaaaa", false))];
  const [result] = totals(rows, [trip("t-aaaaaaaa", "2026-07-18", "2026-08-01")]);
  assert.equal(result.otherYear, false);
});

test("years come newest first, trips within a year newest first", () => {
  const a = transaction("2025-05-18", -100);
  const b = transaction("2025-10-12", -200);
  const c = transaction("2026-07-20", -300);
  const rows = [
    row(a, inTrip("t-aaaaaaaa", false)),
    row(b, inTrip("t-bbbbbbbb", false)),
    row(c, inTrip("t-cccccccc", false)),
  ];
  const result = years(rows, [
    trip("t-aaaaaaaa", "2025-05-17", "2025-05-24"),
    trip("t-bbbbbbbb", "2025-10-11", "2025-10-18"),
    trip("t-cccccccc", "2026-07-18", "2026-08-01"),
  ]);
  assert.deepEqual(
    result.map((y) => y.year),
    [2026, 2025],
  );
  assert.deepEqual(
    result[1].trips.map((t) => t.trip.id),
    ["t-bbbbbbbb", "t-aaaaaaaa"],
  );
  assert.equal(result[1].cents, 300);
});

test("outside is the spending in the trip categories, in that year, in no trip", () => {
  const inside = transaction("2026-07-20", -1000);
  const outside = transaction("2026-02-01", -14000);
  const outsideRefund = transaction("2026-03-01", 4000);
  const elsewhere = transaction("2026-02-02", -999, "EUR");
  const otherCategory = transaction("2026-02-03", -5000);
  const rows = [
    row(inside, inTrip("t-aaaaaaaa", false)),
    row(outside, plain("holiday")),
    row(outsideRefund, plain("holiday")),
    row(elsewhere, plain("groceries")),
    row(otherCategory, plain("groceries")),
  ];
  const [result] = years(rows, [trip("t-aaaaaaaa", "2026-07-18", "2026-08-01")]);
  assert.equal(result.outside, 10000);
});

test("a year with only spending outside any trip is a row of its own", () => {
  const trips = [trip("t-aaaaaaaa", "2026-07-18", "2026-08-01")];
  const inside = transaction("2026-07-20", -1000);
  const outside = transaction("2024-02-01", -14000);
  const rows = [row(inside, inTrip("t-aaaaaaaa", false)), row(outside, plain("holiday"))];
  const result = years(rows, trips);
  assert.deepEqual(
    result.map((y) => y.year),
    [2026, 2024],
  );
  assert.deepEqual(result[1].trips, []);
  assert.equal(result[1].outside, 14000);
  assert.equal(result[1].cents, 0);
});

test("a hand-set payment of a trip is outside the trip, so the trips and outside add up to Totals", () => {
  const inside = transaction("2026-07-20", -1000);
  const handSet = transaction("2026-04-01", -8000);
  const rows = [
    row(inside, inTrip("t-aaaaaaaa", false)),
    row(handSet, { ...byHand, category: "holiday" }),
  ];
  const [result] = years(rows, [trip("t-aaaaaaaa", "2026-07-18", "2026-08-01", [handSet])]);
  assert.equal(result.outside, 8000);
  assert.equal(result.cents + result.outside, 9000);
  assert.equal(result.trips[0].otherYear, false);
});

test("a hand-set payment dated in another year does not raise the other-year note", () => {
  const handSet = transaction("2025-12-30", -8000);
  const rows = [row(handSet, { ...byHand, category: "holiday" })];
  const [result] = years(rows, [trip("t-aaaaaaaa", "2026-07-18", "2026-08-01", [handSet])]);
  assert.equal(result.trips[0].otherYear, false);
});

test("a trip whose category was merged counts the merged category as its own", () => {
  const categories: Category[] = [
    { id: "old", name: "Old", description: "", group: "irregular", merged_into: "holiday" },
    { id: "holiday", name: "Holiday", description: "", group: "irregular" },
  ];
  const inside = transaction("2026-07-20", -1000);
  const loose = transaction("2026-02-01", -700);
  const rows = [row(inside, inTrip("t-aaaaaaaa", false)), row(loose, plain("holiday"))];
  const merged = { ...trip("t-aaaaaaaa", "2026-07-18", "2026-08-01"), category: "old" };
  assert.equal(tripCategory(merged, categories), "holiday");
  const [result] = tripYears(rows, [merged], mapOf(rows), new Set(["holiday"]), categories);
  assert.equal(result.trips.length, 1);
  assert.equal(result.outside, 700);
  const [all] = tripYears(rows, [merged], mapOf(rows), "all", categories);
  assert.equal(all.outside, 700);
});

test("a chosen category shows only its trips and its outside spending", () => {
  const holiday = transaction("2026-07-20", -1000);
  const short = transaction("2026-10-12", -500);
  const loose = transaction("2026-02-01", -700);
  const looseShort = transaction("2026-02-02", -300);
  const rows = [
    row(holiday, inTrip("t-aaaaaaaa", false)),
    row(short, {
      own: false,
      category: "short",
      why: { kind: "trip", tripId: "t-bbbbbbbb", added: false, below: null },
    }),
    row(loose, plain("holiday")),
    row(looseShort, plain("short")),
  ];
  const trips = [
    trip("t-aaaaaaaa", "2026-07-18", "2026-08-01"),
    { ...trip("t-bbbbbbbb", "2026-10-11", "2026-10-18"), category: "short" },
  ];
  const [all] = years(rows, trips, "all");
  assert.equal(all.cents, 1500);
  assert.equal(all.outside, 1000);
  const [onlyShort] = years(rows, trips, new Set(["short"]));
  assert.deepEqual(
    onlyShort.trips.map((t) => t.trip.id),
    ["t-bbbbbbbb"],
  );
  assert.equal(onlyShort.cents, 500);
  assert.equal(onlyShort.outside, 300);
});

test("a transfer between own accounts is nobody's spending", () => {
  const own = transaction("2026-02-01", -5000);
  const rows = [row(own, { own: true })];
  assert.deepEqual(years(rows, [trip("t-aaaaaaaa", "2026-07-18", "2026-08-01")])[0].outside, 0);
});

test("the headline averages from the first trip's year to this year, empty years as nothing", () => {
  const trips = [
    trip("t-aaaaaaaa", "2024-07-18", "2024-08-01"),
    trip("t-bbbbbbbb", "2026-07-18", "2026-08-01"),
  ];
  const rows = [
    row(transaction("2024-07-20", -30000), inTrip("t-aaaaaaaa", false)),
    row(transaction("2026-07-20", -60000), inTrip("t-bbbbbbbb", false)),
  ];
  const headline = tripHeadline(years(rows, trips), now);
  assert.deepEqual(headline, { cents: 90000, years: 3, perYear: 30000 });
});

test("the headline of no trips is nothing", () => {
  assert.deepEqual(tripHeadline([], now), { cents: 0, years: 0, perYear: 0 });
});

test("a year with only outside spending does not start the headline's years", () => {
  const trips = [trip("t-bbbbbbbb", "2026-07-18", "2026-08-01")];
  const rows = [
    row(transaction("2020-07-20", -999), plain("holiday")),
    row(transaction("2026-07-20", -60000), inTrip("t-bbbbbbbb", false)),
  ];
  assert.deepEqual(tripHeadline(years(rows, trips), now), {
    cents: 60000,
    years: 1,
    perYear: 60000,
  });
});

test("what the select kept is used only for a category a trip of the lens has", () => {
  const offered = ["holiday", "short"];
  assert.equal(keptCategoryOf({ category: "short" }, offered), "short");
  assert.equal(keptCategoryOf({ category: null }, offered), null);
  assert.equal(keptCategoryOf({ category: "gone" }, offered), null);
  assert.equal(keptCategoryOf({ category: 3 }, offered), null);
  assert.equal(keptCategoryOf(null, offered), null);
  assert.equal(keptCategoryOf("holiday", offered), null);
});

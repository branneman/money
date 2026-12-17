// What the trips came to: each trip's total, by the category it took from, the years they fall
// in with what was spent in the trip categories outside any trip, and the headline over them.
// Pure over the lens's rows; the clock is passed in. A total is spending as Totals counts it:
// money out less money in, in cents, positive when spent, with another currency left out.
import { identityOf, resolveCategory, UNCATEGORISED } from "@money/shared";
import type { Categorised, Category, TransactionRef, Trip } from "@money/shared";

import type { Row } from "../transactions/query.ts";

// What a trip took from a category, or "added" for what was added to it by hand.
export const ADDED = "added";

export type TripTotal = {
  trip: Trip;
  cents: number;
  // The payments the total adds up.
  count: number;
  // Payments in another currency, left out of the total.
  leftOut: number;
  // Largest first, what was added last; the category is its id, UNCATEGORISED or ADDED.
  byCategory: Array<{ category: string; cents: number }>;
  // Whether a payment of the trip is dated in another calendar year than the trip's first day.
  otherYear: boolean;
  // The trip's added payments whose category is set by hand, which the trip does not count.
  handSet: TransactionRef[];
};

export type TripYear = {
  year: number;
  // Newest first.
  trips: TripTotal[];
  // The trips' totals.
  cents: number;
  // The spending in the trip categories shown, this calendar year, in no trip.
  outside: number;
};

const yearOf = (date: string): number => Number(date.slice(0, 4));

const spent = (row: Row): number => -row.transaction.amount;

export const tripTotals = (
  rows: readonly Row[],
  trips: readonly Trip[],
  categorised: ReadonlyMap<string, Categorised>,
): TripTotal[] => {
  const counted = new Map<string, Row[]>();
  for (const row of rows) {
    const { why } = row.categorised.own ? { why: null } : row.categorised;
    if (why === null || why.kind !== "trip") continue;
    counted.set(why.tripId, [...(counted.get(why.tripId) ?? []), row]);
  }
  return trips.map((trip): TripTotal => {
    const named = counted.get(trip.id) ?? [];
    const euros = named.filter((row) => row.transaction.currency === "EUR");
    const taken = new Map<string, number>();
    for (const row of euros) {
      const { why } = row.categorised.own ? { why: null } : row.categorised;
      if (why === null || why.kind !== "trip") throw new Error("a counted row is not in a trip");
      const from = why.added ? ADDED : (why.below ?? UNCATEGORISED);
      taken.set(from, (taken.get(from) ?? 0) + spent(row));
    }
    const byCategory = [...taken]
      .map(([category, cents]) => ({ category, cents }))
      .sort(
        (a, b) => Number(a.category === ADDED) - Number(b.category === ADDED) || b.cents - a.cents,
      );
    const first = yearOf(trip.from);
    return {
      trip,
      cents: euros.reduce((sum, row) => sum + spent(row), 0),
      count: euros.length,
      leftOut: named.length - euros.length,
      byCategory,
      otherYear: named.some((row) => yearOf(row.transaction.date) !== first),
      handSet: trip.payments.filter((ref) => {
        const found = categorised.get(identityOf(ref));
        return found !== undefined && !found.own && found.why.kind === "hand";
      }),
    };
  });
};

// Newest `from` first, ties by id, as the document keeps its trips.
const newestFirst = (a: TripTotal, b: TripTotal): number =>
  a.trip.from < b.trip.from ? 1 : a.trip.from > b.trip.from ? -1 : a.trip.id < b.trip.id ? -1 : 1;

// The category a trip takes for, as rows carry it: through merges. A category deleted or unknown
// is no category any row has, so the trip keeps its own id.
export const tripCategory = (trip: Trip, categories: readonly Category[]): string =>
  resolveCategory(trip.category, categories) ?? trip.category;

// The years of the trips shown, newest first. A trip counts whole in the year of its first day.
// `categories` is the trip categories shown: the chosen one, or "all" for every category a trip
// of the lens has, both as merges resolve them. A payment added to a trip is in it only when its
// why names the trip, so one set by hand is outside, as Totals counts it.
export const tripYears = (
  rows: readonly Row[],
  trips: readonly Trip[],
  categorised: ReadonlyMap<string, Categorised>,
  categories: ReadonlySet<string> | "all",
  categoryList: readonly Category[],
): TripYear[] => {
  const shownCategories =
    categories === "all"
      ? new Set(trips.map((trip) => tripCategory(trip, categoryList)))
      : categories;
  const shown = trips.filter((trip) => shownCategories.has(tripCategory(trip, categoryList)));

  const outside = new Map<number, number>();
  for (const row of rows) {
    const { categorised: assigned, transaction } = row;
    if (assigned.own || assigned.category === null) continue;
    if (!shownCategories.has(assigned.category) || assigned.why.kind === "trip") continue;
    if (transaction.currency !== "EUR") continue;
    const year = yearOf(transaction.date);
    outside.set(year, (outside.get(year) ?? 0) + spent(row));
  }

  const totals = tripTotals(rows, shown, categorised);
  const years = new Set([...totals.map((total) => yearOf(total.trip.from)), ...outside.keys()]);
  return [...years]
    .sort((a, b) => b - a)
    .map((year) => {
      const inYear = totals.filter((total) => yearOf(total.trip.from) === year).sort(newestFirst);
      return {
        year,
        trips: inYear,
        cents: inYear.reduce((sum, total) => sum + total.cents, 0),
        outside: outside.get(year) ?? 0,
      };
    })
    .filter((year) => year.trips.length > 0 || year.outside !== 0);
};

// The total over every year with a trip, and the average per year over the years from the
// first trip's to this year's (or the last trip's, when that is later), a year with no trip
// counted as nothing. Nothing at all when no year has a trip.
export const tripHeadline = (
  years: readonly TripYear[],
  now: Date,
): { cents: number; years: number; perYear: number } => {
  const withTrips = years.filter((year) => year.trips.length > 0);
  if (withTrips.length === 0) return { cents: 0, years: 0, perYear: 0 };
  const first = Math.min(...withTrips.map((year) => year.year));
  const last = Math.max(now.getFullYear(), ...withTrips.map((year) => year.year));
  const cents = withTrips.reduce((sum, year) => sum + year.cents, 0);
  const count = last - first + 1;
  return { cents, years: count, perYear: Math.round(cents / count) };
};

// What the select is kept as in the page's memory, per lens: the category chosen, or null for
// every trip.
export const tripsKey = (lensKey: string): string => `money.trips.${lensKey}`;

// What was kept, if the screen can still show it: a category that has a trip of the lens, or
// null for all trips. Anything else is left unused.
export const keptCategoryOf = (value: unknown, offered: readonly string[]): string | null => {
  if (typeof value !== "object" || value === null) return null;
  const { category } = value as Record<string, unknown>;
  return typeof category === "string" && offered.includes(category) ? category : null;
};

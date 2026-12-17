import type { Rule, Trip } from "./documents.ts";
import type { TripChange } from "./validate.ts";

const newestFirst = (a: Trip, b: Trip): number =>
  a.from < b.from ? 1 : a.from > b.from ? -1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;

// Puts replace by id or add, removes drop; the result is newest `from` first, ties by id.
export const applyTripChange = (stored: readonly Trip[], change: TripChange): Trip[] => {
  const replaced = new Set([...change.put.map((trip) => trip.id), ...change.remove]);
  return [...stored.filter((trip) => !replaced.has(trip.id)), ...change.put].sort(newestFirst);
};

// Pairs of ids whose days share a day, touching ends included.
export const overlappingTrips = (trips: readonly Trip[]): Array<[string, string]> => {
  const byStart = [...trips].sort((a, b) => (a.from < b.from ? -1 : a.from > b.from ? 1 : 0));
  const pairs: Array<[string, string]> = [];
  byStart.forEach((trip, index) => {
    for (let next = index + 1; next < byStart.length && byStart[next].from <= trip.to; next++) {
      pairs.push([trip.id, byStart[next].id]);
    }
  });
  return pairs;
};

export const tripOn = (trips: readonly Trip[], date: string): Trip | null =>
  trips.find((trip) => trip.from <= date && date <= trip.to) ?? null;

export const isDated = (rule: Rule): boolean =>
  rule.match.date_from !== undefined || rule.match.date_to !== undefined;

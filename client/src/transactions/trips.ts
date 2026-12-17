// The changes to the lens's trips made from the selection bar and from the sheet, and the
// choices and counts they offer. A payment is in at most one trip, so adding one to a trip
// takes it out of the trip it was in, in the same change. A transfer between own accounts is in
// no trip.
import { identityOf } from "@money/shared";
import type { TransactionRef, Trip, TripChange } from "@money/shared";

import type { Row } from "./query.ts";

const without = (trip: Trip, gone: ReadonlySet<string>): Trip => ({
  ...trip,
  payments: trip.payments.filter((p) => !gone.has(identityOf(p))),
});

const holds = (trip: Trip, identities: ReadonlySet<string>): boolean =>
  trip.payments.some((p) => identities.has(identityOf(p)));

// Puts the trip with the payments added to it, and each other trip that held any of them
// without. A payment the trip holds already stays where it is. Nothing to put when every
// payment is there already.
export const addToTrip = (
  trips: readonly Trip[],
  tripId: string,
  refs: readonly TransactionRef[],
  version: number,
): TripChange => {
  const target = trips.find((trip) => trip.id === tripId);
  if (target === undefined) throw new Error("the trip is not in the trips");
  const inTarget = new Set(target.payments.map(identityOf));
  const adding = new Map(
    refs.filter((r) => !inTarget.has(identityOf(r))).map((r) => [identityOf(r), r] as const),
  );
  if (adding.size === 0) return { version, put: [], remove: [] };
  const identities = new Set(adding.keys());
  const left = trips.filter((trip) => trip.id !== tripId && holds(trip, identities));
  return {
    version,
    put: [
      { ...target, payments: [...target.payments, ...adding.values()] },
      ...left.map((trip) => without(trip, identities)),
    ],
    remove: [],
  };
};

// Puts each trip that holds any of the payments, without them.
export const removeFromTrips = (
  trips: readonly Trip[],
  refs: readonly TransactionRef[],
  version: number,
): TripChange => {
  const identities = new Set(refs.map(identityOf));
  return {
    version,
    put: trips.filter((trip) => holds(trip, identities)).map((trip) => without(trip, identities)),
    remove: [],
  };
};

// The trips to choose from: the one whose days hold the date first, then the newest first.
export const tripChoices = (trips: readonly Trip[], date: string | null): Trip[] => {
  const newest = [...trips].sort((a, b) =>
    a.from < b.from ? 1 : a.from > b.from ? -1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0,
  );
  const here = date === null ? undefined : newest.find((t) => t.from <= date && date <= t.to);
  return here === undefined ? newest : [here, ...newest.filter((t) => t !== here)];
};

// How many of the rows adding to a trip would change: those not between own accounts and, when a
// trip is chosen, not in it already. With none chosen, those that could be added somewhere.
export const addableCount = (
  rows: readonly Row[],
  trips: readonly Trip[],
  tripId: string | null,
): number => {
  const target = trips.find((trip) => trip.id === tripId);
  const inTarget = new Set(target?.payments.map(identityOf));
  return rows.filter((r) => !r.categorised.own && !inTarget.has(identityOf(r.transaction))).length;
};

// How many of the rows are payments added to a trip, which can be taken out of it.
export const removableCount = (rows: readonly Row[], trips: readonly Trip[]): number => {
  const added = new Set(trips.flatMap((trip) => trip.payments.map(identityOf)));
  return rows.filter((r) => !r.categorised.own && added.has(identityOf(r.transaction))).length;
};

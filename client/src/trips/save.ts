// Saving one change to the lens's trips, against the version they came from. A stale save is
// put again once, on top of the newer trips, unless the other person's save touched one of the
// same trips: then it is not sent, and their version is shown. A refusal comes back as its
// problems, said with the trips' names.
import { deepEqual } from "@money/shared";
import type { Trip, TripChange, TripsDocument } from "@money/shared";

import type { SaveResult } from "../api.ts";
import { failedNotice } from "../app/save-outcome.ts";
import { tripsCopy } from "../copy.ts";
import type { Notice } from "../transactions/use-change-save.ts";

// Whether any trip `mine` puts or removes is not what it was in `base` now that `current` is
// the stored document. `theirs` are those trips as they are now; none when they were deleted.
export const reapplyTripChange = (
  mine: TripChange,
  base: TripsDocument,
  current: TripsDocument,
): { change: TripChange } | { theirs: Trip[] } => {
  const touched = new Set([...mine.put.map((trip) => trip.id), ...mine.remove]);
  const idOf = (trips: readonly Trip[]) => new Map(trips.map((trip) => [trip.id, trip] as const));
  const before = idOf(base.trips);
  const now = idOf(current.trips);
  const changed = [...touched].filter((id) => !deepEqual(before.get(id), now.get(id)));
  if (changed.length === 0) return { change: { ...mine, version: current.version } };
  return { theirs: changed.flatMap((id) => now.get(id) ?? []) };
};

export type TripSaved =
  | { kind: "saved"; document: TripsDocument }
  // The other person changed one of the same trips: nothing was applied over it.
  | { kind: "theirs"; theirs: Trip[]; document: TripsDocument }
  // Refused, with the problems in words; the newer document when the save had been stale.
  | { kind: "invalid"; problems: string[]; document: TripsDocument | null }
  // Stale twice over: the newest document the other person left.
  | { kind: "stale"; notice: Notice; document: TripsDocument }
  | { kind: "failed"; notice: Notice };

export const saveTripChange = async (
  send: (change: TripChange) => Promise<SaveResult<TripsDocument>>,
  mine: TripChange,
  base: TripsDocument,
): Promise<TripSaved> => {
  const first = await send(mine);
  if (first.kind === "ok") return { kind: "saved", document: first.document };
  if (first.kind === "invalid")
    return { kind: "invalid", problems: first.problems, document: null };
  if (first.kind !== "stale") return { kind: "failed", notice: failedNotice(first) };
  const again = reapplyTripChange(mine, base, first.current);
  if ("theirs" in again) {
    return { kind: "theirs", theirs: again.theirs, document: first.current };
  }
  const second = await send(again.change);
  if (second.kind === "ok") return { kind: "saved", document: second.document };
  if (second.kind === "invalid") {
    return { kind: "invalid", problems: second.problems, document: first.current };
  }
  if (second.kind === "stale") {
    return { kind: "stale", notice: failedNotice(second), document: second.current };
  }
  return { kind: "failed", notice: failedNotice(second) };
};

const position = /^trips\[(\d+)\]/;

// The server's problems name positions in the document after the change; a person is told
// the trips by name. A problem with no words of its own is said in general, one for one.
export const problemWords = (problems: readonly string[], after: readonly Trip[]): string[] =>
  problems.map((problem) => {
    const name = (index: string): string | null => after[Number(index)]?.name ?? null;
    const overlap = /^trips\[(\d+)\]: overlaps trips\[(\d+)\]$/.exec(problem);
    if (overlap !== null) {
      const [first, second] = [name(overlap[1]), name(overlap[2])];
      if (first !== null && second !== null) return tripsCopy.problemOverlap(first, second);
    }
    const elsewhere = /^trips\[\d+\]\.payments\[\d+\]: is in trips\[(\d+)\] as well$/.exec(problem);
    if (elsewhere !== null) {
      const other = name(elsewhere[1]);
      if (other !== null) return tripsCopy.problemPaymentElsewhere(other);
    }
    const twice = position.exec(problem);
    if (twice !== null && problem.endsWith("is in this trip twice")) {
      const own = name(twice[1]);
      if (own !== null) return tripsCopy.problemPaymentTwice(own);
    }
    return tripsCopy.problemOther;
  });

// One trip edited where it is read: the fields as the person types them, begun from a trip or
// from nothing, and checked as the server will check the trip before anything is sent. Pure.
import { deepEqual, identityOf } from "@money/shared";
import type { Category, TransactionRef, Trip, TripChange } from "@money/shared";

import { tripsCopy } from "../copy.ts";
import { formatDateRange } from "../format.ts";
import { defaultTakesFrom } from "../rules/takes-from.ts";
import type { Notice } from "../transactions/use-change-save.ts";

export type TripForm = {
  name: string;
  from: string;
  to: string;
  category: string;
  takesFrom: string[];
};

const MAX_NAME = 100;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const formOf = (trip: Trip): TripForm => ({
  name: trip.name,
  from: trip.from,
  to: trip.to,
  category: trip.category,
  takesFrom: [...trip.takes_from],
});

// A new trip: the category of the newest trip, so a household with one holiday category never
// picks it, and the categories a dated rule took over: the day-to-day group and uncategorised.
export const newTripForm = (
  trips: readonly Trip[],
  categories: readonly Category[],
  dates: { from: string; to: string } = { from: "", to: "" },
): TripForm => {
  const newest = trips.reduce<Trip | null>(
    (best, trip) => (best === null || trip.from > best.from ? trip : best),
    null,
  );
  return {
    name: "",
    from: dates.from,
    to: dates.to,
    category: newest?.category ?? "",
    takesFrom: defaultTakesFrom(categories),
  };
};

export const tripOf = (form: TripForm, id: string, payments: readonly TransactionRef[]): Trip => ({
  id,
  name: form.name.trim(),
  from: form.from,
  to: form.to,
  category: form.category,
  takes_from: [...form.takesFrom],
  payments: [...payments],
});

// What is wrong with the fields, said at the field. `others` are the lens's other trips, never
// the one edited. An overlap is said at the first day, naming the other trip and its dates.
export const formProblems = (
  form: TripForm,
  others: readonly Trip[],
): Partial<Record<keyof TripForm, string>> => {
  const problems: Partial<Record<keyof TripForm, string>> = {};
  const name = form.name.trim();
  if (name === "") problems.name = tripsCopy.nameNeeded;
  else if (name.length > MAX_NAME) problems.name = tripsCopy.nameTooLong;
  if (!DATE.test(form.from)) problems.from = tripsCopy.fromNeeded;
  if (!DATE.test(form.to)) problems.to = tripsCopy.toNeeded;
  if (form.category === "") problems.category = tripsCopy.choosePlease;
  if (problems.from === undefined && problems.to === undefined) {
    if (form.from > form.to) problems.to = tripsCopy.backwards;
    else {
      const clash = others.find((other) => form.from <= other.to && other.from <= form.to);
      if (clash !== undefined) {
        problems.from = tripsCopy.overlaps(clash.name, formatDateRange(clash.from, clash.to));
      }
    }
  }
  return problems;
};

// The problems to say now. Once Save has been tried, all of them. Before, only those of the dates
// themselves, an overlap and a first day after the last, which can be said as soon as both days
// are filled; a field still empty waits for Save, so nothing is said of what has not been typed.
export const problemsShown = (
  form: TripForm,
  found: Partial<Record<keyof TripForm, string>>,
  tried: boolean,
): Partial<Record<keyof TripForm, string>> => {
  if (tried) return found;
  if (!DATE.test(form.from) || !DATE.test(form.to)) return {};
  return {
    ...(found.from === undefined ? {} : { from: found.from }),
    ...(found.to === undefined ? {} : { to: found.to }),
  };
};

// One edit, begun when Edit, Delete or "Add a trip" is pressed and dropped when it ends, so
// nothing of one edit is left for the next.
export type TripEditState = {
  // The trip's id: the one edited, or the new one's.
  id: string;
  // The trip as it was when the edit began, or null for a new one.
  base: Trip | null;
  form: TripForm;
  // Editing the fields, or asked to delete the trip and shown what that changes.
  mode: "edit" | "delete";
  // Once Save has been tried, each field says its own problem as it is typed.
  tried: boolean;
  // How the last save went, when it did not end the edit.
  notice: Notice | null;
  // What the server refused, in words.
  refused: readonly string[];
  // The other person saved first: Save applies the edit again, on top of theirs.
  again: boolean;
};

const begun = { mode: "edit", tried: false, notice: null, refused: [], again: false } as const;

export const editingOf = (trip: Trip): TripEditState => ({
  ...begun,
  id: trip.id,
  base: trip,
  form: formOf(trip),
});

export const deletingOf = (trip: Trip): TripEditState => ({ ...editingOf(trip), mode: "delete" });

export const newEditing = (
  trips: readonly Trip[],
  categories: readonly Category[],
  id: string,
  dates?: { from: string; to: string },
): TripEditState => ({
  ...begun,
  id,
  base: null,
  form: newTripForm(trips, categories, dates),
});

// The change this edit sends against `version`: the trip put, or removed. A trip keeps the
// payments added to it, which the fields do not hold.
export const changeOf = (editing: TripEditState, version: number): TripChange =>
  editing.mode === "delete"
    ? { version, put: [], remove: [editing.id] }
    : {
        version,
        put: [tripOf(editing.form, editing.id, editing.base?.payments ?? [])],
        remove: [],
      };

// The change that takes one payment out of a trip, the rest as they are.
export const withoutPayment = (trip: Trip, ref: TransactionRef, version: number): TripChange => ({
  version,
  put: [
    {
      ...trip,
      payments: trip.payments.filter((p) => identityOf(p) !== identityOf(ref)),
    },
  ],
  remove: [],
});

// The trip as it is now, when the other person changed it since `start`; null when it is the
// same, or gone.
export const changedMeanwhile = (start: Trip, trips: readonly Trip[]): Trip | null => {
  const now = trips.find((trip) => trip.id === start.id);
  return now === undefined || deepEqual(now, start) ? null : now;
};

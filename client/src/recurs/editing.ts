// What answering and editing on the What recurs screen builds: the cost a Yes makes, the dismissal
// a No makes, a cost put again with its anchors written afresh, and the fields of an amount of
// their own, checked as the server will check them. Pure.
import { answeredRefs, transactionKey } from "@money/shared";
import type { Dismissal, OwnAmount, RecurringCost, RecurringDocument, Rhythm } from "@money/shared";

import { recursCopy } from "../copy.ts";
import { defaultTick } from "./list.ts";
import type { Found } from "./list.ts";
import type { Series } from "./series.ts";

export const MAX_NAME = 100;
const MAX_AMOUNT = 100_000_000;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const AMOUNT = /^\d+(?:[.,]\d{1,2})?$/;

// A found series becomes a cost on the latest payment; a category, on its average year.
export const yesTo = (found: Found, newId: () => string): RecurringCost =>
  found.kind === "series"
    ? {
        id: newId(),
        name: found.series.name,
        of: { series: [...found.series.anchors] },
        basis: "latest",
        save: defaultTick(found.series.rhythm),
      }
    : {
        id: newId(),
        name: found.category.name,
        of: { category: found.category.id },
        basis: "average",
        save: true,
      };

// Turned down, keeping what identifies it, so it is not found again.
export const noTo = (found: Found, newId: () => string): Dismissal =>
  found.kind === "series"
    ? { id: newId(), of: { series: [...found.series.anchors] } }
    : { id: newId(), of: { category: found.category.id } };

// A cost of a series saved again takes the series' newest payments as its anchors, so the cost
// follows the series as it grows, leaving out any that another entry of the list holds (an
// anchor is in one entry only); if every one is held elsewhere it keeps the anchors it has. A
// cost with no series found keeps the anchors it has.
export const withFreshAnchors = (
  cost: RecurringCost,
  series: Series | null,
  doc: RecurringDocument,
): RecurringCost => {
  if (series === null || !("series" in cost.of)) return cost;
  const held = answeredRefs(doc);
  const free = series.anchors.filter((anchor) => {
    const holder = held.get(transactionKey(anchor));
    return holder === undefined || holder === cost.id;
  });
  return free.length === 0 ? cost : { ...cost, of: { series: free } };
};

export type OwnForm = { amount: string; rhythm: Rhythm; from: string };

// The cents of an amount typed as 12,50 or 12.50, or null when it is not one.
export const centsOf = (text: string): number | null => {
  const typed = text.trim();
  if (!AMOUNT.test(typed)) return null;
  const [whole, fraction = ""] = typed.replace(",", ".").split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
};

export const ownProblems = (form: OwnForm): Partial<Record<keyof OwnForm, string>> => {
  const problems: Partial<Record<keyof OwnForm, string>> = {};
  const cents = centsOf(form.amount);
  if (cents === null) problems.amount = recursCopy.amountNeeded;
  else if (cents < 1) problems.amount = recursCopy.amountNotZero;
  else if (cents > MAX_AMOUNT) problems.amount = recursCopy.amountTooBig;
  if (form.from.trim() !== "" && !MONTH.test(form.from.trim())) problems.from = recursCopy.fromBad;
  return problems;
};

// The amount of their own the fields describe; they must have passed ownProblems.
export const ownOf = (form: OwnForm): OwnAmount => {
  const amount = centsOf(form.amount);
  if (amount === null) throw new Error("an own amount was made from fields that were not checked");
  const from = form.from.trim();
  return from === "" ? { amount, rhythm: form.rhythm } : { amount, rhythm: form.rhythm, from };
};

// The fields as a cost holds them, for editing.
export const formOfOwn = (own: OwnAmount): OwnForm => ({
  amount: (own.amount / 100).toFixed(2),
  rhythm: own.rhythm,
  from: own.from ?? "",
});

export const nameProblem = (name: string): string | null => {
  const trimmed = name.trim();
  if (trimmed === "") return recursCopy.nameNeeded;
  return trimmed.length > MAX_NAME ? recursCopy.nameTooLong : null;
};

export const handCost = (form: { name: string } & OwnForm, newId: () => string): RecurringCost => {
  const own = ownOf(form);
  return {
    id: newId(),
    name: form.name.trim(),
    of: { hand: true },
    basis: "own",
    own,
    save: defaultTick(own.rhythm),
  };
};

// Each edit of a cost, as the cost put again: its anchors written afresh from its series.
export const costTicked = (
  cost: RecurringCost,
  series: Series | null,
  doc: RecurringDocument,
): RecurringCost => withFreshAnchors({ ...cost, save: !cost.save }, series, doc);

export const costOnBasis = (
  cost: RecurringCost,
  basis: "latest" | "last-12" | "average",
  series: Series | null,
  doc: RecurringDocument,
): RecurringCost => {
  const rest: RecurringCost = { ...cost, basis };
  delete rest.own;
  return withFreshAnchors(rest, series, doc);
};

export const costOnOwn = (
  cost: RecurringCost,
  form: OwnForm,
  series: Series | null,
  doc: RecurringDocument,
): RecurringCost => withFreshAnchors({ ...cost, basis: "own", own: ownOf(form) }, series, doc);

export const costRenamed = (
  cost: RecurringCost,
  name: string,
  series: Series | null,
  doc: RecurringDocument,
): RecurringCost => withFreshAnchors({ ...cost, name: name.trim() }, series, doc);

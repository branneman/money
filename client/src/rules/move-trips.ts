// Moving the set's dated rules to trips, worked out before anything is saved. A dated rule and
// a trip say the same thing (days that take over some categories), so each rule that can
// becomes a trip with the id `t-` and its own, and is removed. A rule whose trip is already
// there, because an earlier move saved the trips and failed on the rules, is not put again, only
// removed, so a repeat finishes the job.
import {
  applyTripChange,
  categoriseAll,
  isDated,
  overlappingTrips,
  preview,
  UNCATEGORISED,
} from "@money/shared";
import type { Categorised, Category, Move, Rule, Trip, TripChange } from "@money/shared";

import { rulesCopy } from "../copy.ts";
import { formatCount } from "../format.ts";
import type { Lens } from "./change.ts";

export type Refusal = { ruleId: string; reason: "overlaps" | "no-end" | "no-start" };

export type MovePlan = {
  // The trips to put. Its version is 0: the one the trips document has is filled in when sent.
  change: TripChange;
  // Every rule that goes: those that become a trip, and those whose trip is already there.
  removeRules: string[];
  // Dated rules that stay as they are, and why.
  refused: Refusal[];
  // The conditions, other than dates and what it takes over, a rule that becomes a trip loses.
  notKept: Array<{ ruleId: string; conditions: string[] }>;
  // For a refused rule that overlaps, the names of what it overlaps, so the person sees what to fix.
  overlapsWith: Array<{ ruleId: string; names: string[] }>;
  // Rules that named nothing to take over, so their trip takes everything on its days.
  takesEverything: string[];
};

// A name a trip accepts: one line, not blank, at most 100 characters; the category's name when
// the rule's own is blank.
export const tripNameOf = (own: string | undefined, fallback: string): string => {
  const clean = (text: string) => text.replace(/\s+/g, " ").trim().slice(0, 100).trim();
  const named = clean(own ?? "");
  return named === "" ? clean(fallback) : named;
};

const tripIdOf = (rule: Rule): string => `t-${rule.id.slice(2)}`;

// Conditions a trip has no place for.
const NOT_CONDITIONS = new Set(["date_from", "date_to", "takes_from"]);

export const planMove = (
  rules: readonly Rule[],
  trips: readonly Trip[],
  categories: readonly Category[],
): MovePlan => {
  const dated = rules.filter(isDated);
  const existing = new Set(trips.map((trip) => trip.id));
  const repeats = dated.filter((rule) => existing.has(tripIdOf(rule)));
  const fresh = dated.filter((rule) => !existing.has(tripIdOf(rule)));

  const refused = new Map<string, Refusal["reason"]>();
  for (const rule of fresh) {
    const { date_from: from, date_to: to } = rule.match;
    if (from === undefined) refused.set(rule.id, "no-start");
    else if (to === undefined) refused.set(rule.id, "no-end");
  }
  // Each candidate as a trip, to find who overlaps whom, with the trips there already.
  const candidates = fresh.filter((rule) => !refused.has(rule.id));
  const asTrip = (rule: Rule): Trip => ({
    id: tripIdOf(rule),
    name: "",
    from: rule.match.date_from ?? "",
    to: rule.match.date_to ?? "",
    category: rule.category,
    takes_from: [],
    payments: [],
  });
  const ruleOfTrip = new Map(candidates.map((rule) => [tripIdOf(rule), rule.id] as const));
  const nameOfCategory = (id: string): string =>
    categories.find((category) => category.id === id)?.name ?? rulesCopy.untitled;
  const nameOfRule = (rule: Rule): string => tripNameOf(rule.name, nameOfCategory(rule.category));
  const names = new Map([
    ...trips.map((trip) => [trip.id, trip.name] as const),
    ...candidates.map((rule) => [tripIdOf(rule), nameOfRule(rule)] as const),
  ]);
  const clashes = new Map<string, string[]>();
  for (const [a, b] of overlappingTrips([...trips, ...candidates.map(asTrip)])) {
    for (const [id, other] of [
      [a, b],
      [b, a],
    ] as const) {
      const ruleId = ruleOfTrip.get(id);
      if (ruleId === undefined) continue;
      refused.set(ruleId, "overlaps");
      clashes.set(ruleId, [...(clashes.get(ruleId) ?? []), names.get(other) ?? rulesCopy.untitled]);
    }
  }

  const everything = [...categories.map((category) => category.id), UNCATEGORISED];
  const moving = candidates.filter((rule) => !refused.has(rule.id));
  const put = moving.map((rule): Trip => ({
    ...asTrip(rule),
    name: nameOfRule(rule),
    takes_from: rule.match.takes_from?.length ? [...rule.match.takes_from] : everything,
  }));

  return {
    change: { version: 0, put, remove: [] },
    removeRules: [...repeats, ...moving].map((rule) => rule.id),
    refused: fresh
      .filter((rule) => refused.has(rule.id))
      .map((rule) => ({ ruleId: rule.id, reason: refused.get(rule.id) as Refusal["reason"] })),
    overlapsWith: [...clashes].map(([ruleId, names]) => ({ ruleId, names })),
    notKept: moving
      .map((rule) => ({
        ruleId: rule.id,
        conditions: Object.keys(rule.match).filter((key) => !NOT_CONDITIONS.has(key)),
      }))
      .filter((entry) => entry.conditions.length > 0),
    takesEverything: moving.filter((rule) => !rule.match.takes_from?.length).map((rule) => rule.id),
  };
};

// "3 date ranges are not trips yet", the line on Rules while the set has dated rules.
export const moveLine = (n: number): string =>
  n === 1 ? rulesCopy.moveLineOne : rulesCopy.moveLine(formatCount(n));

// What the move changes: the transactions that change category once the trips are in and the
// rules are gone.
export const moveMoves = (
  lens: Lens,
  plan: MovePlan,
): { moves: Move[]; after: Map<string, Categorised> } => {
  const gone = new Set(plan.removeRules);
  const rules = lens.rules.filter((rule) => !gone.has(rule.id));
  const trips = applyTripChange(lens.trips, plan.change);
  const { transactions, overrides, categories, own, before } = lens;
  const after = categoriseAll(transactions, rules, overrides, categories, own, trips);
  return { moves: preview(transactions, before, after), after };
};

// The words once the move is saved. The transactions are the sheet's own count, worked out when
// Save was pressed: the stored categorising is right, but a count taken after the trips are in
// would be over a set that did not have them yet. A repeat, which puts no trip, says what it did.
export const moveDoneWords = (plan: MovePlan, transactions: number): string =>
  plan.change.put.length > 0
    ? rulesCopy.moveDone(plan.change.put.length, transactions)
    : rulesCopy.moveDoneRepeat(plan.removeRules.length, transactions);

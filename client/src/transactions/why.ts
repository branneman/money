// Why a transaction has its category, for the sheet: by hand (who, the day, what the trips and
// rules would give without it, by which rule or trip, and the trip it is added to, which does not
// count it), by a trip, by which rule, or nothing matched; or that it has none, being between
// own accounts, whatever override is stored on it. A rule is named by its title, as the Rules
// screen names it, and never by its place in the stored list: the screen numbers only Between
// us, and putting an older list in order moves every place.
import { UNCATEGORISED, categoriseOne, identityOf } from "@money/shared";
import type { Category, Rule, Trip } from "@money/shared";
import { tripsCopy } from "../copy.ts";
import { titleOf } from "../rules/reading.ts";
import type { Row } from "./query.ts";

export type Explanation =
  | {
      kind: "hand";
      by: string;
      day: string;
      // The category the trips and rules would give without it, and the title of the rule or
      // the name of the trip that would, both null when none does.
      without: { category: string | null; rule: string | null; trip: string | null };
      // The name of the trip it is added to, which does not count it while it is set by hand.
      addedTo: string | null;
    }
  | { kind: "trip"; trip: Trip; added: boolean }
  | { kind: "rule"; rule: Rule; title: string }
  | { kind: "none" }
  | { kind: "own" };

// The rule the categorising names, where it says it is.
const ruleAt = (rules: readonly Rule[], index: number, id: string): Rule => {
  const rule = rules[index];
  if (rule?.id !== id) throw new Error("the rule is not where the categorising said");
  return rule;
};

// The trip the categorising names.
const tripOf = (trips: readonly Trip[], id: string): Trip => {
  const trip = trips.find((t) => t.id === id);
  if (trip === undefined) throw new Error("the trip is not where the categorising said");
  return trip;
};

export const explain = (
  row: Row,
  rules: readonly Rule[],
  categories: readonly Category[],
  trips: readonly Trip[],
): Explanation => {
  if (row.categorised.own) return { kind: "own" };
  const { why } = row.categorised;
  switch (why.kind) {
    case "hand": {
      const without = categoriseOne(row.transaction, rules, new Map(), categories, trips);
      const identity = identityOf(row.transaction);
      const addedTo = trips.find((trip) =>
        trip.payments.some((ref) => identityOf(ref) === identity),
      );
      return {
        kind: "hand",
        by: why.by,
        // The server's clock, as `YYYY-MM-DDTHH:MM:SSZ`: the day is its first ten characters.
        day: why.at.slice(0, 10),
        without: {
          category: without.category,
          rule:
            without.why.kind === "rule"
              ? titleOf(ruleAt(rules, without.why.index, without.why.ruleId), categories)
              : null,
          trip: without.why.kind === "trip" ? tripOf(trips, without.why.tripId).name : null,
        },
        addedTo: addedTo?.name ?? null,
      };
    }
    case "trip":
      return { kind: "trip", trip: tripOf(trips, why.tripId), added: why.added };
    case "rule": {
      const rule = ruleAt(rules, why.index, why.ruleId);
      return { kind: "rule", rule, title: titleOf(rule, categories) };
    }
    case "none":
      return { kind: "none" };
  }
};

// What the sheet offers about the category: to set one by hand, to send one set by hand back
// to the rules, and the rule to open. A transfer between own accounts has no category, so
// none: an override on it would do nothing.
export type Actions = { byHand: boolean; backToRule: boolean; openRule: Rule | null };

export const actionsOf = (why: Explanation): Actions => ({
  byHand: why.kind !== "own",
  backToRule: why.kind === "hand",
  openRule: why.kind === "rule" ? why.rule : null,
});

// The categories a trip takes over on its days, named for the middle of a sentence: uncategorised
// is not a name, so it is in lower case.
export const takenOver = (
  takesFrom: readonly string[],
  names: ReadonlyMap<string, string>,
): string[] =>
  takesFrom.map((id) => (id === UNCATEGORISED ? tripsCopy.uncategorised : (names.get(id) ?? id)));

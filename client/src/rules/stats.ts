import { categoriseOne, ruleMatches } from "@money/shared";
import type { Category, Rule, Trip } from "@money/shared";
import type { Row } from "../transactions/query.ts";

// `ownOnly`: it takes none, and everything it matches is between own accounts, which no rule
// sees. Such a rule is never shadowed: the line for it says why it takes none. `tripOnly`: it
// takes none, and every row it matches (that is not between own accounts) a trip took first.
export type RuleStats = {
  id: string;
  takes: number;
  byHand: number;
  ownOnly: boolean;
  tripOnly: boolean;
  shadowedBy: string | null;
};

// Whether a trip took the row, before any rule saw it.
const byTrip = (row: Row): boolean => !row.categorised.own && row.categorised.why.kind === "trip";

// The first earlier rule that matches every row this rule could take, or null. A transfer
// between own accounts is left out: no rule takes it, the earlier rule included. So is a row a
// trip took: trips come before every rule, so no earlier rule caught it.
const shadower = (earlier: readonly Rule[], matched: readonly Row[]): string | null => {
  const seen = matched.filter((r) => !r.categorised.own && !byTrip(r));
  if (seen.length === 0) return null;
  const found = earlier.find((e) => seen.every((r) => ruleMatches(e, r.transaction)));
  return found?.id ?? null;
};

export const ruleStats = (
  rules: readonly Rule[],
  rows: readonly Row[],
  categories: readonly Category[],
  trips: readonly Trip[],
): RuleStats[] => {
  const takenBy = new Map<string, number>();
  const handBy = new Map<string, number>();
  const bump = (map: Map<string, number>, id: string) => map.set(id, (map.get(id) ?? 0) + 1);
  for (const { transaction, categorised } of rows) {
    // No rule sees a transfer between own accounts, and no hand sets its category.
    if (categorised.own) continue;
    if (categorised.why.kind === "rule") bump(takenBy, categorised.why.ruleId);
    else if (categorised.why.kind === "hand") {
      // A trip would take it before any rule, so no rule counts it then.
      const would = categoriseOne(transaction, rules, new Map(), categories, trips).why;
      if (would.kind === "rule") bump(handBy, would.ruleId);
    }
  }
  return rules.map((rule, index) => {
    const takes = takenBy.get(rule.id) ?? 0;
    const matched = takes === 0 ? rows.filter((r) => ruleMatches(rule, r.transaction)) : [];
    const ownOnly = matched.length > 0 && matched.every((r) => r.categorised.own);
    const tripOnly =
      !ownOnly && matched.length > 0 && matched.every((r) => r.categorised.own || byTrip(r));
    return {
      id: rule.id,
      takes,
      byHand: handBy.get(rule.id) ?? 0,
      ownOnly,
      tripOnly,
      shadowedBy:
        takes === 0 && !ownOnly && !tripOnly ? shadower(rules.slice(0, index), matched) : null,
    };
  });
};

import { categoriseOne, ruleMatches } from "@money/shared";
import type { Category, Rule } from "@money/shared";
import type { Row } from "../transactions/query.ts";

export type RuleStats = { id: string; takes: number; byHand: number; shadowedBy: string | null };

// The first earlier rule that matches every row this rule matches, or null.
const shadower = (earlier: readonly Rule[], rule: Rule, rows: readonly Row[]): string | null => {
  const matched = rows.filter((r) => ruleMatches(rule, r.transaction));
  if (matched.length === 0) return null;
  const found = earlier.find((e) => matched.every((r) => ruleMatches(e, r.transaction)));
  return found?.id ?? null;
};

export const ruleStats = (
  rules: readonly Rule[],
  rows: readonly Row[],
  categories: readonly Category[],
): RuleStats[] => {
  const takenBy = new Map<string, number>();
  const handBy = new Map<string, number>();
  const bump = (map: Map<string, number>, id: string) => map.set(id, (map.get(id) ?? 0) + 1);
  for (const { transaction, categorised } of rows) {
    // No rule sees a transfer between own accounts, and no hand sets its category.
    if (categorised.own) continue;
    if (categorised.why.kind === "rule") bump(takenBy, categorised.why.ruleId);
    else if (categorised.why.kind === "hand") {
      const would = categoriseOne(transaction, rules, new Map(), categories).why;
      if (would.kind === "rule") bump(handBy, would.ruleId);
    }
  }
  return rules.map((rule, index) => {
    const takes = takenBy.get(rule.id) ?? 0;
    return {
      id: rule.id,
      takes,
      byHand: handBy.get(rule.id) ?? 0,
      shadowedBy: takes === 0 ? shadower(rules.slice(0, index), rule, rows) : null,
    };
  });
};

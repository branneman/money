import { UNCATEGORISED, categoriseAll, preview } from "@money/shared";
import type { Category, Move, Override, Rule, Transaction } from "@money/shared";
import { applyRuleEdit } from "../data/edits.ts";

export const datedRule = (input: {
  id: string;
  name: string;
  from: string;
  to: string;
  category: string;
  takesFrom: string[];
}): Rule => ({
  id: input.id,
  name: input.name,
  category: input.category,
  match: { date_from: input.from, date_to: input.to, takes_from: input.takesFrom },
});

export const defaultTakesFrom = (categories: readonly Category[]): string[] => [
  ...categories
    .filter((c) => c.group === "day-to-day" && c.deleted !== true && c.merged_into === undefined)
    .map((c) => c.id),
  UNCATEGORISED,
];

// What placing the rule above every other one would move, over the lens's transactions; null
// when a rule with its id is already there.
export const datedRulePreview = (
  lens: {
    transactions: readonly Transaction[];
    rules: readonly Rule[];
    overrides: readonly Override[];
    categories: readonly Category[];
  },
  rule: Rule,
): Move[] | null => {
  const after = applyRuleEdit(lens.rules, { kind: "prepend", rule });
  if (after === null) return null;
  const { transactions, overrides, categories } = lens;
  return preview(
    transactions,
    categoriseAll(transactions, lens.rules, overrides, categories),
    categoriseAll(transactions, after, overrides, categories),
  );
};

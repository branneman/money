import { UNCATEGORISED, categoriseAll, preview } from "@money/shared";
import type {
  Categorised,
  Category,
  Move,
  OwnNumbers,
  Override,
  Rule,
  Transaction,
  Trip,
} from "@money/shared";
import { applyRuleEdit } from "../data/edits.ts";
import type { Household } from "../household.ts";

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

// What adding the rule would move, over the lens's transactions: as a Date range it goes first
// of all. Null when a rule with its id is already there. `before` is the categorising of those
// transactions under `rules` that the store already holds, so only "after" is worked out.
export const datedRulePreview = (
  lens: {
    transactions: readonly Transaction[];
    rules: readonly Rule[];
    overrides: readonly Override[];
    categories: readonly Category[];
    household: Household;
    own: OwnNumbers;
    trips: readonly Trip[];
    before: Map<string, Categorised>;
  },
  rule: Rule,
): Move[] | null => {
  const after = applyRuleEdit(lens.rules, { kind: "add", rule }, lens.household);
  if (after === null) return null;
  const { transactions, overrides, categories, own, trips, before } = lens;
  return preview(
    transactions,
    before,
    categoriseAll(transactions, after, overrides, categories, own, trips),
  );
};

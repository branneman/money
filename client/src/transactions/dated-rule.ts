import { UNCATEGORISED } from "@money/shared";
import type { Category, Rule } from "@money/shared";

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

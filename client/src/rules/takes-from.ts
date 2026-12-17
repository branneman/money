import { UNCATEGORISED } from "@money/shared";
import type { Category } from "@money/shared";

// What a date range or a trip takes over until it is told otherwise: the day-to-day categories in
// use, and uncategorised.
export const defaultTakesFrom = (categories: readonly Category[]): string[] => [
  ...categories
    .filter((c) => c.group === "day-to-day" && c.deleted !== true && c.merged_into === undefined)
    .map((c) => c.id),
  UNCATEGORISED,
];

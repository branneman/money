// What the categories screen lists: the categories in use by group, this year's total in each,
// and the ones put away.
import { GROUPS, UNCATEGORISED, identityOf } from "@money/shared";
import type { Categorised, Category, Group, Transaction } from "@money/shared";
import { LOCALE } from "../format.ts";
import { inUse } from "../inbox/queue.ts";

// The year of a moment, as the text of its ISO date. Dates elsewhere stay strings.
export const thisYear = (now: Date): string => now.toISOString().slice(0, 4);

// The sum of signed amounts, and its currency; null when the sum mixes currencies.
export type Total = { amount: number; currency: string | null };

// For each category that has some, the total of this year's transactions categorised as it.
// A transfer between own accounts has no category, so it adds to none.
export const yearTotals = (
  transactions: readonly Transaction[],
  categorised: ReadonlyMap<string, Categorised>,
  year: string,
): Map<string, Total> => {
  const totals = new Map<string, Total>();
  for (const t of transactions) {
    if (t.date.slice(0, 4) !== year) continue;
    const c = categorised.get(identityOf(t));
    if (c === undefined || c.own || c.category === null) continue;
    const category = c.category;
    const so_far = totals.get(category);
    totals.set(
      category,
      so_far === undefined
        ? { amount: t.amount, currency: t.currency }
        : {
            amount: so_far.amount + t.amount,
            currency: so_far.currency === t.currency ? t.currency : null,
          },
    );
  }
  return totals;
};

const byName = (a: Category, b: Category): number =>
  a.name.localeCompare(b.name, LOCALE, { sensitivity: "base" });

export type GroupOfCategories = { group: Group; categories: Category[] };

// The groups that have a category in use, in the fixed order; each by name.
export const groupsOf = (categories: readonly Category[]): GroupOfCategories[] =>
  GROUPS.map((group) => ({
    group,
    categories: categories.filter((c) => inUse(c) && c.group === group).sort(byName),
  })).filter((g) => g.categories.length > 0);

// The choices of a takes-over list, in sections as the categories screen lists them:
// Uncategorised first, on its own, then each group's categories in use, by name.
export type TakesSection = { group: Group | null; options: string[] };

export const takesSections = (categories: readonly Category[]): TakesSection[] => [
  { group: null, options: [UNCATEGORISED] },
  ...groupsOf(categories).map(({ group, categories: members }) => ({
    group,
    options: members.map((c) => c.id),
  })),
];

// Deleted and merged categories, by name.
export const retiredOf = (categories: readonly Category[]): Category[] =>
  categories.filter((c) => !inUse(c)).sort(byName);

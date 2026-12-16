// What the income chart shows: the lens's income per month, whether it is steady or flexible,
// its lowest month, how many payments a month holds, and the years.
import type { Category, Group } from "@money/shared";
import { groupsOf } from "../categories/totals.ts";
import type { Household } from "../household.ts";
import type { Monthly } from "../totals/counting.ts";
import { calendarMonth, monthBounds } from "../totals/months.ts";
import type { Month } from "../totals/months.ts";
import { viewForCell } from "../totals/opening.ts";
import { SORTS } from "../transactions/filters.ts";
import { query } from "../transactions/query.ts";
import type { Row } from "../transactions/query.ts";
import type { View } from "../transactions/remembered.ts";

const INCOME: Group = "income";

// Cents; `oneOff` when an income one-off of the month is among those counted.
export type IncomeMonth = { month: Month; cents: number; oneOff: boolean };

export const incomeMonths = (monthly: Monthly): IncomeMonth[] => {
  const marked = new Set(incomeOneOffMonths(monthly));
  return monthly.months.map(({ month, income }) => ({
    month,
    cents: income,
    oneOff: marked.has(month),
  }));
};

const incomeOneOffMonths = (monthly: Monthly): Month[] =>
  monthly.oneOffs.filter((o) => o.group === INCOME).map((o) => o.month);

// Only these can be left out of income's numbers.
export const incomeOneOffs = (monthly: Monthly): number => incomeOneOffMonths(monthly).length;

export const averageOf = (months: readonly IncomeMonth[]): number => {
  if (months.length === 0) throw new Error("an average needs months");
  return months.reduce((sum, m) => sum + m.cents, 0) / months.length;
};

export type IncomeKind = "steady" | "flexible" | "too-few";

// The months that decide, and the least of them that make an income steady.
const DECIDING = 12;
const MIN_MONTHS = 3;
// Within 5% of the median: 20 × the distance is at most the median, so no rounding enters.
const within = (cents: number, median: number): boolean =>
  20 * Math.abs(cents - median) <= Math.abs(median);

const medianOf = (sorted: readonly number[]): number => {
  const middle = sorted.length >> 1;
  return sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

// Steady when at least three quarters of the last twelve months (all, when fewer) are within
// 5% of their median; a lens with no income at all is steady.
export const incomeKind = (cents: readonly number[]): IncomeKind => {
  const last = cents.slice(-DECIDING);
  if (last.length < MIN_MONTHS) return "too-few";
  const median = medianOf([...last].sort((a, b) => a - b));
  const inside = last.filter((c) => within(c, median)).length;
  return inside * 4 >= last.length * 3 ? "steady" : "flexible";
};

const extreme = (
  months: readonly IncomeMonth[],
  better: (a: number, b: number) => boolean,
): IncomeMonth => {
  if (months.length === 0) throw new Error("a month to pick needs months");
  return months.reduce((best, m) => (better(m.cents, best.cents) ? m : best));
};

// The latest on a tie.
export const lowestMonth = (months: readonly IncomeMonth[]): IncomeMonth =>
  extreme(months, (a, b) => a <= b);

export const highestMonth = (months: readonly IncomeMonth[]): IncomeMonth =>
  extreme(months, (a, b) => a >= b);

// The ids of the income group's categories in use.
export const incomeCategories = (categories: readonly Category[]): string[] =>
  (groupsOf(categories).find((g) => g.group === INCOME)?.categories ?? []).map((c) => c.id);

// The income group's payments from the first day of `first` to the last of `last`, as
// Transactions filters them.
const paymentsBetween = (
  categories: readonly string[],
  first: Month,
  last: Month,
  leaveOut: boolean,
): View =>
  viewForCell(
    { categories: [...categories], direction: null },
    monthBounds(first).from,
    monthBounds(last).to,
    leaveOut,
  );

// What the month's payments open in Transactions.
export const paymentsView = (
  categories: readonly string[],
  month: Month,
  leaveOut: boolean,
): View => paymentsBetween(categories, month, month, leaveOut);

// How many payments Transactions will show for each month, so the readout and the table never
// disagree with it: the months' own filters but the dates, run once over every month shown,
// and counted by booking date.
export const paymentsPerMonth = (
  rows: readonly Row[],
  categories: readonly string[],
  months: readonly Month[],
  leaveOut: boolean,
  household: Household,
): Map<Month, number> => {
  if (months.length === 0) throw new Error("payments are counted over months");
  const view = paymentsBetween(categories, months[0], months[months.length - 1], leaveOut);
  const counts = new Map(months.map((month) => [month, 0]));
  for (const { transaction } of query(rows, view.filters, SORTS["date-desc"], household)) {
    const month = calendarMonth(transaction.date);
    const count = counts.get(month);
    if (count === undefined) throw new Error("a payment is outside the months shown");
    counts.set(month, count + 1);
  }
  return counts;
};

export type IncomeYear = {
  year: string;
  // January to December; null before the history and after the last complete month.
  cells: (IncomeMonth | null)[];
  // Exact, over the year's months shown.
  average: number;
  soFar: boolean;
  lowest: IncomeMonth;
  highest: IncomeMonth;
};

// Per calendar year, oldest first; the year of `current` is so far.
export const incomeYears = (months: readonly IncomeMonth[], current: Month): IncomeYear[] => {
  const byYear = new Map<string, IncomeMonth[]>();
  for (const m of months) {
    const year = m.month.slice(0, 4);
    byYear.set(year, [...(byYear.get(year) ?? []), m]);
  }
  return [...byYear].map(([year, inYear]) => ({
    year,
    cells: Array.from(
      { length: 12 },
      (_, i) => inYear.find((m) => Number(m.month.slice(5)) === i + 1) ?? null,
    ),
    average: averageOf(inYear),
    soFar: year === current.slice(0, 4),
    lowest: lowestMonth(inYear),
    highest: highestMonth(inYear),
  }));
};

// Each calendar month's mean over the months shown; null when none is shown.
export const calendarAverages = (months: readonly IncomeMonth[]): (number | null)[] =>
  Array.from({ length: 12 }, (_, i) => {
    const same = months.filter((m) => Number(m.month.slice(5)) === i + 1);
    return same.length === 0 ? null : averageOf(same);
  });

export const incomeKey = (lensKey: string): string => `money.income.${lensKey}`;

// What a category spends in a year, and what the last 12 months held, over the same counting
// Totals reads, so a category's year here is the year Totals shows, less what is left out.
import type { Category } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import { countedRows } from "../totals/counting.ts";
import { lastComplete, spanEnding, todayOf } from "../totals/months.ts";
import type { Month } from "../totals/months.ts";

export type CategoryYears = {
  years: Array<{ year: number; cents: number; count: number }>;
  // The years the average is made of, newest first; empty when it falls back.
  basisYears: number[];
  // True when no complete year is held and the last 12 complete months stand in.
  fallback: boolean;
  leftOutOneOffs: number;
  leftOutSeries: number;
  // Cents a year: the mean of the basis years, or the last 12 months on a fallback.
  average: number;
  // The "next" months, "01" to "12", that held at least a fifth of the spending; empty for a
  // category spread through the year.
  months: string[];
};

const YEARS = 3;
const LAST_TWELVE = 12;

const twelveMonths = (now: Date): Month[] => spanEnding(lastComplete(todayOf(now)), LAST_TWELVE);

// Cents spent in the last 12 complete months by these rows: money out less money in, in euros,
// one-offs and transfers between own accounts left out.
export const lastTwelve = (rows: readonly Row[], now: Date): number => {
  const months = new Set(twelveMonths(now));
  return rows
    .filter(
      ({ transaction, categorised, oneOff }) =>
        !categorised.own &&
        oneOff === null &&
        transaction.currency === "EUR" &&
        months.has(transaction.date.slice(0, 7)),
    )
    .reduce((sum, { transaction }) => sum - transaction.amount, 0);
};

// The most recent complete years, up to three, in which the set has transactions from January.
const completeYears = (rows: readonly Row[], now: Date): number[] => {
  if (rows.length === 0) return [];
  const first = rows.map((r) => r.transaction.date).reduce((a, b) => (b < a ? b : a));
  const years: number[] = [];
  for (let year = now.getFullYear() - 1; years.length < YEARS; year -= 1) {
    if (first > `${year}-01-31`) break;
    years.push(year);
  }
  return years;
};

const FIFTH = 0.2;

export const categoryYears = (input: {
  rows: readonly Row[];
  categories: readonly Category[];
  category: string;
  leaveOut: ReadonlySet<string>;
  now: Date;
}): CategoryYears => {
  const { rows, categories, category, leaveOut, now } = input;
  const basisYears = completeYears(rows, now);
  const fallback = basisYears.length === 0;
  const months: Month[] = fallback
    ? twelveMonths(now)
    : basisYears.flatMap((year) =>
        Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`),
      );
  const own = rows.filter((r) => !r.categorised.own && r.categorised.category === category);
  const { counted, oneOffs } = countedRows({
    rows: own,
    categories,
    months: new Set(months),
    leaveOutOneOffs: true,
  });
  const identity = (row: Row): string =>
    JSON.stringify([row.transaction.account, row.transaction.source, row.transaction.id]);
  const kept = counted.filter((c) => !leaveOut.has(identity(c.row)));
  const years = basisYears.map((year) => {
    const inYear = kept.filter((c) => c.month.startsWith(`${year}-`));
    return {
      year,
      cents: inYear.reduce((sum, c) => sum - c.row.transaction.amount, 0),
      count: inYear.length,
    };
  });
  const total = kept.reduce((sum, c) => sum - c.row.transaction.amount, 0);
  const average = fallback ? total : Math.round(total / basisYears.length);
  const byMonthOfYear = new Map<string, number>();
  for (const c of kept) {
    const number = c.month.slice(5);
    byMonthOfYear.set(number, (byMonthOfYear.get(number) ?? 0) - c.row.transaction.amount);
  }
  const heavy = [...byMonthOfYear]
    .filter(([, cents]) => total > 0 && cents >= total * FIFTH)
    .map(([number]) => number)
    .sort();
  return {
    years,
    basisYears,
    fallback,
    leftOutOneOffs: oneOffs.length,
    leftOutSeries: counted.length - kept.length,
    average,
    months: heavy,
  };
};

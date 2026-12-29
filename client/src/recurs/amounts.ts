// What a category spends in a year, and what the last 12 months held, over the same counting
// Totals reads, so a category's year here is the year Totals shows, less what is left out.
import type { Category } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import { countedRows } from "../totals/counting.ts";
import type { CountedRow } from "../totals/counting.ts";
import { lastComplete, spanEnding, todayOf } from "../totals/months.ts";
import type { Month } from "../totals/months.ts";

export type CategoryYears = {
  years: Array<{ year: number; cents: number; count: number }>;
  // The years the average is made of, newest first; empty when it falls back.
  basisYears: number[];
  // The current calendar year to date, kept out of the basis and the average; null when it has
  // no payment. `rows` are the rows its figure is made of.
  soFar: { year: number; cents: number; count: number; rows: Row[] } | null;
  // True when no complete year is held and the last 12 complete months stand in.
  fallback: boolean;
  // The one-offs left out of the basis, by the rows they are on.
  leftOutOneOffs: Row[];
  leftOutSeries: number;
  // The rows the years and the average are made of, one-offs and listed series' payments left
  // out: what each year's figure is the sum of, so Transactions can show the same rows.
  kept: Row[];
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

const identity = (row: Row): string =>
  JSON.stringify([row.transaction.account, row.transaction.source, row.transaction.id]);

// The rows of one category as Totals counts them over these months, one-offs left out, and
// what the series on the list pay left out too. `oneOffs` are the one-offs among the rows that
// were not left out as a series' payment.
const countedIn = (input: {
  rows: readonly Row[];
  categories: readonly Category[];
  category: string;
  leaveOut: ReadonlySet<string>;
  months: ReadonlySet<Month>;
}): { kept: CountedRow[]; oneOffs: Row[]; leftOutSeries: number } => {
  const { rows, categories, category, leaveOut, months } = input;
  const own = rows.filter((r) => !r.categorised.own && r.categorised.category === category);
  const { counted, oneOffs } = countedRows({
    rows: own,
    categories,
    months,
    leaveOutOneOffs: true,
  });
  const kept = counted.filter((c) => !leaveOut.has(identity(c.row)));
  return {
    kept,
    oneOffs: oneOffs.map((c) => c.row).filter((r) => !leaveOut.has(identity(r))),
    leftOutSeries: counted.length - kept.length,
  };
};

const cents = (kept: readonly CountedRow[]): number =>
  kept.reduce((sum, c) => sum - c.row.transaction.amount, 0);

// The last 12 complete months of a category, as Totals counts it, with what the series on the
// list pay and the one-offs left out: the cents and the rows they are the sum of.
export const categoryLastTwelve = (input: {
  rows: readonly Row[];
  categories: readonly Category[];
  category: string;
  leaveOut: ReadonlySet<string>;
  now: Date;
}): { cents: number; rows: Row[] } => {
  const { kept } = countedIn({ ...input, months: new Set(twelveMonths(input.now)) });
  return { cents: cents(kept), rows: kept.map((c) => c.row) };
};

export const categoryYears = (input: {
  rows: readonly Row[];
  categories: readonly Category[];
  category: string;
  leaveOut: ReadonlySet<string>;
  now: Date;
}): CategoryYears => {
  const { rows, now } = input;
  const basisYears = completeYears(rows, now);
  const fallback = basisYears.length === 0;
  const months: Month[] = fallback
    ? twelveMonths(now)
    : basisYears.flatMap((year) =>
        Array.from({ length: 12 }, (_, i) => `${year}-${String(i + 1).padStart(2, "0")}`),
      );
  const { kept, oneOffs, leftOutSeries } = countedIn({ ...input, months: new Set(months) });
  const years = basisYears.map((year) => {
    const inYear = kept.filter((c) => c.month.startsWith(`${year}-`));
    return { year, cents: cents(inYear), count: inYear.length };
  });
  const thisYear = now.getFullYear();
  const upToNow = Array.from(
    { length: now.getMonth() + 1 },
    (_, i) => `${thisYear}-${String(i + 1).padStart(2, "0")}`,
  );
  const sofar = countedIn({ ...input, months: new Set(upToNow) }).kept;
  const soFar =
    sofar.length === 0
      ? null
      : { year: thisYear, cents: cents(sofar), count: sofar.length, rows: sofar.map((c) => c.row) };
  const total = cents(kept);
  const average = fallback ? total : Math.round(total / basisYears.length);
  const byMonthOfYear = new Map<string, number>();
  for (const c of kept) {
    const number = c.month.slice(5);
    byMonthOfYear.set(number, (byMonthOfYear.get(number) ?? 0) - c.row.transaction.amount);
  }
  const heavy = [...byMonthOfYear]
    .filter(([, spent]) => total > 0 && spent >= total * FIFTH)
    .map(([number]) => number)
    .sort();
  return {
    years,
    basisYears,
    soFar,
    fallback,
    leftOutOneOffs: oneOffs,
    leftOutSeries,
    kept: kept.map((c) => c.row),
    average,
    months: heavy,
  };
};

// What the wall chart shows: what came in and what went out each month, their running
// averages, the finding about them, the one-offs behind each month, and the years.
import { runningAverage } from "../charts/series.ts";
import type { CountedRow, MonthSums, Monthly } from "../totals/counting.ts";
import type { Month } from "../totals/months.ts";
import type { TotalsKept } from "../totals/kept.ts";

// The months each average counts.
export const AVERAGE_OVER = 12;

// Cents. Came in is income and money in from the other lenses; went out is spending and
// money out to them.
export type WallMonth = { month: Month; cameIn: number; wentOut: number };

const wallMonth = (sums: MonthSums): WallMonth => ({
  month: sums.month,
  cameIn: sums.income + sums.moneyIn,
  wentOut: sums.spending + sums.moneyOut,
});

export const wallMonths = (monthly: Monthly): WallMonth[] => monthly.months.map(wallMonth);

export type WallSeries = { cameIn: (number | null)[]; wentOut: (number | null)[] } | null;

// The running averages, or none while there are fewer months than they need.
export const wallAverages = (months: readonly WallMonth[]): WallSeries =>
  months.length < AVERAGE_OVER
    ? null
    : {
        cameIn: runningAverage(
          months.map((m) => m.cameIn),
          AVERAGE_OVER,
        ),
        wentOut: runningAverage(
          months.map((m) => m.wentOut),
          AVERAGE_OVER,
        ),
      };

export type Finding = { averaged: boolean; more: "in" | "out"; since: Month | null };

// Which way the latest value leans, and since when it has held: over the averages when there
// are some, else over the months. A tie counts as came in.
export const wallFinding = (months: readonly WallMonth[], averages: WallSeries): Finding => {
  if (months.length === 0) throw new Error("a finding needs months");
  const cameIn = averages === null ? months.map((m) => m.cameIn) : averages.cameIn;
  const wentOut = averages === null ? months.map((m) => m.wentOut) : averages.wentOut;
  const last = months.length - 1;
  const leans = (i: number): "in" | "out" | null => {
    const came = cameIn[i];
    const went = wentOut[i];
    if (came === null || went === null) return null;
    return came >= went ? "in" : "out";
  };
  const more = leans(last);
  if (more === null) throw new Error("the latest month has no value to read");
  let first = last;
  while (first > 0 && leans(first - 1) === more) first -= 1;
  return {
    averaged: averages !== null,
    more,
    since: first === 0 || leans(first - 1) === null ? null : months[first].month,
  };
};

export type WallOneOff = {
  index: number;
  line: "in" | "out";
  name: string | null;
  cents: number;
};

// The one-offs on the line their money is in; an uncategorised one is on none. Ordered by
// month, then largest first.
export const wallOneOffs = (
  oneOffs: readonly CountedRow[],
  months: readonly Month[],
): WallOneOff[] => {
  const found: WallOneOff[] = [];
  for (const { row, month, group, direction } of oneOffs) {
    if (group === null) continue;
    const index = months.indexOf(month);
    if (index < 0) throw new Error("a one-off is in a month the wall chart does not show");
    const line = group === "income" || direction === "in" ? "in" : "out";
    const note = row.oneOff?.note;
    found.push({
      index,
      line,
      name: note ?? row.transaction.counterparty_name ?? null,
      cents: Math.abs(row.transaction.amount),
    });
  }
  return found.sort((a, b) => a.index - b.index || b.cents - a.cents);
};

// The most a readout names; the rest are counted.
const READOUT_ONE_OFFS = 3;

export const readoutOneOffs = (
  oneOffs: readonly WallOneOff[],
  index: number,
): { shown: WallOneOff[]; more: number } => {
  const month = oneOffs.filter((o) => o.index === index);
  return {
    shown: month.slice(0, READOUT_ONE_OFFS),
    more: Math.max(0, month.length - READOUT_ONE_OFFS),
  };
};

export type WallYear = {
  year: string;
  first: Month;
  last: Month;
  count: number;
  cameIn: number;
  wentOut: number;
  kept: number;
  // Exact, not rounded.
  keptPerMonth: number;
  soFar: boolean;
};

export const wallAll = (
  months: readonly WallMonth[],
): Omit<WallYear, "year" | "first" | "last" | "soFar"> => {
  const cameIn = months.reduce((sum, m) => sum + m.cameIn, 0);
  const wentOut = months.reduce((sum, m) => sum + m.wentOut, 0);
  const kept = cameIn - wentOut;
  return { count: months.length, cameIn, wentOut, kept, keptPerMonth: kept / months.length };
};

// Per calendar year, oldest first; the year of `current` is so far.
export const wallYears = (months: readonly WallMonth[], current: Month): WallYear[] => {
  const byYear = new Map<string, WallMonth[]>();
  for (const m of months) {
    const year = m.month.slice(0, 4);
    byYear.set(year, [...(byYear.get(year) ?? []), m]);
  }
  return [...byYear].map(([year, inYear]) => ({
    year,
    first: inYear[0].month,
    last: inYear[inYear.length - 1].month,
    soFar: year === current.slice(0, 4),
    ...wallAll(inYear),
  }));
};

// What Totals keeps to open on a year: its twelve months, or the latest month if the year
// has not ended; on a phone, its last month on its own.
export const totalsForYear = (
  year: string,
  latest: Month,
  wide: boolean,
  leaveOut: boolean,
): TotalsKept => {
  const december = `${year}-12`;
  const end = december > latest ? latest : december;
  return { end, month: wide ? null : end, leaveOut };
};

export const wallKey = (lensKey: string): string => `money.wall-chart.${lensKey}`;

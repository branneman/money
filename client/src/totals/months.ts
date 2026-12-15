import { isIsoDate } from "@money/shared";

// A calendar month, "YYYY-MM".
export type Month = string;

// Which month a date counts in. Today it is the calendar month; the type is the seam for
// other ways of cutting the year.
export type PeriodOf = (date: string) => Month;

export const calendarMonth: PeriodOf = (date) => {
  if (!isIsoDate(date)) throw new Error("a date to place in a month is not a date");
  return date.slice(0, 7);
};

const two = (n: number): string => String(n).padStart(2, "0");

// The local calendar date, so the time zone decides which day it is.
export const todayOf = (now: Date): string =>
  `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`;

const parse = (month: Month): { year: number; number: number } => {
  const match = /^(\d{4})-(0[1-9]|1[0-2])$/.exec(month);
  if (match === null) throw new Error("a month is not a month");
  return { year: Number(match[1]), number: Number(match[2]) };
};

// Month arithmetic on the numbers in the text, so no time zone can move a month.
export const addMonths = (month: Month, n: number): Month => {
  const { year, number } = parse(month);
  const index = year * 12 + (number - 1) + n;
  return `${String(Math.floor(index / 12)).padStart(4, "0")}-${two((index % 12) + 1)}`;
};

// The last month that is over: the one before today's.
export const lastComplete = (today: string): Month => addMonths(calendarMonth(today), -1);

// `length` months ending with `end`, oldest first.
export const spanEnding = (end: Month, length: number): Month[] =>
  Array.from({ length }, (_, i) => addMonths(end, i - length + 1));

const daysIn = (month: Month): number => {
  const { year, number } = parse(month);
  if (number === 2) return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0) ? 29 : 28;
  return [4, 6, 9, 11].includes(number) ? 30 : 31;
};

// A month's first and last day.
export const monthBounds = (month: Month): { from: string; to: string } => ({
  from: `${month}-01`,
  to: `${month}-${two(daysIn(month))}`,
});

export const earliestMonth = (dates: readonly string[]): Month | null =>
  dates.length === 0 ? null : dates.map(calendarMonth).reduce((a, b) => (b < a ? b : a));

// Every month from `from` to `to`, inclusive, oldest first; none when `from` is after `to`.
export const monthsBetween = (from: Month, to: Month): Month[] => {
  const { year: fromYear, number: fromNumber } = parse(from);
  const { year: toYear, number: toNumber } = parse(to);
  const length = (toYear - fromYear) * 12 + (toNumber - fromNumber) + 1;
  return length <= 0 ? [] : spanEnding(to, length);
};

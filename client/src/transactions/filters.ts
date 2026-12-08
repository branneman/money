// The filter bar's arithmetic: which filters are on, clearing one, the months and years to
// choose from, and amounts as typed. Dates stay strings throughout.
import { isIsoDate } from "@money/shared";
import type { Filters, Row, Sort } from "./query.ts";

// What a date field holds, as a filter: nothing when it is empty, and nothing when it is not
// a calendar date, which a browser may keep, such as a year of five digits.
export const dateFilter = (value: string): string | null => (isIsoDate(value) ? value : null);

// The sorts offered, by the key the sort control uses.
export const SORTS = {
  "date-desc": { by: "date", descending: true },
  "date-asc": { by: "date", descending: false },
  "amount-asc": { by: "amount", descending: false },
  "amount-desc": { by: "amount", descending: true },
  "counterparty-asc": { by: "counterparty", descending: false },
  "counterparty-desc": { by: "counterparty", descending: true },
} as const satisfies Record<string, Sort>;

export type SortKey = keyof typeof SORTS;

export type FilterKey = "accounts" | "categories" | "how" | "direction" | "dates" | "amount";

// The search is not among them: its own field shows it and clears it.
export const activeFilters = (filters: Filters): FilterKey[] => {
  const on: FilterKey[] = [];
  if (filters.accounts.length > 0) on.push("accounts");
  if (filters.categories.length > 0) on.push("categories");
  if (filters.how.length > 0) on.push("how");
  if (filters.direction !== null) on.push("direction");
  if (filters.from !== null || filters.to !== null) on.push("dates");
  if (filters.amountMin !== null || filters.amountMax !== null) on.push("amount");
  return on;
};

export const withoutFilter = (filters: Filters, key: FilterKey): Filters => {
  switch (key) {
    case "accounts":
      return { ...filters, accounts: [] };
    case "categories":
      return { ...filters, categories: [] };
    case "how":
      return { ...filters, how: [] };
    case "direction":
      return { ...filters, direction: null };
    case "dates":
      return { ...filters, from: null, to: null };
    case "amount":
      return { ...filters, amountMin: null, amountMax: null };
  }
};

const MONTH = /^(\d{4})-(0[1-9]|1[0-2])$/;
const YEAR = /^\d{4}$/;

const isLeap = (year: number): boolean => year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);

const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];

const lastDay = (year: number, month: number): number =>
  month === 2 && isLeap(year) ? 29 : (DAYS[month - 1] ?? 0);

export type Range = { from: string; to: string };

export const monthRange = (month: string): Range => {
  const found = MONTH.exec(month);
  if (found === null) throw new Error("not a month");
  const last = lastDay(Number(found[1]), Number(found[2]));
  return { from: `${month}-01`, to: `${month}-${String(last).padStart(2, "0")}` };
};

export const yearRange = (year: string): Range => {
  if (!YEAR.test(year)) throw new Error("not a year");
  return { from: `${year}-01-01`, to: `${year}-12-31` };
};

export type Period =
  | { kind: "month"; month: string }
  | { kind: "year"; year: string }
  | { kind: "range"; from: string | null; to: string | null };

// How a date range reads: as the month or year it exactly covers, or as its two ends.
export const periodOf = (from: string | null, to: string | null): Period | null => {
  if (from === null && to === null) return null;
  if (from !== null && to !== null) {
    const month = from.slice(0, 7);
    if (MONTH.test(month)) {
      const range = monthRange(month);
      if (range.from === from && range.to === to) return { kind: "month", month };
    }
    const year = from.slice(0, 4);
    if (YEAR.test(year) && from === `${year}-01-01` && to === `${year}-12-31`)
      return { kind: "year", year };
  }
  return { kind: "range", from, to };
};

const newestFirst = (keys: Iterable<string>): string[] =>
  [...new Set(keys)].sort((a, b) => (a < b ? 1 : a > b ? -1 : 0));

export const monthsOf = (rows: readonly Row[]): string[] =>
  newestFirst(rows.map((r) => r.transaction.date.slice(0, 7)));

export const yearsOf = (rows: readonly Row[]): string[] =>
  newestFirst(rows.map((r) => r.transaction.date.slice(0, 4)));

// Whole units, optionally grouped in threes by one separator, then optionally a decimal
// mark of the other separator with one or two digits.
const AMOUNT = /^(?:(\d{1,3}(?:[.,]\d{3})+)|(\d+))(?:([.,])(\d{1,2}))?$/;

// An amount typed into a filter, in cents; null for nothing typed. Anything that is not
// plainly an amount is "invalid", so the field can say so rather than guess.
export const parseAmountText = (text: string): number | null | "invalid" => {
  const trimmed = text.trim();
  if (trimmed === "") return null;
  const found = AMOUNT.exec(trimmed);
  if (found === null) return "invalid";
  const [, grouped, plain, mark, decimals] = found;
  const groupMarks = new Set((grouped ?? "").replace(/\d/g, ""));
  // One group separator only, and never the same character as the decimal mark.
  if (groupMarks.size > 1 || (mark !== undefined && groupMarks.has(mark))) return "invalid";
  const whole = Number((grouped ?? plain ?? "").replace(/[.,]/g, ""));
  const cents = Number((decimals ?? "").padEnd(2, "0"));
  return whole * 100 + cents;
};

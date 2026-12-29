import { UNCATEGORISED, identityOf } from "@money/shared";
import type { Categorised, OneOff, Transaction } from "@money/shared";
import { LOCALE } from "../format.ts";
import type { Household } from "../household.ts";
import { OWN_RULE_ID } from "../rules/built-in.ts";
import { savingsDirection } from "../totals/savings.ts";
import { counterpartyAccountOf } from "./flow.ts";

// oneOff is the mark in force in the lens: null when there is none, or the row is between own
// accounts.
export type Row = { transaction: Transaction; categorised: Categorised; oneOff: OneOff | null };

// Where a category would be, the key of a transfer between own accounts: in the category
// filter, beside the categories and null for uncategorised, and as a group. No category id
// takes this form.
export const OWN_ACCOUNTS = "own-accounts";

export const categoryKeyOf = (c: Categorised): string | null => (c.own ? OWN_ACCOUNTS : c.category);

export type Filters = {
  search: string;
  accounts: string[];
  categories: (string | null)[];
  how: ("hand" | "rule" | "trip" | "none")[];
  direction: "in" | "out" | null;
  from: string | null;
  to: string | null;
  // The rule that categorised the rows. It arrives by a link, and is not offered in the filter
  // panel.
  rule: string | null;
  // The trip the rows are in, by its id: those whose why names it, added or on its days. It
  // arrives by a link, as the rule does.
  trip: string | null;
  // The transfers moved to savings, into them, out of them or either. It arrives by a link
  // from Totals, as the rule does.
  savings: "into" | "out" | "both" | null;
  // The cost of What recurs the rows are the payments of, by its id, and one year of it when a
  // year is named. It arrives by a link from the cost's panel; which rows are its payments is
  // worked out by recurs/payments.ts and the screen applies it, as the table cannot know.
  recurs: { cost: string; year?: number } | null;
  amountMin: number | null;
  amountMax: number | null;
  // The one-offs: only the marked rows, all but them, or null for either.
  oneOffs: "only" | "without" | null;
};

export const EMPTY_FILTERS: Filters = {
  search: "",
  accounts: [],
  categories: [],
  how: [],
  direction: null,
  from: null,
  to: null,
  rule: null,
  trip: null,
  savings: null,
  recurs: null,
  amountMin: null,
  amountMax: null,
  oneOffs: null,
};

export type Sort = { by: "date" | "amount" | "counterparty"; descending: boolean };
export const GROUP_BYS = ["none", "month", "year", "category", "counterparty", "account"] as const;
export type GroupBy = (typeof GROUP_BYS)[number];

// How many rows are drawn at a time. Each row costs the browser its layout, its paint and,
// where an app on the device has the accessibility tree turned on, its place in that tree,
// all at once and for rows still below the screen; 200 at a time held the page for a fifth of
// a second on a laptop. Drawing ahead as the end nears keeps up with scrolling.
export const PAGE = 50;

export const shownCount = (previous: number, total: number): number =>
  Math.min(previous + PAGE, total);

const fold = (text: string): string => text.normalize("NFKC").toLowerCase();

// The search looks where the table shows it: the counterparty, which is named by its key when it
// is any of the household's accounts, so a transfer between two of them can be found by
// either key, and the description.
const found = (t: Transaction, needle: string, household: Household): boolean => {
  if (t.counterparty_name !== null && fold(t.counterparty_name).includes(needle)) return true;
  if (fold(t.description).includes(needle)) return true;
  const account = counterpartyAccountOf(t, household);
  return account !== null && fold(account.key).includes(needle);
};

const keeps =
  (filters: Filters, needle: string, household: Household) =>
  (row: Row): boolean => {
    const { transaction: t, categorised: c } = row;
    if (needle !== "" && !found(t, needle, household)) return false;
    if (filters.accounts.length > 0 && !filters.accounts.includes(t.account)) return false;
    if (filters.categories.length > 0 && !filters.categories.includes(categoryKeyOf(c)))
      return false;
    // How a category was set: a transfer between own accounts has none, so it is never one.
    if (filters.how.length > 0 && (c.own || !filters.how.some((how) => how === c.why.kind)))
      return false;
    if (filters.direction === "in" && !(t.amount > 0)) return false;
    if (filters.direction === "out" && !(t.amount < 0)) return false;
    if (filters.from !== null && t.date < filters.from) return false;
    if (filters.to !== null && t.date > filters.to) return false;
    if (filters.rule === OWN_RULE_ID) {
      if (!c.own) return false;
    } else if (
      filters.rule !== null &&
      !(!c.own && c.why.kind === "rule" && c.why.ruleId === filters.rule)
    )
      return false;
    if (
      filters.trip !== null &&
      !(!c.own && c.why.kind === "trip" && c.why.tripId === filters.trip)
    )
      return false;
    if (filters.savings !== null) {
      const moved = savingsDirection(row, household.savings.numbers, household.savings.accounts);
      if (moved === null || (filters.savings !== "both" && filters.savings !== moved)) return false;
    }
    const size = Math.abs(t.amount);
    if (filters.amountMin !== null && size < filters.amountMin) return false;
    if (filters.amountMax !== null && size > filters.amountMax) return false;
    // A transfer between own accounts carries no mark in force, so it is never a one-off.
    if (filters.oneOffs === "only" && row.oneOff === null) return false;
    if (filters.oneOffs === "without" && row.oneOff !== null) return false;
    return true;
  };

const collator = new Intl.Collator(LOCALE);

const primary = (by: Sort["by"], a: Transaction, b: Transaction): number => {
  switch (by) {
    case "date":
      return a.date < b.date ? -1 : a.date > b.date ? 1 : 0;
    case "amount":
      return a.amount - b.amount;
    case "counterparty":
      return collator.compare(a.counterparty_name ?? "", b.counterparty_name ?? "");
  }
};

// Nulls sort last whichever way the primary key runs.
const compare =
  (sort: Sort) =>
  (a: Row, b: Row): number => {
    const x = a.transaction;
    const y = b.transaction;
    if (
      sort.by === "counterparty" &&
      (x.counterparty_name === null) !== (y.counterparty_name === null)
    )
      return x.counterparty_name === null ? 1 : -1;
    const main = primary(sort.by, x, y);
    if (main !== 0) return sort.descending ? -main : main;
    const ix = identityOf(x);
    const iy = identityOf(y);
    return ix < iy ? -1 : ix > iy ? 1 : 0;
  };

export const query = (
  rows: readonly Row[],
  filters: Filters,
  sort: Sort,
  household: Household,
): Row[] => rows.filter(keeps(filters, fold(filters.search), household)).sort(compare(sort));

// `currency` is the one currency every row of the group shares, or null when they differ:
// the total is money only when it is not null.
export type Group = {
  key: string;
  count: number;
  total: number;
  currency: string | null;
  rows: Row[];
};

const keyOf = (by: GroupBy, row: Row): string => {
  const t = row.transaction;
  switch (by) {
    case "none":
      return "";
    case "month":
      return t.date.slice(0, 7);
    case "year":
      return t.date.slice(0, 4);
    case "category":
      return categoryKeyOf(row.categorised) ?? UNCATEGORISED;
    case "counterparty":
      return t.counterparty_name ?? "";
    case "account":
      return t.account;
  }
};

export const groupRows = (rows: readonly Row[], by: GroupBy): Group[] => {
  const groups = new Map<string, Group>();
  for (const row of rows) {
    const key = keyOf(by, row);
    const { currency } = row.transaction;
    const group = groups.get(key) ?? { key, count: 0, total: 0, currency, rows: [] };
    if (group.currency !== currency) group.currency = null;
    group.count += 1;
    group.total += row.transaction.amount;
    group.rows.push(row);
    groups.set(key, group);
  }
  const list = [...groups.values()];
  const byKey = (a: Group, b: Group) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0);
  return by === "month" || by === "year"
    ? list.sort((a, b) => byKey(b, a))
    : list.sort((a, b) => Math.abs(b.total) - Math.abs(a.total) || byKey(a, b));
};

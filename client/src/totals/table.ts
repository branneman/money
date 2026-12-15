// The Totals table: the lines and cells the screen draws, from a lens's categorised rows.
import type { Category, Group } from "@money/shared";
import { groupsOf } from "../categories/totals.ts";
import { inUse } from "../inbox/queue.ts";
import type { Row } from "../transactions/query.ts";
import { calendarMonth } from "./months.ts";
import type { Month, PeriodOf } from "./months.ts";

export type LineKind =
  "group" | "category" | "spending" | "between-heading" | "in" | "out" | "uncategorised" | "kept";

// What a line's amounts open in Transactions; null when it opens nothing (the Between us
// heading, Kept).
export type Opens = { categories: (string | null)[]; direction: "in" | "out" | null } | null;

export type Line = {
  kind: LineKind;
  // A category's or group's id ("fixed-costs", a category id); the kind for the rest.
  key: string;
  // The group of a group or category line; null for the rest.
  group: Group | null;
  // Shown as the money-in colour: income, its categories, and "in".
  moneyIn: boolean;
  // One per column, in cents; null where the column is before the lens's history.
  cells: (number | null)[];
  // Over `averaged` only; null when no averaged month is within the lens's history.
  total: number | null;
  // Cents, rounded; the one month's. Twelve months round the exact quotient once, to whole
  // euros, so they read `exactPerMonth`.
  perMonth: number | null;
  // The total over the counted months, unrounded.
  exactPerMonth: number | null;
  opens: Opens;
};

export type TotalsTable = {
  columns: Month[];
  averaged: Month[];
  lines: Line[];
  // How many lens transactions in the columns or averaged months are not in euros.
  otherCurrencies: number;
  // Whether any column or averaged month has an uncategorised transaction.
  hasUncategorised: boolean;
  // How many of the rows the table counts are one-offs, whether or not they were left out.
  oneOffs: number;
};

const SPENDING_GROUPS: readonly Group[] = ["fixed-costs", "day-to-day", "irregular"];

// Cents per month; absent months are 0.
type Sums = ReadonlyMap<Month, number>;
type ByMonth = (month: Month) => number;

const add = (sums: Map<string, Map<Month, number>>, key: string, month: Month, cents: number) => {
  const months = sums.get(key) ?? new Map<Month, number>();
  months.set(month, (months.get(month) ?? 0) + cents);
  sums.set(key, months);
};

const at =
  (sums: Sums | undefined, sign: 1 | -1): ByMonth =>
  (month) =>
    sign === 1 ? (sums?.get(month) ?? 0) : 0 - (sums?.get(month) ?? 0);

const sumOf =
  (parts: readonly ByMonth[]): ByMonth =>
  (month) =>
    parts.reduce((total, part) => total + part(month), 0);

// Half away from zero.
// Never −0, which `Object.is` and a sign test would tell from 0.
const roundCents = (value: number): number => {
  const rounded = Math.round(Math.abs(value));
  return rounded === 0 ? 0 : Math.sign(value) * rounded;
};

export const totalsTable = (input: {
  rows: readonly Row[];
  categories: readonly Category[];
  columns: readonly Month[];
  averaged: readonly Month[];
  earliest: Month | null;
  periodOf?: PeriodOf;
  leaveOutOneOffs: boolean;
}): TotalsTable => {
  const { rows, categories, columns, averaged, earliest, leaveOutOneOffs } = input;
  const periodOf = input.periodOf ?? calendarMonth;
  const shown = new Set<Month>([...columns, ...averaged]);
  const byId = new Map(categories.map((c) => [c.id, c]));

  const sums = new Map<string, Map<Month, number>>();
  const withRows = new Set<string>();
  let otherCurrencies = 0;
  let hasUncategorised = false;
  let oneOffs = 0;

  for (const { transaction, categorised, oneOff } of rows) {
    if (categorised.own) continue;
    let key: string;
    let direction: "in" | "out" | null = null;
    if (categorised.category === null) {
      key = "uncategorised";
    } else {
      const category = byId.get(categorised.category);
      if (category === undefined || !inUse(category)) {
        throw new Error("a transaction is categorised as a category that is not in use");
      }
      if (category.group === "not-spending") continue;
      key = category.id;
      if (category.group === "between-us") direction = transaction.amount > 0 ? "in" : "out";
    }
    const month = periodOf(transaction.date);
    if (!shown.has(month)) continue;
    // Only a row that is summed counts, so a one-off left out leaves no note behind.
    if (key === "uncategorised" && !(oneOff !== null && leaveOutOneOffs)) hasUncategorised = true;
    if (transaction.currency !== "EUR") {
      otherCurrencies += 1;
      continue;
    }
    if (oneOff !== null) {
      oneOffs += 1;
      if (leaveOutOneOffs) continue;
    }
    withRows.add(key);
    if (direction === null) {
      add(sums, key, month, transaction.amount);
    } else if (transaction.amount !== 0) {
      // Out is kept as a negative sum, like any other outgoing money.
      add(sums, direction, month, transaction.amount);
    }
  }

  const eligible = averaged.filter((m) => earliest !== null && m >= earliest);
  const line = (
    kind: LineKind,
    key: string,
    group: Group | null,
    moneyIn: boolean,
    value: ByMonth,
    opens: Opens,
  ): Line => {
    const sum = eligible.reduce((s, m) => s + value(m), 0);
    return {
      kind,
      key,
      group,
      moneyIn,
      cells: columns.map((m) => (earliest === null || m < earliest ? null : value(m))),
      total: eligible.length === 0 ? null : sum,
      perMonth: eligible.length === 0 ? null : roundCents(sum / eligible.length),
      exactPerMonth: eligible.length === 0 ? null : sum / eligible.length,
      opens,
    };
  };

  const lines: Line[] = [];
  const listed = new Map<Group, string[]>();
  const categoryLines = (group: Group, sign: 1 | -1): ByMonth => {
    const members = (groupsOf(categories).find((g) => g.group === group)?.categories ?? []).filter(
      (c) => withRows.has(c.id),
    );
    listed.set(
      group,
      members.map((c) => c.id),
    );
    if (members.length === 0) return () => 0;
    lines.push(
      line("group", group, group, sign === 1, sumOf(members.map((c) => at(sums.get(c.id), sign))), {
        categories: members.map((c) => c.id),
        direction: null,
      }),
    );
    for (const c of members) {
      lines.push(
        line("category", c.id, group, sign === 1, at(sums.get(c.id), sign), {
          categories: [c.id],
          direction: null,
        }),
      );
    }
    return sumOf(members.map((c) => at(sums.get(c.id), sign)));
  };

  const income = categoryLines("income", 1);
  const spendingParts = SPENDING_GROUPS.map((g) => categoryLines(g, -1));
  const spending = sumOf(spendingParts);
  lines.push(
    line("spending", "spending", null, false, spending, {
      categories: SPENDING_GROUPS.flatMap((g) => listed.get(g) ?? []),
      direction: null,
    }),
  );

  const between = (groupsOf(categories).find((g) => g.group === "between-us")?.categories ?? [])
    .filter((c) => withRows.has(c.id))
    .map((c) => c.id);
  const opensBetween = (direction: "in" | "out"): Opens =>
    between.length === 0 ? null : { categories: between, direction };
  const moneyIn = at(sums.get("in"), 1);
  const moneyOut = at(sums.get("out"), -1);
  lines.push(line("between-heading", "between-heading", null, false, () => 0, null));
  lines.push(line("in", "in", null, true, moneyIn, opensBetween("in")));
  lines.push(line("out", "out", null, false, moneyOut, opensBetween("out")));
  lines.push(
    line("uncategorised", "uncategorised", null, false, at(sums.get("uncategorised"), -1), {
      categories: [null],
      direction: null,
    }),
  );
  lines.push(
    line(
      "kept",
      "kept",
      null,
      false,
      (m) => income(m) + moneyIn(m) - spending(m) - moneyOut(m),
      null,
    ),
  );

  return {
    columns: [...columns],
    averaged: [...averaged],
    lines,
    otherCurrencies,
    hasUncategorised,
    oneOffs,
  };
};

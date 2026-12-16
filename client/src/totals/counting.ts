// The one place that decides what a total counts, read by Totals, the wall chart and income,
// so the three screens never disagree.
import type { Category, Group } from "@money/shared";
import { inUse } from "../inbox/queue.ts";
import type { Row } from "../transactions/query.ts";
import { calendarMonth } from "./months.ts";
import type { Month, PeriodOf } from "./months.ts";

export type CountedRow = {
  row: Row;
  month: Month;
  // The category's id, or "uncategorised" (with a null group).
  key: string;
  group: Group | null;
  // Only for between-us, from the amount's sign.
  direction: "in" | "out" | null;
};

export type Counted = {
  // The rows every total sums, with one-offs left out when asked.
  counted: CountedRow[];
  // The one-offs among the rows that would be summed, whether left out or not.
  oneOffs: CountedRow[];
  otherCurrencies: number;
  hasUncategorised: boolean;
};

export const countedRows = (input: {
  rows: readonly Row[];
  categories: readonly Category[];
  months: ReadonlySet<Month>;
  leaveOutOneOffs: boolean;
  periodOf?: PeriodOf;
}): Counted => {
  const { rows, categories, months, leaveOutOneOffs } = input;
  const periodOf = input.periodOf ?? calendarMonth;
  const byId = new Map(categories.map((c) => [c.id, c]));
  const counted: CountedRow[] = [];
  const oneOffs: CountedRow[] = [];
  let otherCurrencies = 0;
  let hasUncategorised = false;

  for (const row of rows) {
    const { transaction, categorised, oneOff } = row;
    if (categorised.own) continue;
    let key: string;
    let group: Group | null = null;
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
      group = category.group;
      if (category.group === "between-us") direction = transaction.amount > 0 ? "in" : "out";
    }
    const month = periodOf(transaction.date);
    if (!months.has(month)) continue;
    // Only a row that is summed counts, so a one-off left out leaves no note behind.
    if (key === "uncategorised" && !(oneOff !== null && leaveOutOneOffs)) hasUncategorised = true;
    if (transaction.currency !== "EUR") {
      otherCurrencies += 1;
      continue;
    }
    const entry: CountedRow = { row, month, key, group, direction };
    if (oneOff !== null) {
      oneOffs.push(entry);
      if (leaveOutOneOffs) continue;
    }
    counted.push(entry);
  }
  return { counted, oneOffs, otherCurrencies, hasUncategorised };
};

// Cents. `income` is money in less out of the income group; `spending` is out less in of the
// three spending groups (positive when spent); `moneyIn` and `moneyOut` are between-us, both
// positive.
export type MonthSums = {
  month: Month;
  income: number;
  spending: number;
  moneyIn: number;
  moneyOut: number;
};

export type Monthly = {
  months: MonthSums[];
  oneOffs: CountedRow[];
  otherCurrencies: number;
  hasUncategorised: boolean;
};

const SPENDING_GROUPS: readonly Group[] = ["fixed-costs", "day-to-day", "irregular"];

export const monthlySums = (input: {
  rows: readonly Row[];
  categories: readonly Category[];
  months: readonly Month[];
  leaveOutOneOffs: boolean;
  periodOf?: PeriodOf;
}): Monthly => {
  const { oneOffs, otherCurrencies, hasUncategorised, counted } = countedRows({
    ...input,
    months: new Set(input.months),
  });
  const sums = new Map<Month, MonthSums>(
    input.months.map((month) => [
      month,
      { month, income: 0, spending: 0, moneyIn: 0, moneyOut: 0 },
    ]),
  );
  for (const { row, month, group, direction } of counted) {
    const sum = sums.get(month);
    if (sum === undefined) throw new Error("a counted row is in a month that is not summed");
    const { amount } = row.transaction;
    if (direction === "in") sum.moneyIn += amount;
    else if (direction === "out") sum.moneyOut -= amount;
    else if (group === "income") sum.income += amount;
    else if (group !== null && SPENDING_GROUPS.includes(group)) sum.spending -= amount;
  }
  return {
    months: input.months.map((month) => {
      const sum = sums.get(month);
      if (sum === undefined) throw new Error("a month asked for has no sums");
      return sum;
    }),
    oneOffs,
    otherCurrencies,
    hasUncategorised,
  };
};

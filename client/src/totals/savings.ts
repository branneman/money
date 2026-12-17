// What a lens moved to savings and back, per month: the transfers between its own accounts
// that have a savings account on one side. Each is counted once, from the side that is not
// the savings account, since a savings account the API cannot reach may have no side of its
// own in the archive.
import { plainIban } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import { calendarMonth } from "./months.ts";
import type { Month, PeriodOf } from "./months.ts";

// Cents, both positive.
export type SavingsMonth = { into: number; out: number };

// Whether a row is one of the transfers moved to savings counts, and so which way it went.
export const savingsDirection = (
  row: Row,
  savingsNumbers: ReadonlySet<string>,
  savingsAccounts: ReadonlySet<string>,
): "into" | "out" | null => {
  const { transaction, categorised } = row;
  if (!categorised.own) return null;
  if (savingsAccounts.has(transaction.account)) return null;
  const { counterparty_account: counterparty } = transaction;
  if (counterparty === null || !savingsNumbers.has(plainIban(counterparty))) return null;
  if (transaction.amount < 0) return "into";
  return transaction.amount > 0 ? "out" : null;
};

export const savingsByMonth = (
  rows: readonly Row[],
  savingsNumbers: ReadonlySet<string>,
  savingsAccounts: ReadonlySet<string>,
  months: readonly Month[],
  leaveOutOneOffs: boolean,
  periodOf: PeriodOf = calendarMonth,
): Map<Month, SavingsMonth> => {
  const sums = new Map<Month, SavingsMonth>(months.map((month) => [month, { into: 0, out: 0 }]));
  for (const row of rows) {
    const { transaction, oneOff } = row;
    const direction = savingsDirection(row, savingsNumbers, savingsAccounts);
    if (direction === null || transaction.currency !== "EUR") continue;
    if (oneOff !== null && leaveOutOneOffs) continue;
    const sum = sums.get(periodOf(transaction.date));
    if (sum === undefined) continue;
    if (direction === "into") sum.into -= transaction.amount;
    else sum.out += transaction.amount;
  }
  return sums;
};

// The savings accounts of a lens, by key and by number; null when it has none, which is when
// Totals shows no Savings lines.
export const lensSavings = (
  lensAccounts: readonly string[],
  savingsAccounts: readonly string[],
  accountNumbers: Readonly<Record<string, string>>,
): { accounts: ReadonlySet<string>; numbers: ReadonlySet<string> } | null => {
  const accounts = lensAccounts.filter((account) => savingsAccounts.includes(account));
  if (accounts.length === 0) return null;
  return {
    accounts: new Set(accounts),
    numbers: new Set(
      accounts.flatMap((account) => {
        const number = accountNumbers[account];
        return number === undefined ? [] : [plainIban(number)];
      }),
    ),
  };
};

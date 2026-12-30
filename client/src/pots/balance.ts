// The balance of a savings account: its movements to a day, and the corrections its checks
// against the bank make. Pure.
import { balanceOn } from "@money/shared";
import type { Check, SavingsMovement } from "@money/shared";

// The savings accounts of a lens: all of them, and those not closed, whose balance is shown.
export const lensSavingsOf = (
  lensAccounts: readonly string[],
  savingsAccounts: readonly string[],
  closed: ReadonlySet<string>,
): { all: string[]; open: string[] } => {
  const all = lensAccounts.filter((account) => savingsAccounts.includes(account));
  return { all, open: all.filter((account) => !closed.has(account)) };
};

// What a check found: the bank's balance at the end of its day, less the balance counted for
// that day with the corrections before it. Positive when the bank showed more.
export type Correction = { check: Check; date: string; amount: number };

const corrected = (
  movements: readonly SavingsMovement[],
  found: readonly Correction[],
  day: string,
): number =>
  found.reduce(
    (sum, correction) => (correction.date <= day ? sum + correction.amount : sum),
    balanceOn(movements, day),
  );

// The corrections of one account's checks, in date order; checks on one day in the order
// stored. Each check is held against the balance with the corrections before it.
export const corrections = (
  movements: readonly SavingsMovement[],
  checks: readonly Check[],
  account: string,
): Correction[] =>
  checks
    .filter((check) => check.account === account)
    .toSorted((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .reduce<Correction[]>(
      (found, check) => [
        ...found,
        {
          check,
          date: check.date,
          amount: check.balance - corrected(movements, found, check.date),
        },
      ],
      [],
    );

// The balance at the end of a day: the movements and the corrections to then.
export const accountBalance = (
  movements: readonly SavingsMovement[],
  found: readonly Correction[],
  day: string,
): number => corrected(movements, found, day);

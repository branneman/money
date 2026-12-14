import type { Transaction } from "../archive/normalise.ts";
import { plainIban } from "../util/iban.ts";

// The plain numbers of an owner set's accounts, each with the key of its account. An account
// with no number adds none.
export type OwnNumbers = ReadonlyMap<string, string>;

export const ownNumbers = (
  accounts: readonly string[],
  numbers: Readonly<Record<string, string>>,
): OwnNumbers =>
  new Map(
    accounts.flatMap((account) => {
      const number = numbers[account];
      return number === undefined ? [] : [[plainIban(number), account] as const];
    }),
  );

// Whether the money went to or came from another account of the same owner set. A booking
// against the account's own number is not: it takes two accounts.
export const isBetweenOwn = (transaction: Transaction, own: OwnNumbers): boolean => {
  if (transaction.counterparty_account === null) return false;
  const account = own.get(plainIban(transaction.counterparty_account));
  return account !== undefined && account !== transaction.account;
};

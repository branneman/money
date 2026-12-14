import type { Transaction } from "../archive/normalise.ts";
import { plainIban } from "../util/iban.ts";

// The plain numbers of an owner set's accounts. An account with no number adds none.
export const ownNumbers = (
  accounts: readonly string[],
  numbers: Readonly<Record<string, string>>,
): ReadonlySet<string> =>
  new Set(
    accounts.flatMap((account) => {
      const number = numbers[account];
      return number === undefined ? [] : [plainIban(number)];
    }),
  );

// Whether the money went to or came from another account of the same owner set.
export const isBetweenOwn = (transaction: Transaction, own: ReadonlySet<string>): boolean =>
  transaction.counterparty_account !== null && own.has(plainIban(transaction.counterparty_account));

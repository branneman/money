import { identityOf } from "../archive/record.ts";
import type { Transaction } from "../archive/normalise.ts";
import type { TransactionRef } from "../categories/documents.ts";
import type { Config } from "../config/config.ts";
import { plainIban } from "../util/iban.ts";

// One movement of a savings account: the date of the row it is known by, the amount as the
// savings account sees it (positive in), that row's identity, and the key of the configured
// account on the other side, or null (interest, a fee, anything from outside the household).
export type SavingsMovement = {
  date: string;
  amount: number;
  ref: TransactionRef;
  other: string | null;
};

// Two sides of one transfer are booked at most this many days apart.
const PAIRING_DAYS = 4;

const DAY_MS = 24 * 60 * 60 * 1000;

const daysApart = (a: string, b: string): number =>
  Math.abs(Date.parse(a) - Date.parse(b)) / DAY_MS;

const refOf = (transaction: Transaction): TransactionRef => ({
  account: transaction.account,
  source: transaction.source,
  id: transaction.id,
});

// The configured accounts by their plain numbers.
const accountsByNumber = (config: Config): ReadonlyMap<string, string> =>
  new Map(
    Object.entries(config.accounts).flatMap(([key, account]) =>
      account.iban === undefined ? [] : [[plainIban(account.iban), key] as const],
    ),
  );

const compareMovements = (a: SavingsMovement, b: SavingsMovement): number => {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  const [x, y] = [identityOf(a.ref), identityOf(b.ref)];
  return x < y ? -1 : x > y ? 1 : 0;
};

type Candidate = { own: number; side: number; distance: number };

// The movements of one savings account, from its own rows and the other accounts' rows
// against its number.
const movementsOf = (
  savings: string,
  euro: readonly Transaction[],
  config: Config,
  byNumber: ReadonlyMap<string, string>,
): SavingsMovement[] => {
  const iban = config.accounts[savings]?.iban;
  if (iban === undefined) return [];
  const number = plainIban(iban);
  const own = euro.filter((row) => row.account === savings);
  const sides = euro.filter(
    (row) =>
      row.account !== savings &&
      row.counterparty_account !== null &&
      plainIban(row.counterparty_account) === number,
  );
  // The configured account an own row's counterparty number belongs to. A booking against
  // the account's own number is not a transfer.
  const otherOf = (row: Transaction): string | null => {
    if (row.counterparty_account === null) return null;
    const account = byNumber.get(plainIban(row.counterparty_account));
    return account === undefined || account === savings ? null : account;
  };
  const others = own.map(otherOf);
  const candidates: Candidate[] = own.flatMap((row, ownIndex) =>
    sides.flatMap((side, sideIndex) => {
      const distance = daysApart(row.date, side.date);
      return (others[ownIndex] === null || side.account === others[ownIndex]) &&
        side.amount === -row.amount &&
        distance <= PAIRING_DAYS
        ? [{ own: ownIndex, side: sideIndex, distance }]
        : [];
    }),
  );
  candidates.sort((a, b) => a.distance - b.distance || a.own - b.own || a.side - b.side);
  const pairedSide = new Map<number, number>();
  const usedSides = new Set<number>();
  for (const candidate of candidates) {
    if (pairedSide.has(candidate.own) || usedSides.has(candidate.side)) continue;
    pairedSide.set(candidate.own, candidate.side);
    usedSides.add(candidate.side);
  }
  const fromOwn = own.map((row, index): SavingsMovement => {
    const side = pairedSide.get(index);
    const known = side === undefined ? row : sides[side];
    return {
      date: known.date,
      amount: row.amount,
      ref: refOf(known),
      other: side === undefined ? others[index] : sides[side].account,
    };
  });
  const fromSides = sides.flatMap((side, index): SavingsMovement[] =>
    usedSides.has(index)
      ? []
      : [{ date: side.date, amount: -side.amount, ref: refOf(side), other: side.account }],
  );
  return [...fromOwn, ...fromSides].sort(compareMovements);
};

// The movements of each savings account named, by its key, each sorted by date, then by the
// identity of its ref. Only euro rows count. An account with none has an empty list.
export const savingsMovements = (
  transactions: readonly Transaction[],
  config: Config,
  savings: readonly string[],
): Record<string, SavingsMovement[]> => {
  const euro = transactions.filter((row) => row.currency === "EUR");
  const byNumber = accountsByNumber(config);
  return Object.fromEntries(
    savings.map((key) => [key, movementsOf(key, euro, config, byNumber)] as const),
  );
};

// The balance on a day: the sum of the movements to and including it.
export const balanceOn = (movements: readonly SavingsMovement[], day: string): number =>
  movements.reduce((sum, movement) => (movement.date <= day ? sum + movement.amount : sum), 0);

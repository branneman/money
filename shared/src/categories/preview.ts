import type { Transaction } from "../archive/normalise.ts";
import { identityOf } from "../archive/record.ts";
import type { Categorised } from "./categorise.ts";

export type Move = { from: string | null; to: string | null; transactions: Transaction[] };

const compareNullFirst = (a: string | null, b: string | null): number => {
  if (a === b) return 0;
  if (a === null) return -1;
  if (b === null) return 1;
  return a < b ? -1 : 1;
};

// What a change would do: the transactions whose category differs between the
// two categorisations, grouped by where they come from and go to, largest first.
// A transfer between own accounts on either side has no category to move from or to.
export const preview = (
  transactions: readonly Transaction[],
  before: Map<string, Categorised>,
  after: Map<string, Categorised>,
): Move[] => {
  const groups = new Map<string, Move>();
  for (const transaction of transactions) {
    const identity = identityOf(transaction);
    const was = before.get(identity);
    const now = after.get(identity);
    if (was === undefined || now === undefined || was.own || now.own) continue;
    if (was.category === now.category) continue;
    const key = JSON.stringify([was.category, now.category]);
    const move = groups.get(key) ?? { from: was.category, to: now.category, transactions: [] };
    move.transactions.push(transaction);
    groups.set(key, move);
  }
  return [...groups.values()].sort(
    (a, b) =>
      b.transactions.length - a.transactions.length ||
      compareNullFirst(a.from, b.from) ||
      compareNullFirst(a.to, b.to),
  );
};

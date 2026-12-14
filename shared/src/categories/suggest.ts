import type { Transaction } from "../archive/normalise.ts";
import { identityOf } from "../archive/record.ts";
import type { Categorised } from "./categorise.ts";
import { counterpartyKey } from "./text.ts";

export type Suggestion = { category: string; count: number; how: "hand" | "rule" };

type Tally = { count: number; hand: number; latest: string };

// The inbox's suggestion: the most common category among other transactions
// from the same counterparty, ties going to the most recent one.
export const suggest = (
  transaction: Transaction,
  transactions: readonly Transaction[],
  categorised: Map<string, Categorised>,
): Suggestion | null => {
  const key = counterpartyKey(transaction);
  if (key === null) return null;
  const own = identityOf(transaction);
  const tallies = new Map<string, Tally>();
  for (const other of transactions) {
    const identity = identityOf(other);
    if (identity === own || counterpartyKey(other) !== key) continue;
    const result = categorised.get(identity);
    if (result === undefined || result.own || result.category === null) continue;
    const tally = tallies.get(result.category) ?? { count: 0, hand: 0, latest: "" };
    tally.count += 1;
    if (result.why.kind === "hand") tally.hand += 1;
    if (other.date > tally.latest) tally.latest = other.date;
    tallies.set(result.category, tally);
  }
  let best: { category: string; tally: Tally } | null = null;
  for (const [category, tally] of tallies) {
    if (
      best === null ||
      tally.count > best.tally.count ||
      (tally.count === best.tally.count && tally.latest > best.tally.latest)
    ) {
      best = { category, tally };
    }
  }
  if (best === null) return null;
  return {
    category: best.category,
    count: best.tally.count,
    how: best.tally.hand * 2 > best.tally.count ? "hand" : "rule",
  };
};

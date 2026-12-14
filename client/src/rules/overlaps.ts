import { overlapsOf } from "@money/shared";
import type { Overlap, OwnerSet, Transaction } from "@money/shared";

import { tabOf } from "../data/bands.ts";
import { rowsOf } from "../data/rows.ts";
import type { Store } from "../data/store.ts";
import { householdOf } from "../household.ts";

let memo: { store: Store; lensKey: string; overlaps: Overlap[] } | null = null;

// The lens's Common rules that share transactions, over every transaction of the lens, those
// set by hand included: a hand-set transaction still shows the rules are not apart. Worked
// out once per store and lens, since the menu asks on every render and the work is a pass
// over every transaction.
export const commonOverlaps = (store: Store, lens: OwnerSet): Overlap[] => {
  if (memo !== null && memo.store === store && memo.lensKey === lens.key) return memo.overlaps;
  const household = householdOf(store.data);
  const common = (store.data.rules[lens.key]?.rules ?? []).filter(
    (rule) => tabOf(rule, household) === "common",
  );
  const transactions = rowsOf(store, lens).map((row) => row.transaction);
  const overlaps = overlapsOf(common, transactions);
  memo = { store, lensKey: lens.key, overlaps };
  return overlaps;
};

// One rule's overlaps: the other rule, whether this one comes first and keeps them, and the
// transactions.
export type RuleOverlap = { other: string; keeps: boolean; transactions: Transaction[] };

export const overlapsOfRule = (overlaps: readonly Overlap[], ruleId: string): RuleOverlap[] =>
  overlaps.flatMap((overlap): RuleOverlap[] => {
    if (overlap.first === ruleId) {
      return [{ other: overlap.second, keeps: true, transactions: overlap.transactions }];
    }
    if (overlap.second === ruleId) {
      return [{ other: overlap.first, keeps: false, transactions: overlap.transactions }];
    }
    return [];
  });

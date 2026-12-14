import { overlapsOf } from "@money/shared";
import type { Overlap, OwnerSet, Rule, Transaction } from "@money/shared";

import { tabOf } from "../data/bands.ts";
import { rowsOf } from "../data/rows.ts";
import type { Store } from "../data/store.ts";
import { householdOf } from "../household.ts";
import type { Household } from "../household.ts";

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

// The Common rules a rule would share transactions with once an edit is made, for the edit to
// warn of before it is saved. `rulesAfter` is the lens's rules as the edit leaves them, and
// `transactions` every transaction of the lens, as for the overlaps already there. A rule that
// is not in Common once edited shares with none.
export const overlapsAfter = (
  rulesAfter: readonly Rule[],
  transactions: readonly Transaction[],
  household: Household,
  ruleId: string,
): RuleOverlap[] => {
  const common = rulesAfter.filter((rule) => tabOf(rule, household) === "common");
  if (!common.some((rule) => rule.id === ruleId)) return [];
  return overlapsOfRule(overlapsOf(common, transactions), ruleId);
};

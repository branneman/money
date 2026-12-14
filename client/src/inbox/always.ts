// What saving "Always" would do, worked out before it is saved: the lens's rules in bands with
// the new rule added, the lens's categorising under them, and what moves. The new rule goes at
// the end of its band, so it only takes what no rule before it took, and mostly moves
// transactions out of Uncategorised. The
// exception is a takes-over rule that lists Uncategorised: it takes what the rules below it
// leave uncategorised, so once the new rule takes something on its days, the takes-over rule
// lets it go. Those moves start from a category, and are shown before saving.
import { EMPTY_OVERRIDES, EMPTY_RULES, categoriseAll, preview } from "@money/shared";
import type { Categorised, Move, OwnerSet, Rule } from "@money/shared";
import { applyRuleEdit } from "../data/edits.ts";
import { rowsOf } from "../data/rows.ts";
import { householdOf } from "../household.ts";
import type { Store } from "../data/store.ts";

export type AlwaysPlan = {
  rules: Rule[];
  // The version of the rules the plan was worked out over; the save is sent against it.
  version: number;
  categorised: Map<string, Categorised>;
  moves: Move[];
  // The moves that start from a category rather than from Uncategorised.
  unseen: Move[];
  // How many fewer transactions are uncategorised afterwards.
  taken: number;
};

const countOf = (moves: readonly Move[]): number =>
  moves.reduce((n, move) => n + move.transactions.length, 0);

// Null when the rule is already there.
export const alwaysPlan = (store: Store, lens: OwnerSet, rule: Rule): AlwaysPlan | null => {
  const doc = store.data.rules[lens.key] ?? EMPTY_RULES;
  const rules = applyRuleEdit(doc.rules, { kind: "add", rule }, householdOf(store.data));
  if (rules === null) return null;
  const transactions = rowsOf(store, lens).map((r) => r.transaction);
  const overrides = (store.data.overrides[lens.key] ?? EMPTY_OVERRIDES).overrides;
  const categorised = categoriseAll(
    transactions,
    rules,
    overrides,
    store.data.categories.categories,
  );
  const moves = preview(transactions, store.categorised, categorised);
  const unseen = moves.filter((m) => m.from !== null);
  const taken =
    countOf(moves.filter((m) => m.from === null)) - countOf(moves.filter((m) => m.to === null));
  return { rules, version: doc.version, categorised, moves, unseen, taken };
};

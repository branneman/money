// What saving "Always" would do, worked out before it is saved: the lens's rules in bands with
// the new rule added, the lens's categorising under them, and what moves. The new rule goes at
// the end of its band, so it only takes what no rule before it took, and mostly moves
// transactions out of Uncategorised. The
// exception is a takes-over rule that lists Uncategorised: it takes what the rules below it
// leave uncategorised, so once the new rule takes something on its days, the takes-over rule
// lets it go. Those moves start from a category, and are shown before saving. So are the moves
// of a list stored in an older order, which the save also puts in order.
import { EMPTY_OVERRIDES, EMPTY_RULES, EMPTY_TRIPS, categoriseAll, preview } from "@money/shared";
import type { Categorised, Move, OwnerSet, Rule } from "@money/shared";
import { inboxCopy, rulesCopy } from "../copy.ts";
import { applyRuleEdit } from "../data/edits.ts";
import { rowsOf } from "../data/rows.ts";
import { householdOf } from "../household.ts";
import { ownNumbersOf } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { alsoPutsInOrder } from "../rules/change.ts";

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
  // The save also puts a list stored in an older order in order, which may be what moves the
  // transactions that already have a category.
  alsoInOrder: boolean;
};

const countOf = (moves: readonly Move[]): number =>
  moves.reduce((n, move) => n + move.transactions.length, 0);

// Null when the rule is already there.
export const alwaysPlan = (store: Store, lens: OwnerSet, rule: Rule): AlwaysPlan | null => {
  const doc = store.data.rules[lens.key] ?? EMPTY_RULES;
  const household = householdOf(store.data);
  const rules = applyRuleEdit(doc.rules, { kind: "add", rule }, household);
  if (rules === null) return null;
  const transactions = rowsOf(store, lens).map((r) => r.transaction);
  const overrides = (store.data.overrides[lens.key] ?? EMPTY_OVERRIDES).overrides;
  const categorised = categoriseAll(
    transactions,
    rules,
    overrides,
    store.data.categories.categories,
    ownNumbersOf(store.data, lens),
    (store.data.trips[lens.key] ?? EMPTY_TRIPS).trips,
  );
  const moves = preview(transactions, store.categorised, categorised);
  const unseen = moves.filter((m) => m.from !== null);
  const taken =
    countOf(moves.filter((m) => m.from === null)) - countOf(moves.filter((m) => m.to === null));
  return {
    rules,
    version: doc.version,
    categorised,
    moves,
    unseen,
    taken,
    alsoInOrder: alsoPutsInOrder(doc.rules, household),
  };
};

// What the confirmation says above the moves: on a list stored in an older order, that saving
// also puts the rules in order, which is then what moves most of them, and not the rule above
// that takes what is left uncategorised; otherwise how that rule above leads to the moves.
export const confirmWords = (plan: AlwaysPlan): string =>
  plan.alsoInOrder ? rulesCopy.alsoPutsInOrder : inboxCopy.movesCategorised;

// What a change to the rules would do, worked out before it is saved, and whether saving it
// also puts an older list in order; a rule's category, and whether it is still in use; and the
// other person's version of a rule being edited.
import { categoriseAll, deepEqual, preview } from "@money/shared";
import type {
  Categorised,
  Category,
  Move,
  OwnNumbers,
  Override,
  Rule,
  Transaction,
  Trip,
} from "@money/shared";
import { rulesCopy } from "../copy.ts";
import { inBandOrder, rulesMovedUp, TABS } from "../data/bands.ts";
import type { Tab } from "../data/bands.ts";
import { applyRuleEdit } from "../data/edits.ts";
import type { RuleEdit } from "../data/edits.ts";
import type { Household } from "../household.ts";

export type Lens = {
  transactions: readonly Transaction[];
  rules: readonly Rule[];
  overrides: readonly Override[];
  categories: readonly Category[];
  household: Household;
  // The numbers of the set's own accounts (ownNumbersOf), the same before and after.
  own: OwnNumbers;
  // The set's trips, which come before its rules, the same before and after.
  trips: readonly Trip[];
  // The categorising of `transactions` under `rules`, which the store already holds.
  before: Map<string, Categorised>;
};

export type RulePreview =
  // The edit names a rule that is not there (or adds one that already is).
  | { kind: "gone" }
  // The rules would be just as they are.
  | { kind: "same" }
  // `after` is the lens's categorising under `rules`, kept so a save of them can reuse it.
  // `alsoInOrder`: the save also puts an older list in order (alsoPutsInOrder).
  | {
      kind: "change";
      rules: Rule[];
      moves: Move[];
      after: Map<string, Categorised>;
      alsoInOrder: boolean;
    };

// Whether a save over the stored list also puts it in the order the tabs describe. Every save
// writes the bands, so on a list stored in an older order every save does, whatever it
// changes, and the moves its preview shows may be the reordering's rather than the change's.
// "Put in order" is that step alone, so it is not "also".
export const alsoPutsInOrder = (
  stored: readonly Rule[],
  household: Household,
  edit: RuleEdit | null = null,
): boolean => edit?.kind !== "order" && !inBandOrder(stored, household);

// The line a preview adds under its moves when the save also puts the list in order, or null.
// Without a move there is nothing for it to explain.
export const inOrderLine = (alsoInOrder: boolean, moves: readonly Move[] | null): string | null =>
  alsoInOrder && moves !== null && moves.length > 0 ? rulesCopy.alsoPutsInOrder : null;

export const rulePreview = (lens: Lens, edit: RuleEdit): RulePreview => {
  const rules = applyRuleEdit(lens.rules, edit, lens.household);
  if (rules === null) return { kind: "gone" };
  if (deepEqual(rules, lens.rules)) return { kind: "same" };
  const { transactions, overrides, categories, own, trips, before } = lens;
  const after = categoriseAll(transactions, rules, overrides, categories, own, trips);
  return {
    kind: "change",
    rules,
    moves: preview(transactions, before, after),
    after,
    alsoInOrder: alsoPutsInOrder(lens.rules, lens.household, edit),
  };
};

// What "Put in order" says moves: for each tab with rules that move, in the order the tabs are
// checked, a line from the tabs' point of view over the rules' titles, in stored order, one a
// line. Nothing moves in Common: its rules only shift down the stored list.
export type OrderMoved = { tab: Tab; line: string; rules: { id: string; title: string }[] };

export const orderMoved = (
  stored: readonly Rule[],
  household: Household,
  titleOfId: (id: string) => string,
): OrderMoved[] =>
  rulesMovedUp(stored, household)
    .toSorted((x, y) => TABS.indexOf(x.tab) - TABS.indexOf(y.tab))
    .map(({ tab, rules }) => ({
      tab,
      line:
        tab === "date-ranges"
          ? rulesCopy.nowTakeOver(rules.length)
          : rulesCopy.nowBeforeCommon(rules.length),
      rules: rules.map((rule) => ({ id: rule.id, title: titleOfId(rule.id) })),
    }));

export const movedCount = (moves: readonly Move[]): number =>
  moves.reduce((n, move) => n + move.transactions.length, 0);

export type CategoryState =
  | { kind: "live"; name: string }
  | { kind: "deleted"; name: string }
  | { kind: "merged"; name: string; into: string }
  | { kind: "unknown" };

export const categoryState = (id: string, categories: readonly Category[]): CategoryState => {
  const found = categories.find((c) => c.id === id);
  if (found === undefined) return { kind: "unknown" };
  if (found.deleted === true) return { kind: "deleted", name: found.name };
  if (found.merged_into !== undefined) {
    const into = categories.find((c) => c.id === found.merged_into);
    if (into === undefined || into.deleted === true) return { kind: "deleted", name: found.name };
    return { kind: "merged", name: found.name, into: into.name };
  }
  return { kind: "live", name: found.name };
};

// The rule as it is now, when the other person changed it since `start`; null when it is the
// same, or gone (then the edit no longer applies, which is said on its own).
export const changedMeanwhile = (start: Rule, rules: readonly Rule[]): Rule | null => {
  const now = rules.find((r) => r.id === start.id);
  return now === undefined || deepEqual(now, start) ? null : now;
};

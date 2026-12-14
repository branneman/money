// What a change to the rules would do, worked out before it is saved; and the rules grouped by
// the category they give, for the read-only view.
import { categoriseAll, deepEqual, preview, resolveCategory } from "@money/shared";
import type { Categorised, Category, Move, Override, Rule, Transaction } from "@money/shared";
import { applyRuleEdit } from "../data/edits.ts";
import type { RuleEdit } from "../data/edits.ts";
import { LOCALE } from "../format.ts";
import type { Household } from "../household.ts";

export type Lens = {
  transactions: readonly Transaction[];
  rules: readonly Rule[];
  overrides: readonly Override[];
  categories: readonly Category[];
  household: Household;
  // The categorising of `transactions` under `rules`, which the store already holds.
  before: Map<string, Categorised>;
};

export type RulePreview =
  // The edit names a rule that is not there (or adds one that already is).
  | { kind: "gone" }
  // The rules would be just as they are.
  | { kind: "same" }
  // `after` is the lens's categorising under `rules`, kept so a save of them can reuse it.
  | { kind: "change"; rules: Rule[]; moves: Move[]; after: Map<string, Categorised> };

export const rulePreview = (lens: Lens, edit: RuleEdit): RulePreview => {
  const rules = applyRuleEdit(lens.rules, edit, lens.household);
  if (rules === null) return { kind: "gone" };
  if (deepEqual(rules, lens.rules)) return { kind: "same" };
  const { transactions, overrides, categories, before } = lens;
  const after = categoriseAll(transactions, rules, overrides, categories);
  return { kind: "change", rules, moves: preview(transactions, before, after), after };
};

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

export type CategoryGroup = {
  // The category the rules resolve to, or, when it resolves to none, the one they name.
  key: string;
  state: CategoryState;
  entries: { rule: Rule; position: number }[];
};

const nameOf = (state: CategoryState): string => (state.kind === "unknown" ? "" : state.name);

export const byCategory = (
  rules: readonly Rule[],
  categories: readonly Category[],
): CategoryGroup[] => {
  const groups = new Map<string, CategoryGroup>();
  rules.forEach((rule, index) => {
    const key = resolveCategory(rule.category, categories) ?? rule.category;
    const group = groups.get(key) ?? { key, state: categoryState(key, categories), entries: [] };
    group.entries.push({ rule, position: index + 1 });
    groups.set(key, group);
  });
  return [...groups.values()].sort((a, b) =>
    nameOf(a.state).localeCompare(nameOf(b.state), LOCALE, { sensitivity: "base" }),
  );
};

// The rule as it is now, when the other person changed it since `start`; null when it is the
// same, or gone (then the edit no longer applies, which is said on its own).
export const changedMeanwhile = (start: Rule, rules: readonly Rule[]): Rule | null => {
  const now = rules.find((r) => r.id === start.id);
  return now === undefined || deepEqual(now, start) ? null : now;
};

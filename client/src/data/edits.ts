import {
  deepEqual,
  identityOf,
  type Category,
  type Group,
  type OneOffChange,
  type OneOffsDocument,
  type OverrideChange,
  type OverridesDocument,
  type Rule,
  type TransactionRef,
} from "@money/shared";

import type { Household } from "../household.ts";
import { bandsOf, inBands, tabOf } from "./bands.ts";

// `checked` is the 0-based place among Between us, and is for a Between us rule only.
export type RuleEdit =
  | { kind: "add"; rule: Rule; checked?: number }
  | { kind: "replace"; rule: Rule; checked?: number }
  | { kind: "remove"; id: string }
  // Rules taken out together, as when date ranges move to trips.
  | { kind: "remove-many"; ids: string[] }
  // The list as it is, in bands: the one step that puts an older order right.
  | { kind: "order" };

// A new rule's place: a Date range first of all, a Between us rule at `checked` (by default the
// end of its band), a Common rule last. `rules` is the list without the rule.
const placed = (
  rules: readonly Rule[],
  rule: Rule,
  checked: number | undefined,
  household: Household,
): Rule[] => {
  const bands = bandsOf(rules, household);
  const tab = tabOf(rule, household);
  const band = bands[tab];
  if (tab === "date-ranges") band.unshift(rule);
  else if (tab === "between-us" && checked !== undefined) band.splice(checked, 0, rule);
  else band.push(rule);
  return [...bands["date-ranges"], ...bands["between-us"], ...bands.common];
};

// The list in bands, always, so the first save of an older list sorts it. Null when the edit
// names a rule that is not there (or, for an add, one that already is).
export const applyRuleEdit = (
  rules: readonly Rule[],
  edit: RuleEdit,
  household: Household,
): Rule[] | null => {
  switch (edit.kind) {
    case "add":
      return rules.some((r) => r.id === edit.rule.id)
        ? null
        : placed(rules, edit.rule, edit.checked, household);
    case "replace": {
      const old = rules.find((r) => r.id === edit.rule.id);
      if (old === undefined) return null;
      const sameTab = tabOf(old, household) === tabOf(edit.rule, household);
      if (sameTab && edit.checked === undefined)
        return inBands(
          rules.map((r) => (r.id === edit.rule.id ? edit.rule : r)),
          household,
        );
      // A changed tab, or a chosen place, takes the rule out and puts it in as new.
      return placed(
        rules.filter((r) => r.id !== edit.rule.id),
        edit.rule,
        edit.checked,
        household,
      );
    }
    case "order":
      return inBands(rules, household);
    case "remove-many":
      return edit.ids.every((id) => rules.some((r) => r.id === id))
        ? inBands(
            rules.filter((r) => !edit.ids.includes(r.id)),
            household,
          )
        : null;
    case "remove":
      return rules.some((r) => r.id === edit.id)
        ? inBands(
            rules.filter((r) => r.id !== edit.id),
            household,
          )
        : null;
  }
};

export type CategoryEdit =
  | { kind: "add"; category: Category }
  | { kind: "update"; id: string; name: string; description: string; group: Group }
  | { kind: "delete" | "restore"; id: string }
  | { kind: "merge"; id: string; into: string }
  | { kind: "unmerge"; id: string };

export type CategoryEditResult =
  | { kind: "ok"; categories: Category[] }
  | { kind: "refused"; reason: "gone" | "name-taken" | "not-in-use" };

const refused = (reason: "gone" | "name-taken" | "not-in-use"): CategoryEditResult => ({
  kind: "refused",
  reason,
});
const ok = (categories: Category[]): CategoryEditResult => ({ kind: "ok", categories });

const inUse = (c: Category): boolean => c.deleted !== true && c.merged_into === undefined;
const nameKey = (name: string): string => name.trim().toLowerCase();
const nameTaken = (categories: readonly Category[], name: string, exceptId: string): boolean =>
  categories.some((c) => c.id !== exceptId && inUse(c) && nameKey(c.name) === nameKey(name));

const unmerged = (c: Category): Category => ({
  id: c.id,
  name: c.name,
  description: c.description,
  group: c.group,
  ...(c.deleted === true ? { deleted: true as const } : {}),
});
const restored = (c: Category): Category => ({
  id: c.id,
  name: c.name,
  description: c.description,
  group: c.group,
  ...(c.merged_into === undefined ? {} : { merged_into: c.merged_into }),
});

const change = (
  categories: readonly Category[],
  id: string,
  to: (c: Category) => Category,
): Category[] => categories.map((c) => (c.id === id ? to(c) : c));

export const applyCategoryEdit = (
  categories: readonly Category[],
  edit: CategoryEdit,
): CategoryEditResult => {
  if (edit.kind === "add") {
    if (categories.some((c) => c.id === edit.category.id))
      throw new Error("a category with this id already exists");
    if (nameTaken(categories, edit.category.name, edit.category.id)) return refused("name-taken");
    return ok([...categories, edit.category]);
  }
  const target = categories.find((c) => c.id === edit.id);
  if (target === undefined) return refused("gone");
  switch (edit.kind) {
    case "update":
      if (!inUse(target)) return refused("not-in-use");
      if (nameTaken(categories, edit.name, target.id)) return refused("name-taken");
      return ok(
        change(categories, target.id, (c) => ({
          ...c,
          name: edit.name,
          description: edit.description,
          group: edit.group,
        })),
      );
    case "delete":
      if (!inUse(target)) return refused("not-in-use");
      return ok(
        categories.map((c) => {
          if (c.id === target.id) return { ...c, deleted: true };
          if (c.merged_into === target.id) return { ...unmerged(c), deleted: true };
          return c;
        }),
      );
    case "restore": {
      if (target.deleted !== true) return refused("not-in-use");
      if (nameTaken(categories, target.name, target.id)) return refused("name-taken");
      return ok(change(categories, target.id, (c) => restored(c)));
    }
    case "merge": {
      const into = categories.find((c) => c.id === edit.into);
      if (into === undefined) return refused("gone");
      if (!inUse(target) || !inUse(into) || target.id === into.id) return refused("not-in-use");
      return ok(
        categories.map((c) => {
          if (c.id === target.id || c.merged_into === target.id)
            return { ...c, merged_into: into.id };
          return c;
        }),
      );
    }
    case "unmerge":
      if (target.deleted === true || target.merged_into === undefined) return refused("not-in-use");
      if (nameTaken(categories, target.name, target.id)) return refused("name-taken");
      return ok(change(categories, target.id, (c) => unmerged(c)));
  }
};

// A change to a list kept per transaction (overrides, one-offs): entries to set, and
// transactions to clear, built on `version`.
export type ListChange<S extends { transaction: TransactionRef }> = {
  version: number;
  set: S[];
  clear: TransactionRef[];
};

export type Rebased<C> = { change: C; conflicts: TransactionRef[] };

const byIdentity = <E extends { transaction: TransactionRef }>(entries: readonly E[]) =>
  new Map(entries.map((e) => [identityOf(e.transaction), e] as const));

// An entry the other person touched since `base` (its stored entry differs: added, removed or
// changed) is dropped and reported; the rest is sent again against `current`, at `version`.
export const rebaseChange = <S extends { transaction: TransactionRef }>(
  change: ListChange<S>,
  base: readonly { transaction: TransactionRef }[],
  current: readonly { transaction: TransactionRef }[],
  version: number,
): Rebased<ListChange<S>> => {
  const before = byIdentity(base);
  const now = byIdentity(current);
  const touched = (ref: TransactionRef): boolean => {
    const key = identityOf(ref);
    return !deepEqual(before.get(key) ?? null, now.get(key) ?? null);
  };
  return {
    change: {
      version,
      set: change.set.filter((entry) => !touched(entry.transaction)),
      clear: change.clear.filter((ref) => !touched(ref)),
    },
    conflicts: [
      ...change.set.map((entry) => entry.transaction).filter(touched),
      ...change.clear.filter(touched),
    ],
  };
};

export const rebaseOverrideChange = (
  change: OverrideChange,
  base: OverridesDocument,
  current: OverridesDocument,
): Rebased<OverrideChange> =>
  rebaseChange(change, base.overrides, current.overrides, current.version);

export const rebaseOneOffChange = (
  change: OneOffChange,
  base: OneOffsDocument,
  current: OneOffsDocument,
): Rebased<OneOffChange> => rebaseChange(change, base.one_offs, current.one_offs, current.version);

export const MAX_SAVE_BYTES = 524288;

export const fitsInOneSave = (body: unknown): boolean =>
  new TextEncoder().encode(JSON.stringify(body)).length <= MAX_SAVE_BYTES;

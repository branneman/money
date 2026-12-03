import {
  deepEqual,
  identityOf,
  type Category,
  type Group,
  type OverrideChange,
  type OverridesDocument,
  type Rule,
  type TransactionRef,
} from "@money/shared";

export type RuleEdit =
  | { kind: "append" | "prepend"; rule: Rule }
  | { kind: "replace"; rule: Rule }
  | { kind: "remove"; id: string }
  | { kind: "move"; id: string; by: -1 | 1 };

// Null when the edit names a rule that is not there (or, for an add, one that already is).
export const applyRuleEdit = (rules: readonly Rule[], edit: RuleEdit): Rule[] | null => {
  switch (edit.kind) {
    case "append":
      return rules.some((r) => r.id === edit.rule.id) ? null : [...rules, edit.rule];
    case "prepend":
      return rules.some((r) => r.id === edit.rule.id) ? null : [edit.rule, ...rules];
    case "replace": {
      const found = rules.some((r) => r.id === edit.rule.id);
      return found ? rules.map((r) => (r.id === edit.rule.id ? edit.rule : r)) : null;
    }
    case "remove":
      return rules.some((r) => r.id === edit.id) ? rules.filter((r) => r.id !== edit.id) : null;
    case "move": {
      const index = rules.findIndex((r) => r.id === edit.id);
      if (index === -1) return null;
      const other = index + edit.by;
      const next = [...rules];
      if (other < 0 || other >= rules.length) return next;
      next[index] = rules[other];
      next[other] = rules[index];
      return next;
    }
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

const byIdentity = (doc: OverridesDocument) =>
  new Map(doc.overrides.map((o) => [identityOf(o.transaction), o] as const));

// An entry the other person touched since `base` is dropped and reported; the rest is sent
// again against `current`.
export const rebaseOverrideChange = (
  change: OverrideChange,
  base: OverridesDocument,
  current: OverridesDocument,
): { change: OverrideChange; conflicts: TransactionRef[] } => {
  const before = byIdentity(base);
  const now = byIdentity(current);
  const touched = (ref: TransactionRef): boolean => {
    const key = identityOf(ref);
    return !deepEqual(before.get(key) ?? null, now.get(key) ?? null);
  };
  return {
    change: {
      version: current.version,
      set: change.set.filter((entry) => !touched(entry.transaction)),
      clear: change.clear.filter((ref) => !touched(ref)),
    },
    conflicts: [
      ...change.set.map((entry) => entry.transaction).filter(touched),
      ...change.clear.filter(touched),
    ],
  };
};

export const MAX_SAVE_BYTES = 524288;

export const fitsInOneSave = (body: unknown): boolean =>
  new TextEncoder().encode(JSON.stringify(body)).length <= MAX_SAVE_BYTES;

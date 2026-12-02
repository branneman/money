import assert from "node:assert/strict";
import { test } from "node:test";
import type { Category, Override, OverridesDocument, Rule, TransactionRef } from "@money/shared";
import { applyCategoryEdit, applyRuleEdit, fitsInOneSave, rebaseOverrideChange } from "./edits.ts";

const rule = (id: string, category = "c-aaaaaaaa"): Rule => ({ id, category, match: {} });
const rules = [rule("r-1"), rule("r-2"), rule("r-3")];
const ids = (list: readonly Rule[] | null) => list?.map((r) => r.id);

test("rules: append and prepend, and a duplicate id is null", () => {
  assert.deepEqual(ids(applyRuleEdit(rules, { kind: "append", rule: rule("r-4") })), [
    "r-1",
    "r-2",
    "r-3",
    "r-4",
  ]);
  assert.deepEqual(ids(applyRuleEdit(rules, { kind: "prepend", rule: rule("r-4") })), [
    "r-4",
    "r-1",
    "r-2",
    "r-3",
  ]);
  assert.equal(applyRuleEdit(rules, { kind: "append", rule: rule("r-2") }), null);
  assert.equal(applyRuleEdit(rules, { kind: "prepend", rule: rule("r-2") }), null);
  assert.equal(rules.length, 3);
});

test("rules: replace in place, remove, move, and a missing id is null", () => {
  const replaced = applyRuleEdit(rules, { kind: "replace", rule: rule("r-2", "c-bbbbbbbb") });
  assert.deepEqual(ids(replaced), ["r-1", "r-2", "r-3"]);
  assert.equal(replaced?.[1]?.category, "c-bbbbbbbb");
  assert.deepEqual(ids(applyRuleEdit(rules, { kind: "remove", id: "r-2" })), ["r-1", "r-3"]);
  assert.deepEqual(ids(applyRuleEdit(rules, { kind: "move", id: "r-2", by: -1 })), [
    "r-2",
    "r-1",
    "r-3",
  ]);
  assert.deepEqual(ids(applyRuleEdit(rules, { kind: "move", id: "r-2", by: 1 })), [
    "r-1",
    "r-3",
    "r-2",
  ]);
  assert.deepEqual(ids(applyRuleEdit(rules, { kind: "move", id: "r-1", by: -1 })), [
    "r-1",
    "r-2",
    "r-3",
  ]);
  assert.deepEqual(ids(applyRuleEdit(rules, { kind: "move", id: "r-3", by: 1 })), [
    "r-1",
    "r-2",
    "r-3",
  ]);
  for (const edit of [
    { kind: "replace", rule: rule("r-9") },
    { kind: "remove", id: "r-9" },
    { kind: "move", id: "r-9", by: 1 },
  ] as const)
    assert.equal(applyRuleEdit(rules, edit), null);
});

const cat = (id: string, name: string, extra: Partial<Category> = {}): Category => ({
  id,
  name,
  description: "",
  group: "day-to-day",
  ...extra,
});
const base = [
  cat("a", "Food"),
  cat("b", "Fun"),
  cat("c", "Cars", { merged_into: "a" }),
  cat("d", "Old", { deleted: true }),
];
const okOf = (r: ReturnType<typeof applyCategoryEdit>) => {
  assert.equal(r.kind, "ok");
  return r.kind === "ok" ? r.categories : [];
};
const reason = (r: ReturnType<typeof applyCategoryEdit>) =>
  r.kind === "refused" ? r.reason : "ok";

test("categories: add refuses a taken name and throws on a duplicate id", () => {
  assert.equal(okOf(applyCategoryEdit(base, { kind: "add", category: cat("e", "New") })).length, 5);
  assert.equal(
    reason(applyCategoryEdit(base, { kind: "add", category: cat("e", " food ") })),
    "name-taken",
  );
  assert.equal(okOf(applyCategoryEdit(base, { kind: "add", category: cat("e", "Old") })).length, 5);
  assert.equal(
    okOf(applyCategoryEdit(base, { kind: "add", category: cat("e", "Cars") })).length,
    5,
  );
  assert.throws(() => applyCategoryEdit(base, { kind: "add", category: cat("a", "Zzz") }));
});

test("categories: update", () => {
  const edit = {
    kind: "update",
    id: "a",
    name: "Eats",
    description: "x",
    group: "income",
  } as const;
  const out = okOf(applyCategoryEdit(base, edit));
  assert.deepEqual(out[0], cat("a", "Eats", { description: "x", group: "income" }));
  assert.equal(reason(applyCategoryEdit(base, { ...edit, id: "z" })), "gone");
  assert.equal(reason(applyCategoryEdit(base, { ...edit, id: "d" })), "not-in-use");
  assert.equal(reason(applyCategoryEdit(base, { ...edit, id: "c" })), "not-in-use");
  assert.equal(reason(applyCategoryEdit(base, { ...edit, name: "FUN" })), "name-taken");
  assert.equal(reason(applyCategoryEdit(base, { ...edit, name: "food" })), "ok");
});

test("categories: delete cascades to what was merged into it", () => {
  const out = okOf(applyCategoryEdit(base, { kind: "delete", id: "a" }));
  assert.equal(out[0]?.deleted, true);
  assert.deepEqual(out[2], cat("c", "Cars", { deleted: true }));
  assert.equal(reason(applyCategoryEdit(base, { kind: "delete", id: "z" })), "gone");
  assert.equal(reason(applyCategoryEdit(base, { kind: "delete", id: "d" })), "not-in-use");
  assert.equal(reason(applyCategoryEdit(base, { kind: "delete", id: "c" })), "not-in-use");
});

test("categories: restore", () => {
  const out = okOf(applyCategoryEdit(base, { kind: "restore", id: "d" }));
  assert.deepEqual(out[3], cat("d", "Old"));
  assert.equal(reason(applyCategoryEdit(base, { kind: "restore", id: "a" })), "not-in-use");
  assert.equal(reason(applyCategoryEdit(base, { kind: "restore", id: "z" })), "gone");
  const clash = [...base, cat("e", "old")];
  assert.equal(reason(applyCategoryEdit(clash, { kind: "restore", id: "d" })), "name-taken");
});

test("categories: merge repoints what was merged into it", () => {
  const out = okOf(applyCategoryEdit(base, { kind: "merge", id: "a", into: "b" }));
  assert.equal(out[0]?.merged_into, "b");
  assert.equal(out[2]?.merged_into, "b");
  assert.equal(
    reason(applyCategoryEdit(base, { kind: "merge", id: "a", into: "a" })),
    "not-in-use",
  );
  assert.equal(
    reason(applyCategoryEdit(base, { kind: "merge", id: "a", into: "d" })),
    "not-in-use",
  );
  assert.equal(
    reason(applyCategoryEdit(base, { kind: "merge", id: "c", into: "b" })),
    "not-in-use",
  );
  assert.equal(reason(applyCategoryEdit(base, { kind: "merge", id: "a", into: "z" })), "gone");
  assert.equal(reason(applyCategoryEdit(base, { kind: "merge", id: "z", into: "a" })), "gone");
});

test("categories: unmerge", () => {
  const out = okOf(applyCategoryEdit(base, { kind: "unmerge", id: "c" }));
  assert.deepEqual(out[2], cat("c", "Cars"));
  assert.equal(reason(applyCategoryEdit(base, { kind: "unmerge", id: "b" })), "not-in-use");
  assert.equal(reason(applyCategoryEdit(base, { kind: "unmerge", id: "z" })), "gone");
  const clash = [...base, cat("e", "cars")];
  assert.equal(reason(applyCategoryEdit(clash, { kind: "unmerge", id: "c" })), "name-taken");
});

const ref = (id: string): TransactionRef => ({ account: "NL00A", source: "api", id });
const ov = (id: string, category: string): Override => ({
  transaction: ref(id),
  category,
  by: "ana",
  at: "2026-01-01T00:00:00Z",
});
const doc = (version: number, ...overrides: Override[]): OverridesDocument => ({
  version,
  overrides,
});

test("rebase keeps untouched entries and drops ones the other person changed", () => {
  const baseDoc = doc(1, ov("1", "x"), ov("2", "x"));
  const current = doc(3, ov("1", "x"), ov("2", "y"), ov("3", "z"));
  const change = {
    version: 1,
    set: [
      { transaction: ref("1"), category: "w" },
      { transaction: ref("2"), category: "w" },
      { transaction: ref("3"), category: "w" },
    ],
    clear: [ref("1"), ref("4")],
  };
  const out = rebaseOverrideChange(change, baseDoc, current);
  assert.equal(out.change.version, 3);
  assert.deepEqual(
    out.change.set.map((s) => s.transaction.id),
    ["1"],
  );
  assert.deepEqual(
    out.change.clear.map((r) => r.id),
    ["1", "4"],
  );
  assert.deepEqual(
    out.conflicts.map((r) => r.id),
    ["2", "3"],
  );
});

test("rebase: an entry that vanished counts as touched", () => {
  const out = rebaseOverrideChange(
    { version: 1, set: [], clear: [ref("1")] },
    doc(1, ov("1", "x")),
    doc(2),
  );
  assert.deepEqual(
    out.conflicts.map((r) => r.id),
    ["1"],
  );
  assert.deepEqual(out.change.clear, []);
});

test("fitsInOneSave is false for 4000 override entries and true for a few", () => {
  const entries = Array.from({ length: 4000 }, (_, i) => ({
    transaction: { account: "NL00A", source: "api", id: `transaction-${i}-${"x".repeat(60)}` },
    category: "c-aaaaaaaa",
  }));
  assert.equal(fitsInOneSave({ version: 1, set: entries, clear: [] }), false);
  assert.equal(fitsInOneSave({ version: 1, set: entries.slice(0, 5), clear: [] }), true);
});

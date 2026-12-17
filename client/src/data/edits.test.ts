import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  Category,
  OneOff,
  OneOffsDocument,
  Override,
  OverridesDocument,
  Rule,
  TransactionRef,
} from "@money/shared";
import { householdOf } from "../household.ts";
import {
  applyCategoryEdit,
  applyRuleEdit,
  fitsInOneSave,
  rebaseOneOffChange,
  rebaseOverrideChange,
} from "./edits.ts";

const household = householdOf({
  lenses: [{ key: "mila", members: ["mila"], accounts: ["bnka-personal"] }],
  accountNumbers: { "bnka-personal": "NL00BNKA0000000001" },
  savingsAccounts: [],
  otherAccounts: {},
});
const own = { counterparty_accounts: ["NL00BNKA0000000001"] };
const dated = { date_from: "2026-01-01" };

const rule = (id: string, match: Rule["match"] = {}, category = "c-aaaaaaaa"): Rule => ({
  id,
  category,
  match,
});
const ids = (list: readonly Rule[] | null) => list?.map((r) => r.id);
// In bands: a Date range, two Between us, two Common.
const banded = [rule("d1", dated), rule("b1", own), rule("b2", own), rule("c1"), rule("c2")];
const apply = (list: readonly Rule[], edit: Parameters<typeof applyRuleEdit>[1]) =>
  applyRuleEdit(list, edit, household);

test("rules: putting in order returns the bands and nothing else changes", () => {
  const older = [banded[3], banded[1], banded[4], banded[0], banded[2]];
  const next = apply(older, { kind: "order" });
  assert.deepEqual(ids(next), ["d1", "b1", "b2", "c1", "c2"]);
  // The same rule objects, only moved.
  assert.ok(next?.every((r) => older.includes(r)));
  assert.deepEqual(apply(banded, { kind: "order" }), banded);
});

test("rules: a new Date range goes first", () => {
  const next = apply(banded, { kind: "add", rule: rule("d2", dated) });
  assert.deepEqual(ids(next), ["d2", "d1", "b1", "b2", "c1", "c2"]);
});

test("rules: a new Between us rule goes at the end of its band", () => {
  const next = apply(banded, { kind: "add", rule: rule("b3", own) });
  assert.deepEqual(ids(next), ["d1", "b1", "b2", "b3", "c1", "c2"]);
});

test("rules: a new Common rule goes last", () => {
  const next = apply(banded, { kind: "add", rule: rule("c3") });
  assert.deepEqual(ids(next), ["d1", "b1", "b2", "c1", "c2", "c3"]);
});

test("rules: a rule that becomes a Date range moves first", () => {
  const next = apply(banded, { kind: "replace", rule: rule("c2", dated) });
  assert.deepEqual(ids(next), ["c2", "d1", "b1", "b2", "c1"]);
});

test("rules: a Between us rule moves to the place checked", () => {
  const next = apply(banded, { kind: "replace", rule: rule("b2", own), checked: 0 });
  assert.deepEqual(ids(next), ["d1", "b2", "b1", "c1", "c2"]);
  const added = apply(banded, { kind: "add", rule: rule("b3", own), checked: 1 });
  assert.deepEqual(ids(added), ["d1", "b1", "b3", "b2", "c1", "c2"]);
});

test("rules: a replaced rule keeps its place", () => {
  const next = apply(banded, { kind: "replace", rule: rule("c1", {}, "c-bbbbbbbb") });
  assert.deepEqual(ids(next), ["d1", "b1", "b2", "c1", "c2"]);
  assert.equal(next?.[3]?.category, "c-bbbbbbbb");
});

test("rules: an edit of an unsorted list returns it in bands", () => {
  const unsorted = [rule("c1"), rule("b1", own), rule("d1", dated), rule("c2")];
  assert.deepEqual(ids(apply(unsorted, { kind: "remove", id: "c2" })), ["d1", "b1", "c1"]);
  assert.deepEqual(ids(apply(unsorted, { kind: "replace", rule: rule("c2", {}, "c-b") })), [
    "d1",
    "b1",
    "c1",
    "c2",
  ]);
  assert.equal(unsorted.length, 4);
});

test("rules: an unknown id is null", () => {
  assert.equal(apply(banded, { kind: "replace", rule: rule("r-9") }), null);
  assert.equal(apply(banded, { kind: "remove", id: "r-9" }), null);
  assert.equal(apply(banded, { kind: "remove-many", ids: ["d1", "r-9"] }), null);
  assert.deepEqual(ids(apply(banded, { kind: "remove-many", ids: ["d1", "c1"] })), [
    "b1",
    "b2",
    "c2",
  ]);
});

test("rules: adding an id already there is null", () => {
  assert.equal(apply(banded, { kind: "add", rule: rule("c1") }), null);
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

const oneOff = (id: string, note: string): OneOff => ({
  transaction: ref(id),
  note,
  by: "ana",
  at: "2026-01-01T00:00:00Z",
});
const oneOffs = (version: number, ...one_offs: OneOff[]): OneOffsDocument => ({
  version,
  one_offs,
});

test("a one-off whose note the other person changed is a conflict, and one left alone is sent again", () => {
  const out = rebaseOneOffChange(
    { version: 1, set: [{ transaction: ref("a") }, { transaction: ref("b") }], clear: [] },
    oneOffs(1, oneOff("a", "x"), oneOff("b", "x")),
    oneOffs(4, oneOff("a", "x"), oneOff("b", "y")),
  );
  assert.deepEqual(out.change, { version: 4, set: [{ transaction: ref("a") }], clear: [] });
  assert.deepEqual(out.conflicts, [ref("b")]);
});

test("a one-off the other person unmarked is a conflict", () => {
  const out = rebaseOneOffChange(
    { version: 1, set: [], clear: [ref("a")] },
    oneOffs(1, oneOff("a", "x")),
    oneOffs(2),
  );
  assert.deepEqual(out.conflicts, [ref("a")]);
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

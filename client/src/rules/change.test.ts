import assert from "node:assert/strict";
import { test } from "node:test";
import { categoriseAll } from "@money/shared";
import type { Category, Override, Rule, Transaction } from "@money/shared";
import { byCategory, categoryState, changedMeanwhile, movedCount, rulePreview } from "./change.ts";

const cat = (id: string, name: string, extra: Partial<Category> = {}): Category => ({
  id,
  name,
  description: "",
  group: "day-to-day",
  ...extra,
});
const categories = [
  cat("c-food0001", "Food"),
  cat("c-shop0001", "Shops"),
  cat("c-gone0001", "Gone", { deleted: true }),
  cat("c-old00001", "Old", { merged_into: "c-food0001" }),
];
const tx = (id: string, counterparty: string): Transaction => ({
  account: "bnka-joint",
  source: "api",
  id,
  date: "2025-07-01",
  value_date: null,
  amount: -100,
  currency: "EUR",
  counterparty_name: counterparty,
  counterparty_account: null,
  description: "",
  code: null,
  original_amount: null,
  original_currency: null,
  first_seen: "2025-07-01",
  revised: false,
});
const rule = (id: string, category: string, phrase: string): Rule => ({
  id,
  category,
  match: { counterparty_contains: [phrase] },
});

const transactions = [tx("1", "corner shop"), tx("2", "corner shop"), tx("3", "bakery")];
const food = rule("r-food0001", "c-food0001", "shop");
const everything: Rule = { id: "r-all00001", category: "c-shop0001", match: {} };
const rules = [food, everything];

const lens = (overrides: Override[] = []) => ({
  transactions,
  rules,
  overrides,
  categories,
  before: categoriseAll(transactions, rules, overrides, categories),
});

test("a move previews what changes category, and the rules it would save", () => {
  const result = rulePreview(lens(), { kind: "move", id: "r-all00001", by: -1 });
  assert.equal(result.kind, "change");
  if (result.kind !== "change") return;
  assert.deepEqual(result.rules, [everything, food]);
  assert.equal(result.moves.length, 1);
  assert.equal(result.moves[0]?.from, "c-food0001");
  assert.equal(result.moves[0]?.to, "c-shop0001");
  assert.equal(movedCount(result.moves), 2);
  // What the lens is after the change, so a save of these very rules need not work it out again.
  assert.deepEqual(result.after, categoriseAll(transactions, [everything, food], [], categories));
});

test("an override stands in the preview", () => {
  const override: Override = {
    transaction: { account: "bnka-joint", source: "api", id: "1" },
    category: "c-food0001",
    by: "mila",
    at: "2026-12-02T20:14:05Z",
  };
  const result = rulePreview(lens([override]), { kind: "move", id: "r-all00001", by: -1 });
  assert.equal(result.kind === "change" && movedCount(result.moves), 1);
});

test("a new rule, a replaced one and a deleted one are previewed alike", () => {
  const added = rulePreview(lens(), {
    kind: "append",
    rule: rule("r-new00001", "c-food0001", "bakery"),
  });
  assert.equal(added.kind === "change" && movedCount(added.moves), 0);
  const replaced = rulePreview(lens(), {
    kind: "replace",
    rule: { ...food, match: { counterparty_contains: ["bakery"] } },
  });
  assert.equal(replaced.kind === "change" && movedCount(replaced.moves), 3);
  const removed = rulePreview(lens(), { kind: "remove", id: "r-food0001" });
  assert.equal(removed.kind === "change" && movedCount(removed.moves), 2);
});

test("an edit naming a rule that is gone no longer applies", () => {
  assert.deepEqual(rulePreview(lens(), { kind: "remove", id: "r-nothere1" }), { kind: "gone" });
  assert.deepEqual(rulePreview(lens(), { kind: "append", rule: food }), { kind: "gone" });
});

test("an edit that leaves the rules as they are is said to be the same", () => {
  assert.deepEqual(rulePreview(lens(), { kind: "move", id: "r-food0001", by: -1 }), {
    kind: "same",
  });
  assert.deepEqual(rulePreview(lens(), { kind: "replace", rule: { ...food } }), { kind: "same" });
});

test("categoryState says whether a rule's category is in use, deleted or merged", () => {
  assert.deepEqual(categoryState("c-food0001", categories), { kind: "live", name: "Food" });
  assert.deepEqual(categoryState("c-gone0001", categories), { kind: "deleted", name: "Gone" });
  assert.deepEqual(categoryState("c-old00001", categories), {
    kind: "merged",
    name: "Old",
    into: "Food",
  });
  assert.deepEqual(categoryState("c-unknown1", categories), { kind: "unknown" });
});

test("byCategory groups the rules by the category they resolve to, by name, keeping numbers", () => {
  const groups = byCategory(
    [
      rule("r-1", "c-shop0001", "a"),
      rule("r-2", "c-old00001", "b"),
      rule("r-3", "c-gone0001", "c"),
      rule("r-4", "c-food0001", "d"),
    ],
    categories,
  );
  assert.deepEqual(
    groups.map((g) => [g.key, g.state.kind, g.entries.map((e) => [e.rule.id, e.position])]),
    [
      [
        "c-food0001",
        "live",
        [
          ["r-2", 2],
          ["r-4", 4],
        ],
      ],
      ["c-gone0001", "deleted", [["r-3", 3]]],
      ["c-shop0001", "live", [["r-1", 1]]],
    ],
  );
});

test("changedMeanwhile is the other person's version of the rule, when it differs", () => {
  const theirs = { ...food, match: { counterparty_contains: ["market"] } };
  assert.deepEqual(changedMeanwhile(food, [everything, theirs]), theirs);
  assert.equal(changedMeanwhile(food, [{ ...food }, everything]), null);
  // Gone is said elsewhere: the edit no longer applies.
  assert.equal(changedMeanwhile(food, [everything]), null);
});

import assert from "node:assert/strict";
import { test } from "node:test";
import { ownNumbers } from "@money/shared";
import type { Category, Rule } from "@money/shared";

import { rulesCopy } from "../copy.ts";
import { householdOf } from "../household.ts";
import {
  addable,
  deletingOf,
  checkedPlaces,
  editingOf,
  editTab,
  leftOthers,
  newEditing,
  placeLine,
  ruleEditOf,
  sentChecked,
  shownProblems,
  withCondition,
} from "./editing.ts";
import type { EditState } from "./editing.ts";
import { emptyForm, ruleOf } from "./form.ts";

const HOUSEHOLD = householdOf({
  lenses: [{ key: "mila", members: ["mila"], accounts: ["bnka-mila"] }],
  accountNumbers: { "bnka-mila": "NL00BNKA0000000011" },
  savingsAccounts: [],
  otherAccounts: { "bnka-tom": { owners: ["tom"], number: "NL00BNKA0000000013" } },
});
const OURS = { counterparty_accounts: ["NL00BNKA0000000011"] };

const categories: Category[] = [
  { id: "c-food", name: "Groceries", description: "", group: "day-to-day" },
  { id: "c-move", name: "Transfer", description: "", group: "not-spending" },
];

const rule = (id: string, match: Rule["match"]): Rule => ({ id, category: "c-food", match });

test("an edit opens on the rule's own conditions", () => {
  const shop = rule("r-1", { counterparty_contains: ["shop"], amount_min: 100 });
  const editing = editingOf(shop, HOUSEHOLD);
  assert.equal(editing.id, "r-1");
  assert.equal(editing.base, shop);
  assert.deepEqual(editing.shown, ["counterparty", "amount"]);
  assert.equal(editing.form?.counterparty.text, "shop");
  assert.equal(editing.mode, "edit");
  assert.equal(editing.checked, null);
});

test("a rule the fields cannot hold opens with no form, to be read and deleted", () => {
  const both = rule("r-1", { counterparty_contains: ["a"], counterparty_name: "b" });
  const editing = editingOf(both, HOUSEHOLD);
  assert.equal(editing.form, null);
  assert.deepEqual(editing.shown, []);
});

test("a new rule is shaped for the open tab", () => {
  const common = newEditing("common", "r-new");
  assert.equal(common.id, "r-new");
  assert.equal(common.base, null);
  assert.deepEqual(common.shown, ["counterparty"]);
  assert.deepEqual(newEditing("between-us", "r-new").shown, ["counterpartyAccounts"]);
});

test("Add a condition offers the rest, and what it takes over only once dated", () => {
  const editing = newEditing("common", "r-new");
  assert.deepEqual(addable(editing), [
    "description",
    "direction",
    "counterpartyAccounts",
    "accounts",
    "amount",
  ]);
  // A date is never offered, so no new rule is dated; a stored dated rule keeps its own.
  const dated = { ...editing, form: { ...emptyForm(), dateFrom: "2025-07-12" } };
  assert.ok(addable(dated).includes("takesFrom"));
  assert.ok(!addable(dated).includes("dates"));
  assert.deepEqual(addable({ ...editing, form: null }), []);
});

test("an added condition takes its place in the editor's order", () => {
  const editing = newEditing("common", "r-new");
  const added = withCondition(
    withCondition(editing, "amount", categories),
    "direction",
    categories,
  );
  assert.deepEqual(added.shown, ["counterparty", "direction", "amount"]);
  assert.equal(withCondition(added, "amount", categories), added);
});

test("what it takes over starts with the day-to-day categories and uncategorised ticked", () => {
  const editing = withCondition(
    {
      ...newEditing("common", "r-new"),
      form: { ...emptyForm(), dateTo: "2025-07-20" },
    },
    "takesFrom",
    categories,
  );
  assert.deepEqual(editing.form?.takesFrom, ["c-food", "uncategorised"]);
  // Ticks already there are kept.
  const ticked = { ...editing, shown: [], form: { ...emptyForm(), takesFrom: ["c-move"] } };
  assert.deepEqual(withCondition(ticked, "takesFrom", categories).form?.takesFrom, ["c-move"]);
});

test("Checked offers each place in Between us, a rule new there one more and last", () => {
  const first = rule("r-1", OURS);
  const second = rule("r-2", { ...OURS, direction: "in" });
  const shop = rule("r-3", { counterparty_contains: ["shop"] });
  const rules = [first, second, shop];
  assert.deepEqual(checkedPlaces(rules, "r-2", HOUSEHOLD), { count: 2, current: 1 });
  assert.deepEqual(checkedPlaces(rules, "r-3", HOUSEHOLD), { count: 3, current: 2 });
  assert.deepEqual(checkedPlaces(rules, "r-new", HOUSEHOLD), { count: 3, current: 2 });
});

test("the place chosen is sent only for Between us, and only once chosen", () => {
  const places = { count: 3, current: 2 };
  assert.equal(sentChecked(null, "between-us", places), undefined);
  assert.equal(sentChecked(0, "between-us", places), 0);
  assert.equal(sentChecked(0, "common", places), undefined);
  // A place past the end, after the other person's rules arrived, is the last.
  assert.equal(sentChecked(5, "between-us", places), 2);
});

test("the edit made is an add or a replace, with a place only when one was chosen", () => {
  const first = rule("r-1", OURS);
  const second = rule("r-2", { ...OURS, direction: "in" });
  const rules = [first, second];
  const editing = editingOf(second, HOUSEHOLD);
  assert.deepEqual(ruleEditOf(editing, second, rules, HOUSEHOLD), {
    kind: "replace",
    rule: second,
  });
  assert.deepEqual(ruleEditOf({ ...editing, checked: 0 }, second, rules, HOUSEHOLD), {
    kind: "replace",
    rule: second,
    checked: 0,
  });
  const shop = rule("r-new", { counterparty_contains: ["shop"] });
  const adding = { ...newEditing("common", "r-new"), checked: 0 };
  assert.deepEqual(ruleEditOf(adding, shop, rules, HOUSEHOLD), { kind: "add", rule: shop });
});

test("the edit's tab follows its fields, or is the rule's own when the fields cannot hold it", () => {
  const ours = rule("r-1", OURS);
  const editing = editingOf(ours, HOUSEHOLD);
  assert.equal(editTab(editing, HOUSEHOLD), "between-us");
  if (editing.form === null) throw new Error("not editable");
  const unticked = { ...editing, form: { ...editing.form, counterpartyTicks: [] } };
  assert.equal(editTab(unticked, HOUSEHOLD), "common");
  const both = rule("r-2", { ...OURS, counterparty_contains: ["a"], counterparty_name: "b" });
  assert.equal(editTab(editingOf(both, HOUSEHOLD), HOUSEHOLD), "between-us");
});

test("the edit's place says the tab, and follows the fields to another", () => {
  const editing = editingOf(rule("r-1", OURS), HOUSEHOLD);
  assert.equal(placeLine(editing, "between-us", HOUSEHOLD), "Between us · editing");
  assert.equal(placeLine(editing, "common", HOUSEHOLD), "Moves to Common");
});

test("a new rule says the tab it goes in, and why it is Common until it has what it needs", () => {
  const ours = newEditing("between-us", "r-new");
  assert.equal(
    placeLine(ours, "common", HOUSEHOLD),
    "Goes in Common until a household account is ticked",
  );
  assert.equal(placeLine(ours, "between-us", HOUSEHOLD), "Goes in Between us");
  // Fields that put it in another tab still say that tab plainly.
  assert.equal(placeLine(ours, "date-ranges", HOUSEHOLD), "Goes in Date ranges");
  // A rule added from Common is simply there.
  const shop = newEditing("common", "r-new");
  assert.equal(placeLine(shop, "common", HOUSEHOLD), "Goes in Common");
});

test("a deletion begins as the edit does, but at the preview of the deletion", () => {
  const shop = rule("r-1", { counterparty_contains: ["shop"] });
  assert.deepEqual(deletingOf(shop, HOUSEHOLD), { ...editingOf(shop, HOUSEHOLD), mode: "delete" });
});

test("one of the lens's own accounts typed among the others is a problem once the field is left", () => {
  const own = ownNumbers(["bnka-mila"], { "bnka-mila": "NL00BNKA0000000011" });
  const begun = newEditing("between-us", "r-new");
  if (begun.form === null) throw new Error("no form");
  const typed = { ...begun, form: { ...begun.form, counterpartyOthers: "bnka-mila, bnka-tom" } };
  const madeOf = (editing: EditState) =>
    editing.form === null
      ? null
      : ruleOf(editing.form, editing.id, ["bnka-mila"], HOUSEHOLD, own, editing.base);
  // While it is typed, nothing is said yet.
  assert.deepEqual(shownProblems(typed, madeOf(typed)), {});
  // Left, the other person's account is ticked, the lens's own stays, and the field says why,
  // before Save is tried; the category, not chosen yet, waits for Save.
  const left = leftOthers(typed, HOUSEHOLD, own);
  assert.equal(left.tried, false);
  assert.deepEqual(left.form?.counterpartyTicks, ["NL00BNKA0000000013"]);
  assert.equal(left.form?.counterpartyOthers, "bnka-mila");
  assert.deepEqual(shownProblems(left, madeOf(left)), {
    counterpartyAccounts: rulesCopy.problems.ownAccounts,
  });
  // Once Save is tried, every field says its own.
  const tried = { ...left, tried: true };
  const all = shownProblems(tried, madeOf(tried));
  assert.equal(all.counterpartyAccounts, rulesCopy.problems.ownAccounts);
  assert.equal(all.category, rulesCopy.problems.category);
});

test("a stored dated rule opens with its dates editable", () => {
  const stored = rule("r-1", {
    date_from: "2025-07-12",
    date_to: "2025-07-20",
    takes_from: ["c-food"],
  });
  const editing = editingOf(stored, HOUSEHOLD);
  assert.deepEqual(editing.shown, ["dates", "takesFrom"]);
  assert.equal(editing.form?.dateFrom, "2025-07-12");
});

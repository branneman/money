import assert from "node:assert/strict";
import { test } from "node:test";
import { categoriseAll, identityOf } from "@money/shared";
import type { Category, OwnNumbers, Override, Rule, Transaction } from "@money/shared";
import { householdOf } from "../household.ts";
import {
  alsoPutsInOrder,
  categoryState,
  changedMeanwhile,
  inOrderLine,
  movedCount,
  orderMoved,
  rulePreview,
} from "./change.ts";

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
const noOwn: OwnNumbers = new Map();

const lens = (overrides: Override[] = []) => ({
  transactions,
  rules,
  overrides,
  categories,
  household: householdOf({
    lenses: [],
    accountNumbers: {},
    savingsAccounts: [],
    otherAccounts: {},
  }),
  own: noOwn,
  trips: [],
  before: categoriseAll(transactions, rules, overrides, categories, noOwn, []),
});

test("an edit previews what changes category, and the rules it would save", () => {
  const result = rulePreview(lens(), { kind: "remove", id: "r-food0001" });
  assert.equal(result.kind, "change");
  if (result.kind !== "change") return;
  assert.deepEqual(result.rules, [everything]);
  assert.equal(result.moves.length, 1);
  assert.equal(result.moves[0]?.from, "c-food0001");
  assert.equal(result.moves[0]?.to, "c-shop0001");
  assert.equal(movedCount(result.moves), 2);
  // What the lens is after the change, so a save of these very rules need not work it out again.
  assert.deepEqual(
    result.after,
    categoriseAll(transactions, [everything], [], categories, noOwn, []),
  );
});

test("an override stands in the preview", () => {
  const override: Override = {
    transaction: { account: "bnka-joint", source: "api", id: "1" },
    category: "c-food0001",
    by: "mila",
    at: "2026-12-02T20:14:05Z",
  };
  const result = rulePreview(lens([override]), { kind: "remove", id: "r-food0001" });
  assert.equal(result.kind === "change" && movedCount(result.moves), 1);
});

test("a payment added to a trip stands in the preview, as the trip comes before the rules", () => {
  const trip = {
    id: "t-away0001",
    name: "Away",
    from: "2025-06-01",
    to: "2025-06-10",
    category: "c-shop0001",
    takes_from: [],
    payments: [{ account: "bnka-joint", source: "api" as const, id: "1" }],
  };
  const inTrip = {
    ...lens(),
    trips: [trip],
    before: categoriseAll(transactions, rules, [], categories, noOwn, [trip]),
  };
  const result = rulePreview(inTrip, { kind: "remove", id: "r-food0001" });
  // Only the second shop payment moves: the first is in the trip, before and after.
  assert.equal(result.kind === "change" && movedCount(result.moves), 1);
});

test("a new rule, a replaced one and a deleted one are previewed alike", () => {
  const added = rulePreview(lens(), {
    kind: "add",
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
  assert.deepEqual(rulePreview(lens(), { kind: "add", rule: food }), { kind: "gone" });
});

test("an edit that leaves the rules as they are is said to be the same", () => {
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

test("changedMeanwhile is the other person's version of the rule, when it differs", () => {
  const theirs = { ...food, match: { counterparty_contains: ["market"] } };
  assert.deepEqual(changedMeanwhile(food, [everything, theirs]), theirs);
  assert.equal(changedMeanwhile(food, [{ ...food }, everything]), null);
  // Gone is said elsewhere: the edit no longer applies.
  assert.equal(changedMeanwhile(food, [everything]), null);
});

test("putting an older list in order shows what moves and what changes", () => {
  const shop = rule("r-shop0001", "c-food0001", "shop");
  const summer: Rule = {
    id: "r-summer001",
    category: "c-shop0001",
    match: { date_from: "2025-06-01", date_to: "2025-07-31", takes_from: ["c-food0001"] },
  };
  const older = [shop, summer];
  const withOlder = {
    ...lens(),
    rules: older,
    before: categoriseAll(transactions, older, [], categories, noOwn, []),
  };
  const result = rulePreview(withOlder, { kind: "order" });
  assert.equal(result.kind, "change");
  if (result.kind !== "change") return;
  assert.deepEqual(
    result.rules.map((r) => r.id),
    ["r-summer001", "r-shop0001"],
  );
  assert.equal(result.moves.length, 1);
  assert.equal(result.moves[0]?.from, "c-food0001");
  assert.equal(result.moves[0]?.to, "c-shop0001");
  assert.deepEqual(
    result.moves[0]?.transactions.map((t) => t.id),
    ["1", "2"],
  );
  // Once saved, putting in order again changes nothing.
  const ordered = {
    ...withOlder,
    rules: result.rules,
    before: result.after,
  };
  assert.deepEqual(rulePreview(ordered, { kind: "order" }), { kind: "same" });
});

// A list stored in an older order: a Common rule above a Date range that takes over Food on its
// days. Putting it in order lets the summer's rule take the corner shop's two from Food.
const shop = rule("r-shop0001", "c-food0001", "shop");
const summer: Rule = {
  id: "r-summer001",
  category: "c-shop0001",
  match: { date_from: "2025-06-01", date_to: "2025-07-31", takes_from: ["c-food0001"] },
};
const olderLens = () => ({
  ...lens(),
  rules: [shop, summer],
  before: categoriseAll(transactions, [shop, summer], [], categories, noOwn, []),
});
const ALSO_IN_ORDER =
  "Saving also puts the rules in the order the tabs describe, which moves these. “Put in order” on Rules does only that, on its own.";

test("a preview on an older list says the save also puts it in order", () => {
  // A rule that takes nothing: every move shown is the reordering's, and the line says so.
  const added = rulePreview(olderLens(), {
    kind: "add",
    rule: rule("r-none0001", "c-food0001", "nowhere"),
  });
  assert.equal(added.kind, "change");
  if (added.kind !== "change") return;
  assert.equal(added.alsoInOrder, true);
  assert.equal(movedCount(added.moves), 2);
  assert.equal(inOrderLine(added.alsoInOrder, added.moves), ALSO_IN_ORDER);
  // Edit then Save with nothing changed saves the order, so it is a change too, and says so.
  const unchanged = rulePreview(olderLens(), { kind: "replace", rule: { ...shop } });
  assert.equal(unchanged.kind === "change" && unchanged.alsoInOrder, true);
  // So does a deletion.
  const removed = rulePreview(olderLens(), { kind: "remove", id: "r-shop0001" });
  assert.equal(removed.kind === "change" && removed.alsoInOrder, true);
});

test("putting in order on its own, or a list already in order, says nothing of order", () => {
  const ordered = rulePreview(olderLens(), { kind: "order" });
  assert.equal(ordered.kind === "change" && ordered.alsoInOrder, false);
  const removed = rulePreview(lens(), { kind: "remove", id: "r-food0001" });
  assert.equal(removed.kind, "change");
  if (removed.kind !== "change") return;
  assert.equal(removed.alsoInOrder, false);
  assert.equal(inOrderLine(removed.alsoInOrder, removed.moves), null);
});

test("whether a save also puts the list in order follows the stored list alone", () => {
  const household = householdOf({
    lenses: [],
    accountNumbers: {},
    savingsAccounts: [],
    otherAccounts: {},
  });
  assert.equal(alsoPutsInOrder([shop, summer], household), true);
  assert.equal(alsoPutsInOrder([shop, summer], household, { kind: "order" }), false);
  assert.equal(alsoPutsInOrder([summer, shop], household), false);
  assert.equal(alsoPutsInOrder([], household), false);
});

test("the line is said only under moves, which it explains", () => {
  assert.equal(inOrderLine(true, []), null);
  assert.equal(inOrderLine(true, null), null);
});

test("Put in order lists what moves as the tabs say it, one rule a line", () => {
  const household = householdOf({
    lenses: [{ key: "mila", members: ["mila"], accounts: ["bnka-mila"] }],
    accountNumbers: { "bnka-mila": "NL00BNKA0000000011" },
    savingsAccounts: [],
    otherAccounts: {},
  });
  const may: Rule = { ...summer, id: "r-may00001", name: "A week away, May 2025" };
  const october: Rule = { ...summer, id: "r-oct00001", name: "A week away, October 2025" };
  const ours: Rule = {
    id: "r-ours0001",
    category: "c-food0001",
    match: { counterparty_accounts: ["NL00BNKA0000000011"] },
  };
  const titles = new Map([
    ["r-may00001", "A week away, May 2025"],
    ["r-oct00001", "A week away, October 2025"],
    ["r-ours0001", "From our own"],
  ]);
  const titleOfId = (id: string): string => titles.get(id) ?? "";
  // Between us first, as the tabs are checked, though the Date ranges are stored first.
  assert.deepEqual(orderMoved([shop, may, ours, october], household, titleOfId), [
    {
      tab: "between-us",
      line: "1 Between us rule is now checked before Common:",
      rules: [{ id: "r-ours0001", title: "From our own" }],
    },
    {
      tab: "date-ranges",
      line: "2 Date ranges now take over on their days:",
      rules: [
        { id: "r-may00001", title: "A week away, May 2025" },
        { id: "r-oct00001", title: "A week away, October 2025" },
      ],
    },
  ]);
  assert.deepEqual(orderMoved([may, ours, shop], household, titleOfId), []);
});

test("a rule change moves nothing between own accounts", () => {
  const savings = "NL00BNKA0000000002";
  const own: OwnNumbers = new Map([[savings, "savings"]]);
  const transfer = { ...tx("4", "corner shop"), counterparty_account: savings };
  const all = [...transactions, transfer];
  const result = rulePreview(
    {
      ...lens(),
      transactions: all,
      own,
      before: categoriseAll(all, rules, [], categories, own, []),
    },
    { kind: "remove", id: "r-food0001" },
  );
  assert.ok(result.kind === "change");
  assert.deepEqual(
    result.moves.flatMap((m) => m.transactions.map((t) => t.id)),
    ["1", "2"],
  );
  assert.deepEqual(result.after.get(identityOf(transfer)), { own: true });
});

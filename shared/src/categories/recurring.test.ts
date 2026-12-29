import assert from "node:assert/strict";
import { test } from "node:test";
import type { Dismissal, RecurringCost, RecurringDocument } from "./documents.ts";
import { answeredCategories, answeredRefs, applyRecurringChange } from "./recurring.ts";

const anchor = (id: string) => ({ account: "main", source: "api" as const, id });
const cost = (id: string, extra: Partial<RecurringCost> = {}): RecurringCost => ({
  id,
  name: id,
  of: { series: [anchor(id)] },
  basis: "latest",
  save: true,
  ...extra,
});
const dismissal = (id: string, of: Dismissal["of"]): Dismissal => ({ id, of });
const none = { version: 0, put: [], remove: [], dismiss: [], restore: [] };

const stored: RecurringDocument = {
  version: 3,
  costs: [cost("rc-aaaaaaaa"), cost("rc-bbbbbbbb")],
  dismissed: [
    dismissal("rd-aaaaaaaa", { series: [anchor("d1")] }),
    dismissal("rd-bbbbbbbb", { category: "c-aaaaaaaa" }),
  ],
};

test("applyRecurringChange replaces a put by id in its place and appends a new one", () => {
  const renamed = cost("rc-aaaaaaaa", { name: "Renamed" });
  const added = cost("rc-cccccccc");
  const result = applyRecurringChange(stored, { ...none, put: [added, renamed] });
  assert.deepEqual(result.costs, [renamed, stored.costs[1], added]);
  assert.deepEqual(result.dismissed, stored.dismissed);
});

test("applyRecurringChange drops a removed cost", () => {
  const result = applyRecurringChange(stored, { ...none, remove: ["rc-aaaaaaaa"] });
  assert.deepEqual(result.costs, [stored.costs[1]]);
});

test("applyRecurringChange does the same for dismissals", () => {
  const replaced = dismissal("rd-aaaaaaaa", { series: [anchor("d9")] });
  const added = dismissal("rd-cccccccc", { category: "c-bbbbbbbb" });
  const result = applyRecurringChange(stored, {
    ...none,
    dismiss: [added, replaced],
    restore: ["rd-bbbbbbbb"],
  });
  assert.deepEqual(result.dismissed, [replaced, added]);
  assert.deepEqual(result.costs, stored.costs);
});

test("answeredRefs maps each anchor to the id of the entry that holds it", () => {
  const answered = answeredRefs(stored);
  assert.equal(answered.size, 3);
  assert.equal(answered.get(JSON.stringify(["main", "api", "rc-aaaaaaaa"])), "rc-aaaaaaaa");
  assert.equal(answered.get(JSON.stringify(["main", "api", "d1"])), "rd-aaaaaaaa");
});

test("answeredCategories maps each category to the id of the entry it is the of of", () => {
  const doc = {
    ...stored,
    costs: [cost("rc-cccccccc", { of: { category: "c-bbbbbbbb" }, basis: "average" })],
  };
  assert.deepEqual(
    [...answeredCategories(doc)],
    [
      ["c-bbbbbbbb", "rc-cccccccc"],
      ["c-aaaaaaaa", "rd-bbbbbbbb"],
    ],
  );
});

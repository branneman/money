import assert from "node:assert/strict";
import { test } from "node:test";

import type {
  Dismissal,
  RecurringChange,
  RecurringCost,
  RecurringDocument,
  TransactionRef,
} from "@money/shared";

import type { SaveResult } from "../api.ts";
import { problemWords, reapplyRecurringChange, saveRecurringChange } from "./save.ts";

const ref = (id: string): TransactionRef => ({ account: "bnka-joint", source: "api", id });
const cost = (id: string, anchor: string, extra: Partial<RecurringCost> = {}): RecurringCost => ({
  id,
  name: `Cost ${id}`,
  of: { series: [ref(anchor)] },
  basis: "latest",
  save: true,
  ...extra,
});
const dismissal = (id: string, anchor: string): Dismissal => ({
  id,
  of: { series: [ref(anchor)] },
});
const doc = (
  version: number,
  costs: RecurringCost[] = [],
  dismissed: Dismissal[] = [],
): RecurringDocument => ({ version, costs, dismissed });
const change = (parts: Partial<RecurringChange>, version = 1): RecurringChange => ({
  version,
  put: [],
  remove: [],
  dismiss: [],
  restore: [],
  ...parts,
});

test("the other person said Yes to the same series: mine is dropped, named, nothing is sent", () => {
  const mine = change({ put: [cost("rc-mine0000", "a", { name: "Example Gym" })] });
  const result = reapplyRecurringChange(mine, doc(1), doc(2, [cost("rc-their000", "a")]));
  assert.deepEqual(result, { change: null, dropped: ["Example Gym"] });
});

test("they said No while I said Yes: mine is dropped and named", () => {
  const mine = change({ put: [cost("rc-mine0000", "a", { name: "Example Gym" })] });
  const result = reapplyRecurringChange(mine, doc(1), doc(2, [], [dismissal("rd-their000", "a")]));
  assert.deepEqual(result, { change: null, dropped: ["Example Gym"] });
});

test("a No of mine for a category they answered is dropped under the name given", () => {
  const mine = change({ dismiss: [{ id: "rd-mine0000", of: { category: "c-home" } }] });
  const theirs = doc(2, [cost("rc-their000", "x", { of: { category: "c-home" } })]);
  const names = new Map([["rd-mine0000", "Home and garden"]]);
  assert.deepEqual(reapplyRecurringChange(mine, doc(1), theirs, names), {
    change: null,
    dropped: ["Home and garden"],
  });
});

test("they ticked another cost: mine is put again on their version", () => {
  const base = doc(1, [cost("rc-other000", "o", { save: false })]);
  const current = doc(2, [cost("rc-other000", "o", { save: true })]);
  const mine = change({ put: [cost("rc-mine0000", "a")] });
  assert.deepEqual(reapplyRecurringChange(mine, base, current), {
    change: { ...mine, version: 2 },
    dropped: [],
  });
});

test("what is left is sent, and what was answered named", () => {
  const mine = change({
    put: [cost("rc-mine0000", "a", { name: "Gym" }), cost("rc-mine1111", "b")],
  });
  const result = reapplyRecurringChange(mine, doc(1), doc(2, [cost("rc-their000", "a")]));
  assert.deepEqual(result, {
    change: { ...mine, put: [mine.put[1]], version: 2 },
    dropped: ["Gym"],
  });
});

test("they renamed the cost I ticked: theirs is shown", () => {
  const original = cost("rc-same0000", "a", { save: false });
  const renamed = cost("rc-same0000", "a", { save: false, name: "Their name" });
  const mine = change({ put: [{ ...original, save: true }] });
  assert.deepEqual(reapplyRecurringChange(mine, doc(1, [original]), doc(2, [renamed])), {
    theirs: [renamed],
  });
});

test("a removal of a cost they removed is theirs, none shown", () => {
  const original = cost("rc-same0000", "a");
  const mine = change({ remove: ["rc-same0000"] });
  assert.deepEqual(reapplyRecurringChange(mine, doc(1, [original]), doc(2)), { theirs: [] });
});

const stale = (current: RecurringDocument): SaveResult<RecurringDocument> => ({
  kind: "stale",
  current,
});

test("a stale save whose answer was already given sends nothing more", async () => {
  const sent: RecurringChange[] = [];
  const mine = change({ put: [cost("rc-mine0000", "a", { name: "Gym" })] });
  const theirs = doc(2, [cost("rc-their000", "a")]);
  const saved = await saveRecurringChange(
    (c) => {
      sent.push(c);
      return Promise.resolve(stale(theirs));
    },
    mine,
    doc(1),
    new Map(),
  );
  assert.equal(sent.length, 1);
  assert.deepEqual(saved, { kind: "answered", dropped: ["Gym"], document: theirs });
});

test("a stale save with something left is sent once more on the newer version", async () => {
  const sent: RecurringChange[] = [];
  const mine = change({ put: [cost("rc-mine0000", "a")] });
  const newer = doc(2, [cost("rc-other000", "o")]);
  const after = doc(3, [...newer.costs, mine.put[0]]);
  const saved = await saveRecurringChange(
    (c) => {
      sent.push(c);
      return Promise.resolve(sent.length === 1 ? stale(newer) : { kind: "ok", document: after });
    },
    mine,
    doc(1),
    new Map(),
  );
  assert.equal(sent[1].version, 2);
  assert.deepEqual(saved, { kind: "saved", document: after, dropped: [] });
});

test("a refusal names the cost it was about, and says the rest in general", () => {
  const after = [cost("rc-aaaaaaaa", "a", { name: "Example Gym" })];
  const words = problemWords(["costs[0].anchors: is not valid", "recurring: a key"], after);
  assert.deepEqual(words, [
    "Not saved: the details of Example Gym are not valid.",
    "Not saved: the list would not be valid.",
  ]);
});

test("a refusal of the second send is read against the document that was sent then", async () => {
  const mine = change({ put: [cost("rc-mine0000", "a", { name: "Gym" })] });
  const newer = doc(2, [cost("rc-other000", "o", { name: "Other" })]);
  const saved = await saveRecurringChange(
    (c) =>
      Promise.resolve(
        c.version === 1 ? stale(newer) : { kind: "invalid", problems: ["costs[1].name: x"] },
      ),
    mine,
    doc(1),
    new Map(),
  );
  assert.equal(saved.kind, "invalid");
  assert.deepEqual(saved.kind === "invalid" && saved.sent.map((c) => c.name), ["Other", "Gym"]);
});

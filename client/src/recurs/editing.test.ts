import assert from "node:assert/strict";
import { test } from "node:test";

import type { Category, RecurringCost, RecurringDocument, TransactionRef } from "@money/shared";

import type { Found } from "./list.ts";
import type { Series } from "./series.ts";
import {
  costOnBasis,
  costOnOwn,
  costRenamed,
  costTicked,
  handCost,
  noTo,
  ownProblems,
  withFreshAnchors,
  yesTo,
} from "./editing.ts";

const EMPTY: RecurringDocument = { version: 1, costs: [], dismissed: [] };
const ref = (id: string): TransactionRef => ({ account: "bnka-joint", source: "api", id });

const seriesOf = (rhythm: Series["rhythm"], anchors: TransactionRef[]): Series =>
  ({ key: "k", name: "Example Gym", rhythm, anchors }) as unknown as Series;

const found = (series: Series): Found => ({ kind: "series", series });
const ids = (...all: string[]) => {
  const left = [...all];
  return () => left.shift() ?? "rc-unused000";
};

test("Yes to a yearly series ticks it, to a monthly one does not", () => {
  const yearly = yesTo(found(seriesOf("yearly", [ref("a")])), ids("rc-aaaaaaaa"));
  assert.deepEqual(yearly, {
    id: "rc-aaaaaaaa",
    name: "Example Gym",
    of: { series: [ref("a")] },
    basis: "latest",
    save: true,
  });
  assert.equal(yesTo(found(seriesOf("monthly", [ref("a")])), ids("rc-bbbbbbbb")).save, false);
});

test("Yes to a category ticks it, on its average", () => {
  const category = { id: "c-home", name: "Home and garden" } as Category;
  const cost = yesTo({ kind: "category", category, years: {} as never }, ids("rc-cccccccc"));
  assert.equal(cost.basis, "average");
  assert.equal(cost.save, true);
  assert.deepEqual(cost.of, { category: "c-home" });
  assert.equal(cost.name, "Home and garden");
});

test("No keeps the anchors", () => {
  const dismissal = noTo(found(seriesOf("monthly", [ref("a"), ref("b")])), ids("rd-dddddddd"));
  assert.deepEqual(dismissal, { id: "rd-dddddddd", of: { series: [ref("a"), ref("b")] } });
});

test("a cost saved again takes the series' newest payments as its anchors", () => {
  const cost: RecurringCost = {
    id: "rc-eeeeeeee",
    name: "Gym",
    of: { series: [ref("old")] },
    basis: "latest",
    save: true,
  };
  assert.deepEqual(withFreshAnchors(cost, seriesOf("yearly", [ref("n2"), ref("n1")]), EMPTY).of, {
    series: [ref("n2"), ref("n1")],
  });
  assert.equal(withFreshAnchors(cost, null, EMPTY), cost);
});

test("an amount of their own is refused when empty, zero, not a number or too large", () => {
  const base = { amount: "12,50", rhythm: "yearly" as const, from: "" };
  assert.deepEqual(ownProblems(base), {});
  assert.deepEqual(ownProblems({ ...base, amount: "12.50" }), {});
  for (const amount of ["", "0", "0,00", "abc", "-3", "1,234", "1000000.01"])
    assert.notEqual(ownProblems({ ...base, amount }).amount, undefined, amount);
});

test("a month is YYYY-MM or empty", () => {
  const base = { amount: "5", rhythm: "monthly" as const, from: "" };
  assert.deepEqual(ownProblems({ ...base, from: "2027-01" }), {});
  for (const from of ["2027-13", "2027-1", "jan 2027", "2027-00"])
    assert.notEqual(ownProblems({ ...base, from }).from, undefined, from);
});

test("a cost by hand is on its own amount, in cents", () => {
  const cost = handCost(
    { name: " Roof ", amount: "480", rhythm: "yearly", from: "2027-01" },
    ids("rc-ffffffff"),
  );
  assert.deepEqual(cost, {
    id: "rc-ffffffff",
    name: "Roof",
    of: { hand: true },
    basis: "own",
    own: { amount: 48000, rhythm: "yearly", from: "2027-01" },
    save: true,
  });
});

test("each edit of a cost writes its anchors afresh, and a basis other than own drops the own amount", () => {
  const cost: RecurringCost = {
    id: "rc-gggggggg",
    name: "Gym",
    of: { series: [ref("old")] },
    basis: "own",
    own: { amount: 100, rhythm: "yearly" },
    save: false,
  };
  const series = seriesOf("yearly", [ref("n")]);
  const fresh = { series: [ref("n")] };
  assert.deepEqual(costTicked(cost, series, EMPTY), { ...cost, save: true, of: fresh });
  assert.equal("own" in costOnBasis(cost, "latest", series, EMPTY), false);
  assert.equal(costOnBasis(cost, "last-12", series, EMPTY).basis, "last-12");
  const own = costOnOwn(cost, { amount: "5,5", rhythm: "monthly", from: "" }, series, EMPTY);
  assert.deepEqual(own.own, { amount: 550, rhythm: "monthly" });
  assert.equal(costRenamed(cost, "  New ", null, EMPTY).name, "New");
  assert.deepEqual(costRenamed(cost, "New", null, EMPTY).of, cost.of);
});

test("fresh anchors leave out those another entry holds, and keep the old ones when none is free", () => {
  const cost: RecurringCost = {
    id: "rc-hhhhhhhh",
    name: "Gym",
    of: { series: [ref("n1")] },
    basis: "latest",
    save: false,
  };
  const series = seriesOf("monthly", [ref("n3"), ref("n2"), ref("n1")]);
  const doc: RecurringDocument = {
    version: 1,
    costs: [cost],
    dismissed: [{ id: "rd-iiiiiiii", of: { series: [ref("n2")] } }],
  };
  assert.deepEqual(withFreshAnchors(cost, series, doc).of, { series: [ref("n3"), ref("n1")] });
  const allHeld: RecurringDocument = {
    ...doc,
    dismissed: [{ id: "rd-iiiiiiii", of: { series: [ref("n3")] } }],
  };
  const lonely = seriesOf("monthly", [ref("n3")]);
  assert.equal(withFreshAnchors(cost, lonely, allHeld), cost);
});

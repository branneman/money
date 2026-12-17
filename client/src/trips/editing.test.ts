import assert from "node:assert/strict";
import { test } from "node:test";
import { UNCATEGORISED } from "@money/shared";
import type { Category, Trip } from "@money/shared";
import {
  changeOf,
  changedMeanwhile,
  deletingOf,
  editingOf,
  formOf,
  formProblems,
  newEditing,
  newTripForm,
  problemsShown,
  tripOf,
  withoutPayment,
} from "./editing.ts";

const category = (
  id: string,
  group: Category["group"],
  extra: Partial<Category> = {},
): Category => ({
  id,
  name: id,
  description: "",
  group,
  ...extra,
});
const categories: Category[] = [
  category("groceries", "day-to-day"),
  category("eating", "day-to-day"),
  category("gone", "day-to-day", { deleted: true }),
  category("holiday", "irregular"),
  category("short", "irregular"),
];

const trip = (id: string, from: string, to: string, extra: Partial<Trip> = {}): Trip => ({
  id,
  name: `Trip ${id}`,
  from,
  to,
  category: "holiday",
  takes_from: [],
  payments: [],
  ...extra,
});

test("a new trip starts at the category of the newest trip, taking the day-to-day group and uncategorised", () => {
  const form = newTripForm(
    [
      trip("t-new", "2026-07-01", "2026-07-10", { category: "short" }),
      trip("t-old", "2019-07-01", "2019-07-10"),
    ],
    categories,
  );
  assert.equal(form.category, "short");
  assert.deepEqual(form.takesFrom, ["groceries", "eating", UNCATEGORISED]);
  assert.deepEqual([form.name, form.from, form.to], ["", "", ""]);
});

test("a new trip with no trips before it has no category chosen, and takes the given dates", () => {
  const form = newTripForm([], categories, { from: "2026-03-01", to: "2026-03-04" });
  assert.equal(form.category, "");
  assert.deepEqual([form.from, form.to], ["2026-03-01", "2026-03-04"]);
});

test("the newest trip is the one that starts last, whatever the order given", () => {
  const form = newTripForm(
    [
      trip("t-old", "2019-07-01", "2019-07-10"),
      trip("t-new", "2026-07-01", "2026-07-10", { category: "short" }),
    ],
    categories,
  );
  assert.equal(form.category, "short");
});

test("a trip is read into its form and made again, keeping its payments", () => {
  const payments = [{ account: "joint", source: "api" as const, id: "p1" }];
  const original = trip("t-abcdefgh", "2026-07-01", "2026-07-10", {
    takes_from: ["groceries"],
    payments,
  });
  const form = formOf(original);
  assert.deepEqual(form, {
    name: "Trip t-abcdefgh",
    from: "2026-07-01",
    to: "2026-07-10",
    category: "holiday",
    takesFrom: ["groceries"],
  });
  assert.deepEqual(tripOf(form, original.id, payments), original);
  assert.equal(tripOf({ ...form, name: "  Spain  " }, original.id, payments).name, "Spain");
});

const good = {
  name: "Spain",
  from: "2026-07-01",
  to: "2026-07-10",
  category: "holiday",
  takesFrom: [],
};

test("a form that is whole has no problems", () => {
  assert.deepEqual(formProblems(good, []), {});
});

test("a missing or blank name, a missing date and a missing category are said at their fields", () => {
  const problems = formProblems({ ...good, name: "   ", from: "", to: "", category: "" }, []);
  assert.deepEqual(Object.keys(problems).sort(), ["category", "from", "name", "to"]);
});

test("a name over 100 characters is said", () => {
  assert.ok(formProblems({ ...good, name: "x".repeat(101) }, []).name !== undefined);
});

test("from after to is said at the dates", () => {
  const problems = formProblems({ ...good, from: "2026-07-11" }, []);
  assert.ok(problems.to !== undefined);
  assert.equal(problems.from, undefined);
});

test("an overlap names the other trip and its dates, at the dates, touching ends included", () => {
  const other = trip("t-other", "2026-07-10", "2026-07-20", { name: "Sweden" });
  const problems = formProblems(good, [other]);
  assert.ok(problems.from?.includes("Sweden"));
  assert.ok(problems.from?.includes("10 – 20 Jul"));
  assert.equal(formProblems(good, [trip("t-far", "2026-07-11", "2026-07-20")]).from, undefined);
});

test("an overlap is not said while the dates are missing or backwards", () => {
  const other = trip("t-other", "2026-07-01", "2026-07-20");
  assert.equal(formProblems({ ...good, to: "" }, [other]).from, undefined);
  assert.equal(
    formProblems({ ...good, from: "2026-07-11", to: "2026-07-02" }, [other]).from,
    undefined,
  );
});

test("the dates' own problems are said as soon as both are filled, the rest only once Save is tried", () => {
  const other = trip("t-other", "2026-07-05", "2026-07-20", { name: "Sweden" });
  const overlapping = formProblems({ ...good, name: "", category: "" }, [other]);
  // Not tried: the overlap at the dates, but not the missing name or category.
  assert.deepEqual(
    Object.keys(problemsShown({ ...good, name: "", category: "" }, overlapping, false)),
    ["from"],
  );
  // Tried: all.
  assert.deepEqual(
    problemsShown({ ...good, name: "", category: "" }, overlapping, true),
    overlapping,
  );
  // From after to, said at the last day.
  const backwards = { ...good, from: "2026-07-11" };
  assert.deepEqual(Object.keys(problemsShown(backwards, formProblems(backwards, []), false)), [
    "to",
  ]);
  // A date still missing is not a problem until Save: "Choose the first day" waits.
  const unfinished = { ...good, from: "" };
  assert.deepEqual(problemsShown(unfinished, formProblems(unfinished, []), false), {});
});

test("an edit sends its trip with the payments added to it; a deletion sends a remove", () => {
  const payments = [{ account: "joint", source: "api" as const, id: "p1" }];
  const original = trip("t-abcdefgh", "2026-07-01", "2026-07-10", { payments });
  const edit = editingOf(original);
  edit.form = { ...edit.form, name: "Renamed" };
  assert.deepEqual(changeOf(edit, 3), {
    version: 3,
    put: [{ ...original, name: "Renamed" }],
    remove: [],
  });
  assert.deepEqual(changeOf(deletingOf(original), 3), {
    version: 3,
    put: [],
    remove: [original.id],
  });
  const fresh = newEditing([], categories, "t-newnewnew");
  assert.deepEqual(changeOf(fresh, 0).put[0].payments, []);
});

test("removing a payment puts the trip without it, the others kept", () => {
  const one = { account: "joint", source: "api" as const, id: "p1" };
  const two = { account: "joint", source: "api" as const, id: "p2" };
  const original = trip("t-abcdefgh", "2026-07-01", "2026-07-10", { payments: [one, two] });
  assert.deepEqual(withoutPayment(original, one, 4), {
    version: 4,
    put: [{ ...original, payments: [two] }],
    remove: [],
  });
});

test("the other person's version of the trip is found only when it differs", () => {
  const start = trip("t-abcdefgh", "2026-07-01", "2026-07-10");
  assert.equal(changedMeanwhile(start, [start]), null);
  assert.equal(changedMeanwhile(start, []), null);
  const theirs = { ...start, name: "Other" };
  assert.deepEqual(changedMeanwhile(start, [theirs]), theirs);
});

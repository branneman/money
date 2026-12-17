import assert from "node:assert/strict";
import { test } from "node:test";
import type { Category, Rule, Trip } from "@money/shared";

import { rulesCopy } from "../copy.ts";
import { moveDoneWords, moveLine, planMove } from "./move-trips.ts";

const categories: Category[] = [
  { id: "c-holiday1", name: "Holiday", description: "", group: "irregular" },
  { id: "c-food0001", name: "Food", description: "", group: "day-to-day" },
];
const dated = (id: string, from: string | undefined, to: string | undefined, rest = {}): Rule => ({
  id,
  category: "c-holiday1",
  match: {
    ...(from === undefined ? {} : { date_from: from }),
    ...(to === undefined ? {} : { date_to: to }),
    ...rest,
  },
});
const trip = (id: string, from: string, to: string): Trip => ({
  id,
  name: "Away",
  from,
  to,
  category: "c-holiday1",
  takes_from: ["c-food0001"],
  payments: [],
});

test("a dated rule becomes a trip with its dates, category and takes_from", () => {
  const rule = {
    ...dated("r-spain2026", "2026-07-01", "2026-07-10", { takes_from: ["c-food0001"] }),
    name: "Spain",
  };
  const plan = planMove([rule], [], categories);
  assert.deepEqual(plan.change, {
    version: 0,
    put: [
      {
        id: "t-spain2026",
        name: "Spain",
        from: "2026-07-01",
        to: "2026-07-10",
        category: "c-holiday1",
        takes_from: ["c-food0001"],
        payments: [],
      },
    ],
    remove: [],
  });
  assert.deepEqual(plan.removeRules, ["r-spain2026"]);
  assert.deepEqual(plan.takesEverything, []);
  assert.deepEqual(plan.refused, []);
});

test("an unnamed rule gives its category's name; one that takes from none takes everything", () => {
  const plan = planMove([dated("r-aaaaaaaa", "2026-07-01", "2026-07-10")], [], categories);
  const [put] = plan.change.put;
  assert.equal(put?.name, "Holiday");
  assert.deepEqual(put?.takes_from, ["c-holiday1", "c-food0001", "uncategorised"]);
  assert.deepEqual(plan.takesEverything, ["r-aaaaaaaa"]);
});

test("a rule with one date is refused, with which end is missing", () => {
  const plan = planMove(
    [dated("r-onlyfrom1", "2026-07-01", undefined), dated("r-onlyto001", undefined, "2026-07-10")],
    [],
    categories,
  );
  assert.deepEqual(plan.refused, [
    { ruleId: "r-onlyfrom1", reason: "no-end" },
    { ruleId: "r-onlyto001", reason: "no-start" },
  ]);
  assert.deepEqual(plan.change.put, []);
  assert.deepEqual(plan.removeRules, []);
});

test("rules that overlap each other, or a trip, are refused and stay", () => {
  const rules = [
    dated("r-aaaaaaaa", "2026-07-01", "2026-07-10"),
    dated("r-bbbbbbbb", "2026-07-10", "2026-07-12"),
    dated("r-cccccccc", "2026-09-01", "2026-09-05"),
    dated("r-dddddddd", "2026-12-01", "2026-12-05"),
  ];
  const plan = planMove(rules, [trip("t-existing01", "2026-09-05", "2026-09-09")], categories);
  assert.deepEqual(plan.refused, [
    { ruleId: "r-aaaaaaaa", reason: "overlaps" },
    { ruleId: "r-bbbbbbbb", reason: "overlaps" },
    { ruleId: "r-cccccccc", reason: "overlaps" },
  ]);
  assert.deepEqual(plan.removeRules, ["r-dddddddd"]);
  assert.deepEqual(
    plan.change.put.map((t) => t.id),
    ["t-dddddddd"],
  );
});

test("other conditions are listed by key as not kept", () => {
  const rule = dated("r-aaaaaaaa", "2026-07-01", "2026-07-10", {
    description_contains: ["x"],
    amount_min: 5,
  });
  const plan = planMove([rule], [], categories);
  assert.deepEqual(plan.notKept, [
    { ruleId: "r-aaaaaaaa", conditions: ["description_contains", "amount_min"] },
  ]);
});

test("a repeat after a half-done move only removes the rules whose trip is there", () => {
  const rules = [
    dated("r-aaaaaaaa", "2026-07-01", "2026-07-10"),
    dated("r-bbbbbbbb", "2026-08-01", "2026-08-10"),
  ];
  const plan = planMove(rules, [trip("t-aaaaaaaa", "2026-07-01", "2026-07-10")], categories);
  assert.deepEqual(plan.removeRules, ["r-aaaaaaaa", "r-bbbbbbbb"]);
  assert.deepEqual(
    plan.change.put.map((t) => t.id),
    ["t-bbbbbbbb"],
  );
  assert.deepEqual(plan.refused, []);
  const again = planMove(
    rules,
    [
      trip("t-aaaaaaaa", "2026-07-01", "2026-07-10"),
      trip("t-bbbbbbbb", "2026-08-01", "2026-08-10"),
    ],
    categories,
  );
  assert.deepEqual(again.change.put, []);
  assert.deepEqual(again.removeRules, ["r-aaaaaaaa", "r-bbbbbbbb"]);
});

test("rules without dates are left alone", () => {
  const plain: Rule = {
    id: "r-plain0001",
    category: "c-food0001",
    match: { description_contains: ["x"] },
  };
  const plan = planMove([plain], [], categories);
  assert.deepEqual(plan.removeRules, []);
  assert.deepEqual(plan.change.put, []);
});

test("the line says how many date ranges are not trips yet", () => {
  assert.equal(moveLine(1), "1 date range is not a trip yet");
  assert.equal(moveLine(3), "3 date ranges are not trips yet");
  assert.equal(rulesCopy.moveKey, "Move them to Trips");
});

test("a trip's name is one line, not blank, at most 100 characters", () => {
  const named = (name: string): Rule => ({
    ...dated("r-aaaaaaaa", "2026-07-01", "2026-07-10"),
    name,
  });
  const nameOf = (name: string) => planMove([named(name)], [], categories).change.put[0]?.name;
  assert.equal(nameOf("   "), "Holiday");
  assert.equal(nameOf("Spain\n  trip\r\n2026"), "Spain trip 2026");
  assert.equal(nameOf("x".repeat(150)), "x".repeat(100));
});

test("an overlapping rule says what it overlaps", () => {
  const plan = planMove(
    [
      { ...dated("r-aaaaaaaa", "2026-07-01", "2026-07-10"), name: "Spain" },
      dated("r-bbbbbbbb", "2026-07-05", "2026-07-12"),
    ],
    [trip("t-existing01", "2026-07-09", "2026-07-20")],
    categories,
  );
  assert.deepEqual(plan.overlapsWith, [
    { ruleId: "r-aaaaaaaa", names: ["Holiday", "Away"] },
    { ruleId: "r-bbbbbbbb", names: ["Spain", "Away"] },
  ]);
});

test("the done words count the trips put and the transactions the sheet said would move", () => {
  const plan = planMove([dated("r-spain2026", "2026-07-01", "2026-07-10")], [], categories);
  assert.equal(moveDoneWords(plan, 0), "Moved 1 trip. No transaction changed category.");
  assert.equal(moveDoneWords(plan, 3), "Moved 1 trip. 3 transactions changed category.");
});

test("a repeat that only removes rules does not say it moved 0 trips", () => {
  const existing = [{ ...trip("t-spain2026", "2026-07-01", "2026-07-10") }];
  const plan = planMove([dated("r-spain2026", "2026-07-01", "2026-07-10")], existing, categories);
  assert.equal(plan.change.put.length, 0);
  assert.equal(
    moveDoneWords(plan, 0),
    "Moved 1 date range to Trips. No transaction changed category.",
  );
});

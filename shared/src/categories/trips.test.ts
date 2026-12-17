import assert from "node:assert/strict";
import { test } from "node:test";
import type { Rule, Trip } from "./documents.ts";
import { applyTripChange, isDated, overlappingTrips, tripOn } from "./trips.ts";

const trip = (id: string, from: string, to: string): Trip => ({
  id,
  name: id,
  from,
  to,
  category: "c-aaaaaaaa",
  takes_from: [],
  payments: [],
});

test("applyTripChange replaces by id, adds, drops and sorts newest first", () => {
  const stored = [
    trip("t-aaaaaaaa", "2019-01-01", "2019-01-05"),
    trip("t-bbbbbbbb", "2019-03-01", "2019-03-05"),
  ];
  const renamed = { ...trip("t-aaaaaaaa", "2019-01-01", "2019-01-09"), name: "Longer" };
  const added = trip("t-cccccccc", "2019-02-01", "2019-02-02");
  const result = applyTripChange(stored, {
    version: 1,
    put: [renamed, added],
    remove: ["t-bbbbbbbb"],
  });
  assert.deepEqual(result, [added, renamed]);
  const all = applyTripChange([], { version: 0, put: stored, remove: [] });
  assert.deepEqual(
    all.map((t) => t.id),
    ["t-bbbbbbbb", "t-aaaaaaaa"],
  );
});

test("applyTripChange breaks a tie on from by id", () => {
  const result = applyTripChange([], {
    version: 0,
    put: [
      trip("t-bbbbbbbb", "2019-01-01", "2019-01-01"),
      trip("t-aaaaaaaa", "2019-01-01", "2019-01-01"),
    ],
    remove: [],
  });
  assert.deepEqual(
    result.map((t) => t.id),
    ["t-aaaaaaaa", "t-bbbbbbbb"],
  );
});

test("overlappingTrips finds overlaps and touching ends, not neighbours", () => {
  const a = trip("t-aaaaaaaa", "2019-07-20", "2019-08-02");
  const b = trip("t-bbbbbbbb", "2019-08-02", "2019-08-05");
  const c = trip("t-cccccccc", "2019-08-06", "2019-08-09");
  assert.deepEqual(overlappingTrips([c, b, a]), [["t-aaaaaaaa", "t-bbbbbbbb"]]);
  const apart = [
    trip("t-aaaaaaaa", "2019-07-20", "2019-08-01"),
    trip("t-bbbbbbbb", "2019-08-02", "2019-08-05"),
  ];
  assert.deepEqual(overlappingTrips(apart), []);
});

test("tripOn returns the trip holding a date, or null", () => {
  const a = trip("t-aaaaaaaa", "2019-07-20", "2019-08-02");
  assert.equal(tripOn([a], "2019-07-20"), a);
  assert.equal(tripOn([a], "2019-08-02"), a);
  assert.equal(tripOn([a], "2019-08-03"), null);
  assert.equal(tripOn([a], "2019-07-19"), null);
});

test("isDated is true for a rule with either date", () => {
  const rule = (match: Rule["match"]): Rule => ({
    id: "r-aaaaaaaa",
    category: "c-aaaaaaaa",
    match,
  });
  assert.equal(isDated(rule({ date_from: "2019-01-01" })), true);
  assert.equal(isDated(rule({ date_to: "2019-01-01" })), true);
  assert.equal(isDated(rule({ direction: "out" })), false);
});

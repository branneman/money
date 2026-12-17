import assert from "node:assert/strict";
import { test } from "node:test";
import type { Transaction, TransactionRef, Trip } from "@money/shared";

import type { Row } from "./query.ts";
import { addableCount, addToTrip, removableCount, removeFromTrips, tripChoices } from "./trips.ts";

const ref = (id: string): TransactionRef => ({ account: "joint", source: "api", id });
const trip = (id: string, from: string, to: string, ids: string[] = []): Trip => ({
  id,
  name: `Trip ${id}`,
  from,
  to,
  category: "c-holidays",
  takes_from: [],
  payments: ids.map(ref),
});
const spain = trip("t-spain2019", "2019-07-20", "2019-08-02", ["a", "b"]);
const italy = trip("t-italy2021", "2021-05-01", "2021-05-09", ["c"]);
const norway = trip("t-norway2023", "2023-02-10", "2023-02-17");

const row = (id: string, own = false): Row => ({
  transaction: { ...ref(id), date: "2019-07-25" } as Transaction,
  categorised: own ? { own: true } : { own: false, category: null, why: { kind: "none" } },
  oneOff: null,
});

test("addToTrip moves a payment from one trip to another in one change", () => {
  const change = addToTrip([spain, italy, norway], "t-italy2021", [ref("a")], 7);
  assert.equal(change.version, 7);
  assert.deepEqual(change.remove, []);
  const put = new Map(change.put.map((t) => [t.id, t.payments.map((p) => p.id)] as const));
  assert.deepEqual(put.get("t-spain2019"), ["b"]);
  assert.deepEqual(put.get("t-italy2021"), ["c", "a"]);
  assert.equal(put.size, 2);
});

test("addToTrip leaves a payment already in the trip where it is, and puts nothing else", () => {
  const change = addToTrip([spain, italy], "t-spain2019", [ref("a"), ref("z")], 1);
  assert.deepEqual(
    change.put.map((t) => [t.id, t.payments.map((p) => p.id)]),
    [["t-spain2019", ["a", "b", "z"]]],
  );
});

test("addToTrip with nothing to add puts nothing", () => {
  assert.deepEqual(addToTrip([spain], "t-spain2019", [ref("a")], 1).put, []);
});

test("addToTrip names a trip that is not there", () => {
  assert.throws(() => addToTrip([spain], "t-nowhere00", [ref("a")], 1), /not in the trips/);
});

test("removeFromTrips touches only the trips holding the payments", () => {
  const change = removeFromTrips([spain, italy, norway], [ref("a"), ref("c"), ref("zz")], 3);
  assert.equal(change.version, 3);
  assert.deepEqual(
    change.put.map((t) => [t.id, t.payments.map((p) => p.id)]),
    [
      ["t-spain2019", ["b"]],
      ["t-italy2021", []],
    ],
  );
  assert.deepEqual(removeFromTrips([spain], [ref("zz")], 3).put, []);
});

test("tripChoices puts the trip holding the date first, then the newest", () => {
  const all = [spain, italy, norway];
  assert.deepEqual(
    tripChoices(all, "2019-07-31").map((t) => t.id),
    ["t-spain2019", "t-norway2023", "t-italy2021"],
  );
  assert.deepEqual(
    tripChoices(all, null).map((t) => t.id),
    ["t-norway2023", "t-italy2021", "t-spain2019"],
  );
  assert.deepEqual(
    tripChoices(all, "2020-01-01").map((t) => t.id),
    ["t-norway2023", "t-italy2021", "t-spain2019"],
  );
});

test("the bar's counts leave out transfers between own accounts and payments already in the trip", () => {
  const rows = [row("a"), row("b"), row("x"), row("own", true)];
  // Without a trip chosen: every payment that is not between own accounts.
  assert.equal(addableCount(rows, [spain, italy], null), 3);
  // In Spain, a and b are there already.
  assert.equal(addableCount(rows, [spain, italy], "t-spain2019"), 1);
  assert.equal(addableCount(rows, [spain, italy], "t-italy2021"), 3);
  // Only payments added to a trip can be taken out.
  assert.equal(removableCount(rows, [spain, italy]), 2);
  assert.equal(removableCount([row("x"), row("own", true)], [spain, italy]), 0);
});

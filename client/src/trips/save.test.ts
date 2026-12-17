import assert from "node:assert/strict";
import { test } from "node:test";
import type { Trip, TripChange, TripsDocument } from "@money/shared";
import type { SaveResult } from "../api.ts";
import { problemWords, reapplyTripChange, saveTripChange } from "./save.ts";

const trip = (id: string, name: string, from: string, to: string): Trip => ({
  id,
  name,
  from,
  to,
  category: "holiday",
  takes_from: [],
  payments: [],
});
const a = trip("t-aaaaaaaa", "Spain", "2026-07-01", "2026-07-10");
const b = trip("t-bbbbbbbb", "Sweden", "2026-08-01", "2026-08-10");
const doc = (version: number, trips: Trip[]): TripsDocument => ({ version, trips });

test("the change is put again on the newer version when the other save touched other trips", () => {
  const mine: TripChange = { version: 1, put: [{ ...a, name: "Spain 2" }], remove: [] };
  const base = doc(1, [a, b]);
  const current = doc(2, [a, { ...b, name: "Sweden 2" }]);
  assert.deepEqual(reapplyTripChange(mine, base, current), { change: { ...mine, version: 2 } });
});

test("a trip they changed, that mine puts, is theirs", () => {
  const mine: TripChange = { version: 1, put: [{ ...a, name: "Spain 2" }], remove: [] };
  const theirA = { ...a, name: "Espana" };
  const result = reapplyTripChange(mine, doc(1, [a]), doc(2, [theirA]));
  assert.deepEqual(result, { theirs: [theirA] });
});

test("a trip they changed, that mine removes, is theirs", () => {
  const mine: TripChange = { version: 1, put: [], remove: [a.id] };
  const theirA = { ...a, to: "2026-07-12" };
  assert.deepEqual(reapplyTripChange(mine, doc(1, [a]), doc(2, [theirA])), { theirs: [theirA] });
});

test("a trip they removed, that mine puts, is theirs with nothing to show", () => {
  const mine: TripChange = { version: 1, put: [a], remove: [] };
  assert.deepEqual(reapplyTripChange(mine, doc(1, [a]), doc(2, [])), { theirs: [] });
});

test("a trip they added with the id of a new one of mine is theirs", () => {
  const mine: TripChange = { version: 1, put: [a], remove: [] };
  assert.deepEqual(reapplyTripChange(mine, doc(1, []), doc(2, [a])), { theirs: [a] });
});

test("a trip they left as it was is not theirs, even with a newer version", () => {
  const mine: TripChange = { version: 1, put: [a], remove: [] };
  assert.deepEqual(reapplyTripChange(mine, doc(1, [a]), doc(2, [a])), {
    change: { ...mine, version: 2 },
  });
});

const sender = (...results: SaveResult<TripsDocument>[]) => {
  const sent: TripChange[] = [];
  return {
    sent,
    send: (change: TripChange) => {
      sent.push(change);
      const next = results.shift();
      if (next === undefined) throw new Error("sent more than expected");
      return Promise.resolve(next);
    },
  };
};

test("a save that works says so, with the document", async () => {
  const mine: TripChange = { version: 1, put: [a], remove: [] };
  const world = sender({ kind: "ok", document: doc(2, [a]) });
  const saved = await saveTripChange(world.send, mine, doc(1, []));
  assert.deepEqual(saved, { kind: "saved", document: doc(2, [a]) });
});

test("a stale save is sent once more on the newer document when nothing of theirs clashes", async () => {
  const mine: TripChange = { version: 1, put: [a], remove: [] };
  const current = doc(2, [b]);
  const world = sender({ kind: "stale", current }, { kind: "ok", document: doc(3, [a, b]) });
  const saved = await saveTripChange(world.send, mine, doc(1, [b]));
  assert.equal(saved.kind, "saved");
  assert.deepEqual(
    world.sent.map((c) => c.version),
    [1, 2],
  );
});

test("a stale save over a trip they changed is not sent again, and shows theirs", async () => {
  const mine: TripChange = { version: 1, put: [{ ...a, name: "Spain 2" }], remove: [] };
  const current = doc(2, [{ ...a, name: "Espana" }]);
  const world = sender({ kind: "stale", current });
  const saved = await saveTripChange(world.send, mine, doc(1, [a]));
  assert.deepEqual(saved, { kind: "theirs", theirs: current.trips, document: current });
  assert.equal(world.sent.length, 1);
});

test("a re-sent save that is refused comes back as its problems, with the newer document", async () => {
  const mine: TripChange = { version: 1, put: [a], remove: [] };
  const current = doc(2, [b]);
  const world = sender({ kind: "stale", current }, { kind: "invalid", problems: ["x"] });
  const saved = await saveTripChange(world.send, mine, doc(1, [b]));
  assert.deepEqual(saved, { kind: "invalid", problems: ["x"], document: current });
});

test("a refused save comes back as its problems, and a save that cannot be made as failed", async () => {
  const mine: TripChange = { version: 1, put: [a], remove: [] };
  const refused = await saveTripChange(
    sender({ kind: "invalid", problems: ["x"] }).send,
    mine,
    doc(1, []),
  );
  assert.deepEqual(refused, { kind: "invalid", problems: ["x"], document: null });
  const failed = await saveTripChange(sender({ kind: "unavailable" }).send, mine, doc(1, []));
  assert.equal(failed.kind, "failed");
});

test("a second stale answer is a stale save with the newer document", async () => {
  const mine: TripChange = { version: 1, put: [a], remove: [] };
  const first = doc(2, [b]);
  const second = doc(3, [b]);
  const world = sender({ kind: "stale", current: first }, { kind: "stale", current: second });
  const saved = await saveTripChange(world.send, mine, doc(1, [b]));
  assert.equal(saved.kind, "stale");
  assert.deepEqual(saved.kind === "stale" ? saved.document : null, second);
});

test("problems are said with the names of the trips, never their positions", () => {
  const after = [a, b];
  const words = problemWords(
    [
      "trips[1]: overlaps trips[0]",
      "trips[1].payments[0]: is in trips[0] as well",
      "trips[0].payments[2]: is in this trip twice",
      "change.put[0].payments[0]: the account is outside this set",
    ],
    after,
  );
  assert.equal(words.length, 4);
  assert.ok(words[0].includes("Sweden") && words[0].includes("Spain"));
  assert.ok(words[1].includes("Spain"));
  for (const line of words) assert.doesNotMatch(line, /\[\d/);
});

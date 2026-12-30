import assert from "node:assert/strict";
import { test } from "node:test";
import { applyPotsChange } from "./change.ts";
import type { Draw, Move, Plan, PotsDocument } from "./document.ts";

const ref = (id: string) => ({ account: "joint", source: "api" as const, id });
const move = (id: string, amount = 1): Move => ({
  id,
  date: "2026-11-01",
  from: null,
  to: "pt-aaaaaaaa",
  amount,
});
const draw = (id: string, amount = 1): Draw => ({ of: ref(id), from: [{ pot: null, amount }] });
const plan = (from: string): Plan => ({ from, fill: [] });
const stored: PotsDocument = {
  version: 3,
  start: null,
  pots: [{ id: "pt-aaaaaaaa", name: "A", kind: "own" }],
  plans: [plan("2026-10"), plan("2026-12")],
  moves: [move("pm-aaaaaaaa"), move("pm-bbbbbbbb")],
  draws: [draw("d1"), draw("d2")],
  checks: [
    { id: "pc-aaaaaaaa", account: "s", date: "2026-11-01", balance: 1 },
    { id: "pc-bbbbbbbb", account: "s", date: "2026-11-02", balance: 2 },
  ],
};

test("a put replaces by id in its place and appends a new one", () => {
  const renamed = { ...stored.pots[0], name: "Renamed" };
  const added = { id: "pt-bbbbbbbb", name: "B", kind: "own" as const };
  const result = applyPotsChange(stored, { version: 3, put: { pots: [added, renamed] } });
  assert.deepEqual(result.pots, [renamed, added]);
  const moved = applyPotsChange(stored, {
    version: 3,
    put: { moves: [move("pm-cccccccc"), move("pm-aaaaaaaa", 9)] },
  });
  assert.deepEqual(moved.moves, [move("pm-aaaaaaaa", 9), move("pm-bbbbbbbb"), move("pm-cccccccc")]);
});

test("a draw is replaced by its of", () => {
  const result = applyPotsChange(stored, {
    version: 3,
    put: { draws: [draw("d3"), draw("d2", 7)] },
  });
  assert.deepEqual(result.draws, [draw("d1"), draw("d2", 7), draw("d3")]);
});

test("removes drop moves, draws and checks", () => {
  const result = applyPotsChange(stored, {
    version: 3,
    remove: { moves: ["pm-aaaaaaaa"], draws: [ref("d1")], checks: ["pc-bbbbbbbb"] },
  });
  assert.deepEqual(result.moves, [stored.moves[1]]);
  assert.deepEqual(result.draws, [stored.draws[1]]);
  assert.deepEqual(result.checks, [stored.checks[0]]);
});

test("a plan replaces the one with the same from, or goes in month order", () => {
  const replaced = { from: "2026-12", fill: [{ pot: "pt-aaaaaaaa", month: 5 }] };
  assert.deepEqual(applyPotsChange(stored, { version: 3, plan: replaced }).plans, [
    plan("2026-10"),
    replaced,
  ]);
  assert.deepEqual(applyPotsChange(stored, { version: 3, plan: plan("2026-11") }).plans, [
    plan("2026-10"),
    plan("2026-11"),
    plan("2026-12"),
  ]);
});

test("start sets the start, and the rest is kept", () => {
  const start = { date: "2026-10-01", holds: [] };
  const result = applyPotsChange(stored, { version: 3, start });
  assert.deepEqual(result.start, start);
  assert.deepEqual(result.moves, stored.moves);
  assert.equal("version" in result, false);
});

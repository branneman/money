import assert from "node:assert/strict";
import { test } from "node:test";
import { monthsBetween } from "../totals/months.ts";
import { monthTicks } from "./axis.ts";

test("the axis marks the first month and each January", () => {
  const months = monthsBetween("2023-08", "2026-11");
  const wide = monthTicks(months, false);
  assert.deepEqual(
    wide.map((t) => t.index),
    [0, 5, 17, 29],
  );
  assert.deepEqual(
    wide.map((t) => t.month),
    ["2023-08", "2024-01", "2025-01", "2026-01"],
  );
  assert.ok(wide.every((t) => t.showsMonth));
  const narrow = monthTicks(months, true);
  assert.deepEqual(
    narrow.map((t) => t.index),
    [0, 5, 17, 29],
  );
  assert.ok(narrow.every((t) => !t.showsMonth));
});

test("a first month just before a January is left out", () => {
  const ticks = monthTicks(monthsBetween("2023-11", "2024-03"), false);
  assert.deepEqual(
    ticks.map((t) => [t.index, t.month]),
    [[2, "2024-01"]],
  );
  assert.equal(monthTicks(monthsBetween("2023-09", "2024-03"), false)[0]?.index, 0);
});

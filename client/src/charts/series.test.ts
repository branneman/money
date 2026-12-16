import assert from "node:assert/strict";
import { test } from "node:test";
import { linePath, runningAverage } from "./series.ts";

test("the running average starts at the twelfth month", () => {
  const values = Array.from({ length: 13 }, (_, i) => (i + 1) * 100);
  const average = runningAverage(values, 12);
  assert.ok(average.slice(0, 11).every((v) => v === null));
  assert.equal(average[11], 650);
  assert.equal(average[12], 750);
  assert.ok(runningAverage(values.slice(0, 11), 12).every((v) => v === null));
});

test("a line path rounds to a tenth and breaks at a gap", () => {
  assert.equal(linePath([null, { x: 1, y: 2 }, { x: 12.34, y: 4.06 }]), "M1 2L12.3 4.1");
  assert.equal(linePath([{ x: 0, y: 0 }, null, { x: 2, y: 2 }, { x: 3, y: 3 }]), "M0 0M2 2L3 3");
});

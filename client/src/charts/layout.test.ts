import assert from "node:assert/strict";
import { test } from "node:test";
import { barWidth, dodge, dodgeUp, plotOf, slotAt, slotCentre, slotWidth } from "./layout.ts";

const plot = plotOf({ width: 600, height: 320, em: 16, yLabelEm: 3 });

test("the plot leaves room for the labels", () => {
  assert.deepEqual(plot, { left: 56, right: 592, top: 24, bottom: 280 });
});

test("a slot is a month, and a point beyond either edge is the first or the last", () => {
  assert.equal(slotWidth(plot, 12), (592 - 56) / 12);
  assert.equal(slotCentre(plot, 12, 0), 56 + 536 / 24);
  assert.equal(slotAt(0, plot, 12), 0);
  assert.equal(slotAt(10000, plot, 12), 11);
  assert.equal(slotAt(56 + 45, plot, 12), 1);
});

test("a bar keeps a gap of at least a pixel", () => {
  assert.ok(Math.abs(barWidth(22) - 17.6) < 1e-9);
  assert.ok(Math.abs(barWidth(2.7) - 1.7) < 1e-9);
  for (let tenths = 20; tenths <= 600; tenths++) {
    const slot = tenths / 10;
    assert.ok(slot - barWidth(slot) >= 1 - 1e-9, `slot ${slot}`);
  }
});

test("labels too close are moved apart, in the order given", () => {
  assert.deepEqual(dodge([100, 95], 12), [107, 95]);
  assert.deepEqual(dodge([10, 50], 12), [10, 50]);
});

test("labels moved apart upwards keep the lowest in place", () => {
  assert.deepEqual(dodgeUp([100, 95], 12), [100, 88]);
  assert.deepEqual(dodgeUp([95, 100], 12), [88, 100]);
  assert.deepEqual(dodgeUp([10, 50], 12), [10, 50]);
  assert.deepEqual(dodgeUp([100, 100, 100], 12), [100, 88, 76]);
});

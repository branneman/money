import assert from "node:assert/strict";
import { test } from "node:test";
import { domainOf, roundTicks, scaleLinear } from "./scale.ts";

test("domainOf takes in 0 and passes over nulls", () => {
  assert.deepEqual(domainOf([null, 120000, 341000]), [0, 341000]);
  assert.deepEqual(domainOf([-12000, 450000]), [-12000, 450000]);
  assert.deepEqual(domainOf([null]), [0, 0]);
});

test("round ticks are 1, 2 or 5 times a power of ten, four to six, with 0", () => {
  assert.deepEqual(roundTicks(0, 341000), [0, 100000, 200000, 300000, 400000]);
  assert.deepEqual(roundTicks(-12000, 450000), [-200000, 0, 200000, 400000, 600000]);
  assert.deepEqual(roundTicks(-45000, 45000), [-50000, 0, 50000, 100000]);
  assert.deepEqual(roundTicks(0, 0), [0, 100, 200, 300]);

  let seed = 12345;
  const next = (): number => {
    seed = (seed * 1664525 + 1013904223) % 4294967296;
    return seed / 4294967296;
  };
  for (let i = 0; i < 200; i++) {
    const min = -Math.round(next() * 500000);
    const max = Math.round(next() * 2000000);
    const ticks = roundTicks(min, max);
    const step = ticks[1] - ticks[0];
    const power = 10 ** Math.floor(Math.log10(step));
    assert.ok(ticks.length >= 4 && ticks.length <= 6, `${min} ${max}`);
    assert.ok(ticks.includes(0), `${min} ${max}`);
    assert.ok(ticks[0] <= min && ticks[ticks.length - 1] >= max, `${min} ${max}`);
    assert.ok([1, 2, 5].includes(Math.round(step / power)), `${min} ${max}`);
  }
});

test("the scale maps the domain onto the range, upside down for a chart", () => {
  assert.equal(scaleLinear([0, 400000], [240, 0])(100000), 180);
  assert.throws(() => scaleLinear([5, 5], [0, 1]));
});

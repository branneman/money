import assert from "node:assert/strict";
import { test } from "node:test";

import { outsideBox } from "./backdrop.ts";

const box = { left: 100, top: 50, right: 500, bottom: 450 };

test("a point inside the box, its edges included, is not outside it", () => {
  assert.equal(outsideBox(box, 300, 200), false);
  assert.equal(outsideBox(box, 100, 50), false);
  assert.equal(outsideBox(box, 500, 450), false);
});

test("a point beyond any one edge is outside the box", () => {
  assert.equal(outsideBox(box, 99, 200), true);
  assert.equal(outsideBox(box, 501, 200), true);
  assert.equal(outsideBox(box, 300, 49), true);
  assert.equal(outsideBox(box, 300, 451), true);
});

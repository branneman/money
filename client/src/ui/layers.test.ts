import assert from "node:assert/strict";
import { test } from "node:test";

import { createLayers } from "./layers.ts";
import type { Layers } from "./layers.ts";

// A history of entries, each a layer id or null, with the moves it was asked for held until
// the test lets them arrive, and deferred work held until the test runs it.
const world = () => {
  const entries: (number | null)[] = [null];
  let index = 0;
  const moves: number[] = [];
  const deferred: (() => void)[] = [];
  const pushes: number[] = [];
  const layers: Layers = createLayers(
    {
      current: () => entries[index] ?? null,
      push: (id) => {
        entries.splice(index + 1, entries.length, id);
        index += 1;
        pushes.push(id);
      },
      go: (delta) => {
        moves.push(delta);
      },
    },
    (run) => {
      deferred.push(run);
      return () => {
        deferred.splice(deferred.indexOf(run), 1);
      };
    },
  );
  return {
    layers,
    entries: () => entries.slice(0, index + 1),
    pushes,
    moves,
    // The work deferred so far, done.
    settle: () => {
      for (const run of deferred.splice(0)) run();
    },
    // The person presses back.
    back: () => {
      index -= 1;
      layers.popped();
    },
    // The moves asked for arrive.
    arrive: () => {
      for (const delta of moves.splice(0)) {
        index += delta;
        layers.popped();
      }
    },
  };
};

test("opening a layer adds an entry, and back closes it, once", () => {
  const w = world();
  let backs = 0;
  const close = w.layers.open(() => (backs += 1));
  assert.deepEqual(w.entries(), [null, 1]);
  w.back();
  assert.equal(backs, 1);
  // The layer's own close, as it leaves the page, then asks for nothing.
  close();
  w.settle();
  assert.deepEqual(w.moves, []);
});

test("a layer closed by its own means takes its entry away", () => {
  const w = world();
  let backs = 0;
  const close = w.layers.open(() => (backs += 1));
  close();
  assert.deepEqual(w.moves, [], "not before the present work is done");
  w.settle();
  assert.deepEqual(w.moves, [-1]);
  w.arrive();
  assert.deepEqual(w.entries(), [null]);
  assert.equal(backs, 0);
});

test("a layer swapped for another in one go keeps the one entry", () => {
  const w = world();
  const closeFirst = w.layers.open(() => undefined);
  closeFirst();
  let backs = 0;
  w.layers.open(() => (backs += 1));
  w.settle();
  assert.deepEqual(w.moves, []);
  assert.deepEqual(w.pushes, [1]);
  w.back();
  assert.equal(backs, 1, "back closes the second");
});

test("a layer opened while a move is on its way gets its entry once the move arrives", () => {
  const w = world();
  w.layers.open(() => undefined)();
  w.settle();
  let backs = 0;
  w.layers.open(() => (backs += 1));
  assert.deepEqual(w.pushes, [1], "not pushed yet");
  w.arrive();
  assert.equal(backs, 0, "the arriving move closes nothing");
  assert.deepEqual(w.entries(), [null, 2]);
  w.back();
  assert.equal(backs, 1);
});

test("back closes only the top of two layers", () => {
  const w = world();
  let lower = 0;
  let upper = 0;
  const closeLower = w.layers.open(() => (lower += 1));
  const closeUpper = w.layers.open(() => (upper += 1));
  w.back();
  assert.deepEqual([lower, upper], [0, 1]);
  closeUpper();
  closeLower();
  w.settle();
  assert.deepEqual(w.moves, [-1]);
});

test("two layers closed together go back over both entries in one move", () => {
  const w = world();
  const closeLower = w.layers.open(() => undefined);
  const closeUpper = w.layers.open(() => undefined);
  closeLower();
  closeUpper();
  w.settle();
  assert.deepEqual(w.moves, [-2]);
});

test("a change of screen with a layer open replaces the layer's entry", () => {
  const w = world();
  assert.equal(w.layers.beforeNavigate(), "push", "with nothing open, a new entry");
  const close = w.layers.open(() => undefined);
  assert.equal(w.layers.beforeNavigate(), "replace");
  close();
  w.settle();
  assert.deepEqual(w.moves, [], "the layer's close then asks for nothing");
});

test("anyOpen is true while a layer is open, and false once back or its own close shuts it", () => {
  const w = world();
  assert.equal(w.layers.anyOpen(), false);
  w.layers.open(() => undefined);
  assert.equal(w.layers.anyOpen(), true);
  w.back();
  assert.equal(w.layers.anyOpen(), false);
  const close = w.layers.open(() => undefined);
  assert.equal(w.layers.anyOpen(), true);
  close();
  assert.equal(w.layers.anyOpen(), false);
});

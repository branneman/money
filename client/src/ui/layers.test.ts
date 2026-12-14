import assert from "node:assert/strict";
import { test } from "node:test";

import { createLayers } from "./layers.ts";
import type { Layers } from "./layers.ts";

// A history of entries, each a layer id or null with its address, with the moves it was asked
// for held until the test lets them arrive, and deferred work held until the test runs it.
const world = (start = "/rules/common") => {
  const entries: { layer: number | null; url: string }[] = [{ layer: null, url: start }];
  let index = 0;
  const moves: number[] = [];
  const deferred: (() => void)[] = [];
  const pushes: number[] = [];
  const here = () => {
    const entry = entries[index];
    if (entry === undefined) throw new Error("the history has no entry here");
    return entry;
  };
  const layers: Layers = createLayers(
    {
      current: () => here().layer,
      push: (id) => {
        entries.splice(index + 1, entries.length, { layer: id, url: here().url });
        index += 1;
        pushes.push(id);
      },
      go: (delta) => {
        moves.push(delta);
      },
      address: () => here().url,
      replace: (url) => {
        entries[index] = { ...here(), url };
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
    entries: () => entries.slice(0, index + 1).map((entry) => entry.layer),
    addresses: () => entries.slice(0, index + 1).map((entry) => entry.url),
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

test("a layer closed and opened again by its owner in one go keeps its entry and its place", () => {
  // As React's development mode runs a new sheet's effect twice: an edit's layer was opened
  // after the sheet's, and the sheet's is closed and opened again under it.
  const w = world();
  const sheet = {};
  let sheetBacks = 0;
  let editBacks = 0;
  const closeSheet = w.layers.open(() => undefined, sheet);
  w.layers.open(() => (editBacks += 1), {});
  closeSheet();
  w.layers.open(() => (sheetBacks += 1), sheet);
  w.settle();
  assert.deepEqual(w.pushes, [1, 2], "no third entry");
  assert.deepEqual(w.moves, []);
  w.back();
  assert.deepEqual([editBacks, sheetBacks], [1, 0], "back closes the edit first");
  w.back();
  assert.deepEqual([editBacks, sheetBacks], [1, 1], "then the sheet");
  assert.deepEqual(w.entries(), [null]);
});

test("a layer opened by another owner is a layer of its own", () => {
  const w = world();
  const closeFirst = w.layers.open(() => undefined, {});
  w.layers.open(() => undefined, {});
  closeFirst();
  w.layers.open(() => undefined, {});
  assert.deepEqual(w.pushes, [1, 2, 3]);
});

test("a new address replaces the current entry's and keeps what it carries", () => {
  const w = world();
  w.layers.replace("/rules/common/r-1");
  assert.deepEqual(w.addresses(), ["/rules/common/r-1"]);
  w.layers.open(() => undefined);
  w.layers.replace("/rules/common/r-2");
  assert.deepEqual(w.entries(), [null, 1], "the layer's entry is still the layer's");
  assert.deepEqual(w.addresses(), ["/rules/common/r-1", "/rules/common/r-2"]);
});

test("a layer closed by its own means leaves the address as it was", () => {
  // The rule an edit saved is named on the edit's entry; once that entry is gone, the entry
  // under it names the rule too.
  const w = world("/rules/common/r-1");
  const close = w.layers.open(() => undefined);
  w.layers.replace("/rules/date-ranges/r-1");
  close();
  w.settle();
  w.arrive();
  assert.deepEqual(w.entries(), [null]);
  assert.deepEqual(w.addresses(), ["/rules/date-ranges/r-1"]);
});

test("back leaves the entry it lands on as it was", () => {
  const w = world("/rules/common");
  w.layers.open(() => undefined);
  w.layers.replace("/rules/common/r-1");
  w.back();
  assert.deepEqual(w.addresses(), ["/rules/common"]);
});

test("a new address while a move of ours is on its way goes to the entry it lands on", () => {
  const w = world("/rules/common/r-1");
  w.layers.open(() => undefined)();
  w.settle();
  assert.deepEqual(w.moves, [-1], "on its way");
  w.layers.replace("/rules/common/r-2");
  w.arrive();
  assert.deepEqual(w.addresses(), ["/rules/common/r-2"]);
});

test("a layer that waited for a move is pushed at the address the move left", () => {
  const w = world("/rules/common");
  w.layers.open(() => undefined)();
  w.settle();
  w.layers.replace("/rules/common/r-1");
  w.layers.open(() => undefined);
  w.arrive();
  assert.deepEqual(w.entries(), [null, 2]);
  assert.deepEqual(w.addresses(), ["/rules/common/r-1", "/rules/common/r-1"]);
});

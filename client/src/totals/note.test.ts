import assert from "node:assert/strict";
import { test } from "node:test";

import { NOTE_GAP, NOTE_MARGIN, placeNote } from "./note.ts";

const window = { width: 400, height: 800 };
const name = { top: 100, bottom: 130, left: 20 };

test("a note sits under its name, from the name's start", () => {
  assert.deepEqual(placeNote(name, { width: 200, height: 60 }, window), {
    top: 130 + NOTE_GAP,
    left: 20,
  });
});

test("a note with no room below sits above its name", () => {
  const low = { top: 740, bottom: 770, left: 20 };
  assert.deepEqual(placeNote(low, { width: 200, height: 60 }, window), {
    top: 740 - NOTE_GAP - 60,
    left: 20,
  });
});

test("a note with room on neither side stays below, where the page can be scrolled to it", () => {
  const tall = { width: 200, height: 780 };
  assert.equal(placeNote(name, tall, window).top, 130 + NOTE_GAP);
});

test("a note too wide for the room on the right moves left", () => {
  const right = { top: 100, bottom: 130, left: 300 };
  assert.equal(placeNote(right, { width: 200, height: 60 }, window).left, 400 - NOTE_MARGIN - 200);
});

test("a note keeps a margin from the left edge, wider than the window or not", () => {
  const offLeft = { top: 100, bottom: 130, left: -40 };
  assert.equal(placeNote(offLeft, { width: 200, height: 60 }, window).left, NOTE_MARGIN);
  assert.equal(placeNote(name, { width: 500, height: 60 }, window).left, NOTE_MARGIN);
});

// The film's words are Money's, so they are held to the voice copy.test.ts holds the app to
// (docs/visual-design.md): no exclamation mark, no emoji, British spelling.
import assert from "node:assert/strict";
import { test } from "node:test";

import { CAPTIONS, CLOSING, OPENING } from "./story.ts";

const words = [...OPENING, ...Object.values(CAPTIONS), ...CLOSING];

test("the film's words have no exclamation mark and no emoji", () => {
  for (const line of words) {
    assert.ok(!line.includes("!"), line);
    assert.ok(!/\p{Extended_Pictographic}/u.test(line), line);
  }
});

test("the film's words are spelt the British way", () => {
  for (const line of words) {
    assert.ok(!/categoriz|color\b|organiz|cancel(?:ed|ing)\b/i.test(line), line);
  }
});

test("each caption fits on one line of the film", () => {
  // At 1.125 rem on a page 1024 px wide, about 70 characters fit in the caption's 80%.
  for (const caption of Object.values(CAPTIONS)) assert.ok(caption.length <= 70, caption);
});

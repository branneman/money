import assert from "node:assert/strict";
import { test } from "node:test";

import {
  concatList,
  FRAME_MS,
  gifArguments,
  glide,
  holdLast,
  mp4Arguments,
  totalMs,
  typingDelays,
} from "./film.ts";

test("holdLast holds the last frame longer and leaves the others", () => {
  const frames = [
    { file: "1.png", ms: 40 },
    { file: "2.png", ms: 40 },
  ];
  assert.deepEqual(holdLast(frames, 100), [
    { file: "1.png", ms: 40 },
    { file: "2.png", ms: 140 },
  ]);
  assert.deepEqual(frames[1], { file: "2.png", ms: 40 });
});

test("holdLast refuses a film with no frame yet", () => {
  assert.throws(() => holdLast([], 100), /no frame/);
});

test("concatList names each frame with its duration, and the last one twice", () => {
  const list = concatList([
    { file: "00001.png", ms: 1500 },
    { file: "00002.png", ms: 33.3 },
  ]);
  assert.equal(
    list,
    [
      "ffconcat version 1.0",
      "file '00001.png'",
      "duration 1.500",
      "file '00002.png'",
      "duration 0.033",
      "file '00002.png'",
      "",
    ].join("\n"),
  );
});

test("concatList quotes a quote in a file name as ffmpeg reads it", () => {
  assert.match(concatList([{ file: "it's.png", ms: 10 }]), /^file 'it'\\''s\.png'$/m);
});

test("concatList refuses an empty film", () => {
  assert.throws(() => concatList([]), /at least one frame/);
});

test("totalMs adds up every frame's hold", () => {
  assert.equal(
    totalMs([
      { file: "a", ms: 1000 },
      { file: "b", ms: 250 },
    ]),
    1250,
  );
});

const after = (args: readonly string[], flag: string): string | undefined =>
  args[args.indexOf(flag) + 1];

test("the MP4 is H.264 in yuv420p with no audio, cut at the film's length", () => {
  const mp4 = mp4Arguments("list.txt", "out.mp4", 45);
  assert.equal(mp4.at(-1), "out.mp4");
  assert.ok(mp4.includes("libx264"));
  assert.ok(mp4.includes("-an"));
  assert.match(mp4.join(" "), /format=yuv420p/);
  assert.equal(after(mp4, "-t"), "45.000");
});

test("the GIF loops at the width asked, in whole hundredths, cut at the film's length", () => {
  const gif = gifArguments("list.txt", "out.gif", 1024, 12.3456);
  assert.equal(gif.at(-1), "out.gif");
  assert.match(gif.join(" "), /scale=1024:-1/);
  // 12.5 frames a second is 8 hundredths a frame: a GIF's delays are whole hundredths.
  assert.match(gif.join(" "), /fps=12\.5,/);
  assert.equal(after(gif, "-loop"), "0");
  assert.equal(after(gif, "-t"), "12.346");
});

test("glide ends exactly where it was going", () => {
  const points = glide({ x: 10, y: 10 }, { x: 410, y: 310 });
  assert.deepEqual(points.at(-1), { x: 410, y: 310 });
});

test("glide starts slowly and is quickest in the middle", () => {
  const from = { x: 0, y: 0 };
  const points = glide(from, { x: 600, y: 0 });
  const steps = points.map((point, i) => {
    const before = i === 0 ? from : (points[i - 1] ?? from);
    return Math.hypot(point.x - before.x, point.y - before.y);
  });
  const middle = steps[Math.floor(steps.length / 2)] ?? 0;
  assert.ok((steps[0] ?? 0) < middle);
  assert.ok((steps.at(-1) ?? 0) < middle);
});

test("glide takes longer for a longer way, between 0.3 and 0.9 seconds", () => {
  const short = glide({ x: 0, y: 0 }, { x: 40, y: 0 });
  const long = glide({ x: 0, y: 0 }, { x: 900, y: 500 });
  assert.ok(short.length < long.length);
  assert.ok(short.length * FRAME_MS >= 290);
  assert.ok(long.length * FRAME_MS <= 910);
});

test("glide over no distance is one frame, at the destination", () => {
  assert.deepEqual(glide({ x: 5, y: 5 }, { x: 5.5, y: 5 }), [{ x: 5.5, y: 5 }]);
});

test("typingDelays gives one delay per character, between 60 and 120 ms, the same each run", () => {
  const delays = typingDelays("albert heijn");
  assert.equal(delays.length, 12);
  for (const delay of delays) assert.ok(delay >= 60 && delay <= 120, String(delay));
  assert.deepEqual(typingDelays("albert heijn"), delays);
  assert.ok(new Set(delays).size > 1);
});

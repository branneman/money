// The film as data: frames and how long each is held, the pointer's path between two points,
// the pace of typing, and the two ffmpeg runs that turn the frames into an MP4 and a GIF.
// Pure, so the recorder's arithmetic is tested without a browser (docs/demo.md).

export type Frame = { readonly file: string; readonly ms: number };
export type Point = { readonly x: number; readonly y: number };

// One frame of movement, at 30 frames a second.
export const FRAME_MS = 1000 / 30;

// Holds the last frame for longer, as when a screenshot shows exactly what the last one did.
export const holdLast = (frames: readonly Frame[], ms: number): Frame[] => {
  const last = frames.at(-1);
  if (last === undefined) throw new Error("no frame to hold yet");
  return [...frames.slice(0, -1), { file: last.file, ms: last.ms + ms }];
};

// ffmpeg's concat list: each file and how long it shows. The demuxer ignores the last
// duration unless the last file is named once more, so it is.
export const concatList = (frames: readonly Frame[]): string => {
  const last = frames.at(-1);
  if (last === undefined) throw new Error("a film needs at least one frame");
  const quoted = (file: string): string => `file '${file.replaceAll("'", "'\\''")}'`;
  const lines = ["ffconcat version 1.0"];
  for (const frame of frames) {
    lines.push(quoted(frame.file), `duration ${(frame.ms / 1000).toFixed(3)}`);
  }
  lines.push(quoted(last.file));
  return `${lines.join("\n")}\n`;
};

export const totalMs = (frames: readonly Frame[]): number =>
  frames.reduce((sum, frame) => sum + frame.ms, 0);

// Both encodings read the concat list and stop at the film's own length: how long the
// repeated last frame lasts differs between versions of ffmpeg, so it is cut, not trusted.
const input = (list: string): string[] => [
  ...["-y", "-loglevel", "error", "-f", "concat", "-safe", "0", "-i", list],
];
const length = (seconds: number): string[] => ["-t", seconds.toFixed(3)];

// The MP4: H.264 at a constant 30 frames a second, in the pixel format every player takes,
// with its index first so it starts playing before it has fully loaded. No audio track.
export const mp4Arguments = (list: string, out: string, seconds: number): string[] => [
  ...input(list),
  ...["-vf", "fps=30,format=yuv420p", "-c:v", "libx264", "-preset", "slow", "-crf", "18"],
  ...["-movflags", "+faststart", "-an", ...length(seconds), out],
];

// The GIF: 12.5 frames a second, 8 hundredths each, as a GIF counts time in hundredths and
// anything else drifts; scaled to the page's own width; one palette of 128 colours for the
// whole film and no dithering, as the app is flat colour. Each frame stores only the part
// that changed, so a still screen costs almost nothing. Loops for ever. Against 30 frames
// and a full palette it is about a third of the file, and the app's greys need no more.
export const gifArguments = (
  list: string,
  out: string,
  width: number,
  seconds: number,
): string[] => [
  ...input(list),
  "-filter_complex",
  [
    `[0:v]fps=12.5,scale=${width}:-1:flags=lanczos,split[a][b]`,
    "[a]palettegen=max_colors=128:stats_mode=full[p]",
    "[b][p]paletteuse=dither=none:diff_mode=rectangle",
  ].join(";"),
  ...["-loop", "0", ...length(seconds), out],
];

const clamp = (value: number, low: number, high: number): number =>
  Math.min(high, Math.max(low, value));

const easeInOut = (t: number): number => (t < 0.5 ? 4 * t ** 3 : 1 - (-2 * t + 2) ** 3 / 2);

const round = (value: number): number => Math.round(value * 10) / 10;

// The points a pointer passes through on its way from one point to another, one per frame,
// the last one the destination. It starts and ends slowly, bends a little, as a hand does,
// and a longer way takes longer, within limits.
export const glide = (from: Point, to: Point): Point[] => {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const distance = Math.hypot(dx, dy);
  if (distance < 1) return [to];
  const ms = clamp(250 + distance * 0.6, 300, 900);
  const count = Math.max(2, Math.round(ms / FRAME_MS));
  // A sideways bend, at most 6% of the way, largest halfway.
  const bend = distance * 0.06;
  const normal = { x: -dy / distance, y: dx / distance };
  const points: Point[] = [];
  for (let i = 1; i <= count; i++) {
    const t = i / count;
    const along = easeInOut(t);
    const aside = Math.sin(Math.PI * t) * bend;
    points.push({
      x: round(from.x + dx * along + normal.x * aside),
      y: round(from.y + dy * along + normal.y * aside),
    });
  }
  return points;
};

// How long each typed character is shown before the next: between 60 and 120 ms, varied by
// the character so typing does not tick like a clock, and the same on every run.
export const typingDelays = (text: string): number[] =>
  [...text].map(
    (character, index) => 60 + (((character.codePointAt(0) ?? 0) * 37 + index * 11) % 61),
  );

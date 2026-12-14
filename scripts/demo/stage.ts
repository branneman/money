// The stage: a person's hand on the recorded page, and the camera. It finds what a person
// would see, moves the drawn pointer to it frame by frame, clicks, chooses and types through
// the DevTools protocol, and takes a frame whenever the story asks. Film time is the holds
// the story asks for, never how long the browser took, so every run is the same film.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

import type { Cdp } from "./cdp.ts";
import { FRAME_MS, glide, holdLast, typingDelays } from "./film.ts";
import type { Frame, Point } from "./film.ts";

export type Target = {
  readonly role: "button" | "link" | "field" | "heading" | "text";
  readonly name: string;
  // Text that contains the name, rather than equals it.
  readonly exact?: boolean;
};

type Box = {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
};

export type Viewport = { readonly width: number; readonly height: number };

const isBox = (value: unknown): value is Box =>
  typeof value === "object" &&
  value !== null &&
  ["x", "y", "width", "height"].every(
    (key) => typeof (value as Record<string, unknown>)[key] === "number",
  );

const describe = (target: Target): string => `${target.role} "${target.name}"`;

// What a click lands on: the middle of a small thing, and a little way into a wide one, as a
// hand aims at the words rather than the middle of an empty field.
const aimAt = (box: Box): Point => ({
  x: Math.round(box.x + Math.min(box.width / 2, 90)),
  y: Math.round(box.y + box.height / 2),
});

export type Stage = {
  frames: () => readonly Frame[];
  // Frames are taken only while rolling; before that, the hand moves without a camera.
  roll: () => void;
  hold: (ms: number) => Promise<void>;
  waitFor: (target: Target, timeoutMs?: number) => Promise<void>;
  moveTo: (target: Target) => Promise<void>;
  click: (target: Target) => Promise<void>;
  choose: (target: Target, option: string) => Promise<void>;
  type: (text: string) => Promise<void>;
  scrollTo: (target: Target) => Promise<void>;
  scrollBy: (deltaY: number) => Promise<void>;
  say: (caption: string | null) => Promise<void>;
  card: (lines: readonly string[] | null) => Promise<void>;
  hidePointer: () => Promise<void>;
  goto: (url: string) => Promise<void>;
};

export const makeStage = (cdp: Cdp, framesDir: string, viewport: Viewport): Stage => {
  let frames: Frame[] = [];
  let lastShot: Buffer | null = null;
  let rolling = false;
  let pointer: Point = {
    x: Math.round(viewport.width * 0.6),
    y: Math.round(viewport.height * 0.6),
  };

  const evaluate = async (expression: string): Promise<unknown> => {
    const answer = await cdp.send("Runtime.evaluate", {
      expression,
      awaitPromise: true,
      returnByValue: true,
    });
    if (answer.exceptionDetails !== undefined) {
      throw new Error(
        `the page threw on ${expression}: ${JSON.stringify(answer.exceptionDetails)}`,
      );
    }
    const result = answer.result as { value?: unknown } | undefined;
    return result?.value;
  };

  const call = (name: string, ...args: unknown[]): Promise<unknown> =>
    evaluate(`window.demo.${name}(${args.map((arg) => JSON.stringify(arg)).join(", ")})`);

  // A frame, held for ms. A frame that shows exactly what the last one did holds that one
  // longer instead, so a still screen is one image however long it is held.
  const shoot = async (ms: number): Promise<void> => {
    if (!rolling) return;
    await call("painted");
    const shot = await cdp.send("Page.captureScreenshot", { format: "png" });
    if (typeof shot.data !== "string") throw new Error("a screenshot with no data");
    const image = Buffer.from(shot.data, "base64");
    if (lastShot !== null && image.equals(lastShot)) {
      frames = holdLast(frames, ms);
      return;
    }
    const file = `${String(frames.length + 1).padStart(5, "0")}.png`;
    writeFileSync(join(framesDir, file), image);
    frames = [...frames, { file, ms }];
    lastShot = image;
  };

  const find = async (target: Target, timeoutMs = 5000): Promise<Box> => {
    for (let waited = 0; ; waited += 50) {
      const box = await call("find", target);
      if (isBox(box)) return box;
      if (waited >= timeoutMs) throw new Error(`no ${describe(target)} on the page`);
      await sleep(50);
    }
  };

  const mouse = (type: string, at: Point, extra: Record<string, unknown> = {}) =>
    cdp.send("Input.dispatchMouseEvent", { type, x: at.x, y: at.y, ...extra });

  const pointAt = async (at: Point, pressed: boolean): Promise<void> => {
    pointer = at;
    await mouse("mouseMoved", at);
    if (rolling) await call("point", at.x, at.y, pressed);
  };

  const travel = async (to: Point): Promise<void> => {
    const path = rolling ? glide(pointer, to) : [to];
    for (const at of path) {
      await pointAt(at, false);
      await shoot(FRAME_MS);
    }
  };

  const scrollBy = async (deltaY: number): Promise<void> => {
    // Between a quarter and two thirds of a second, in steps of a wheel, eased at the end.
    const steps = Math.min(20, Math.max(8, Math.round(Math.abs(deltaY) / 60)));
    let done = 0;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const reached = Math.round(deltaY * (1 - (1 - t) ** 2));
      await mouse("mouseWheel", pointer, { deltaX: 0, deltaY: reached - done });
      done = reached;
      await shoot(FRAME_MS);
    }
  };

  // Brings a target into the part of the page the caption does not cover.
  const scrollTo = async (target: Target): Promise<void> => {
    const box = await find(target);
    const top = 110;
    const bottom = viewport.height - 90;
    if (box.y >= top && box.y + box.height <= bottom) return;
    await scrollBy(Math.round(box.y - viewport.height * 0.35));
    await sleep(100);
  };

  const moveTo = async (target: Target): Promise<void> => {
    await scrollTo(target);
    await travel(aimAt(await find(target)));
  };

  // A press: the ring shows a moment before and after the click itself.
  const press = async (then: () => Promise<void>): Promise<void> => {
    await shoot(180);
    await pointAt(pointer, true);
    await shoot(120);
    await then();
    await sleep(250);
    await pointAt(pointer, false);
    await shoot(FRAME_MS);
  };

  const click = async (target: Target): Promise<void> => {
    await moveTo(target);
    await press(async () => {
      await mouse("mousePressed", pointer, { button: "left", clickCount: 1 });
      await mouse("mouseReleased", pointer, { button: "left", clickCount: 1 });
    });
  };

  // A native select's list is drawn by the system, outside the page and its picture, so the
  // hand presses the select and the choice is made as a person's would be, through it.
  const choose = async (target: Target, option: string): Promise<void> => {
    await moveTo(target);
    await press(async () => {
      if ((await call("choose", target, option)) !== true) {
        throw new Error(`no option "${option}" in ${describe(target)}`);
      }
    });
  };

  const type = async (text: string): Promise<void> => {
    const delays = typingDelays(text);
    for (const [index, character] of [...text].entries()) {
      await cdp.send("Input.insertText", { text: character });
      await shoot(delays[index] ?? 80);
    }
  };

  const goto = async (url: string): Promise<void> => {
    const loaded = cdp.next("Page.loadEventFired", 20_000);
    await cdp.send("Page.navigate", { url });
    await loaded;
  };

  return {
    frames: () => frames,
    roll: () => {
      rolling = true;
    },
    hold: (ms) => shoot(ms),
    waitFor: async (target, timeoutMs) => {
      await find(target, timeoutMs);
    },
    moveTo,
    click,
    choose,
    type,
    scrollTo,
    scrollBy,
    say: async (caption) => {
      await call("say", caption);
    },
    card: async (lines) => {
      await call("showCard", lines);
    },
    hidePointer: async () => {
      await call("hidePointer");
    },
    goto,
  };
};

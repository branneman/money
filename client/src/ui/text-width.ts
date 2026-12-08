// What a text measures in the body's face at its regular weight, in em: drawn on a canvas
// that is never shown, so measuring lays nothing out. The answers are kept, and let go when a
// face arrives, since a text measured before it arrived was measured in the face shown in its
// place. useFaces says when that happens, so a width worked out from these is worked out again.
import { useSyncExternalStore } from "react";

// Measured large, so the em is precise.
const SIZE = 100;

let measured = new Map<string, number>();
let context: CanvasRenderingContext2D | null = null;

// A count that goes up each time faces finish loading.
let faces = 0;
const listeners = new Set<() => void>();

const loaded = (): void => {
  measured = new Map();
  faces += 1;
  for (const listener of listeners) listener();
};

// Made at the first measurement, and listening from then on, so a face that arrives between
// a measurement and the screen's subscribing is still heard of.
const contextOf = (): CanvasRenderingContext2D => {
  if (context !== null) return context;
  const made = document.createElement("canvas").getContext("2d");
  if (made === null) throw new Error("no canvas to measure text on");
  const family = getComputedStyle(document.documentElement).getPropertyValue("--font-sans").trim();
  if (family === "") throw new Error("no --font-sans to measure text in");
  made.font = `400 ${SIZE}px ${family}`;
  document.fonts.addEventListener("loadingdone", loaded);
  context = made;
  return made;
};

export const textWidth = (text: string): number => {
  const known = measured.get(text);
  if (known !== undefined) return known;
  const width = contextOf().measureText(text).width / SIZE;
  measured.set(text, width);
  return width;
};

const subscribe = (changed: () => void): (() => void) => {
  listeners.add(changed);
  return () => listeners.delete(changed);
};

export const useFaces = (): number => useSyncExternalStore(subscribe, () => faces);

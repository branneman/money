// What back closes. Each sheet, and the open menu, is a layer: opening one adds an entry to
// the browser's history at the same address, so back, the phone's back button included,
// takes that entry away and closes the layer, rather than leaving the screen under it. A
// layer closed by its own means (Escape, its button, its backdrop) takes its entry away
// itself, so the next back leaves the screen as it would have.
//
// History is reached through a port, and later work is scheduled through `defer`, so the
// logic runs in tests without a browser.

export type HistoryPort = {
  // The layer id the current entry carries, or null for an entry of the app's own.
  current: () => number | null;
  // A new entry at the same address, carrying the id.
  push: (id: number) => void;
  // As history.go: it moves later, and the move arrives as a pop.
  go: (delta: number) => void;
};

// Runs `run` once the present work is done, unless the returned function cancels it first.
export type Defer = (run: () => void) => () => void;

export type Layers = {
  // Opens a layer: `onBack` is called if back closes it. Returns its close, for when it
  // closes by other means; calling it after back closed it does nothing.
  open: (onBack: () => void) => () => void;
  // To be called on every pop (popstate).
  popped: () => void;
  // Before the app moves to another screen: whether to replace the current entry, which
  // is a layer's, rather than add one after it, so back from the new screen does not
  // land on an entry for a layer that is gone.
  beforeNavigate: () => "push" | "replace";
  // Whether a layer is open now: a sheet, or the menu.
  anyOpen: () => boolean;
};

type Layer = { id: number; onBack: () => void; closed: boolean; pushed: boolean };

export const createLayers = (port: HistoryPort, defer: Defer): Layers => {
  // The layers with an entry in history, or one to come, bottom first. A closed layer
  // stays here until its entry is gone.
  let entries: Layer[] = [];
  let nextId = 1;
  let cancelBack: (() => void) | null = null;
  // Whether a move of ours is on its way: until it arrives, a new entry would be pushed
  // where the move then lands, so new layers wait for it.
  let moving = false;

  const closedOnTop = (): number => {
    let count = 0;
    while (count < entries.length && entries[entries.length - 1 - count]?.closed === true) {
      count += 1;
    }
    return count;
  };

  // Takes away the entries of closed layers on top, once the present work is done: a layer
  // that opens in the meantime (one sheet swapped for another) takes over an entry instead.
  const settle = (): void => {
    if (cancelBack !== null || closedOnTop() === 0) return;
    cancelBack = defer(() => {
      cancelBack = null;
      const count = closedOnTop();
      if (count === 0) return;
      entries = entries.slice(0, entries.length - count);
      moving = true;
      port.go(-count);
    });
  };

  const close = (layer: Layer): void => {
    if (layer.closed) return;
    layer.closed = true;
    settle();
  };

  const open = (onBack: () => void): (() => void) => {
    const top = entries.at(-1);
    let layer: Layer;
    if (top !== undefined && top.closed) {
      layer = { id: top.id, onBack, closed: false, pushed: top.pushed };
      entries[entries.length - 1] = layer;
      if (closedOnTop() === 0) {
        cancelBack?.();
        cancelBack = null;
      }
    } else {
      layer = { id: nextId, onBack, closed: false, pushed: !moving };
      nextId += 1;
      if (layer.pushed) port.push(layer.id);
      entries.push(layer);
    }
    return () => {
      close(layer);
    };
  };

  const popped = (): void => {
    if (moving) {
      // Our own move: the entries it took away are already gone from the list.
      moving = false;
      for (const layer of entries) {
        if (!layer.pushed) {
          layer.pushed = true;
          port.push(layer.id);
        }
      }
      return;
    }
    const id = port.current();
    const kept = entries.findIndex((layer) => layer.id === id);
    const gone = entries.slice(kept + 1).reverse();
    entries = entries.slice(0, kept + 1);
    for (const layer of gone) {
      if (!layer.closed) {
        layer.closed = true;
        layer.onBack();
      }
    }
  };

  const beforeNavigate = (): "push" | "replace" => {
    const top = entries.at(-1);
    if (top === undefined || port.current() !== top.id) return "push";
    // The screen's change closes what is open; the entry it leaves becomes the screen's.
    for (const layer of entries) layer.closed = true;
    entries = [];
    cancelBack?.();
    cancelBack = null;
    return "replace";
  };

  const anyOpen = (): boolean => entries.some((layer) => !layer.closed);

  return { open, popped, beforeNavigate, anyOpen };
};

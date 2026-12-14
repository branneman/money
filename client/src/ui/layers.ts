// What back closes. Each sheet, an edit, and the open menu, is a layer: opening one adds an
// entry to the browser's history at the same address, so back, the phone's back button
// included, takes that entry away and closes the layer, rather than leaving the screen under
// it. A layer closed by its own means (Escape, its button, its backdrop) takes its entry away
// itself, so the next back leaves the screen as it would have, and the address it showed is
// left on the entry under it: a rule an edit saved stays named once the edit's entry is gone.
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
  // The current entry's address.
  address: () => string;
  // A new address for the current entry, which keeps what it carries.
  replace: (url: string) => void;
};

// Runs `run` once the present work is done, unless the returned function cancels it first.
export type Defer = (run: () => void) => () => void;

export type Layers = {
  // Opens a layer: `onBack` is called if back closes it. Returns its close, for when it
  // closes by other means; calling it after back closed it does nothing. A layer closed and
  // opened again by the same `owner` before its entry is gone, as React's development mode
  // does with every effect it runs, is the same layer on the same entry.
  open: (onBack: () => void, owner?: object) => () => void;
  // To be called on every pop (popstate).
  popped: () => void;
  // Before the app moves to another screen: whether to replace the current entry, which
  // is a layer's, rather than add one after it, so back from the new screen does not
  // land on an entry for a layer that is gone.
  beforeNavigate: () => "push" | "replace";
  // A new address for the entry the app is at: the current one, or, while a move of ours is
  // on its way, the one the move lands on.
  replace: (url: string) => void;
  // Whether a layer is open now: a sheet, an edit, or the menu.
  anyOpen: () => boolean;
};

type Layer = {
  id: number;
  onBack: () => void;
  closed: boolean;
  pushed: boolean;
  owner: object | undefined;
};

export const createLayers = (port: HistoryPort, defer: Defer): Layers => {
  // The layers with an entry in history, or one to come, bottom first. A closed layer
  // stays here until its entry is gone.
  let entries: Layer[] = [];
  let nextId = 1;
  let cancelBack: (() => void) | null = null;
  // The address for the entry a move of ours lands on, while the move is on its way. Until
  // it arrives, a new entry would be pushed where the move then lands, so new layers wait
  // for it.
  let landing: string | null = null;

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
      landing = port.address();
      port.go(-count);
    });
  };

  const close = (layer: Layer): void => {
    if (layer.closed) return;
    layer.closed = true;
    settle();
  };

  // Open again, on the entry it still has.
  const reopen = (layer: Layer, onBack: () => void): void => {
    layer.closed = false;
    layer.onBack = onBack;
    if (closedOnTop() === 0) {
      cancelBack?.();
      cancelBack = null;
    }
  };

  const open = (onBack: () => void, owner?: object): (() => void) => {
    const own =
      owner === undefined ? undefined : entries.find((l) => l.owner === owner && l.closed);
    const top = entries.at(-1);
    let layer: Layer;
    if (own !== undefined) {
      layer = own;
      reopen(layer, onBack);
    } else if (top !== undefined && top.closed) {
      layer = { ...top, owner };
      entries[entries.length - 1] = layer;
      reopen(layer, onBack);
    } else {
      layer = { id: nextId, onBack, closed: false, pushed: landing === null, owner };
      nextId += 1;
      if (layer.pushed) port.push(layer.id);
      entries.push(layer);
    }
    return () => {
      close(layer);
    };
  };

  const popped = (): void => {
    if (landing !== null) {
      // Our own move: the entries it took away are already gone from the list, and the
      // address they showed is the one it lands on.
      port.replace(landing);
      landing = null;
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

  const replace = (url: string): void => {
    if (landing === null) port.replace(url);
    else landing = url;
  };

  const anyOpen = (): boolean => entries.some((layer) => !layer.closed);

  return { open, popped, beforeNavigate, replace, anyOpen };
};

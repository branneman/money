// The layers of ./layers.ts over the browser's own history, for the page: a hook for what
// opens and closes, the one way the app adds a screen's entry, and the one way it changes the
// current entry's address.
import { useEffect, useRef, useState } from "react";

import { createLayers } from "./layers.ts";
import type { Layers } from "./layers.ts";

// Ids count from one in every page load, and an entry outlives a reload, so each entry
// carries the load it was made in too: one from an earlier load is the app's own.
const load = crypto.randomUUID();

const layerOf = (state: unknown): number | null => {
  if (typeof state !== "object" || state === null || !("layer" in state)) return null;
  const { layer } = state;
  if (typeof layer !== "object" || layer === null) return null;
  return "load" in layer && layer.load === load && "id" in layer && typeof layer.id === "number"
    ? layer.id
    : null;
};

let shared: Layers | null = null;

// Told of back and forward once the layers have followed them, so what they read of the
// address is the address the layers left.
const popWatchers = new Set<() => void>();

const layers = (): Layers => {
  if (shared === null) {
    const made = createLayers(
      {
        current: () => layerOf(history.state),
        push: (id) => {
          history.pushState({ layer: { load, id } }, "", location.href);
        },
        go: (delta) => {
          history.go(delta);
        },
        address: () => location.href,
        replace: (url) => {
          history.replaceState(history.state, "", url);
        },
      },
      (run) => {
        const timer = setTimeout(run, 0);
        return () => {
          clearTimeout(timer);
        };
      },
    );
    window.addEventListener("popstate", () => {
      made.popped();
      for (const watcher of popWatchers) watcher();
    });
    shared = made;
  }
  return shared;
};

// While `open`, back calls `onBack`, which is to close what is open.
export function useBackCloses(open: boolean, onBack: () => void): void {
  const latest = useRef(onBack);
  // The same for as long as the component is on the page, so its layer closed and opened
  // again in one go, as React's development mode runs every effect twice, keeps its entry.
  const [owner] = useState(() => ({}));
  useEffect(() => {
    latest.current = onBack;
  });
  useEffect(() => {
    if (!open) return;
    return layers().open(() => {
      latest.current();
    }, owner);
  }, [open, owner]);
}

// A new screen's entry, in place of an open layer's, if one is on top.
export const enterScreen = (url: string): void => {
  if (layers().beforeNavigate() === "replace") history.replaceState({}, "", url);
  else history.pushState({}, "", url);
};

// As enterScreen, but the new screen is loaded in full, as a new page.
export const loadScreen = (url: string): void => {
  if (layers().beforeNavigate() === "replace") location.replace(url);
  else location.assign(url);
};

// A new address for the entry the app is at, which stays a layer's if it was one: a tab, a
// rule chosen. While a closed layer's entry is being taken away, the entry under it.
export const replaceAddress = (url: string): void => {
  layers().replace(url);
};

// Calls `watcher` on every back and forward, after the layers. Returns its end.
export const watchPops = (watcher: () => void): (() => void) => {
  layers();
  popWatchers.add(watcher);
  return () => {
    popWatchers.delete(watcher);
  };
};

// Whether a sheet, an edit or the menu is open now.
export const layerOpen = (): boolean => layers().anyOpen();

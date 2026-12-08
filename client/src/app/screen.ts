// What every screen is given by the app around it.
import type { OwnerSet } from "@money/shared";
import type { RefObject } from "react";

import type { Api } from "../api.ts";
import type { Store } from "../data/store.ts";
import type { Memory } from "../remember.ts";
import type { Screen } from "../router.ts";

export type ScreenProps = {
  store: Store;
  lens: OwnerSet;
  person: string;
  api: Api;
  csrf: string;
  // A save's outcome, as a change to whatever the store is by then, so a late answer never
  // overwrites a newer store.
  onStore: (update: (current: Store) => Store) => void;
  // Another screen, as a menu click goes there; the hash names something on it.
  navigate: (screen: Screen, hash?: string) => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
  // What screens keep of themselves for the next visit, for as long as the page lasts.
  memory: Memory;
};

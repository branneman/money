// What every screen is given by the app around it.
import type { OwnerSet } from "@money/shared";
import type { RefObject } from "react";

import type { Api } from "../api.ts";
import type { Store } from "../data/store.ts";
import type { Memory } from "../remember.ts";
import type { Place } from "../router.ts";

export type ScreenProps = {
  store: Store;
  lens: OwnerSet;
  person: string;
  api: Api;
  csrf: string;
  // A save's outcome, as a change to whatever the store is by then, so a late answer never
  // overwrites a newer store.
  onStore: (update: (current: Store) => Store) => void;
  // Where the address puts the screen: on Rules the tab and the rule, on Transactions the
  // rule it is filtered on.
  place: Place;
  // Another screen, or a place on one, as a new entry, as a menu click goes there.
  navigate: (place: Place, options?: { inPage?: boolean }) => void;
  // Another place on this screen in the current entry, so back never steps through it: a
  // tab, a rule chosen. An entry that is a layer's stays the layer's.
  replace: (place: Place) => void;
  // Another of the person's lenses, for a rule of it the address names.
  showLens: (key: string) => void;
  // When the page began: what is read against today, so the menu and the screen agree.
  now: Date;
  headingRef: RefObject<HTMLHeadingElement | null>;
  // What screens keep of themselves for the next visit, for as long as the page lasts.
  memory: Memory;
};

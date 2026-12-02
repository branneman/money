// What every screen is given by the app around it.
import type { OwnerSet } from "@money/shared";
import type { RefObject } from "react";

import type { Api } from "../api.ts";
import type { Store } from "../data/store.ts";

export type ScreenProps = {
  store: Store;
  lens: OwnerSet;
  person: string;
  api: Api;
  csrf: string;
  onStore: (store: Store) => void;
  headingRef: RefObject<HTMLHeadingElement | null>;
};

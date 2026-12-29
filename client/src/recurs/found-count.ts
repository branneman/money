// How many costs are found in a lens's history and not yet answered: what the menu counts.
import { EMPTY_RECURRING } from "@money/shared";
import type { OwnerSet } from "@money/shared";

import { rowsOf } from "../data/rows.ts";
import type { Store } from "../data/store.ts";
import { recurList } from "./list.ts";

export const foundCount = (store: Store, lens: OwnerSet, now: Date): number =>
  recurList({
    rows: rowsOf(store, lens),
    categories: store.data.categories.categories,
    doc: store.data.recurring[lens.key] ?? EMPTY_RECURRING,
    now,
  }).found.length;

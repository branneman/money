// A lens's pots as the store holds them: its document, its savings accounts and their
// movements, read to a day; and what the menu counts, on the page's clock. Pure.
import { EMPTY_POTS } from "@money/shared";
import type { OwnerSet } from "@money/shared";

import type { Store } from "../data/store.ts";
import { todayOf } from "../totals/months.ts";
import { lensSavingsOf } from "./balance.ts";
import { potsState } from "./holds.ts";
import type { PotsInput } from "./holds.ts";

// Null for a lens with no savings account, which has no pots.
export const potsInputOf = (store: Store, lens: OwnerSet, today: string): PotsInput | null => {
  const { data } = store;
  const savings = lensSavingsOf(lens.accounts, data.savingsAccounts, new Set(data.closedAccounts));
  if (savings.all.length === 0) return null;
  return {
    doc: data.pots[lens.key] ?? EMPTY_POTS,
    movements: data.savingsMovements,
    savings,
    today,
  };
};

// How many movements out of the lens's savings wait on a pot, for the menu.
export const potsWaiting = (store: Store, lens: OwnerSet, now: Date): number => {
  const input = potsInputOf(store, lens, todayOf(now));
  return input === null ? 0 : potsState(input).waiting.length;
};

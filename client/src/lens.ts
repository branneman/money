import type { OwnerSet } from "@money/shared";
import { copy } from "./copy.ts";

export const LENS_KEY = "money.lens";

export const readLens = (getStorage: () => Pick<Storage, "getItem">): string | null => {
  try {
    return getStorage().getItem(LENS_KEY);
  } catch {
    // Storage blocked: no remembered lens, the caller picks the default.
    return null;
  }
};

export const writeLens = (getStorage: () => Pick<Storage, "setItem">, key: string): boolean => {
  try {
    getStorage().setItem(LENS_KEY, key);
    return true;
  } catch {
    // Storage blocked: the choice lasts only for this page, and the caller is told.
    return false;
  }
};

export const lensLabel = (set: OwnerSet, person: string): string =>
  set.members.length === 1 && set.members[0] === person ? copy.lensMine : copy.lensOurs;

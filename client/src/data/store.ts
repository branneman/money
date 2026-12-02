import {
  categoriseAll,
  type CategoriesDocument,
  type Categorised,
  type OverridesDocument,
  type OwnerSet,
  type RulesDocument,
  type Transaction,
} from "@money/shared";
import type { Data } from "../api.ts";

export type Store = { data: Data; categorised: Map<string, Categorised> };

const categoriseSet = (data: Data, set: OwnerSet): Map<string, Categorised> => {
  const accounts = new Set(set.accounts);
  const own: Transaction[] = data.transactions.filter((t) => accounts.has(t.account));
  return categoriseAll(
    own,
    data.rules[set.key]?.rules ?? [],
    data.overrides[set.key]?.overrides ?? [],
    data.categories.categories,
  );
};

const merged = (
  previous: Map<string, Categorised>,
  fresh: Iterable<Map<string, Categorised>>,
): Map<string, Categorised> => {
  const next = new Map(previous);
  for (const part of fresh) for (const [key, value] of part) next.set(key, value);
  return next;
};

export const storeOf = (data: Data): Store => ({
  data,
  categorised: merged(
    new Map(),
    data.lenses.map((set) => categoriseSet(data, set)),
  ),
});

export const withCategories = (store: Store, doc: CategoriesDocument): Store => {
  const data = { ...store.data, categories: doc };
  return storeOf(data);
};

export const withRules = (store: Store, set: OwnerSet, doc: RulesDocument): Store => {
  const data = { ...store.data, rules: { ...store.data.rules, [set.key]: doc } };
  return { data, categorised: merged(store.categorised, [categoriseSet(data, set)]) };
};

export const withOverrides = (store: Store, set: OwnerSet, doc: OverridesDocument): Store => {
  const data = { ...store.data, overrides: { ...store.data.overrides, [set.key]: doc } };
  return { data, categorised: merged(store.categorised, [categoriseSet(data, set)]) };
};

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const ID_LENGTH = 12;
// 252 is the largest multiple of 36 that fits in a byte: bytes from it up are skipped, so every
// character is equally likely.
const LIMIT = 252;

export const newId = (
  prefix: "c" | "r",
  random: (bytes: Uint8Array<ArrayBuffer>) => void,
): string => {
  let text = "";
  const bytes = new Uint8Array(32);
  while (text.length < ID_LENGTH) {
    random(bytes);
    for (const byte of bytes) {
      if (byte >= LIMIT || text.length === ID_LENGTH) continue;
      text += ALPHABET[byte % ALPHABET.length];
    }
  }
  return `${prefix}-${text}`;
};

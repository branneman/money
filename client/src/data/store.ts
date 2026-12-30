import {
  categoriseAll,
  deepEqual,
  ownNumbers,
  type OwnNumbers,
  type CategoriesDocument,
  type Categorised,
  type OneOffsDocument,
  type OverridesDocument,
  type OwnerSet,
  type PotsDocument,
  type PreferencesDocument,
  type RecurringDocument,
  type Rule,
  type RulesDocument,
  type Transaction,
  type TripsDocument,
} from "@money/shared";
import type { Data } from "../api.ts";

export type Store = { data: Data; categorised: Map<string, Categorised> };

// The numbers of the set's own accounts, and never those of the person's other sets: a
// contribution from a private account to the shared one keeps its category in both.
export const ownNumbersOf = (data: Data, set: OwnerSet): OwnNumbers =>
  ownNumbers(set.accounts, data.accountNumbers);

const categoriseSet = (data: Data, set: OwnerSet): Map<string, Categorised> => {
  const accounts = new Set(set.accounts);
  const transactions: Transaction[] = data.transactions.filter((t) => accounts.has(t.account));
  return categoriseAll(
    transactions,
    data.rules[set.key]?.rules ?? [],
    data.overrides[set.key]?.overrides ?? [],
    data.categories.categories,
    ownNumbersOf(data, set),
    data.trips[set.key]?.trips ?? [],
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

// Preferences change no category, so what is categorised stays as it is.
export const withPreferences = (store: Store, doc: PreferencesDocument): Store => ({
  ...store,
  data: { ...store.data, preferences: doc },
});

export const withCategories = (store: Store, doc: CategoriesDocument): Store => {
  const data = { ...store.data, categories: doc };
  return storeOf(data);
};

export const withRules = (store: Store, set: OwnerSet, doc: RulesDocument): Store => {
  const data = { ...store.data, rules: { ...store.data.rules, [set.key]: doc } };
  return { data, categorised: merged(store.categorised, [categoriseSet(data, set)]) };
};

// The categorising of one set's transactions under `rules`, worked out before a save (for its
// preview) over the same store the saved document is then put into.
export type PlannedRules = { rules: readonly Rule[]; categorised: Map<string, Categorised> };

// withRules after a save: when the saved document holds exactly the planned rules (only the
// version is new), the planned categorising is taken rather than worked out a second time.
// `planned` must have been worked out over `store`; pass null when it was not.
export const withSavedRules = (
  store: Store,
  set: OwnerSet,
  doc: RulesDocument,
  planned: PlannedRules | null,
): Store => {
  if (planned === null || !deepEqual(planned.rules, doc.rules)) return withRules(store, set, doc);
  const data = { ...store.data, rules: { ...store.data.rules, [set.key]: doc } };
  return { data, categorised: merged(store.categorised, [planned.categorised]) };
};

export const withOverrides = (store: Store, set: OwnerSet, doc: OverridesDocument): Store => {
  const data = { ...store.data, overrides: { ...store.data.overrides, [set.key]: doc } };
  return { data, categorised: merged(store.categorised, [categoriseSet(data, set)]) };
};

export const withTrips = (store: Store, set: OwnerSet, doc: TripsDocument): Store => {
  const data = { ...store.data, trips: { ...store.data.trips, [set.key]: doc } };
  return { data, categorised: merged(store.categorised, [categoriseSet(data, set)]) };
};

// Categorising does not read the recurring costs, so the categorised map is the one already held.
export const withRecurring = (store: Store, set: OwnerSet, doc: RecurringDocument): Store => ({
  data: { ...store.data, recurring: { ...store.data.recurring, [set.key]: doc } },
  categorised: store.categorised,
});

// Categorising does not read the pots, so the categorised map is the one already held.
export const withPots = (store: Store, set: OwnerSet, doc: PotsDocument): Store => ({
  data: { ...store.data, pots: { ...store.data.pots, [set.key]: doc } },
  categorised: store.categorised,
});

// A mark changes no category, so the categorised map is the one already held.
export const withOneOffs = (store: Store, set: OwnerSet, doc: OneOffsDocument): Store => ({
  data: { ...store.data, oneOffs: { ...store.data.oneOffs, [set.key]: doc } },
  categorised: store.categorised,
});

const ALPHABET = "abcdefghijklmnopqrstuvwxyz0123456789";
const ID_LENGTH = 12;
// 252 is the largest multiple of 36 that fits in a byte: bytes from it up are skipped, so every
// character is equally likely.
const LIMIT = 252;

export const newId = (
  prefix: "c" | "r" | "t" | "rc" | "rd" | "pt" | "pm" | "pc",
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

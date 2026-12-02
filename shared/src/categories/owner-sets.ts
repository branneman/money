import type { Config } from "../config/config.ts";

export const OWNER_SET_KEY = /^[a-z][a-z0-9-]*(\+[a-z][a-z0-9-]*)*$/;

export type OwnerSet = { key: string; members: string[]; accounts: string[] };

// The owners, sorted and joined with a plus: the same people always give the same key.
export const ownerSetKey = (owners: readonly string[]): string => [...owners].sort().join("+");

// Every set of owners with at least one account, accounts sorted, sets sorted by key.
export const ownerSetsOf = (config: Config): OwnerSet[] => {
  const byKey = new Map<string, OwnerSet>();
  for (const [account, { owners }] of Object.entries(config.accounts)) {
    if (owners === undefined || owners.length === 0) continue;
    const key = ownerSetKey(owners);
    const set = byKey.get(key) ?? { key, members: [...owners].sort(), accounts: [] };
    set.accounts.push(account);
    byKey.set(key, set);
  }
  return [...byKey.values()]
    .map((set) => ({ ...set, accounts: set.accounts.sort() }))
    .sort((a, b) => (a.key < b.key ? -1 : a.key > b.key ? 1 : 0));
};

export const setsOfPerson = (config: Config, person: string): OwnerSet[] =>
  ownerSetsOf(config).filter((set) => set.members.includes(person));

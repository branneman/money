import type { Config } from "../config/config.ts";
import { plainIban } from "../util/iban.ts";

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

export type OtherAccount = { owners: string[]; number: string };

// The accounts outside a person's sets that they may still name a payment by: those whose
// owners each share a set with the person, and that have an IBAN. Only the key, the owners
// and the number: nothing of their transactions.
export const otherAccountsOf = (config: Config, person: string): Record<string, OtherAccount> => {
  const own = setsOfPerson(config, person);
  const ownKeys = new Set(own.map((set) => set.key));
  const people = new Set(own.flatMap((set) => set.members));
  return Object.fromEntries(
    ownerSetsOf(config)
      .filter((set) => !ownKeys.has(set.key) && set.members.every((member) => people.has(member)))
      .flatMap((set) =>
        set.accounts.flatMap((key) => {
          const iban = config.accounts[key]?.iban;
          return iban === undefined
            ? []
            : [[key, { owners: set.members, number: plainIban(iban) }]];
        }),
      ),
  );
};

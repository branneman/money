import { plainIban } from "@money/shared";

import type { Data } from "./api.ts";

export type HouseholdAccount = { key: string; owners: string[]; number: string };

// Every household account the browser has a number for, by compact number and by key.
export type Household = {
  byNumber: ReadonlyMap<string, HouseholdAccount>;
  byKey: ReadonlyMap<string, HouseholdAccount>;
  // The person's savings accounts: their keys, and their compact numbers.
  savings: { accounts: ReadonlySet<string>; numbers: ReadonlySet<string> };
};

const lensAccountOf = (key: string, number: string, lenses: Data["lenses"]): HouseholdAccount => {
  const lens = lenses.find((l) => l.accounts.includes(key));
  // An account the person owns is in one of their lenses; a missing one is a bug upstream.
  if (lens === undefined) throw new Error("an account number has no lens");
  return { key, owners: [...lens.members], number: plainIban(number) };
};

export const householdOf = (
  data: Pick<Data, "lenses" | "accountNumbers" | "savingsAccounts" | "otherAccounts">,
): Household => {
  const own = Object.entries(data.accountNumbers).map(([key, number]) =>
    lensAccountOf(key, number, data.lenses),
  );
  const others = Object.entries(data.otherAccounts).map(([key, a]): HouseholdAccount => ({
    key,
    owners: [...a.owners],
    number: plainIban(a.number),
  }));
  const accounts = [...own, ...others];
  return {
    savings: {
      accounts: new Set(data.savingsAccounts),
      numbers: new Set(
        own.filter((a) => data.savingsAccounts.includes(a.key)).map((a) => a.number),
      ),
    },
    byNumber: new Map(accounts.map((a) => [a.number, a])),
    byKey: new Map(accounts.map((a) => [a.key.toLowerCase(), a])),
  };
};

// The account with this number, written any way, or null for anyone else's.
export const householdAccountOf = (number: string, household: Household): HouseholdAccount | null =>
  household.byNumber.get(plainIban(number)) ?? null;

// The account with this key, in any case, or null.
export const householdAccountByKey = (key: string, household: Household): HouseholdAccount | null =>
  household.byKey.get(key.toLowerCase()) ?? null;

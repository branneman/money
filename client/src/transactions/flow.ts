// Where a transaction's money went: from whom, to whom. One side is always the household's
// account it was booked on; the other is the counterparty, or, when its account number is one
// of the household's accounts, the other person's included, that account. Money in is a
// positive amount, as the table colours it; anything else, nothing moved included, goes out.
import { plainIban } from "@money/shared";
import type { OwnerSet, Transaction } from "@money/shared";

import { householdAccountOf } from "../household.ts";
import type { Household, HouseholdAccount } from "../household.ts";

export type Party =
  | { kind: "household"; account: string; owners: string[] }
  | { kind: "counterparty"; name: string | null; account: string | null };

export type Flow = { direction: "in" | "out"; from: Party; to: Party };

// The owners of an account are the members of the one lens that holds it.
const ownersOf = (account: string, lenses: readonly OwnerSet[]): string[] => {
  const lens = lenses.find((set) => set.accounts.includes(account));
  if (lens === undefined) throw new Error("a transaction's account is in none of the lenses");
  return lens.members;
};

// The household account a transaction's counterparty account is, or null for anyone else's, or
// none.
export const counterpartyAccountOf = (
  t: Transaction,
  household: Household,
): HouseholdAccount | null =>
  t.counterparty_account === null ? null : householdAccountOf(t.counterparty_account, household);

export const flowOf = (t: Transaction, lenses: readonly OwnerSet[], household: Household): Flow => {
  const booked: Party = {
    kind: "household",
    account: t.account,
    owners: ownersOf(t.account, lenses),
  };
  const account = counterpartyAccountOf(t, household);
  const counterparty: Party =
    account === null
      ? { kind: "counterparty", name: t.counterparty_name, account: t.counterparty_account }
      : { kind: "household", account: account.key, owners: account.owners };
  return t.amount > 0
    ? { direction: "in", from: counterparty, to: booked }
    : { direction: "out", from: booked, to: counterparty };
};

// An IBAN in the groups of four it is written in; any other account number as it came.
export const formatAccountNumber = (account: string): string => {
  const plain = plainIban(account);
  return /^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(plain)
    ? (plain.match(/.{1,4}/g) ?? [plain]).join(" ")
    : account;
};

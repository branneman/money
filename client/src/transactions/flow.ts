// Where a transaction's money went: from whom, to whom. One side is always the household's
// account it was booked on; the other is the counterparty. Money in is a positive amount, as
// the table colours it; anything else, nothing moved included, goes out.
import { plainIban } from "@money/shared";
import type { OwnerSet, Transaction } from "@money/shared";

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

export const flowOf = (t: Transaction, lenses: readonly OwnerSet[]): Flow => {
  const household: Party = {
    kind: "household",
    account: t.account,
    owners: ownersOf(t.account, lenses),
  };
  const counterparty: Party = {
    kind: "counterparty",
    name: t.counterparty_name,
    account: t.counterparty_account,
  };
  return t.amount > 0
    ? { direction: "in", from: counterparty, to: household }
    : { direction: "out", from: household, to: counterparty };
};

// An IBAN in the groups of four it is written in; any other account number as it came.
export const formatAccountNumber = (account: string): string => {
  const plain = plainIban(account);
  return /^[A-Z]{2}\d{2}[A-Z0-9]{8,30}$/.test(plain)
    ? (plain.match(/.{1,4}/g) ?? [plain]).join(" ")
    : account;
};

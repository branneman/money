// Where a transaction's money went: from whom, to whom. One side is always the household's
// account it was booked on; the other is the counterparty, or, when its account number is one
// of the person's own accounts, that account. Money in is a positive amount, as the table
// colours it; anything else, nothing moved included, goes out.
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

const householdParty = (account: string, lenses: readonly OwnerSet[]): Party => ({
  kind: "household",
  account,
  owners: ownersOf(account, lenses),
});

// The key of the person's own account with this account number, written any way, or null for
// anyone else's.
export const ownKeyOf = (
  account: string,
  accountNumbers: Readonly<Record<string, string>>,
): string | null => {
  const plain = plainIban(account);
  return Object.entries(accountNumbers).find(([, iban]) => iban === plain)?.[0] ?? null;
};

// The key of the person's own account that a transaction's counterparty account is, or null
// for anyone else's, or none.
export const ownAccountOf = (
  t: Transaction,
  accountNumbers: Readonly<Record<string, string>>,
): string | null =>
  t.counterparty_account === null ? null : ownKeyOf(t.counterparty_account, accountNumbers);

export const flowOf = (
  t: Transaction,
  lenses: readonly OwnerSet[],
  // The IBAN of each of the person's accounts, by account key, compact.
  accountNumbers: Readonly<Record<string, string>>,
): Flow => {
  const household = householdParty(t.account, lenses);
  const own = ownAccountOf(t, accountNumbers);
  const counterparty: Party =
    own === null
      ? { kind: "counterparty", name: t.counterparty_name, account: t.counterparty_account }
      : householdParty(own, lenses);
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

// What the selection is, what it adds up to, and the override changes made from it.
import { identityOf } from "@money/shared";
import type { OverrideChange, Transaction, TransactionRef } from "@money/shared";
import type { Row } from "./query.ts";

export const refOf = (t: Transaction): TransactionRef => ({
  account: t.account,
  source: t.source,
  id: t.id,
});

// Only rows of the current result count: an identity chosen earlier that the result no
// longer holds is left out.
export const selectedRows = (result: readonly Row[], chosen: ReadonlySet<string>): Row[] =>
  result.filter((r) => chosen.has(identityOf(r.transaction)));

export const toggled = (chosen: ReadonlySet<string>, identity: string): Set<string> => {
  const next = new Set(chosen);
  if (next.has(identity)) next.delete(identity);
  else next.add(identity);
  return next;
};

// A tick with shift held reaches back to the anchor, the row ticked last: every row between
// them in the order shown, both ends included, takes the state the ticked row goes to. Rows
// outside the range keep theirs, so several ranges can be built up one after another. Without
// an anchor among the rows shown it is a tick of the one row.
export const rangeToggled = (
  order: readonly string[],
  chosen: ReadonlySet<string>,
  anchor: string | null,
  identity: string,
): Set<string> => {
  const from = anchor === null ? -1 : order.indexOf(anchor);
  const to = order.indexOf(identity);
  if (from === -1 || to === -1) return toggled(chosen, identity);
  const on = !chosen.has(identity);
  const next = new Set(chosen);
  for (const id of order.slice(Math.min(from, to), Math.max(from, to) + 1)) {
    if (on) next.add(id);
    else next.delete(id);
  }
  return next;
};

export const totalOf = (rows: readonly Row[]): number =>
  rows.reduce((sum, r) => sum + r.transaction.amount, 0);

// The one currency the rows share, or null when they have none in common.
export const currencyOf = (rows: readonly Row[]): string | null => {
  const currencies = new Set(rows.map((r) => r.transaction.currency));
  const [only] = currencies;
  return currencies.size === 1 && only !== undefined ? only : null;
};

const setByHandRows = (rows: readonly Row[]) =>
  rows.filter((r) => !r.categorised.own && r.categorised.why.kind === "hand");

export const handCount = (rows: readonly Row[]): number => setByHandRows(rows).length;

// A transfer between own accounts has no category, so none is set on it by hand: it is left
// out, and the selection bar says how many were.
export const ownCount = (rows: readonly Row[]): number =>
  rows.filter((r) => r.categorised.own).length;

export const setByHand = (
  rows: readonly Row[],
  version: number,
  category: string,
): OverrideChange => ({
  version,
  set: rows
    .filter((r) => !r.categorised.own)
    .map((r) => ({ transaction: refOf(r.transaction), category })),
  clear: [],
});

export const backToRules = (rows: readonly Row[], version: number): OverrideChange => ({
  version,
  set: [],
  clear: setByHandRows(rows).map((r) => refOf(r.transaction)),
});

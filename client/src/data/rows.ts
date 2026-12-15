import { EMPTY_ONE_OFFS, identityOf } from "@money/shared";
import type { OwnerSet } from "@money/shared";
import type { Row } from "../transactions/query.ts";
import type { Store } from "./store.ts";

// The lens's transactions, each with what the store made of it. The store categorises every
// transaction of every lens, so a missing entry is a bug, not a gap to fill.
export const rowsOf = (store: Store, lens: OwnerSet): Row[] => {
  const accounts = new Set(lens.accounts);
  const marks = new Map(
    (store.data.oneOffs[lens.key] ?? EMPTY_ONE_OFFS).one_offs.map((o) => [
      identityOf(o.transaction),
      o,
    ]),
  );
  const rows: Row[] = [];
  for (const transaction of store.data.transactions) {
    if (!accounts.has(transaction.account)) continue;
    const categorised = store.categorised.get(identityOf(transaction));
    if (categorised === undefined) throw new Error("a transaction of the lens was not categorised");
    const oneOff = categorised.own ? null : (marks.get(identityOf(transaction)) ?? null);
    rows.push({ transaction, categorised, oneOff });
  }
  return rows;
};

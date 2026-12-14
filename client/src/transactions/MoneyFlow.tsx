// Where the money went, at the top of a transaction's sheet: a strip of calculator tape, read
// top to bottom. From, the amount on a rail between them, then To. A household account is
// named by its key with its owners under it, on either side; the counterparty by its name with
// its account number. The rail is drawing only: the words read in order without it.
import type { OwnerSet, Transaction } from "@money/shared";

import { sheetCopy } from "../copy.ts";
import { formatAmount } from "../format.ts";
import type { Household } from "../household.ts";
import { flowOf, formatAccountNumber } from "./flow.ts";
import type { Party } from "./flow.ts";
import styles from "./MoneyFlow.module.css";

function PartyLines({ label, party }: { label: string; party: Party }) {
  const [name, detail] =
    party.kind === "household"
      ? [party.account, sheetCopy.owners(party.owners)]
      : [
          party.name ?? sheetCopy.noCounterparty,
          party.account === null ? sheetCopy.noAccountNumber : formatAccountNumber(party.account),
        ];
  return (
    <div className={styles.party}>
      <span className={styles.label}>{label}</span>
      <span className={styles.name}>{name}</span>
      <span className={`${styles.detail} tabular`}>{detail}</span>
    </div>
  );
}

export function MoneyFlow({
  transaction: t,
  lenses,
  household,
}: {
  transaction: Transaction;
  lenses: readonly OwnerSet[];
  household: Household;
}) {
  const flow = flowOf(t, lenses, household);
  return (
    <div className={styles.flow}>
      <div className={styles.rail} aria-hidden="true">
        <span className={styles.stop} />
        <span className={styles.line} />
        <svg className={styles.head} viewBox="0 0 12 8" width="12" height="8">
          <path d="M1 1l5 6 5-6" />
        </svg>
        <span className={styles.stop} />
      </div>
      <PartyLines label={sheetCopy.from} party={flow.from} />
      <p className={`${styles.amount} ${flow.direction === "in" ? styles.in : ""} tabular`}>
        {formatAmount(t.amount, t.currency, { sign: "always" })}
      </p>
      <PartyLines label={sheetCopy.to} party={flow.to} />
    </div>
  );
}

// The transactions one move of a preview takes, as rows: date, counterparty and amount, at
// most a page of them, and a last line saying how many more. A rule's preview and the dated
// rule's both draw it, and so does a rule read beside the list, for the latest it takes and
// what it shares with another.
import { identityOf } from "@money/shared";
import type { Transaction } from "@money/shared";

import { tableCopy } from "../copy.ts";
import { formatColumnAmount, formatShortDate } from "../format.ts";
import { householdAccountOf } from "../household.ts";
import type { Household } from "../household.ts";
import styles from "./MovedList.module.css";

const ownKey = (t: Transaction, household: Household | undefined): string | null =>
  household === undefined || t.counterparty_account === null
    ? null
    : (householdAccountOf(t.counterparty_account, household)?.key ?? null);

export function MovedList({
  transactions,
  shown,
  andMore,
  household,
}: {
  transactions: readonly Transaction[];
  // How many are drawn at most.
  shown: number;
  andMore: (n: number) => string;
  // Given, a counterparty account that is one of the household's is named by its key, as the
  // transactions table names it, rather than by the name the bank gave.
  household?: Household;
}) {
  const thisYear = new Date().getFullYear();
  return (
    <ul className={styles.list}>
      {transactions.slice(0, shown).map((t) => (
        <li key={identityOf(t)} className={styles.row}>
          <span className={styles.date}>{formatShortDate(t.date, thisYear)}</span>
          <span className={styles.counterparty}>
            {ownKey(t, household) ?? t.counterparty_name ?? tableCopy.noCounterparty}
          </span>
          <span className={t.amount > 0 ? `${styles.amount} ${styles.in}` : styles.amount}>
            {formatColumnAmount(t.amount, t.currency)}
          </span>
        </li>
      ))}
      {transactions.length > shown ? (
        <li className={styles.more}>{andMore(transactions.length - shown)}</li>
      ) : null}
    </ul>
  );
}

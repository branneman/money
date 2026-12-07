// The transactions one move of a preview takes, as rows: date, counterparty and amount, at
// most a page of them, and a last line saying how many more. A rule's preview and the dated
// rule's both draw it.
import { identityOf } from "@money/shared";
import type { Transaction } from "@money/shared";

import { tableCopy } from "../copy.ts";
import { formatAmount, formatShortDate } from "../format.ts";
import styles from "./MovedList.module.css";

export function MovedList({
  transactions,
  shown,
  andMore,
}: {
  transactions: readonly Transaction[];
  // How many are drawn at most.
  shown: number;
  andMore: (n: number) => string;
}) {
  const thisYear = new Date().getFullYear();
  return (
    <ul className={styles.list}>
      {transactions.slice(0, shown).map((t) => (
        <li key={identityOf(t)} className={styles.row}>
          <span className={styles.date}>{formatShortDate(t.date, thisYear)}</span>
          <span className={styles.counterparty}>
            {t.counterparty_name ?? tableCopy.noCounterparty}
          </span>
          <span className={t.amount > 0 ? `${styles.amount} ${styles.in}` : styles.amount}>
            {formatAmount(t.amount, t.currency, { symbol: false, sign: "always" })}
          </span>
        </li>
      ))}
      {transactions.length > shown ? (
        <li className={styles.more}>{andMore(transactions.length - shown)}</li>
      ) : null}
    </ul>
  );
}

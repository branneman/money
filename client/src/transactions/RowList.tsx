// The rows drawn so far, in their groups. A list on a phone; given room, the same list lines
// up as a table's columns. After the last row a sentinel asks for more as it comes near, and
// is a button too, for a keyboard or a browser without IntersectionObserver.
import { identityOf, UNCATEGORISED } from "@money/shared";
import { useEffect, useId, useRef } from "react";

import { tableCopy } from "../copy.ts";
import { formatAmount } from "../format.ts";
import controls from "../ui/controls.module.css";
import { shownCount } from "./query.ts";
import type { Group, GroupBy, Row } from "./query.ts";
import { currencyOf } from "./selection.ts";
import styles from "./Transactions.module.css";

const totalText = (group: Group): string => {
  const currency = currencyOf(group.rows);
  return currency === null ? tableCopy.mixedCurrencies : formatAmount(group.total, currency);
};

function TransactionRow({
  row,
  chosen,
  nameOf,
  onToggle,
  onOpen,
}: {
  row: Row;
  chosen: boolean;
  nameOf: (category: string | null) => string;
  onToggle: () => void;
  onOpen: (opener: HTMLElement) => void;
}) {
  const { transaction: t, categorised: c } = row;
  const counterparty = t.counterparty_name ?? tableCopy.noCounterparty;
  const amount = formatAmount(t.amount, t.currency);
  const mark =
    c.why.kind === "hand" ? tableCopy.markHand : c.why.kind === "rule" ? tableCopy.markRule : null;
  return (
    <li className={chosen ? `${styles.row} ${styles.chosen}` : styles.row}>
      <label className={styles.pick}>
        <input type="checkbox" checked={chosen} onChange={onToggle} />
        <span className="visually-hidden">{tableCopy.selectRow(counterparty, t.date, amount)}</span>
      </label>
      <button
        type="button"
        className={styles.open}
        onClick={(event) => onOpen(event.currentTarget)}
      >
        <span className={`${styles.date} tabular`}>{t.date}</span>
        <span className={styles.counterparty}>{counterparty}</span>
        <span className={styles.description}>
          {t.description === "" ? tableCopy.noDescription : t.description}
        </span>
        <span className={styles.account}>{t.account}</span>
        <span className={styles.category}>
          {nameOf(c.category)}
          {mark === null ? null : <span className={styles.mark}> · {mark}</span>}
        </span>
        <span className={`${styles.amount} tabular`}>{amount}</span>
      </button>
    </li>
  );
}

export function RowList({
  groups,
  groupBy,
  drawn,
  total,
  chosen,
  nameOf,
  onToggle,
  onOpen,
  onMore,
}: {
  groups: readonly Group[];
  groupBy: GroupBy;
  drawn: number;
  total: number;
  chosen: ReadonlySet<string>;
  nameOf: (category: string | null) => string;
  onToggle: (identity: string) => void;
  onOpen: (identity: string, opener: HTMLElement) => void;
  onMore: () => void;
}) {
  const baseId = useId();
  const sentinelRef = useRef<HTMLDivElement>(null);
  const moreRef = useRef(onMore);
  useEffect(() => {
    moreRef.current = onMore;
  });

  // A new observer for each page drawn: on observing, it reports at once, so a sentinel that
  // is still near after a page was added asks for the next.
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (drawn >= total || sentinel === null || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) moreRef.current();
      },
      { rootMargin: "0px 0px 100% 0px" },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [drawn, total]);

  const label = (key: string): string => {
    switch (groupBy) {
      case "category":
        return nameOf(key === UNCATEGORISED ? null : key);
      case "counterparty":
        return key === "" ? tableCopy.noCounterparty : key;
      default:
        return key;
    }
  };

  const rows = (group: Group) => (
    <ul className={styles.rows}>
      {group.rows.map((row) => {
        const identity = identityOf(row.transaction);
        return (
          <TransactionRow
            key={identity}
            row={row}
            chosen={chosen.has(identity)}
            nameOf={nameOf}
            onToggle={() => onToggle(identity)}
            onOpen={(opener) => onOpen(identity, opener)}
          />
        );
      })}
    </ul>
  );

  return (
    <div className={styles.table}>
      <div className={styles.columns} aria-hidden="true">
        <span />
        <span className={styles.heads}>
          <span>{tableCopy.columns.date}</span>
          <span>{tableCopy.columns.counterparty}</span>
          <span>{tableCopy.columns.description}</span>
          <span>{tableCopy.columns.account}</span>
          <span>{tableCopy.columns.category}</span>
          <span className={styles.amount}>{tableCopy.columns.amount}</span>
        </span>
      </div>
      {groupBy === "none"
        ? groups.map((group) => <div key={group.key}>{rows(group)}</div>)
        : groups.map((group, index) => (
            <section key={group.key} aria-labelledby={`${baseId}-${index}`}>
              <h2 id={`${baseId}-${index}`} className={styles.groupHead}>
                <span>{label(group.key)}</span>
                <span className={styles.groupSum}>
                  {tableCopy.count(group.count)} ·{" "}
                  <span className="tabular">{totalText(group)}</span>
                </span>
              </h2>
              {rows(group)}
            </section>
          ))}
      {drawn < total ? (
        <div ref={sentinelRef} className={styles.more}>
          <p className={styles.hint}>{tableCopy.shown(drawn, total)}</p>
          <button type="button" className={controls.button} onClick={() => moreRef.current()}>
            {tableCopy.showMore(shownCount(drawn, total) - drawn)}
          </button>
        </div>
      ) : null}
    </div>
  );
}

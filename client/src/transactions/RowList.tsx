// The rows drawn so far, in their groups. A list on a phone; given room, the same list lines
// up as a table's columns. After the last row a sentinel asks for more as it comes near, and
// is a button too, for a keyboard or a browser without IntersectionObserver.
import { identityOf, UNCATEGORISED } from "@money/shared";
import { memo, useEffect, useId, useRef } from "react";

import { tableCopy } from "../copy.ts";
import { formatAmount, formatColumnAmount, formatMonth, formatShortDate } from "../format.ts";
import controls from "../ui/controls.module.css";
import { shownCount } from "./query.ts";
import type { Group, GroupBy, Row } from "./query.ts";
import styles from "./Transactions.module.css";

// The group's currency is that of all its rows, not only those drawn.
const totalText = (group: Group): string =>
  group.currency === null ? tableCopy.mixedCurrencies : formatAmount(group.total, group.currency);

// Memoised, and given callbacks that do not change between renders, so ticking one row
// draws that row again and not every row on the page.
const TransactionRow = memo(function TransactionRow({
  row,
  identity,
  chosen,
  thisYear,
  nameOf,
  onToggle,
  onOpen,
}: {
  row: Row;
  identity: string;
  chosen: boolean;
  // A date in this year is shown without it.
  thisYear: number;
  nameOf: (category: string | null) => string;
  onToggle: (identity: string) => void;
  onOpen: (identity: string, opener: HTMLElement) => void;
}) {
  const { transaction: t, categorised: c } = row;
  const counterparty = t.counterparty_name ?? tableCopy.noCounterparty;
  const date = formatShortDate(t.date, thisYear);
  // Money in and out share the column, which carries the euro: a sign on each, a symbol only
  // for another currency, and the money in in its colour.
  const amount = formatColumnAmount(t.amount, t.currency);
  const amountClass = t.amount > 0 ? `${styles.amount} ${styles.in}` : styles.amount;
  const mark =
    c.why.kind === "hand" ? tableCopy.markHand : c.why.kind === "rule" ? tableCopy.markRule : null;
  return (
    <li className={chosen ? `${styles.row} ${styles.chosen}` : styles.row}>
      <label className={styles.pick}>
        <input type="checkbox" checked={chosen} onChange={() => onToggle(identity)} />
        <span className="visually-hidden">
          {tableCopy.selectRow(counterparty, date, formatAmount(t.amount, t.currency))}
        </span>
      </label>
      <button
        type="button"
        className={styles.open}
        onClick={(event) => onOpen(identity, event.currentTarget)}
      >
        <span className={styles.date}>{date}</span>
        <span className={styles.counterparty}>{counterparty}</span>
        <span className={styles.description}>
          {t.description === "" ? tableCopy.noDescription : t.description}
        </span>
        <span className={styles.account}>{t.account}</span>
        <span className={styles.category}>
          {c.category === null ? (
            <span className={styles.uncategorised}>{nameOf(null)}</span>
          ) : (
            nameOf(c.category)
          )}
          {mark === null ? null : (
            <span className={styles.mark}>
              {tableCopy.dot}
              {mark}
            </span>
          )}
        </span>
        <span className={`${amountClass} tabular`}>{amount}</span>
      </button>
    </li>
  );
});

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
  const thisYear = new Date().getFullYear();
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
      case "month":
        return formatMonth(key);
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
            identity={identity}
            chosen={chosen.has(identity)}
            thisYear={thisYear}
            nameOf={nameOf}
            onToggle={onToggle}
            onOpen={onOpen}
          />
        );
      })}
    </ul>
  );

  return (
    <div className={styles.table}>
      <div className={styles.list}>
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
                    {tableCopy.count(group.count)}
                    {tableCopy.dot}
                    <span className="tabular">{totalText(group)}</span>
                  </span>
                </h2>
                {rows(group)}
              </section>
            ))}
      </div>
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

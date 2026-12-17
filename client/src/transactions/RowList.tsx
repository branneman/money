// The rows drawn so far, in their groups. A list on a phone; given room, the same list lines
// up as a table's columns. Each row reads from the household's side: the account, an arrow
// that points away from it for money out and towards it for money in, then the counterparty,
// named by its key when it is one of the household's accounts. After the last row a sentinel asks for more as it comes near, and
// is a button too, for a keyboard or a browser without IntersectionObserver.
import { identityOf, UNCATEGORISED } from "@money/shared";
import { memo, useEffect, useId, useRef } from "react";
import type { CSSProperties } from "react";

import { oneOffCopy, tableCopy } from "../copy.ts";
import type { Household } from "../household.ts";
import type { ColumnWidths } from "./columns.ts";
import { formatAmount, formatColumnAmount, formatMonth, formatShortDate } from "../format.ts";
import controls from "../ui/controls.module.css";
import { counterpartyAccountOf } from "./flow.ts";
import { OWN_ACCOUNTS, shownCount } from "./query.ts";
import type { Group, GroupBy, Row } from "./query.ts";
import styles from "./Transactions.module.css";

// The group's currency is that of all its rows, not only those drawn.
const totalText = (group: Group): string =>
  group.currency === null ? tableCopy.mixedCurrencies : formatAmount(group.total, group.currency);

// A checkbox changes on a click, so the change carries the click's keys.
const shiftHeld = (event: Event): boolean => event instanceof MouseEvent && event.shiftKey;

// Memoised, and given callbacks that do not change between renders, so ticking one row
// draws that row again and not every row on the page.
const TransactionRow = memo(function TransactionRow({
  row,
  identity,
  chosen,
  thisYear,
  household,
  nameOf,
  tripNameOf,
  onToggle,
  onOpen,
}: {
  row: Row;
  identity: string;
  chosen: boolean;
  // A date in this year is shown without it.
  thisYear: number;
  household: Household;
  nameOf: (category: string | null) => string;
  tripNameOf: (tripId: string) => string;
  onToggle: (identity: string, shift: boolean) => void;
  onOpen: (identity: string, opener: HTMLElement) => void;
}) {
  const { transaction: t, categorised: c } = row;
  // The counterparty's key, when it is one of the household's accounts.
  const householdKey = counterpartyAccountOf(t, household)?.key ?? null;
  const moneyIn = t.amount > 0;
  const counterparty = t.counterparty_name ?? tableCopy.noCounterparty;
  const date = formatShortDate(t.date, thisYear);
  // Money in and out share the column, which carries the euro: a sign on each, a symbol only
  // for another currency, and the money in in its colour.
  const amount = formatColumnAmount(t.amount, t.currency);
  const amountClass = moneyIn ? `${styles.amount} ${styles.in}` : styles.amount;
  // What follows the category: how it was set, or for a trip's row the trip's name.
  const mark =
    c.own || c.why.kind === "none"
      ? null
      : c.why.kind === "hand"
        ? tableCopy.markHand
        : c.why.kind === "trip"
          ? tripNameOf(c.why.tripId)
          : tableCopy.markRule;
  return (
    <li className={chosen ? `${styles.row} ${styles.chosen}` : styles.row}>
      {/* Shift held keeps the browser from selecting the text between two ticks. */}
      <label
        className={styles.pick}
        onMouseDown={(event) => {
          if (event.shiftKey) event.preventDefault();
        }}
      >
        <input
          type="checkbox"
          checked={chosen}
          onChange={(event) => onToggle(identity, shiftHeld(event.nativeEvent))}
        />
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
        <span className={styles.account}>{t.account}</span>
        {/* The arrow in the money's colour, as the amount is; heard as "to" or "from". */}
        <span className={moneyIn ? `${styles.arrow} ${styles.in}` : styles.arrow}>
          <svg viewBox="0 0 18 10" aria-hidden="true" focusable="false">
            <path d={moneyIn ? "M17 5H2M6 1L2 5l4 4" : "M1 5h15M12 1l4 4-4 4"} />
          </svg>
          <span className="visually-hidden">
            {moneyIn ? tableCopy.arrowFrom : tableCopy.arrowTo}
          </span>
        </span>
        <span
          className={
            householdKey === null ? styles.counterparty : `${styles.counterparty} ${styles.own}`
          }
        >
          {householdKey ?? counterparty}
        </span>
        <span className={`${amountClass} tabular`}>{amount}</span>
        <span className={styles.description}>
          {t.description === "" ? tableCopy.noDescription : t.description}
        </span>
        <span className={styles.category}>
          {c.own ? (
            <span className={styles.ownAccounts}>{nameOf(OWN_ACCOUNTS)}</span>
          ) : c.category === null ? (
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
          {row.oneOff === null ? null : (
            <span className={styles.mark}>
              {tableCopy.dot}
              {oneOffCopy.rowMark}
            </span>
          )}
        </span>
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
  household,
  widths,
  nameOf,
  tripNameOf,
  onToggle,
  onOpen,
  onMore,
}: {
  groups: readonly Group[];
  groupBy: GroupBy;
  drawn: number;
  total: number;
  chosen: ReadonlySet<string>;
  household: Household;
  // The columns that never cut their words short, in em.
  widths: ColumnWidths;
  nameOf: (category: string | null) => string;
  // A trip's name by its id, for the rows in a trip.
  tripNameOf: (tripId: string) => string;
  onToggle: (identity: string, shift: boolean) => void;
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
            household={household}
            nameOf={nameOf}
            tripNameOf={tripNameOf}
            onToggle={onToggle}
            onOpen={onOpen}
          />
        );
      })}
    </ul>
  );

  return (
    <div
      className={styles.table}
      style={
        {
          "--date-width": `${widths.date}em`,
          "--account-width": `${widths.account}em`,
          "--amount-width": `${widths.amount}em`,
          "--category-width": `${widths.category}em`,
        } as CSSProperties
      }
    >
      <div className={styles.list}>
        <div className={styles.columns} aria-hidden="true">
          <span />
          <span className={styles.heads}>
            <span>{tableCopy.columns.date}</span>
            <span>{tableCopy.columns.account}</span>
            <span />
            <span>{tableCopy.columns.counterparty}</span>
            <span className={styles.amount}>{tableCopy.columns.amount}</span>
            <span className={styles.afterAmount}>{tableCopy.columns.description}</span>
            <span>{tableCopy.columns.category}</span>
          </span>
        </div>
        {groupBy === "none"
          ? groups.map((group) => <div key={group.key}>{rows(group)}</div>)
          : groups.map((group, index) => (
              <section key={group.key} aria-labelledby={`${baseId}-${index}`}>
                <h2 id={`${baseId}-${index}`} className={styles.groupHead}>
                  {/* Own accounts is in the quiet weight here too. */}
                  <span
                    className={
                      groupBy === "category" && group.key === OWN_ACCOUNTS
                        ? styles.ownAccounts
                        : undefined
                    }
                  >
                    {label(group.key)}
                  </span>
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

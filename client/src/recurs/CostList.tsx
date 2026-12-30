// The list of costs: those saved for, a subtotal, then those not saved for, as a table on a
// laptop and as rows on a phone. Each row opens the cost; its tick saves as soon as it changes.
import { useState } from "react";
import type { ReactNode } from "react";

import { recursCopy } from "../copy.ts";
import type { CostLine, RecurList } from "./list.ts";
import { basisWords, euros, nextWords, nothingCounted } from "./words.ts";
import styles from "./WhatRecurs.module.css";

// How many of the costs not saved for are shown before the rest.
const SHOWN_NOT_SAVED = 3;

export type Ticking = { onTick: (line: CostLine) => void; busy: boolean };

function Tick({ line, ticking }: { line: CostLine; ticking: Ticking }) {
  return (
    <input
      type="checkbox"
      checked={line.cost.save}
      disabled={ticking.busy}
      aria-label={`${recursCopy.saveForIt}: ${line.cost.name}`}
      onChange={() => ticking.onTick(line)}
    />
  );
}

function CostName({
  line,
  current,
  onOpen,
}: {
  line: CostLine;
  current: boolean;
  onOpen: (element: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      className={styles.nameKey}
      aria-current={current ? true : undefined}
      onClick={(event) => {
        onOpen(event.currentTarget);
      }}
    >
      {line.cost.name}
    </button>
  );
}

const amountOrNothing = (cents: number | null): string => (cents === null ? "" : euros(cents));

function CostRows({
  lines,
  named,
  onOpen,
  ticking,
}: {
  lines: readonly CostLine[];
  named: string | null;
  onOpen: (id: string, element: HTMLElement) => void;
  ticking: Ticking;
}) {
  return lines.map((line) => {
    const missing = nothingCounted(line);
    const current = line.cost.id === named;
    return (
      <tr key={line.cost.id} className={current ? styles.chosen : undefined}>
        <th scope="row">
          <CostName
            line={line}
            current={current}
            onOpen={(element) => {
              onOpen(line.cost.id, element);
            }}
          />
        </th>
        <td className={missing === null ? undefined : styles.signal}>
          {missing ?? basisWords(line)}
        </td>
        <td>{nextWords(line)}</td>
        <td className={styles.number}>{amountOrNothing(line.year)}</td>
        <td className={styles.number}>{amountOrNothing(line.month)}</td>
        <td className={styles.tick}>
          <Tick line={line} ticking={ticking} />
        </td>
      </tr>
    );
  });
}

export function ListTable({
  list,
  named,
  onOpen,
  ticking,
}: {
  list: RecurList;
  named: string | null;
  onOpen: (id: string, element: HTMLElement) => void;
  ticking: Ticking;
}) {
  const [all, setAll] = useState(false);
  const shownNotSaved = all ? list.notSaved : list.notSaved.slice(0, SHOWN_NOT_SAVED);
  const rest = list.notSaved.slice(SHOWN_NOT_SAVED);
  const restMonth = rest.reduce((sum, line) => sum + (line.month ?? 0), 0);
  const notSavedYear = list.notSaved.reduce((sum, line) => sum + (line.year ?? 0), 0);
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{recursCopy.costHead}</th>
            <th scope="col">{recursCopy.basedOnHead}</th>
            <th scope="col">{recursCopy.nextHead}</th>
            <th scope="col" className={styles.numberHead}>
              {recursCopy.yearCostHead}
            </th>
            <th scope="col" className={styles.numberHead}>
              {recursCopy.monthHead}
            </th>
            <th scope="col">{recursCopy.tickHead}</th>
          </tr>
        </thead>
        <tbody>
          <CostRows lines={list.saved} named={named} onOpen={onOpen} ticking={ticking} />
          <tr className={styles.subtotal}>
            <th scope="row" colSpan={3}>
              {recursCopy.savedSubtotal}
            </th>
            <td className={styles.number}>{euros(list.savedYear)}</td>
            <td className={styles.number}>{euros(list.savedMonth)}</td>
            <td />
          </tr>
          {list.notSaved.length === 0 ? null : (
            <>
              <tr className={styles.divider}>
                <th scope="colgroup" colSpan={6}>
                  {recursCopy.notSavedTitle}
                </th>
              </tr>
              <CostRows lines={shownNotSaved} named={named} onOpen={onOpen} ticking={ticking} />
              {rest.length === 0 || all ? null : (
                <tr>
                  <td colSpan={6}>
                    <button
                      type="button"
                      className={styles.more}
                      onClick={() => {
                        setAll(true);
                      }}
                    >
                      {recursCopy.moreNotSaved(rest.length, euros(restMonth))}
                    </button>
                  </td>
                </tr>
              )}
            </>
          )}
        </tbody>
        {list.notSaved.length === 0 ? null : (
          <tfoot>
            <tr>
              <th scope="row" colSpan={3}>
                {recursCopy.notSavedTotal}
              </th>
              <td className={styles.number}>{euros(notSavedYear)}</td>
              <td className={styles.number}>{euros(list.notSavedMonth)}</td>
              <td />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

// On a phone: the tick at each row's left, the amount at its right, a tap opening the sheet; the
// costs not saved for as one row, which opens them in place.
export function ListOnPhone({
  list,
  onOpen,
  ticking,
}: {
  list: RecurList;
  onOpen: (id: string, element: HTMLElement) => void;
  ticking: Ticking;
}) {
  const [open, setOpen] = useState(false);
  const row = (line: CostLine): ReactNode => {
    const missing = nothingCounted(line);
    return (
      <li key={line.cost.id} className={styles.phoneRow}>
        <Tick line={line} ticking={ticking} />
        <button
          type="button"
          className={styles.phoneKey}
          onClick={(event) => {
            onOpen(line.cost.id, event.currentTarget);
          }}
        >
          <span className={styles.name}>{line.cost.name}</span>
          <span className={`${styles.hint} ${missing === null ? "" : styles.signal}`}>
            {missing ?? `${basisWords(line)} · ${nextWords(line)}`}
          </span>
          <span className={styles.number}>{amountOrNothing(line.month)}</span>
          <span className={styles.chevron} aria-hidden="true">
            ›
          </span>
        </button>
      </li>
    );
  };
  return (
    <ul className={styles.phoneList}>
      {list.saved.map(row)}
      <li className={`${styles.phoneRow} ${styles.subtotal}`}>
        <span className={styles.name}>{recursCopy.savedMonthRow}</span>
        <span className={styles.number}>{euros(list.savedMonth)}</span>
      </li>
      {list.notSaved.length === 0 ? null : open ? (
        list.notSaved.map(row)
      ) : (
        <li className={styles.phoneRow}>
          <button
            type="button"
            className={styles.phoneKey}
            onClick={() => {
              setOpen(true);
            }}
          >
            <span className={styles.name}>{recursCopy.notSavedRow(list.notSaved.length)}</span>
            <span className={styles.hint}>{recursCopy.notSavedRowHint}</span>
            <span className={styles.number}>{euros(list.notSavedMonth)}</span>
            <span className={styles.chevron} aria-hidden="true">
              ›
            </span>
          </button>
        </li>
      )}
    </ul>
  );
}

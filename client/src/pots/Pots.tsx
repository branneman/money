// Pots: what the lens's savings hold, told apart in pots. The lead and each savings account
// under it, the transfers out that wait on a pot, the pots in a table with Not in a pot and
// the savings in its foot, the month just ended, a note when What recurs has changed, and the
// moves between pots. A pot is read in a panel beside the table on a laptop and in a sheet on
// a phone, as What recurs reads a cost; the address names the pot (../router.ts). Reading
// only: starting pots, answering a transfer and the other changes come with their sheets.
import { defaultAccountOf, EMPTY_RECURRING, identityOf } from "@money/shared";
import type { Draw } from "@money/shared";
import { useMemo, useRef, useState } from "react";

import type { ScreenProps } from "../app/screen.ts";
import { labels, potsCopy } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import { recurList } from "../recurs/list.ts";
import { NOT_SEEN, sheetSeen } from "../rules/place.ts";
import { RulePanel, RuleSheet } from "../rules/RulePanel.tsx";
import { placeOf, urlOf } from "../router.ts";
import { todayOf } from "../totals/months.ts";
import { openingAccounts } from "../transactions/filters.ts";
import { EMPTY_FILTERS } from "../transactions/query.ts";
import { freshView, keptView, viewKey } from "../transactions/remembered.ts";
import { useWide } from "../ui/wide.ts";
import { potsState } from "./holds.ts";
import { potsInputOf } from "./input.ts";
import { potSide } from "./PotPanel.tsx";
import { PotsTable } from "./PotsTable.tsx";
import styles from "./Pots.module.css";
import { paidSinceLastOut } from "./suggest.ts";
import {
  accountLine,
  beforeStartLine,
  leadLine,
  monthLine,
  moveLine,
  noSavingsLine,
  recursNote,
  unmatchedLine,
  waitingLine,
} from "./words.ts";

// The width at which a pot is read beside the table rather than in a sheet, as What recurs
// has it.
const WIDE_EM = 52;

// How many transfers out waiting on a pot are shown before the rest.
const SHOWN_WAITING = 3;

export function Pots(props: ScreenProps) {
  const { store, lens, headingRef, replace, navigate, memory, now } = props;
  if (props.place.screen !== "pots") throw new Error("the Pots screen was given another screen");
  const named = props.place.pot ?? null;
  const key = urlOf(props.place);
  const screenRef = useRef<HTMLDivElement>(null);
  const wide = useWide(screenRef, WIDE_EM);
  const today = todayOf(now);

  const rows = useMemo(() => rowsOf(store, lens), [store, lens]);
  const categories = store.data.categories.categories;
  const recurring = store.data.recurring[lens.key] ?? EMPTY_RECURRING;
  const list = useMemo(
    () => recurList({ rows, categories, doc: recurring, now }),
    [rows, categories, recurring, now],
  );
  const input = useMemo(() => potsInputOf(store, lens, today), [store, lens, today]);
  const state = useMemo(() => (input === null ? null : potsState(input)), [input]);
  const readable = useMemo(() => new Set(rows.map((r) => identityOf(r.transaction))), [rows]);
  const [allWaiting, setAllWaiting] = useState(false);

  // On a phone the named pot's sheet is open when its address was reached on the phone.
  const [seen, setSeen] = useState(NOT_SEEN);
  const seenNow = sheetSeen(seen, key, wide);
  if (seenNow !== seen) setSeen(seenNow);
  const opener = useRef<HTMLElement | null>(null);
  const panelHeading = useRef<HTMLHeadingElement>(null);

  const heading = (
    <h1 ref={headingRef} tabIndex={-1}>
      {labels.pots}
    </h1>
  );
  if (input === null || state === null) {
    return (
      <div ref={screenRef} className={styles.screen}>
        {heading}
        <p className={styles.lead}>{noSavingsLine(lens.members)}</p>
      </div>
    );
  }
  const { doc } = input;
  if (doc.start === null) {
    return (
      <div ref={screenRef} className={styles.screen}>
        {heading}
        <p className={styles.lead}>{beforeStartLine(state.balance)}</p>
      </div>
    );
  }

  const names = new Map(doc.pots.map((pot) => [pot.id, pot.name]));
  const lines = state.lines.filter((l) => l.pot.closed === undefined || l.pot.closed > today);
  const waiting = state.waiting.toReversed();
  const shownWaiting = allWaiting ? waiting : waiting.slice(0, SHOWN_WAITING);
  const unmatched = unmatchedLine(state);
  const month = monthLine(state, today, names);
  const note = recursNote(state, list);
  const moves = doc.moves.toSorted((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));

  const open = (id: string, element: HTMLElement): void => {
    if (wide === false) opener.current = element;
    replace({ screen: "pots", pot: id });
  };
  const closeSheet = (): void => {
    const here = placeOf(location.pathname, location.search, location.hash);
    if (here.screen === "pots" && here.pot === named) replace({ screen: "pots" });
  };
  const focusBack = (element: HTMLElement | null): void => {
    if (element?.isConnected === true) element.focus();
    else headingRef.current?.focus();
  };
  // Transactions, on the day of the transfer in the account of its row, as Totals opens a cell.
  const openDraw = (draw: Draw, date: string): void => {
    const opening = openingAccounts(defaultAccountOf(store.data.preferences, lens));
    const view = {
      ...freshView([]),
      filters: { ...EMPTY_FILTERS, accounts: [draw.of.account], from: date, to: date },
    };
    memory.keep(viewKey(lens.key), keptView(view, opening));
    navigate({ screen: "transactions", rule: null }, { inPage: true });
  };

  const namedLine = named === null ? null : (lines.find((l) => l.pot.id === named) ?? null);
  const side =
    namedLine === null
      ? null
      : potSide({
          line: namedLine,
          list,
          paid:
            namedLine.pot.kind === "irregular"
              ? paidSinceLastOut({
                  state,
                  doc,
                  ticked: list.saved,
                  leaveOut: list.leaveOut,
                  rows,
                  categories,
                  lensAccounts: lens.accounts,
                  savings: input.savings,
                  today,
                })
              : null,
          names,
          today,
          actions: {
            onOpenCost: (id) => navigate({ screen: "what-recurs", cost: id }),
            reads: (draw) => readable.has(identityOf(draw.of)),
            onOpenDraw: openDraw,
          },
        });
  const beside = wide === true && side !== null;
  const sheetOpen = wide === false && seenNow.open === key && side !== null;

  return (
    <div ref={screenRef} className={styles.screen}>
      {heading}
      <div className={styles.leadBlock}>
        <p className={styles.lead}>{leadLine(state.balance)}</p>
        <ul className={styles.accounts}>
          {state.accounts.map((account) => (
            <li key={account.account} className={styles.hint}>
              {accountLine(account, today)}
            </li>
          ))}
        </ul>
        {unmatched === null ? null : <p className={styles.hint}>{unmatched}</p>}
      </div>
      {waiting.length === 0 ? null : (
        <ul className={styles.waitingList}>
          {shownWaiting.map((movement) => (
            <li key={identityOf(movement.ref)} className={styles.waiting}>
              {waitingLine(movement, today)}
            </li>
          ))}
          {allWaiting || waiting.length <= SHOWN_WAITING ? null : (
            <li>
              <button
                type="button"
                className={styles.more}
                onClick={() => {
                  setAllWaiting(true);
                }}
              >
                {potsCopy.moreWaiting(waiting.length - SHOWN_WAITING)}
              </button>
            </li>
          )}
        </ul>
      )}
      <div className={beside ? `${styles.body} ${styles.beside}` : styles.body}>
        <section className={styles.section} aria-labelledby="pots-title">
          <h2 id="pots-title" className={styles.sectionTitle}>
            {potsCopy.potsTitle}
          </h2>
          <PotsTable
            state={state}
            lines={lines}
            list={list}
            named={named}
            compact={wide === false}
            onOpen={open}
          />
          {month === null ? null : <p className={styles.line}>{month}</p>}
          {note === null ? null : <p className={styles.line}>{note}</p>}
        </section>
        {beside && side !== null ? (
          <RulePanel id="pot-panel" side={side} headingRef={panelHeading} />
        ) : null}
      </div>
      {moves.length === 0 ? null : (
        <section className={styles.section} aria-labelledby="moves-title">
          <h2 id="moves-title" className={styles.sectionTitle}>
            {potsCopy.movesTitle}
          </h2>
          <div className={styles.scroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col">{potsCopy.dateHead}</th>
                  <th scope="col">{potsCopy.fromHead}</th>
                  <th scope="col">{potsCopy.toHead}</th>
                  <th scope="col">{potsCopy.noteHead}</th>
                  <th scope="col" className={styles.number}>
                    {potsCopy.amountHead}
                  </th>
                </tr>
              </thead>
              <tbody>
                {moves.map((move) => {
                  const words = moveLine(move, names, today);
                  return (
                    <tr key={move.id}>
                      <td>{words.date}</td>
                      <td>{words.from}</td>
                      <td>{words.to}</td>
                      <td className={styles.note}>{words.note ?? ""}</td>
                      <td className={styles.number}>{words.amount}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </section>
      )}
      {sheetOpen && side !== null ? (
        <RuleSheet side={side} onClose={closeSheet} returnFocus={() => focusBack(opener.current)} />
      ) : null}
    </div>
  );
}

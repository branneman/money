// Pots: what the lens's savings hold, told apart in pots. Before pots start, the balance and
// Start pots. Then the lead and each savings account under it with Check against the bank, the
// transfers out that wait on a pot, each with Choose a pot, the pots in a table with Not in a
// pot and the savings in its foot, Add a pot above it, the month just ended and Change the
// order under it, a note when What recurs has changed with the key that takes its amount, and
// the moves between pots with Move between pots. A pot is read in a panel beside the table on a
// laptop and in a sheet on a phone, as What recurs reads a cost; the address names the pot
// (../router.ts). Each change saves at once, as one change to the lens's document (editing.ts),
// through usePots.ts, which says how it went; the sheets are in PotsSheets.tsx.
import { defaultAccountOf, EMPTY_RECURRING, identityOf } from "@money/shared";
import type { Draw } from "@money/shared";
import { useMemo, useRef, useState } from "react";

import { SaveStatus } from "../app/SaveStatus.tsx";
import type { ScreenProps } from "../app/screen.ts";
import { labels, potsCopy } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import { formatMonthName } from "../format.ts";
import { recurList } from "../recurs/list.ts";
import { euros } from "../recurs/words.ts";
import { NOT_SEEN, sheetSeen } from "../rules/place.ts";
import { RulePanel, RuleSheet } from "../rules/RulePanel.tsx";
import { placeOf, urlOf } from "../router.ts";
import { calendarMonth, todayOf } from "../totals/months.ts";
import { openingAccounts } from "../transactions/filters.ts";
import { keptView, viewKey } from "../transactions/remembered.ts";
import controls from "../ui/controls.module.css";
import { useWide } from "../ui/wide.ts";
import { drawRemoved, potClosed, recursTaken } from "./editing.ts";
import { potsState } from "./holds.ts";
import { potsInputOf } from "./input.ts";
import { viewForDraw } from "./opening.ts";
import { potSide } from "./PotPanel.tsx";
import { potsSheet } from "./PotsSheets.tsx";
import type { Open } from "./PotsSheets.tsx";
import { PotsTable } from "./PotsTable.tsx";
import styles from "./Pots.module.css";
import { paidSinceLastOut } from "./suggest.ts";
import { usePots } from "./usePots.ts";
import {
  accountLine,
  beforeStartLine,
  dayOf,
  leadLine,
  monthLine,
  moveLine,
  movesShown,
  noSavingsLine,
  openOn,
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
  const readable = useMemo(
    () => new Map(rows.map((r) => [identityOf(r.transaction), r.transaction])),
    [rows],
  );
  const [allWaiting, setAllWaiting] = useState(false);
  const pots = usePots({
    store,
    lens,
    api: props.api,
    csrf: props.csrf,
    onStore: props.onStore,
  });
  const [open, setOpen] = useState<Open | null>(null);
  // The key that opened the sheet, for focus when it closes.
  const sheetOpener = useRef<HTMLElement | null>(null);

  // On a phone the named pot's sheet is open when its address was reached on the phone.
  const [seen, setSeen] = useState(NOT_SEEN);
  const seenNow = sheetSeen(seen, key, wide);
  if (seenNow !== seen) setSeen(seenNow);
  const opener = useRef<HTMLElement | null>(null);
  const panelHeading = useRef<HTMLHeadingElement>(null);

  const focusBack = (element: HTMLElement | null): void => {
    if (element?.isConnected === true) element.focus();
    else headingRef.current?.focus();
  };
  const openSheet = (sheet: Open, element: HTMLElement | null): void => {
    sheetOpener.current = element;
    pots.reset();
    setOpen(sheet);
  };
  const closeSheet = (): void => setOpen(null);
  const sheetFocus = (): void => focusBack(sheetOpener.current);
  const againFor = (sheetKey: string): boolean => pots.again === sheetKey;
  // A key that is gone once its save is made: focus to the screen's heading, by the words.
  const focusHeadingOnSave = (outcome: string): void => {
    if (outcome === "saved") headingRef.current?.focus();
  };
  const thisMonth = formatMonthName(calendarMonth(today));

  const heading = (
    <h1 ref={headingRef} tabIndex={-1}>
      {labels.pots}
    </h1>
  );
  // Always on the page, so its words are heard when they arrive; a sheet says its own.
  const statusOf = (shown: boolean) => (
    <SaveStatus
      message={shown ? (pots.notice?.text ?? null) : null}
      problem={pots.notice?.problem === true}
      reloadLabel={shown ? (pots.notice?.reloadLabel ?? null) : null}
    />
  );
  const status = statusOf(open === null);
  if (input === null || state === null) {
    return (
      <div ref={screenRef} className={styles.screen}>
        {heading}
        <p className={styles.lead}>{noSavingsLine(lens.members)}</p>
      </div>
    );
  }
  const { doc } = input;
  // What What recurs' costs paid from the lens's other accounts, for the suggestion.
  const paid = {
    ticked: list.saved,
    leaveOut: list.leaveOut,
    rows,
    categories,
    lensAccounts: lens.accounts,
    savings: input.savings,
  };
  const sheetShown =
    open === null
      ? null
      : potsSheet({
          open,
          input,
          state,
          list,
          paid,
          readable,
          today,
          pots,
          onClose: closeSheet,
          returnFocus: sheetFocus,
        });
  // A sheet whose subject is gone, the start the other person made, a pot closed or a transfer
  // no longer in the history, is closed.
  if (open !== null && sheetShown === null) setOpen(null);
  if (doc.start === null) {
    return (
      <div ref={screenRef} className={styles.screen}>
        {heading}
        <p className={styles.lead}>{beforeStartLine(state.balance)}</p>
        <div className={styles.actions}>
          <button
            type="button"
            className={controls.button}
            onClick={(event) => openSheet({ kind: "start" }, event.currentTarget)}
          >
            {potsCopy.startKey}
          </button>
        </div>
        {status}
        {sheetShown}
      </div>
    );
  }
  const names = new Map(doc.pots.map((pot) => [pot.id, pot.name]));
  const lines = state.lines.filter((l) => openOn(l.pot, today));
  const waiting = state.waiting.toReversed();
  const shownWaiting = allWaiting ? waiting : waiting.slice(0, SHOWN_WAITING);
  const unmatched = unmatchedLine(state);
  const month = monthLine(state, today, names);
  const note = recursNote(state, list, today);
  const irregular = lines.find((l) => l.pot.kind === "irregular") ?? null;
  const moves = movesShown(doc, today);
  const paidInput = { ...paid, state, doc };

  const openPot = (id: string, element: HTMLElement): void => {
    if (wide === false) opener.current = element;
    replace({ screen: "pots", pot: id });
  };
  const closePotSheet = (): void => {
    const here = placeOf(location.pathname, location.search, location.hash);
    if (here.screen === "pots" && here.pot === named) replace({ screen: "pots" });
  };
  // Transactions, on the transfer's row, as Totals opens a cell.
  const openDraw = (draw: Draw, date: string): void => {
    const opening = openingAccounts(defaultAccountOf(store.data.preferences, lens));
    memory.keep(viewKey(lens.key), keptView(viewForDraw(draw, date), opening));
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
            namedLine.pot.kind === "irregular" ? paidSinceLastOut({ ...paidInput, today }) : null,
          names,
          today,
          actions: {
            onOpenCost: (id) => navigate({ screen: "what-recurs", cost: id }),
            reads: (draw) => readable.has(identityOf(draw.of)),
            onOpenDraw: openDraw,
            onChangeDraw: (draw, element) =>
              openSheet({ kind: "which", movement: identityOf(draw.of) }, element),
            onEdit: (pot, element) => openSheet({ kind: "edit", pot: pot.id }, element),
            onClosePot: async (pot) => {
              const outcome = await pots.run((stored) => potClosed(stored, pot, today), {
                done: potsCopy.closed,
                key: `close:${pot.id}`,
              });
              if (outcome !== "saved") return false;
              // The pot is no longer shown: the screen without it, and focus on its heading.
              replace({ screen: "pots" });
              headingRef.current?.focus();
              return true;
            },
            busy: pots.saving,
            againClose: againFor(`close:${namedLine.pot.id}`),
            // On a phone the pot is in a sheet, which hides the page's status behind it.
            notice: wide === false ? pots.notice : null,
          },
        });
  const beside = wide === true && side !== null;
  const sheetOpen = wide === false && seenNow.open === key && side !== null && open === null;

  return (
    <div ref={screenRef} className={styles.screen}>
      {heading}
      {statusOf(open === null && !sheetOpen)}
      <div className={styles.leadBlock}>
        <p className={styles.lead}>{leadLine(state.balance)}</p>
        <ul className={styles.accounts}>
          {state.accounts.map((account) => (
            <li key={account.account} className={styles.hint}>
              {accountLine(account, today)}
            </li>
          ))}
        </ul>
        <div className={styles.actions}>
          <button
            type="button"
            className={controls.button}
            onClick={(event) => openSheet({ kind: "check" }, event.currentTarget)}
          >
            {potsCopy.checkKey}
          </button>
        </div>
        {unmatched === null ? null : (
          <p className={`${styles.hint} ${styles.withKey}`}>
            <span>{unmatched}</span>
            <button
              type="button"
              className={styles.linkKey}
              disabled={pots.saving}
              onClick={() => {
                const n = state.unmatched.length;
                void pots
                  .run((stored) => drawRemoved(stored, state.unmatched), {
                    done: potsCopy.unmatchedRemoved(n),
                    key: "unmatched",
                  })
                  .then(focusHeadingOnSave);
              }}
            >
              {potsCopy.removeUnmatched(state.unmatched.length)}
            </button>
          </p>
        )}
      </div>
      {waiting.length === 0 ? null : (
        <ul className={styles.waitingList}>
          {shownWaiting.map((movement) => {
            return (
              <li key={identityOf(movement.ref)} className={styles.withKey}>
                <span className={styles.waiting}>{waitingLine(movement, today)}</span>
                <button
                  type="button"
                  className={controls.button}
                  aria-label={potsCopy.chooseLabel(
                    euros(-movement.amount),
                    dayOf(movement.date, today),
                  )}
                  onClick={(event) =>
                    openSheet(
                      { kind: "which", movement: identityOf(movement.ref) },
                      event.currentTarget,
                    )
                  }
                >
                  {potsCopy.chooseKey}
                </button>
              </li>
            );
          })}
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
          <div className={styles.head}>
            <h2 id="pots-title" className={styles.sectionTitle}>
              {potsCopy.potsTitle}
            </h2>
            <button
              type="button"
              className={controls.button}
              onClick={(event) => openSheet({ kind: "add" }, event.currentTarget)}
            >
              {potsCopy.addPot}
            </button>
          </div>
          <PotsTable
            state={state}
            lines={lines}
            list={list}
            named={named}
            compact={wide === false}
            onOpen={openPot}
          />
          {month === null ? null : <p className={styles.line}>{month}</p>}
          <div className={styles.actions}>
            <button
              type="button"
              className={controls.button}
              onClick={(event) => openSheet({ kind: "order" }, event.currentTarget)}
            >
              {potsCopy.orderKey}
            </button>
          </div>
          {note === null || irregular === null ? null : (
            <div className={styles.withKey}>
              <p className={styles.line}>{note}</p>
              <button
                type="button"
                className={controls.button}
                disabled={pots.saving}
                onClick={() => {
                  const amount = Math.round(list.savedMonth);
                  void pots
                    .run((stored) => recursTaken(stored, irregular.pot, amount, today), {
                      done: potsCopy.tookRecurs(irregular.pot.name, euros(amount), thisMonth),
                      key: "recurs",
                    })
                    .then(focusHeadingOnSave);
                }}
              >
                {potsCopy.takeRecurs(euros(Math.round(list.savedMonth)), thisMonth)}
              </button>
            </div>
          )}
        </section>
        {beside && side !== null ? (
          <RulePanel id="pot-panel" side={side} headingRef={panelHeading} />
        ) : null}
      </div>
      <section className={styles.section} aria-labelledby="moves-title">
        <div className={styles.head}>
          <h2 id="moves-title" className={styles.sectionTitle}>
            {potsCopy.movesTitle}
          </h2>
          <button
            type="button"
            className={controls.button}
            onClick={(event) => openSheet({ kind: "move" }, event.currentTarget)}
          >
            {potsCopy.moveKey}
          </button>
        </div>
        {moves.length === 0 ? null : (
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
        )}
      </section>
      {sheetOpen && side !== null ? (
        <RuleSheet
          side={side}
          onClose={closePotSheet}
          returnFocus={() => focusBack(opener.current)}
        />
      ) : null}
      {sheetShown}
    </div>
  );
}

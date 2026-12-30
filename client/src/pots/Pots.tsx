// Pots: what the lens's savings hold, told apart in pots. Before pots start, the balance and
// Start pots. Then the lead and each savings account under it with Check against the bank, the
// transfers out that wait on a pot, each with Choose a pot, the pots in a table with Not in a
// pot and the savings in its foot, Add a pot above it, the month just ended and Change the
// order under it, a note when What recurs has changed with the key that takes its amount, and
// the moves between pots with Move between pots. A pot is read in a panel beside the table on a
// laptop and in a sheet on a phone, as What recurs reads a cost; the address names the pot
// (../router.ts). Each change saves at once, as one change to the lens's document (editing.ts),
// through usePots.ts, which says how it went.
import { defaultAccountOf, EMPTY_RECURRING, identityOf, transactionKey } from "@money/shared";
import type { Draw, Pot, SavingsMovement, TransactionRef } from "@money/shared";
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
import { CheckSheet } from "./CheckSheet.tsx";
import {
  checkChange,
  checkFound,
  checkOf,
  checkRemoved,
  drawChange,
  drawRemoved,
  moveChange,
  moveOf,
  NOT_IN_A_POT,
  orderChange,
  planRowsOf,
  potAdded,
  potClosed,
  potEdited,
  potFormOf,
  recursTaken,
  startChange,
} from "./editing.ts";
import { potsState } from "./holds.ts";
import type { PotsInput } from "./holds.ts";
import { potsInputOf } from "./input.ts";
import { MoveSheet } from "./MoveSheet.tsx";
import { viewForDraw } from "./opening.ts";
import { PlanOrder } from "./PlanOrder.tsx";
import { PotEditor } from "./PotEditor.tsx";
import { potSide } from "./PotPanel.tsx";
import { PotsTable } from "./PotsTable.tsx";
import styles from "./Pots.module.css";
import { StartPots } from "./StartPots.tsx";
import { paidSinceLastOut, suggestion } from "./suggest.ts";
import { makeId, usePots } from "./usePots.ts";
import { WhichPot } from "./WhichPot.tsx";
import {
  accountLine,
  beforeStartLine,
  dayOf,
  differenceLine,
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

// The sheet open over the screen, if any. A movement out is named by its identity.
type Open =
  | { kind: "start" }
  | { kind: "add" }
  | { kind: "edit"; pot: string }
  | { kind: "order" }
  | { kind: "move" }
  | { kind: "which"; movement: string }
  | { kind: "check" };

// The savings account of the lens a movement belongs to.
const savingsOf = (input: PotsInput, ref: TransactionRef): string => {
  const key = transactionKey(ref);
  const found = input.savings.all.find((account) =>
    (input.movements[account] ?? []).some((m) => transactionKey(m.ref) === key),
  );
  if (found === undefined) throw new Error("a movement out is not of the lens's savings");
  return found;
};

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
  const status = (
    <SaveStatus
      message={open === null ? (pots.notice?.text ?? null) : null}
      problem={pots.notice?.problem === true}
      reloadLabel={open === null ? (pots.notice?.reloadLabel ?? null) : null}
    />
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
        {open?.kind === "start" ? (
          <StartPots
            balance={state.balance}
            monthly={list.savedMonth}
            ticked={list.saved.length > 0}
            today={today}
            busy={pots.saving}
            again={againFor("start")}
            notice={pots.notice}
            onStart={async (holds) =>
              (await pots.run(
                (stored) =>
                  startChange({
                    doc: stored,
                    today,
                    id: makeId("pt"),
                    monthly: list.savedMonth,
                    holds,
                  }),
                { done: potsCopy.started, key: "start" },
              )) === "saved"
            }
            onClose={closeSheet}
            returnFocus={sheetFocus}
          />
        ) : null}
      </div>
    );
  }
  const start = doc.start;

  const names = new Map(doc.pots.map((pot) => [pot.id, pot.name]));
  const lines = state.lines.filter((l) => openOn(l.pot, today));
  const waiting = state.waiting.toReversed();
  const shownWaiting = allWaiting ? waiting : waiting.slice(0, SHOWN_WAITING);
  const unmatched = unmatchedLine(state);
  const month = monthLine(state, today, names);
  const note = recursNote(state, list, today);
  const irregular = lines.find((l) => l.pot.kind === "irregular") ?? null;
  const moves = movesShown(doc, today);
  const paidInput = {
    state,
    doc,
    ticked: list.saved,
    leaveOut: list.leaveOut,
    rows,
    categories,
    lensAccounts: lens.accounts,
    savings: input.savings,
  };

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
  const drawOf = (movement: SavingsMovement): Draw | null =>
    doc.draws.find((d) => transactionKey(d.of) === transactionKey(movement.ref)) ?? null;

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
          },
        });
  const beside = wide === true && side !== null;
  const sheetOpen = wide === false && seenNow.open === key && side !== null && open === null;

  // The sheet over the screen.
  const sheetShown = (() => {
    if (open === null) return null;
    const common = {
      busy: pots.saving,
      notice: pots.notice,
      onClose: closeSheet,
      returnFocus: sheetFocus,
    };
    switch (open.kind) {
      case "start":
        return null;
      case "add":
        return (
          <PotEditor
            {...common}
            pot={null}
            initial={{ name: "", month: "", upTo: "" }}
            today={today}
            again={againFor("add")}
            onSave={async (form) =>
              (await pots.run((stored) => potAdded(stored, form, makeId("pt"), today), {
                done: potsCopy.added,
                key: "add",
              })) === "saved"
            }
          />
        );
      case "edit": {
        const pot = doc.pots.find((p) => p.id === open.pot);
        if (pot === undefined) return null;
        return (
          <PotEditor
            {...common}
            pot={pot}
            initial={potFormOf(pot, doc, today)}
            today={today}
            again={againFor(`edit:${pot.id}`)}
            onSave={async (form) => {
              const latest = (stored: typeof doc): Pot =>
                stored.pots.find((p) => p.id === pot.id) ?? pot;
              return (
                (await pots.run((stored) => potEdited(stored, latest(stored), form, today), {
                  done: potsCopy.saved,
                  key: `edit:${pot.id}`,
                })) === "saved"
              );
            }}
          />
        );
      }
      case "order":
        return (
          <PlanOrder
            {...common}
            initial={planRowsOf(doc, today)}
            names={names}
            today={today}
            again={againFor("order")}
            onSave={async (planRows) =>
              (await pots.run((stored) => orderChange(stored, planRows, today), {
                done: potsCopy.savedPlan(thisMonth),
                key: "order",
              })) === "saved"
            }
          />
        );
      case "move":
        return (
          <MoveSheet
            {...common}
            choices={[
              ...lines.map((l) => ({
                id: l.pot.id,
                label: potsCopy.potHolds(l.pot.name, euros(l.holds)),
              })),
              {
                id: NOT_IN_A_POT,
                label: potsCopy.potHolds(potsCopy.notInPot, euros(state.notInPot)),
              },
            ]}
            start={start.date}
            today={today}
            again={againFor("move")}
            onMove={async (form) =>
              (await pots.run((stored) => moveChange(stored, moveOf(form, makeId("pm"))), {
                done: potsCopy.moved,
                key: "move",
              })) === "saved"
            }
          />
        );
      case "which": {
        const movement = state.out.find((m) => identityOf(m.ref) === open.movement);
        if (movement === undefined) return null;
        const row = readable.get(open.movement);
        const description = row === undefined || row.description === "" ? null : row.description;
        const sheetKey = `draw:${open.movement}`;
        return (
          <WhichPot
            {...common}
            movement={movement}
            savings={savingsOf(input, movement.ref)}
            description={description}
            suggestion={suggestion({ ...paidInput, movement })}
            choices={[
              ...lines
                .filter((l) => openOn(l.pot, movement.date))
                .map((l) => ({ id: l.pot.id, name: l.pot.name, holds: euros(l.holds) })),
              { id: NOT_IN_A_POT, name: potsCopy.notInPot, holds: euros(state.notInPot) },
            ]}
            draw={drawOf(movement)}
            names={names}
            today={today}
            again={againFor(sheetKey)}
            onSave={async (draw) =>
              (await pots.run((stored) => drawChange(stored, draw), {
                done: potsCopy.answered,
                key: sheetKey,
              })) === "saved"
            }
            onRemove={async (draw) =>
              (await pots.run((stored) => drawRemoved(stored, [draw]), {
                done: potsCopy.answerRemoved,
                key: sheetKey,
              })) === "saved"
            }
          />
        );
      }
      case "check":
        return (
          <CheckSheet
            {...common}
            accounts={input.savings.open}
            checks={doc.checks.filter((c) => input.savings.all.includes(c.account))}
            start={start.date}
            today={today}
            again={againFor("check")}
            onCheck={async (form) => {
              const check = checkOf(form, makeId("pc"));
              return (
                (await pots.run((stored) => checkChange(stored, check), {
                  done: (saved) => differenceLine(checkFound(input.movements, saved, check)),
                  key: "check",
                })) === "saved"
              );
            }}
            onRemove={async (check) =>
              (await pots.run((stored) => checkRemoved(stored, check.id), {
                done: potsCopy.checkRemoved,
                key: `check:${check.id}`,
              })) === "saved"
            }
          />
        );
    }
  })();
  // A sheet whose subject is gone, the start the other person made or a transfer no longer in
  // the history, is closed.
  if (open !== null && sheetShown === null) setOpen(null);

  return (
    <div ref={screenRef} className={styles.screen}>
      {heading}
      {status}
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

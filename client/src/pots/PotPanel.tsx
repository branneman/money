// A pot read, in the panel beside the table on a laptop and in the sheet on a phone, as What
// recurs reads a cost: what it holds; for Irregular costs what it is made of, each cost opening
// What recurs on it and one that counts nothing saying why, as What recurs does, and what its costs paid since the last money out of savings; and In and
// out, newest first, each draw opening Transactions on its transfer where the person reads it,
// and Which pot it came from, to change it; and, for a pot of their own, Edit and Close the pot.
import type { Draw, Pot } from "@money/shared";
import { useEffect, useRef, useState } from "react";

import { SaveStatus } from "../app/SaveStatus.tsx";
import type { Notice } from "../transactions/use-change-save.ts";
import { potsCopy } from "../copy.ts";
import controls from "../ui/controls.module.css";
import sheet from "../ui/Sheet.module.css";
import type { RecurList } from "../recurs/list.ts";
import { euros, nothingCounted } from "../recurs/words.ts";
import type { Side } from "../rules/RulePanel.tsx";
import type { PotEvent, PotLine } from "./holds.ts";
import { eventLine, paidSinceLine } from "./words.ts";
import type { PotNames } from "./words.ts";
import styles from "./Pots.module.css";

export type PotPanelActions = {
  // What recurs, on one of its costs.
  onOpenCost: (id: string) => void;
  // Whether the person reads the row a draw answers, and so can open it in Transactions.
  reads: (draw: Draw) => boolean;
  // Transactions, on the row a draw answers.
  onOpenDraw: (draw: Draw, date: string) => void;
  // Which pot it came from, on a draw, to change it.
  onChangeDraw: (draw: Draw, element: HTMLElement) => void;
  // Edit, in a sheet, for a pot of their own.
  onEdit: (pot: Pot, element: HTMLElement) => void;
  // Closes the pot; true when it was saved.
  onClosePot: (pot: Pot) => Promise<boolean>;
  busy: boolean;
  // Whether the last close of this pot was held back by the other person's newer version.
  againClose: boolean;
  // How the last save went, when the pot is read in a sheet, which hides the page's status.
  notice: Notice | null;
};

type PotRead = {
  line: PotLine;
  list: RecurList;
  paid: { since: string; total: number } | null;
  names: PotNames;
  today: string;
  actions: PotPanelActions;
};

const amountOrNothing = (cents: number | null): string => (cents === null ? "" : euros(cents));

function MadeUpOf({ list, actions }: { list: RecurList; actions: PotPanelActions }) {
  if (list.saved.length === 0) return null;
  return (
    <div className={styles.part}>
      <h3 className={styles.subheading}>{potsCopy.madeUpOf}</h3>
      <table className={styles.costs}>
        <thead>
          <tr>
            <th scope="col">{potsCopy.costHead}</th>
            <th scope="col" className={styles.number}>
              {potsCopy.yearHead}
            </th>
            <th scope="col" className={styles.number}>
              {potsCopy.monthHead}
            </th>
          </tr>
        </thead>
        <tbody>
          {list.saved.map((cost) => {
            // A ticked cost that counts nothing now says why, in the words What recurs uses.
            const missing = nothingCounted(cost);
            return (
              <tr key={cost.cost.id}>
                <th scope="row">
                  <button
                    type="button"
                    className={styles.nameKey}
                    onClick={() => actions.onOpenCost(cost.cost.id)}
                  >
                    {cost.cost.name}
                  </button>
                </th>
                {missing === null ? (
                  <>
                    <td className={styles.number}>{amountOrNothing(cost.year)}</td>
                    <td className={styles.number}>{amountOrNothing(cost.month)}</td>
                  </>
                ) : (
                  <td colSpan={2} className={styles.hint}>
                    {missing}
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
        <tfoot>
          <tr>
            <th scope="row">{potsCopy.together}</th>
            <td className={styles.number}>{euros(list.savedYear)}</td>
            <td className={styles.number}>{euros(list.savedMonth)}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  );
}

function InAndOut({ line, names, today, actions }: Omit<PotRead, "list" | "paid">) {
  const events = line.events.toReversed();
  return (
    <div className={styles.part}>
      <h3 className={styles.subheading}>{potsCopy.inAndOut}</h3>
      <ul className={styles.events}>
        {events.map((event: PotEvent, index) => {
          const words = eventLine(event, names, today);
          const { draw } = event;
          return (
            <li key={`${event.kind}-${event.date}-${String(index)}`} className={styles.event}>
              <span className={styles.eventDate}>{words.date}</span>
              {draw !== undefined && actions.reads(draw) ? (
                <button
                  type="button"
                  className={styles.linkKey}
                  aria-label={potsCopy.showDraw(words.what, words.date)}
                  onClick={() => actions.onOpenDraw(draw, event.date)}
                >
                  {words.what}
                </button>
              ) : (
                <span className={styles.eventWhat}>{words.what}</span>
              )}
              <span className={styles.number}>
                {words.amount}
                {draw === undefined ? null : (
                  <>
                    {" "}
                    <button
                      type="button"
                      className={styles.linkKey}
                      aria-label={potsCopy.changeDrawLabel(words.date)}
                      onClick={(e) => actions.onChangeDraw(draw, e.currentTarget)}
                    >
                      {potsCopy.changeDraw}
                    </button>
                  </>
                )}
              </span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// Edit, and Close the pot, which asks once more, saying where what it holds goes. Focus goes to
// the key that closes it, and back to Close the pot on Cancel.
function OwnKeys({ line, actions }: { line: PotLine; actions: PotPanelActions }) {
  const [closing, setClosing] = useState(false);
  const [backToKey, setBackToKey] = useState(false);
  const closeKey = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!backToKey) return;
    closeKey.current?.focus();
    setBackToKey(false);
  }, [backToKey]);
  const { pot } = line;
  if (closing)
    return (
      <div className={styles.part}>
        <p className={sheet.line}>{potsCopy.closeHelp(euros(line.holds))}</p>
        {actions.againClose ? <p className={sheet.hint}>{potsCopy.theirsEdit}</p> : null}
        <div className={sheet.actions}>
          <button
            type="button"
            className={`${controls.button} ${controls.primary}`}
            disabled={actions.busy}
            autoFocus
            onClick={() => void actions.onClosePot(pot)}
          >
            {actions.againClose ? potsCopy.applyAgain : potsCopy.closePot}
          </button>
          <button
            type="button"
            className={controls.button}
            onClick={() => {
              setClosing(false);
              setBackToKey(true);
            }}
          >
            {potsCopy.cancel}
          </button>
        </div>
        <SaveStatus
          message={actions.notice?.text ?? null}
          problem={actions.notice?.problem === true}
          reloadLabel={actions.notice?.reloadLabel ?? null}
        />
      </div>
    );
  return (
    <div className={sheet.actions}>
      <button
        type="button"
        className={controls.button}
        disabled={actions.busy}
        onClick={(event) => actions.onEdit(pot, event.currentTarget)}
      >
        {potsCopy.editPot}
      </button>
      <button
        ref={closeKey}
        type="button"
        className={controls.button}
        disabled={actions.busy}
        onClick={() => setClosing(true)}
      >
        {potsCopy.closePot}
      </button>
    </div>
  );
}

function PotBody({ line, list, paid, names, today, actions }: PotRead) {
  const paidLine = line.pot.kind === "irregular" ? paidSinceLine(paid) : null;
  return (
    <>
      <p className={styles.line}>{potsCopy.holds(euros(line.holds))}</p>
      {line.pot.kind === "irregular" ? <MadeUpOf list={list} actions={actions} /> : null}
      {paidLine === null ? null : <p className={styles.hint}>{paidLine}</p>}
      <InAndOut line={line} names={names} today={today} actions={actions} />
      {line.pot.kind === "own" ? <OwnKeys line={line} actions={actions} /> : null}
    </>
  );
}

// A pot read: where it belongs, its name and what the panel or the sheet holds.
export const potSide = (read: PotRead): Side => ({
  place: potsCopy.place,
  title: read.line.pot.name,
  actions: null,
  body: <PotBody key={read.line.pot.id} {...read} />,
  shows: read.line.pot.id,
  cancel: null,
});

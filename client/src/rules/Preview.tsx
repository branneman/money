// What a change to the rules moves, from which category to which, with counts; each move opens
// onto its transactions. The one-line summary is read out once it settles after a change.
// Anything more the change should say, such as a rule it would overlap, comes after the moves.
import type { Move } from "@money/shared";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { rulesCopy } from "../copy.ts";
import type { Household } from "../household.ts";
import { toggled } from "../transactions/selection.ts";
import controls from "../ui/controls.module.css";
import { MovedList } from "../ui/MovedList.tsx";
import styles from "./Rules.module.css";

// The transactions of one move shown at most, when it is opened.
const SHOWN = 50;
// How long the summary must stand still before it is read out.
const SETTLE_MS = 600;

const moveKey = (move: Move): string => JSON.stringify([move.from, move.to]);

export function Preview({
  moves,
  summary,
  nameOf,
  household,
  children,
}: {
  // Null while there is nothing to preview yet; the summary says why.
  moves: readonly Move[] | null;
  summary: string;
  nameOf: (category: string | null) => string;
  // Given, a household account is named by its key in the transactions, as the rule read names
  // it beside the list.
  household?: Household;
  children?: ReactNode;
}) {
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  // What a screen reader hears: the summary once it has stood still for a moment, so typing
  // is not read out keystroke by keystroke. Empty at first, so the first summary is heard too.
  const [heard, setHeard] = useState("");
  useEffect(() => {
    const timer = setTimeout(() => setHeard(summary), SETTLE_MS);
    return () => clearTimeout(timer);
  }, [summary]);
  return (
    <section className={styles.preview}>
      <h3 className={styles.previewHeading}>{rulesCopy.preview}</h3>
      <p className={styles.hint} aria-hidden="true">
        {summary}
      </p>
      <p className="visually-hidden" aria-live="polite">
        {heard}
      </p>
      {moves === null || moves.length === 0 ? null : (
        <ul className={styles.moves}>
          {moves.map((move) => {
            const key = moveKey(move);
            const open = opened.has(key);
            return (
              <li key={key} className={styles.move}>
                <span>
                  {rulesCopy.move(nameOf(move.from), nameOf(move.to), move.transactions.length)}
                </span>
                <button
                  type="button"
                  className={`${controls.button} ${controls.disclosure}`}
                  aria-expanded={open}
                  onClick={() => setOpened(toggled(opened, key))}
                >
                  {open ? rulesCopy.hide : rulesCopy.show}
                </button>
                {open ? (
                  <MovedList
                    transactions={move.transactions}
                    shown={SHOWN}
                    andMore={rulesCopy.andMore}
                    household={household}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {children}
    </section>
  );
}

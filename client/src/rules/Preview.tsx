// What a change to the rules moves, from which category to which, with counts; each move opens
// onto its transactions. The one-line summary is read out once it settles after a change.
import { identityOf } from "@money/shared";
import type { Move } from "@money/shared";
import { useEffect, useState } from "react";

import { rulesCopy, tableCopy } from "../copy.ts";
import { formatAmount } from "../format.ts";
import { toggled } from "../transactions/selection.ts";
import controls from "../ui/controls.module.css";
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
}: {
  // Null while there is nothing to preview yet; the summary says why.
  moves: readonly Move[] | null;
  summary: string;
  nameOf: (category: string | null) => string;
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
                  className={controls.button}
                  aria-expanded={open}
                  onClick={() => setOpened(toggled(opened, key))}
                >
                  {open ? rulesCopy.hide : rulesCopy.show}
                </button>
                {open ? (
                  <ul className={styles.moved}>
                    {move.transactions.slice(0, SHOWN).map((t) => (
                      <li key={identityOf(t)}>
                        {t.date}
                        {tableCopy.dot}
                        {t.counterparty_name ?? tableCopy.noCounterparty}
                        {tableCopy.dot}
                        <span className="tabular">{formatAmount(t.amount, t.currency)}</span>
                      </li>
                    ))}
                    {move.transactions.length > SHOWN ? (
                      <li>{rulesCopy.andMore(move.transactions.length - SHOWN)}</li>
                    ) : null}
                  </ul>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}

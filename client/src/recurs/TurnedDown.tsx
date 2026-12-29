// What was turned down, folded at the bottom, each with Bring back.
import { recursCopy } from "../copy.ts";
import controls from "../ui/controls.module.css";
import type { RecurList } from "./list.ts";
import styles from "./WhatRecurs.module.css";

export function TurnedDown({
  dismissed,
  busy,
  onBringBack,
}: {
  dismissed: RecurList["dismissed"];
  busy: boolean;
  onBringBack: (id: string) => void;
}) {
  if (dismissed.length === 0) return null;
  return (
    <details className={styles.turned}>
      <summary>{recursCopy.turnedDown(dismissed.length)}</summary>
      <ul className={styles.turnedList}>
        {dismissed.map(({ dismissal, label }) => (
          <li key={dismissal.id} className={styles.turnedRow}>
            <span className={styles.name}>{label === "" ? recursCopy.paymentsGone : label}</span>
            <button
              type="button"
              className={controls.button}
              disabled={busy}
              onClick={() => onBringBack(dismissal.id)}
            >
              {recursCopy.bringBack}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

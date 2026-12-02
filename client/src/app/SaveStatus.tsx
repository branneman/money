// The line under a screen's controls that says how a save went. It is always on the page, so
// a screen reader hears the words when they arrive; when the way on is to load the page
// again, it carries that button, and anything else the screen puts beside the words.
import type { ReactNode } from "react";

import controls from "../ui/controls.module.css";
import styles from "./SaveStatus.module.css";

export function SaveStatus({
  message,
  reloadLabel,
  children,
}: {
  message: string | null;
  // The label of the button that loads the page again, or null for no such button.
  reloadLabel: string | null;
  children?: ReactNode;
}) {
  return (
    <div className={styles.status} aria-live="polite">
      {message === null ? null : <p className={styles.message}>{message}</p>}
      {message !== null && reloadLabel !== null ? (
        <button type="button" className={controls.button} onClick={() => location.reload()}>
          {reloadLabel}
        </button>
      ) : null}
      {message === null ? null : children}
    </div>
  );
}

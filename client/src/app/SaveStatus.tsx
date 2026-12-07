// The line under a screen's controls that says how a save went. It is always on the page, so
// a screen reader hears the words when they arrive; when the way on is to load the page
// again, it carries that button, and anything else the screen puts beside the words. New
// words are scrolled into view, so a button they explain, such as "Apply again", is never
// seen without them.
import { useEffect, useRef } from "react";
import type { ReactNode } from "react";

import controls from "../ui/controls.module.css";
import styles from "./SaveStatus.module.css";

export function SaveStatus({
  message,
  problem,
  reloadLabel,
  children,
}: {
  message: string | null;
  // Whether the words are a problem that needs a hand, such as a failed save: the signal dot
  // goes before them.
  problem: boolean;
  // The label of the button that loads the page again, or null for no such button.
  reloadLabel: string | null;
  children?: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (message === null) return;
    const reduce = matchMedia("(prefers-reduced-motion: reduce)").matches;
    ref.current?.scrollIntoView({ block: "nearest", behavior: reduce ? "auto" : "smooth" });
  }, [message]);

  return (
    <div ref={ref} className={styles.status} aria-live="polite">
      {message === null ? null : (
        <p className={problem ? `${styles.message} ${styles.problem}` : styles.message}>
          {message}
        </p>
      )}
      {message !== null && reloadLabel !== null ? (
        <button type="button" className={controls.button} onClick={() => location.reload()}>
          {reloadLabel}
        </button>
      ) : null}
      {message === null ? null : children}
    </div>
  );
}

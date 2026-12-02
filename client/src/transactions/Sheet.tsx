// A sheet over the table: a modal <dialog>, so the page behind it is inert. Focus moves to
// its heading when it opens; Escape and the close button close it; once it is gone, focus
// goes back to whatever the screen says opened it.
import { useEffect, useId, useRef } from "react";
import type { ReactNode } from "react";

import { sheetCopy } from "../copy.ts";
import controls from "../ui/controls.module.css";
import styles from "./Sheet.module.css";

export function Sheet({
  title,
  onClose,
  returnFocus,
  children,
}: {
  title: string;
  onClose: () => void;
  // Called once the sheet has left the page, when the page behind it can take focus again.
  returnFocus: () => void;
  children: ReactNode;
}) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const headingId = useId();
  // The latest, for the cleanup, which runs with what the sheet was opened with otherwise.
  const returnRef = useRef(returnFocus);
  useEffect(() => {
    returnRef.current = returnFocus;
  });

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog === null) throw new Error("the sheet has no dialog");
    if (!dialog.open) dialog.showModal();
    headingRef.current?.focus();
    return () => {
      if (dialog.open) dialog.close();
      returnRef.current();
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className={styles.sheet}
      aria-labelledby={headingId}
      onCancel={(event) => {
        // Escape: the screen closes it, so what it shows and what the screen holds agree.
        event.preventDefault();
        onClose();
      }}
      // A browser may close it without asking (a second Escape, say): the screen follows. A
      // close event that arrives while it is open again is a late one, from a close that was
      // followed by a showModal (React's development mode runs the effect twice), and is not.
      onClose={() => {
        if (dialogRef.current?.open !== true) onClose();
      }}
    >
      <div className={styles.top}>
        <h2 id={headingId} ref={headingRef} tabIndex={-1} className={styles.title}>
          {title}
        </h2>
        <button type="button" className={controls.button} onClick={onClose}>
          {sheetCopy.close}
        </button>
      </div>
      <div className={styles.body}>{children}</div>
    </dialog>
  );
}

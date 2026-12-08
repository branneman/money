// A sheet over a screen: a modal <dialog>, so the page behind it is inert. Focus moves to
// its heading when it opens; Escape, the close button, a press on the backdrop and back
// close it; once it is gone, focus goes back to whatever the screen says opened it.
import { useEffect, useId, useRef } from "react";
import type { MouseEvent, ReactNode } from "react";

import { outsideBox } from "./backdrop.ts";
import { useBackCloses } from "./backCloses.ts";

import { sheetCopy } from "../copy.ts";
import controls from "./controls.module.css";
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
  // Whether the press now under way began on the backdrop. One that began in the sheet and
  // ended on the backdrop, a text selection dragged too far, say, does not close it.
  const pressedBackdrop = useRef(false);
  // The latest, for the cleanup, which runs with what the sheet was opened with otherwise.
  const returnRef = useRef(returnFocus);
  // Back, the phone's included, closes the sheet rather than leaving the screen under it.
  useBackCloses(true, onClose);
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
      onPointerDown={(event) => {
        pressedBackdrop.current = onBackdrop(event);
      }}
      onClick={(event) => {
        // The backdrop: the screen closes it, as for Escape.
        if (pressedBackdrop.current && onBackdrop(event)) onClose();
        pressedBackdrop.current = false;
      }}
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

// A press on the dialog itself, not on anything in it, and outside its box: the backdrop.
const onBackdrop = (event: MouseEvent<HTMLDialogElement>): boolean =>
  event.target === event.currentTarget &&
  outsideBox(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);

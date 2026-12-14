// A sheet over a screen: a modal <dialog>, so the page behind it is inert. Focus moves to
// its heading when it opens, and again when it is given something else to show; Escape, the
// close button, a press on the backdrop and back close it; once it is gone, focus goes back to
// whatever the screen says opened it. A sheet with no Close, whose own Cancel ends it, leaves
// a press on the backdrop alone, so a missed tap never throws away an edit.
import { useEffect, useId, useRef } from "react";
import type { MouseEvent, ReactNode } from "react";

import { outsideBox } from "./backdrop.ts";
import { useBackCloses } from "./backCloses.ts";

import { sheetCopy } from "../copy.ts";
import controls from "./controls.module.css";
import styles from "./Sheet.module.css";

export function Sheet({
  title,
  context,
  actions,
  shows,
  closable = true,
  onClose,
  returnFocus,
  children,
}: {
  title: string;
  // A line above the title, saying where what the sheet shows belongs.
  context?: string;
  // Keys for what the sheet shows, beside Close.
  actions?: ReactNode;
  // What the sheet shows, when that can change while it is open, as one rule leads to
  // another: on a change it goes back to its top, and focus to its heading.
  shows?: string;
  // Whether Close is offered beside the keys. A sheet whose keys end what it shows in a way of
  // their own, Cancel on an edit, has none, and a press on its backdrop does nothing; Escape
  // and back still call onClose.
  closable?: boolean;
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
  const shown = useRef(shows);
  useEffect(() => {
    if (shown.current === shows) return;
    shown.current = shows;
    dialogRef.current?.scrollTo({ top: 0 });
    headingRef.current?.focus();
  }, [shows]);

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
        // The backdrop: the screen closes it, as for Escape, unless it has no Close.
        if (closable && pressedBackdrop.current && onBackdrop(event)) onClose();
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
        <div className={styles.titles}>
          {context === undefined ? null : <p className={styles.context}>{context}</p>}
          <h2 id={headingId} ref={headingRef} tabIndex={-1} className={styles.title}>
            {title}
          </h2>
        </div>
        {actions}
        {closable ? (
          <button type="button" className={controls.button} onClick={onClose}>
            {sheetCopy.close}
          </button>
        ) : null}
      </div>
      <div className={styles.body}>{children}</div>
    </dialog>
  );
}

// A press on the dialog itself, not on anything in it, and outside its box: the backdrop.
const onBackdrop = (event: MouseEvent<HTMLDialogElement>): boolean =>
  event.target === event.currentTarget &&
  outsideBox(event.currentTarget.getBoundingClientRect(), event.clientX, event.clientY);

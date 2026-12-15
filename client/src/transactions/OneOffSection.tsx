// A transaction's mark as one-off, in its sheet. Unmarked, a button opens a note field to mark
// it with; marked, the mark itself, its note and who set it when, with a way to change the
// note and one to take the mark away. The field closes once its save has worked, and Escape
// in it closes only the field, never the sheet around it.
import type { OneOff } from "@money/shared";
import { useEffect, useId, useRef, useState } from "react";
import type { KeyboardEvent } from "react";

import { oneOffCopy, sheetCopy } from "../copy.ts";
import { formatDate } from "../format.ts";
import controls from "../ui/controls.module.css";
import styles from "../ui/Sheet.module.css";
import { noteOf } from "./one-offs.ts";

export function OneOffSection({
  mark,
  saving,
  onMark,
  onChangeNote,
  onUnmark,
}: {
  mark: OneOff | null;
  // Whether any save is on its way, so none is started beside it.
  saving: boolean;
  // Each answers whether the save worked.
  onMark: (note: string | null) => Promise<boolean>;
  onChangeNote: (note: string | null) => Promise<boolean>;
  onUnmark: () => Promise<boolean>;
}) {
  const id = useId();
  // The note as typed while the field is open; null while it is closed.
  const [text, setText] = useState<string | null>(null);
  // The button that opens the field, which focus goes back to when the field closes.
  const opener = useRef<HTMLButtonElement>(null);
  const wasOpen = useRef(false);
  // Set once the mark is taken away: the button that took it away is gone with the mark, so
  // focus goes to the one that marks again.
  const focusOpener = useRef(false);
  useEffect(() => {
    if (wasOpen.current && text === null) opener.current?.focus();
    wasOpen.current = text !== null;
  }, [text]);
  useEffect(() => {
    if (mark === null && focusOpener.current) {
      focusOpener.current = false;
      opener.current?.focus();
    }
  }, [mark]);

  const unmark = async (): Promise<void> => {
    if (await onUnmark()) focusOpener.current = true;
  };

  const save = async (): Promise<void> => {
    if (text === null || saving) return;
    const note = noteOf(text);
    const ok = mark === null ? await onMark(note) : await onChangeNote(note);
    if (ok) setText(null);
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>): void => {
    if (event.key === "Enter" && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void save();
    } else if (event.key === "Escape") {
      // Kept from the dialog, whose cancel would close the whole sheet.
      event.preventDefault();
      event.stopPropagation();
      if (!saving) setText(null);
    }
  };

  const field =
    text === null ? null : (
      <>
        <div className={styles.label}>
          <label htmlFor={`${id}-note`}>{oneOffCopy.note}</label>
          <input
            id={`${id}-note`}
            type="text"
            className={controls.field}
            value={text}
            maxLength={200}
            autoFocus
            onChange={(event) => setText(event.target.value)}
            onKeyDown={onKeyDown}
          />
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={`${controls.button} ${controls.primary}`}
            disabled={saving}
            onClick={() => void save()}
          >
            {mark === null ? oneOffCopy.confirm : oneOffCopy.save}
          </button>
          <button
            type="button"
            className={controls.button}
            disabled={saving}
            onClick={() => setText(null)}
          >
            {oneOffCopy.cancel}
          </button>
        </div>
      </>
    );

  if (mark === null)
    return (
      <section className={styles.section}>
        {field ?? (
          <div className={styles.actions}>
            <button
              ref={opener}
              type="button"
              className={controls.button}
              disabled={saving}
              onClick={() => setText("")}
            >
              {oneOffCopy.mark}
            </button>
          </div>
        )}
      </section>
    );

  return (
    <section className={styles.section}>
      <h3 className={styles.heading}>{oneOffCopy.heading}</h3>
      {mark.note === undefined ? null : <p className={styles.line}>{mark.note}</p>}
      <p className={styles.hint}>
        {oneOffCopy.markedBy(sheetCopy.owners([mark.by]), formatDate(mark.at.slice(0, 10)))}
      </p>
      {field ?? (
        <div className={styles.actions}>
          <button
            ref={opener}
            type="button"
            className={controls.button}
            disabled={saving}
            onClick={() => setText(mark.note ?? "")}
          >
            {oneOffCopy.changeNote}
          </button>
          <button
            type="button"
            className={controls.button}
            disabled={saving}
            onClick={() => void unmark()}
          >
            {oneOffCopy.unmark}
          </button>
        </div>
      )}
    </section>
  );
}

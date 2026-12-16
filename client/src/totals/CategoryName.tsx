// A category's name on Totals, and its description beside it when asked for. A mouse shows
// it while it rests on the name; a click, a tap or a key keeps it until the name is chosen
// again, or until anything else is: a press elsewhere, Escape, focus moving on, or a scroll
// or a resize, which would leave it behind. A screen reader hears the description with the
// name. A name without a description is only its name.
//
// The note is drawn in the top layer, as a popover, so the table's panel, which scrolls
// sideways, does not cut it off, and the row names that stay in place do not cover it.
import { useEffect, useLayoutEffect, useRef } from "react";
import type { RefObject } from "react";

import { placeNote } from "./note.ts";
import styles from "./Totals.module.css";

// How the note is shown: while the mouse rests on the name, or kept by choosing it.
export type NoteShown = "hover" | "kept";

// How long the mouse rests on a name before its note shows, so passing over the names on
// the way to an amount shows nothing.
const REST_MS = 300;

type Props = {
  name: string;
  description: string;
  shown: NoteShown | null;
  onShow: (how: NoteShown) => void;
  onHide: () => void;
};

export function CategoryName({ name, description, shown, onShow, onHide }: Props) {
  const nameRef = useRef<HTMLButtonElement>(null);
  const resting = useRef<number | null>(null);
  const stopResting = (): void => {
    if (resting.current === null) return;
    window.clearTimeout(resting.current);
    resting.current = null;
  };
  useEffect(
    () => () => {
      if (resting.current !== null) window.clearTimeout(resting.current);
    },
    [],
  );

  if (description === "") return name;
  return (
    <>
      <button
        ref={nameRef}
        type="button"
        className={styles.described}
        aria-description={description}
        onPointerEnter={(event) => {
          if (event.pointerType !== "mouse" || shown !== null) return;
          stopResting();
          resting.current = window.setTimeout(() => {
            resting.current = null;
            onShow("hover");
          }, REST_MS);
        }}
        onPointerLeave={(event) => {
          if (event.pointerType !== "mouse") return;
          stopResting();
          if (shown === "hover") onHide();
        }}
        onClick={() => {
          stopResting();
          if (shown === "kept") onHide();
          else onShow("kept");
        }}
        onBlur={() => {
          if (shown !== null) onHide();
        }}
      >
        {name}
      </button>
      {shown === null ? null : <Note name={nameRef} text={description} onHide={onHide} />}
    </>
  );
}

// The description, under its name or above it, kept inside the window. Its words are the
// name's description already, so a screen reader is not given them twice.
function Note({
  name,
  text,
  onHide,
}: {
  name: RefObject<HTMLButtonElement | null>;
  text: string;
  onHide: () => void;
}) {
  const noteRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const note = noteRef.current;
    const button = name.current;
    if (note === null || button === null) throw new Error("a category's note has no name");
    note.showPopover();
    const { top, bottom, left } = button.getBoundingClientRect();
    const root = document.documentElement;
    const at = placeNote(
      { top, bottom, left },
      { width: note.offsetWidth, height: note.offsetHeight },
      { width: root.clientWidth, height: root.clientHeight },
    );
    note.style.top = `${String(at.top)}px`;
    note.style.left = `${String(at.left)}px`;
    return () => {
      if (note.matches(":popover-open")) note.hidePopover();
    };
  }, [name, text]);

  useEffect(() => {
    const press = (event: PointerEvent): void => {
      const target = event.target;
      if (!(target instanceof Node)) return;
      if (name.current?.contains(target) === true) return;
      if (noteRef.current?.contains(target) === true) return;
      onHide();
    };
    const key = (event: KeyboardEvent): void => {
      if (event.key === "Escape") onHide();
    };
    document.addEventListener("pointerdown", press);
    document.addEventListener("keydown", key);
    document.addEventListener("scroll", onHide, { capture: true, passive: true });
    window.addEventListener("resize", onHide);
    return () => {
      document.removeEventListener("pointerdown", press);
      document.removeEventListener("keydown", key);
      document.removeEventListener("scroll", onHide, { capture: true });
      window.removeEventListener("resize", onHide);
    };
  }, [name, onHide]);

  return (
    <div ref={noteRef} popover="manual" aria-hidden="true" className={styles.note}>
      {text}
    </div>
  );
}

// The menu of the four screens. Links, so each has its own address and opens in a new tab
// when asked to; a plain click is the app's own. On a narrow bar the links sit behind a
// disclosure button; wide enough, they are always shown. The open menu closes on Escape,
// with focus back on its button, and on any change of screen, back and forward included.
import { useId, useRef, useState } from "react";
import type { KeyboardEvent, MouseEvent } from "react";

import { inboxCopy, labels } from "../copy.ts";
import { LOCALE } from "../format.ts";
import { pathOf } from "../router.ts";
import type { Screen } from "../router.ts";
import controls from "../ui/controls.module.css";
import styles from "./Menu.module.css";

const SCREENS: readonly { screen: Screen; label: string }[] = [
  { screen: "inbox", label: labels.inbox },
  { screen: "transactions", label: labels.transactions },
  { screen: "rules", label: labels.rules },
  { screen: "categories", label: labels.categories },
];

const isPlainClick = (event: MouseEvent): boolean =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export function Menu({
  screen,
  inboxLeft,
  onNavigate,
}: {
  screen: Screen;
  // What is left to categorise, shown after "Inbox" with a signal dot; nothing when it is
  // nought, or null while there is nothing to count.
  inboxLeft: number | null;
  onNavigate: (screen: Screen) => void;
}) {
  const [open, setOpen] = useState(false);
  // A change of screen closes the menu, adjusted while rendering rather than in an effect.
  const [shownFor, setShownFor] = useState(screen);
  if (shownFor !== screen) {
    setShownFor(screen);
    setOpen(false);
  }
  const navId = useId();
  const toggle = useRef<HTMLButtonElement>(null);

  const onKeyDown = (event: KeyboardEvent): void => {
    if (event.key !== "Escape" || !open) return;
    event.preventDefault();
    setOpen(false);
    toggle.current?.focus();
  };

  return (
    <div className={styles.menu} onKeyDown={onKeyDown}>
      <button
        ref={toggle}
        type="button"
        className={`${controls.barKey} ${styles.toggle}`}
        aria-expanded={open}
        aria-controls={navId}
        onClick={() => {
          setOpen(!open);
        }}
      >
        {/* Three lines, where the word would be worse; the word is still its name. */}
        <svg className={styles.lines} viewBox="0 0 16 12" aria-hidden="true" focusable="false">
          <path d="M1 1h14M1 6h14M1 11h14" />
        </svg>
        <span className="visually-hidden">{labels.menu}</span>
      </button>
      <nav id={navId} aria-label={labels.screens} className={open ? styles.nav : styles.closed}>
        <ul className={styles.list}>
          {SCREENS.map(({ screen: target, label }) => (
            <li key={target}>
              <a
                href={pathOf(target)}
                className={`${controls.barKey} ${styles.link}`}
                aria-current={target === screen ? "page" : undefined}
                onClick={(event) => {
                  if (!isPlainClick(event)) return;
                  event.preventDefault();
                  setOpen(false);
                  onNavigate(target);
                }}
              >
                {label}
                {target === "inbox" && inboxLeft !== null && inboxLeft > 0 ? (
                  <>
                    <span className={styles.count} aria-hidden="true">
                      {inboxLeft.toLocaleString(LOCALE)}
                    </span>
                    <span className="visually-hidden">
                      {inboxCopy.menuLeft(inboxLeft.toLocaleString(LOCALE))}
                    </span>
                  </>
                ) : null}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

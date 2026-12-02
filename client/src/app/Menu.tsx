// The menu of the four screens. Links, so each has its own address and opens in a new tab
// when asked to; a plain click is the app's own. On a narrow bar the links sit behind a
// disclosure button; wide enough, they are always shown.
import { useId, useState } from "react";
import type { MouseEvent } from "react";

import { labels } from "../copy.ts";
import { pathOf } from "../router.ts";
import type { Screen } from "../router.ts";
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
  onNavigate,
}: {
  screen: Screen;
  onNavigate: (screen: Screen) => void;
}) {
  const [open, setOpen] = useState(false);
  const navId = useId();

  return (
    <div className={styles.menu}>
      <button
        type="button"
        className={styles.toggle}
        aria-expanded={open}
        aria-controls={navId}
        onClick={() => {
          setOpen(!open);
        }}
      >
        {labels.menu}
      </button>
      <nav id={navId} aria-label={labels.screens} className={open ? styles.nav : styles.closed}>
        <ul className={styles.list}>
          {SCREENS.map(({ screen: target, label }) => (
            <li key={target}>
              <a
                href={pathOf(target)}
                className={styles.link}
                aria-current={target === screen ? "page" : undefined}
                onClick={(event) => {
                  if (!isPlainClick(event)) return;
                  event.preventDefault();
                  setOpen(false);
                  onNavigate(target);
                }}
              >
                {label}
              </a>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}

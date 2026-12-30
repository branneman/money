// The menu of the ten screens, and what is the person's own: their name, the theme and
// logout. The screens are links, so each has its own address and opens in a new tab when
// asked to; a plain click is the app's own. On a narrow bar both wait behind a disclosure
// button, the screens first, then a rule, then the person's own, with the rest of the app
// dimmed behind; wide enough, the screens are shown under the bar and the person's own on
// it. The open menu closes on Escape and on a press on what is dimmed, with focus back on
// its button, on back, and on any change of screen, back and forward included.
import { useEffect, useId, useRef, useState } from "react";
import type { MouseEvent, ReactNode } from "react";

import { inboxCopy, labels, potsCopy, recursCopy, rulesCopy } from "../copy.ts";
import { formatCount } from "../format.ts";
import { placeOfScreen, urlOf } from "../router.ts";
import type { Place, Screen } from "../router.ts";
import { useBackCloses } from "../ui/backCloses.ts";
import controls from "../ui/controls.module.css";
import styles from "./Menu.module.css";

const SCREENS: readonly { screen: Screen; label: string }[] = [
  { screen: "inbox", label: labels.inbox },
  { screen: "transactions", label: labels.transactions },
  { screen: "rules", label: labels.rules },
  { screen: "categories", label: labels.categories },
  { screen: "totals", label: labels.totals },
  { screen: "wall-chart", label: labels.wallChart },
  { screen: "income", label: labels.income },
  { screen: "trips", label: labels.trips },
  { screen: "what-recurs", label: labels.whatRecurs },
  { screen: "pots", label: labels.pots },
];

const isPlainClick = (event: MouseEvent): boolean =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export function Menu({
  screen,
  inboxLeft,
  rulesOverlapping,
  recursFound,
  potsWaiting,
  onNavigate,
  account,
  logout,
}: {
  screen: Screen;
  // What is left to categorise, shown after "Inbox" with a signal dot; nothing when it is
  // nought, or null while there is nothing to count.
  inboxLeft: number | null;
  // How many pairs of Common rules share transactions, shown after "Rules" with a signal
  // dot; nothing when it is nought, or null while there is nothing to count.
  rulesOverlapping: number | null;
  // How many costs are found in the history and not yet answered, shown after "What recurs"
  // with a signal dot; nothing when it is nought, or null while there is nothing to count.
  recursFound: number | null;
  // How many movements out of savings wait on a pot, shown after "Pots" with a signal dot;
  // nothing when it is nought, or null while there is nothing to count.
  potsWaiting: number | null;
  // A new entry for the screen, as the app's navigate makes.
  onNavigate: (place: Place) => void;
  // The person's name, the theme control and logout.
  account: ReactNode;
  // Logout, which comes after Settings.
  logout: ReactNode;
}) {
  const [open, setOpen] = useState(false);
  // A change of screen closes the menu, adjusted while rendering rather than in an effect.
  const [shownFor, setShownFor] = useState(screen);
  if (shownFor !== screen) {
    setShownFor(screen);
    setOpen(false);
  }
  const panelId = useId();
  const toggle = useRef<HTMLButtonElement>(null);

  const closeToToggle = (): void => {
    setOpen(false);
    toggle.current?.focus();
  };

  useBackCloses(open, () => {
    setOpen(false);
  });

  // Escape, wherever focus is: on what is dimmed it may be nowhere in the menu.
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (event: KeyboardEvent): void => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setOpen(false);
      toggle.current?.focus();
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  // A screen's link: its own address, opened in a new tab when asked; a plain click is the
  // app's own, and on the screen already shown it only closes the menu.
  const linkTo = (target: Screen) => ({
    href: urlOf(placeOfScreen(target)),
    className: `${controls.barKey} ${styles.link}`,
    "aria-current": target === screen ? ("page" as const) : undefined,
    onClick: (event: MouseEvent) => {
      if (!isPlainClick(event)) return;
      event.preventDefault();
      setOpen(false);
      if (target !== screen) onNavigate(placeOfScreen(target));
    },
  });

  return (
    <div className={styles.menu}>
      <button
        ref={toggle}
        type="button"
        className={`${controls.barKey} ${styles.toggle}`}
        aria-expanded={open}
        aria-controls={panelId}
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
      {/* What is dimmed: a press on it closes the menu. Not a control of its own, since
          Escape and the button do the same for those who cannot see it. */}
      {open ? <div className={styles.scrim} aria-hidden="true" onClick={closeToToggle} /> : null}
      <div id={panelId} className={open ? styles.panel : styles.closed}>
        <nav aria-label={labels.screens} className={styles.nav}>
          <ul className={styles.list}>
            {SCREENS.map(({ screen: target, label }) => (
              <li key={target}>
                <a {...linkTo(target)}>
                  {label}
                  {target === "inbox" && inboxLeft !== null && inboxLeft > 0 ? (
                    <>
                      <span className={styles.count} aria-hidden="true">
                        {formatCount(inboxLeft)}
                      </span>
                      <span className="visually-hidden">
                        {inboxCopy.menuLeft(formatCount(inboxLeft))}
                      </span>
                    </>
                  ) : null}
                  {target === "rules" && rulesOverlapping !== null && rulesOverlapping > 0 ? (
                    <>
                      <span className={styles.count} aria-hidden="true">
                        {formatCount(rulesOverlapping)}
                      </span>
                      <span className="visually-hidden">
                        {rulesCopy.overlapping(formatCount(rulesOverlapping))}
                      </span>
                    </>
                  ) : null}
                  {target === "what-recurs" && recursFound !== null && recursFound > 0 ? (
                    <>
                      <span className={styles.count} aria-hidden="true">
                        {formatCount(recursFound)}
                      </span>
                      <span className="visually-hidden">
                        {recursCopy.menuFound(formatCount(recursFound))}
                      </span>
                    </>
                  ) : null}
                  {target === "pots" && potsWaiting !== null && potsWaiting > 0 ? (
                    <>
                      <span className={styles.count} aria-hidden="true">
                        {formatCount(potsWaiting)}
                      </span>
                      <span className="visually-hidden">
                        {potsCopy.menuWaiting(formatCount(potsWaiting))}
                      </span>
                    </>
                  ) : null}
                </a>
              </li>
            ))}
          </ul>
        </nav>
        <div className={styles.account}>
          {account}
          <a {...linkTo("settings")}>{labels.settings}</a>
          {logout}
        </div>
      </div>
    </div>
  );
}

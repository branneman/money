// The top bar: the mark and the lens slot, then the person's name, the theme control and
// logout, and below them the menu of screens. Where the bar is narrow it is one row, the
// mark, the lens slot and the menu's button, and the name, theme and logout wait in the
// menu, under the screens.
import { useState } from "react";
import type { ReactNode } from "react";

import type { LogoutResult } from "../api.ts";
import { Menu } from "../app/Menu.tsx";
import { copy, labels } from "../copy.ts";
import type { Place, Screen } from "../router.ts";
import { ThemeControl } from "../theme/ThemeControl.tsx";
import controls from "../ui/controls.module.css";
import { LensSlot } from "./LensSlot.tsx";
import { Mark } from "./Mark.tsx";
import styles from "./TopBar.module.css";

export function TopBar({
  person,
  lensSwitch,
  screen,
  inboxLeft,
  rulesOverlapping,
  recursFound,
  potsWaiting,
  onNavigate,
  onLogOut,
}: {
  person: string;
  lensSwitch: ReactNode;
  screen: Screen;
  // What is left to categorise in the lens, or null while there is nothing to count.
  inboxLeft: number | null;
  // How many pairs of Common rules overlap, or null while there is nothing to count.
  rulesOverlapping: number | null;
  // How many costs are found and not yet answered, or null while there is nothing to count.
  recursFound: number | null;
  // How many movements out of savings wait on a pot, or null while there is nothing to count.
  potsWaiting: number | null;
  onNavigate: (place: Place) => void;
  onLogOut: () => Promise<LogoutResult>;
}) {
  // While a logout is on its way the button is disabled, so it is sent once. If the server
  // cannot be reached, the person stays signed in, the bar says so, and the button is
  // usable again; trying again clears the message.
  const [logout, setLogout] = useState<"idle" | "leaving" | "failed">("idle");

  const logOut = async (): Promise<void> => {
    if (logout === "leaving") return;
    setLogout("leaving");
    const result = await onLogOut();
    // Any other answer has left this page.
    if (result.kind === "unavailable") setLogout("failed");
  };

  return (
    <header className={styles.frame}>
      <div className={styles.bar}>
        <Mark />
        <LensSlot>{lensSwitch}</LensSlot>
      </div>
      <Menu
        screen={screen}
        inboxLeft={inboxLeft}
        rulesOverlapping={rulesOverlapping}
        recursFound={recursFound}
        potsWaiting={potsWaiting}
        onNavigate={onNavigate}
        account={
          <>
            {/* The configuration's key, a first name in lowercase: CSS capitalises it. */}
            <span className={styles.name}>{person}</span>
            <ThemeControl />
          </>
        }
        logout={
          <button
            type="button"
            className={controls.barKey}
            disabled={logout === "leaving"}
            onClick={() => {
              void logOut();
            }}
          >
            {labels.logOut}
          </button>
        }
      />
      {/* Always mounted, so a screen reader hears the message when it appears. */}
      <p className={styles.status} aria-live="polite">
        {logout === "failed" ? copy.unavailable : null}
      </p>
    </header>
  );
}

// The top bar, from left to right: the lens slot, the person's name, the theme control and
// logout, and below them the menu of screens.
import { useState } from "react";
import type { ReactNode } from "react";

import type { LogoutResult } from "../api.ts";
import { Menu } from "../app/Menu.tsx";
import { copy, labels } from "../copy.ts";
import type { Screen } from "../router.ts";
import { ThemeControl } from "../theme/ThemeControl.tsx";
import controls from "../ui/controls.module.css";
import { LensSlot } from "./LensSlot.tsx";
import styles from "./TopBar.module.css";

export function TopBar({
  person,
  lensSwitch,
  screen,
  onNavigate,
  onLogOut,
}: {
  person: string;
  lensSwitch: ReactNode;
  screen: Screen;
  onNavigate: (screen: Screen) => void;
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
    <div className={styles.frame}>
      <header className={styles.bar}>
        <LensSlot>{lensSwitch}</LensSlot>
        {/* The configuration's key, a first name in lowercase: CSS capitalises it. */}
        <span className={styles.name}>{person}</span>
        <ThemeControl />
        <button
          type="button"
          className={controls.button}
          disabled={logout === "leaving"}
          onClick={() => {
            void logOut();
          }}
        >
          {labels.logOut}
        </button>
      </header>
      <Menu screen={screen} onNavigate={onNavigate} />
      {/* Always mounted, so a screen reader hears the message when it appears. */}
      <p className={styles.status} aria-live="polite">
        {logout === "failed" ? copy.unavailable : null}
      </p>
    </div>
  );
}

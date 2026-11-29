// The top bar, from left to right: the lens slot, the person's name, the theme control and
// logout.
import { useState } from "react";

import { labels } from "../copy.ts";
import { ThemeControl } from "../theme/ThemeControl.tsx";
import controls from "../ui/controls.module.css";
import { LensSlot } from "./LensSlot.tsx";
import styles from "./TopBar.module.css";

export function TopBar({ person, onLogOut }: { person: string; onLogOut: () => Promise<void> }) {
  // While a logout is on its way the button is disabled, so it is sent once. If the server
  // cannot be reached, the person stays signed in and the button is usable again.
  const [leaving, setLeaving] = useState(false);

  const logOut = async (): Promise<void> => {
    if (leaving) return;
    setLeaving(true);
    await onLogOut();
    setLeaving(false);
  };

  return (
    <div className={styles.frame}>
      <header className={styles.bar}>
        <LensSlot />
        {/* The configuration's key, a first name in lowercase: CSS capitalises it. */}
        <span className={styles.name}>{person}</span>
        <ThemeControl />
        <button
          type="button"
          className={controls.button}
          disabled={leaving}
          onClick={() => {
            void logOut();
          }}
        >
          {labels.logOut}
        </button>
      </header>
    </div>
  );
}

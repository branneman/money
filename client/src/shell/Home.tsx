// The page behind the login: the top bar, and a main area with a heading only a screen
// reader hears, and one line, until the screens come.
import type { RefObject } from "react";

import type { LogoutResult } from "../api.ts";
import { copy, labels } from "../copy.ts";
import styles from "./Home.module.css";
import { TopBar } from "./TopBar.tsx";

export function Home({
  person,
  onLogOut,
  headingRef,
}: {
  person: string;
  onLogOut: () => Promise<LogoutResult>;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  return (
    <>
      <TopBar person={person} onLogOut={onLogOut} />
      <main className={styles.main}>
        {/* Not drawn: the top bar already says where this is. A screen reader hears it
            when focus arrives after a login. */}
        <h1 ref={headingRef} tabIndex={-1} className="visually-hidden">
          {labels.home}
        </h1>
        <p className={styles.line}>{copy.screensComing}</p>
      </main>
    </>
  );
}

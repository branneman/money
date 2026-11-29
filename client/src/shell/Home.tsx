// The page behind the login: the top bar, and an empty main area until the screens come.
import type { LogoutResult } from "../api.ts";
import { copy } from "../copy.ts";
import styles from "./Home.module.css";
import { TopBar } from "./TopBar.tsx";

export function Home({
  person,
  onLogOut,
}: {
  person: string;
  onLogOut: () => Promise<LogoutResult>;
}) {
  return (
    <>
      <TopBar person={person} onLogOut={onLogOut} />
      <main className={styles.main}>
        <p className={styles.line}>{copy.screensComing}</p>
      </main>
    </>
  );
}

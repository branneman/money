// The unavailable page: one line and a button to try again. The shell shows it when the
// session cannot be asked for, the app when the data cannot.
//
// Just after a release, this page may be the old page talking to a new server, which can
// answer in a shape the old page does not read: trying again would fail the same way for
// ever. So the page asks whether there has been a release when it is shown and when it comes
// back into view, and loads itself again if there has (../fresh.ts). Nothing is held here
// that a reload would lose.
import { useEffect } from "react";
import type { RefObject } from "react";

import type { Api } from "../api.ts";
import { copy, labels } from "../copy.ts";
import { assetsIn, isNewRelease } from "../fresh.ts";
import controls from "../ui/controls.module.css";
import styles from "./Shell.module.css";

export function Unavailable({
  api,
  headingRef,
  onRetry,
}: {
  api: Api;
  headingRef: RefObject<HTMLHeadingElement | null>;
  onRetry: () => void;
}) {
  useEffect(() => {
    // The whole document, as index.html is read whole: the main script is in <body>.
    const running = assetsIn(document.documentElement.outerHTML);
    let current = true;
    const check = (): void => {
      void api.servedAssets().then((served) => {
        if (current && isNewRelease(running, served)) location.reload();
      });
    };
    const onVisibility = (): void => {
      if (document.visibilityState === "visible") check();
    };
    check();
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      current = false;
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [api]);

  return (
    <main className={styles.centred}>
      <div className={styles.stack}>
        {/* The line is the heading, so focus on it reads the whole of it. A live region
            mounted with its text already in it is not announced by most screen readers. */}
        <h1 ref={headingRef} tabIndex={-1} className={styles.line}>
          {copy.unavailable}
        </h1>
        <button type="button" className={controls.button} onClick={onRetry}>
          {labels.retry}
        </button>
      </div>
    </main>
  );
}

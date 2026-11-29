// The app: which of its four states it is in, and the page each one shows. The API is
// passed in, made once in main.tsx.
import { useEffect, useReducer, useRef } from "react";

import type { Api, LogoutResult, SessionResult } from "../api.ts";
import { copy, labels } from "../copy.ts";
import { Login } from "../login/Login.tsx";
import controls from "../ui/controls.module.css";
import { Home } from "./Home.tsx";
import styles from "./Shell.module.css";
import { focusesHeading, shellReducer } from "./state.ts";

export function Shell({ api }: { api: Api }) {
  const [state, dispatch] = useReducer(shellReducer, { kind: "loading" });
  // Every page has an <h1>, held here, and focusable by script only.
  const heading = useRef<HTMLHeadingElement>(null);
  const pageShown = useRef(false);

  // After a change of page, focus goes to the new page's heading; state.ts says when and
  // why. Effects run after the page is in the DOM, so the ref holds its heading.
  useEffect(() => {
    if (focusesHeading(pageShown.current, state.kind)) {
      if (heading.current === null) throw new Error(`the ${state.kind} page has no heading`);
      heading.current.focus();
    }
    if (state.kind !== "loading") pageShown.current = true;
  }, [state.kind]);

  // Loading asks the server for the session: on the first render, and after every retry.
  // An answer that arrives after the shell has moved on, or after it is gone, is dropped.
  useEffect(() => {
    if (state.kind !== "loading") return;
    let current = true;
    void api.session().then((result) => {
      if (current) dispatch({ kind: "session", result });
    });
    return () => {
      current = false;
    };
  }, [api, state.kind]);

  // After a login the cookie is the server's to read, so the shell asks it again. The
  // login page is told the answer too: signed out there means the cookie was not kept.
  const signedIn = async (): Promise<SessionResult> => {
    const result = await api.session();
    dispatch({ kind: "session", result });
    return result;
  };

  switch (state.kind) {
    case "loading":
      return <main className={styles.centred} aria-busy="true" />;
    case "unavailable":
      return (
        <main className={styles.centred}>
          <div className={styles.stack}>
            {/* The line is the heading, so focus on it reads the whole of it. A live region
                mounted with its text already in it is not announced by most screen readers. */}
            <h1 ref={heading} tabIndex={-1} className={styles.line}>
              {copy.unavailable}
            </h1>
            <button
              type="button"
              className={controls.button}
              onClick={() => {
                dispatch({ kind: "retry" });
              }}
            >
              {labels.retry}
            </button>
          </div>
        </main>
      );
    case "signed-out":
      return <Login api={api} onSignedIn={signedIn} headingRef={heading} />;
    case "signed-in": {
      const { csrf, person } = state.session;
      const logOut = async (): Promise<LogoutResult> => {
        const result = await api.logout(csrf);
        // Logged out, or already: either way the login page. Unreachable: still signed in,
        // and the top bar says so.
        if (result.kind !== "unavailable") dispatch({ kind: "signed-out" });
        return result;
      };
      return <Home person={person} onLogOut={logOut} headingRef={heading} />;
    }
  }
}

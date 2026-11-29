// The app: which of its four states it is in, and the page each one shows. The API is
// passed in, made once in main.tsx.
import { useEffect, useReducer } from "react";

import type { Api } from "../api.ts";
import { copy, labels } from "../copy.ts";
import { Login } from "../login/Login.tsx";
import controls from "../ui/controls.module.css";
import { Home } from "./Home.tsx";
import styles from "./Shell.module.css";
import { shellReducer } from "./state.ts";

export function Shell({ api }: { api: Api }) {
  const [state, dispatch] = useReducer(shellReducer, { kind: "loading" });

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

  // After a login the cookie is the server's to read, so the shell asks it again.
  const signedIn = async (): Promise<void> => {
    dispatch({ kind: "session", result: await api.session() });
  };

  switch (state.kind) {
    case "loading":
      return <main className={styles.centred} aria-busy="true" />;
    case "unavailable":
      return (
        <main className={styles.centred}>
          <div className={styles.stack}>
            <p aria-live="polite">{copy.unavailable}</p>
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
      return <Login api={api} onSignedIn={signedIn} />;
    case "signed-in": {
      const { csrf, person } = state.session;
      const logOut = async (): Promise<void> => {
        const result = await api.logout(csrf);
        // Logged out, or already: either way the login page. Unreachable: still signed in.
        if (result.kind !== "unavailable") dispatch({ kind: "signed-out" });
      };
      return <Home person={person} onLogOut={logOut} />;
    }
  }
}

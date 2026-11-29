// The login page. Submitting is a fetch, not a form post: the server takes JSON only.
import { useId, useReducer, useRef } from "react";
import type { FormEvent, RefObject } from "react";

import type { Api, SessionResult } from "../api.ts";
import { labels, messageOf } from "../copy.ts";
import controls from "../ui/controls.module.css";
import { canSubmit, formReducer } from "./form.ts";
import styles from "./Login.module.css";

// A form field's text, as the browser holds it. An input always gives a string.
const textOf = (data: FormData, name: string): string => {
  const value = data.get(name);
  if (typeof value !== "string") throw new Error(`the login form has no text field ${name}`);
  return value;
};

export function Login({
  api,
  onSignedIn,
  headingRef,
}: {
  api: Api;
  onSignedIn: () => Promise<SessionResult>;
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const [state, dispatch] = useReducer(formReducer, { status: "idle" });
  // Set the moment a login is sent. Two submits dispatched in one task both see the state
  // of the last render, so canSubmit alone would let both through; this flag does not wait
  // for a render.
  const sending = useRef(false);
  const id = useId();
  const message = messageOf(state);

  const send = async (username: string, password: string): Promise<void> => {
    sending.current = true;
    dispatch({ kind: "submit" });
    try {
      const result = await api.login(username, password);
      dispatch({ kind: "result", result });
      if (result.kind !== "ok") return;
      // The form stays closed while the shell asks for the session. With one, the shell
      // leaves this page; without one, the form says why.
      dispatch({ kind: "session", result: await onSignedIn() });
    } finally {
      sending.current = false;
    }
  };

  const submit = (event: FormEvent<HTMLFormElement>): void => {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const username = textOf(data, "username");
    const password = textOf(data, "password");
    // A second Enter, or a password manager's own submit, while one is on its way.
    if (sending.current || !canSubmit(state, username, password)) return;
    void send(username, password);
  };

  return (
    <main className={styles.page}>
      {/* method="post" only so that a submit the script never saw could not put the
          password in the address; the script always prevents it. */}
      <form
        className={styles.form}
        method="post"
        aria-labelledby={`${id}-heading`}
        onSubmit={submit}
        onChange={() => {
          dispatch({ kind: "edit" });
        }}
      >
        <h1 id={`${id}-heading`} ref={headingRef} tabIndex={-1} className={styles.heading}>
          {labels.logIn}
        </h1>
        <div className={styles.field}>
          <label htmlFor={`${id}-username`}>{labels.username}</label>
          <input
            id={`${id}-username`}
            className={controls.field}
            name="username"
            type="text"
            autoComplete="username"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            required
          />
        </div>
        <div className={styles.field}>
          <label htmlFor={`${id}-password`}>{labels.password}</label>
          <input
            id={`${id}-password`}
            className={controls.field}
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </div>
        <p className={styles.message} aria-live="polite">
          {message}
        </p>
        <button
          type="submit"
          className={`${controls.button} ${controls.primary}`}
          disabled={state.status === "submitting"}
        >
          {labels.logIn}
        </button>
      </form>
    </main>
  );
}

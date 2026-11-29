// The login form's state: whether a login is on its way, and what the last answer was.
// Pure, so Node tests it; the words for each answer are in copy.ts.
import type { LoginResult, SessionResult } from "../api.ts";

export type FormState =
  | { status: "idle" }
  | { status: "submitting" }
  | { status: "refused" }
  | { status: "limited"; retryAfter: number | null }
  | { status: "unavailable" }
  // The login went through, and the session check after it found no session: the
  // browser did not keep the cookie.
  | { status: "not-kept" };

// A login's answer is "result"; an ok is followed by the shell's session check, "session".
export type FormEvent =
  | { kind: "submit" }
  | { kind: "result"; result: LoginResult }
  | { kind: "session"; result: SessionResult }
  | { kind: "edit" };

const fromResult = (result: LoginResult): FormState => {
  switch (result.kind) {
    // Still on its way: the shell now asks for the session, and the form stays closed
    // until that answers.
    case "ok":
      return { status: "submitting" };
    case "refused":
      return { status: "refused" };
    case "limited":
      return { status: "limited", retryAfter: result.retryAfter };
    case "unavailable":
      return { status: "unavailable" };
  }
};

const fromSession = (result: SessionResult): FormState => {
  switch (result.kind) {
    // The shell leaves this page.
    case "signed-in":
      return { status: "idle" };
    case "signed-out":
      return { status: "not-kept" };
    case "unavailable":
      return { status: "unavailable" };
  }
};

export const formReducer = (state: FormState, event: FormEvent): FormState => {
  switch (event.kind) {
    // One login at a time: a second Enter, or a password manager's own submit, while one
    // is on its way changes nothing.
    case "submit":
      return state.status === "submitting" ? state : { status: "submitting" };
    case "result":
      return fromResult(event.result);
    // Only the check after a login is the form's to show.
    case "session":
      return state.status === "submitting" ? fromSession(event.result) : state;
    // Typing clears the last answer's message. While a login is on its way there is none
    // to clear, and the form must stay closed to a second one.
    case "edit":
      return state.status === "idle" || state.status === "submitting" ? state : { status: "idle" };
  }
};

// Whether a submit should send a login. The component asks before every call to the API.
export const canSubmit = (state: FormState, username: string, password: string): boolean =>
  state.status !== "submitting" && username !== "" && password !== "";

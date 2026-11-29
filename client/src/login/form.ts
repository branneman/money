// The login form's state: whether a login is on its way, and what the last answer was.
// Pure, so Node tests it; the words for each answer are in copy.ts.
import type { LoginResult } from "../api.ts";

export type FormState =
  | { status: "idle" }
  | { status: "submitting" }
  | { status: "refused" }
  | { status: "limited"; retryAfter: number | null }
  | { status: "unavailable" };

export type FormEvent =
  { kind: "submit" } | { kind: "result"; result: LoginResult } | { kind: "edit" };

const fromResult = (result: LoginResult): FormState => {
  switch (result.kind) {
    // The shell takes over from here: it asks for the session and leaves this page.
    case "ok":
      return { status: "idle" };
    case "refused":
      return { status: "refused" };
    case "limited":
      return { status: "limited", retryAfter: result.retryAfter };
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
    // Typing clears the last answer's message. While a login is on its way there is none
    // to clear, and the form must stay closed to a second one.
    case "edit":
      return state.status === "idle" || state.status === "submitting" ? state : { status: "idle" };
  }
};

// Whether a submit should send a login. The component asks before every call to the API.
export const canSubmit = (state: FormState, username: string, password: string): boolean =>
  state.status !== "submitting" && username !== "" && password !== "";

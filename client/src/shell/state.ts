// What the shell shows, and how it moves between its four states. Pure, so Node tests it.
//
// Loading is where every page load starts, and where a retry goes. A server that cannot
// answer /api/session is "unavailable", never "signed-out": a login against a server that
// cannot serve would only fail.
import type { Session, SessionResult } from "../api.ts";

export type ShellState =
  | { kind: "loading" }
  | { kind: "unavailable" }
  | { kind: "signed-out" }
  | { kind: "signed-in"; session: Session };

export type ShellEvent =
  { kind: "session"; result: SessionResult } | { kind: "signed-out" } | { kind: "retry" };

const fromSession = (result: SessionResult): ShellState => {
  switch (result.kind) {
    case "signed-in":
      return { kind: "signed-in", session: result.session };
    case "signed-out":
      return { kind: "signed-out" };
    case "unavailable":
      return { kind: "unavailable" };
  }
};

export const shellReducer = (state: ShellState, event: ShellEvent): ShellState => {
  switch (event.kind) {
    // The server's answer is the truth, whatever the shell showed before: after a login
    // the shell asks again, since the cookie is the server's to read.
    case "session":
      return fromSession(event.result);
    case "signed-out":
      return { kind: "signed-out" };
    // Only an unavailable shell has a retry to offer.
    case "retry":
      return state.kind === "unavailable" ? { kind: "loading" } : state;
  }
};

// Whether arriving at a state should move focus to its page's heading. After a login, a
// logout or a retry, the control that had focus is gone and focus falls to the body, so a
// screen reader would say nothing; on the heading, it reads the new page's name. The first
// page of a load is left alone: the browser and the screen reader start a page themselves.
// Loading has no heading.
export const focusesHeading = (pageShownBefore: boolean, next: ShellState["kind"]): boolean =>
  pageShownBefore && next !== "loading";

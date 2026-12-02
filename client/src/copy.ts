// Every word the app shows, in one place. Placeholder copy, for the UX work to replace.
//
// build.ts runs in Node and takes the <noscript> line from here, so this file imports
// nothing but types.
import type { FormState } from "./login/form.ts";

export const copy = {
  refused: "That username and password don't match.",
  unavailable: "The app can't be reached right now.",
  notKept:
    "Logged in, but this browser didn't keep the session. Allow cookies for this site and try again.",
  screensComing: "The screens are coming.",
  noscript: "This app needs JavaScript.",
  lensMine: "Mine",
  lensOurs: "Ours",
} as const;

// The names of headings and controls.
export const labels = {
  logIn: "Log in",
  home: "Home",
  username: "Username",
  password: "Password",
  logOut: "Log out",
  retry: "Try again",
  theme: "Theme",
  system: "System",
  light: "Light",
  dark: "Dark",
} as const;

// When to try again, from Retry-After: null when the header was missing or not whole
// seconds. Up to a minute reads as a minute; beyond that, whole minutes, rounded up.
export const retryMessage = (seconds: number | null): string => {
  if (seconds === null) return "Too many attempts. Try again later.";
  if (seconds <= 60) return "Too many attempts. Try again in a minute.";
  return `Too many attempts. Try again in ${Math.ceil(seconds / 60)} minutes.`;
};

// The message under the login form, or null for none.
export const messageOf = (state: FormState): string | null => {
  switch (state.status) {
    case "idle":
    case "submitting":
      return null;
    case "refused":
      return copy.refused;
    case "limited":
      return retryMessage(state.retryAfter);
    case "unavailable":
      return copy.unavailable;
    case "not-kept":
      return copy.notKept;
  }
};

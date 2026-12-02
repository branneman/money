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
  matchesEverything: "everything",
} as const;

// A rule's match, in words. The phrases are joined with "; ".
export const matchWords = {
  or: " or ",
  list: ", ",
  phrases: "; ",
  quote: (phrase: string) => `"${phrase}"`,
  account: (names: string) => `account ${names}`,
  moneyIn: "money in",
  moneyOut: "money out",
  counterpartyContains: (phrases: string) => `counterparty contains ${phrases}`,
  counterpartyMatches: (pattern: string) => `counterparty matches "${pattern}"`,
  counterpartyAccounts: (accounts: string) => `counterparty account ${accounts}`,
  descriptionContains: (phrases: string) => `description contains ${phrases}`,
  descriptionMatches: (pattern: string) => `description matches "${pattern}"`,
  amountAtLeast: (amount: string) => `amount at least ${amount}`,
  amountAtMost: (amount: string) => `amount at most ${amount}`,
  fromTo: (from: string, to: string) => `from ${from} to ${to}`,
  from: (from: string) => `from ${from}`,
  to: (to: string) => `up to ${to}`,
  takesOver: (names: string) => `takes over ${names}`,
} as const;

// The names of headings and controls.
export const labels = {
  logIn: "Log in",
  inbox: "Inbox",
  transactions: "Transactions",
  rules: "Rules",
  categories: "Categories",
  screens: "Screens",
  menu: "Menu",
  lens: "Show",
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

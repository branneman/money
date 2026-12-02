export type Screen = "inbox" | "transactions" | "rules" | "categories";

const PATHS: Record<Screen, string> = {
  inbox: "/inbox",
  transactions: "/transactions",
  rules: "/rules",
  categories: "/categories",
};

export const pathOf = (screen: Screen): string => PATHS[screen];

// Anything that is not a known path is the inbox.
export const screenOf = (path: string): Screen =>
  (Object.keys(PATHS) as Screen[]).find((screen) => PATHS[screen] === path) ?? "inbox";

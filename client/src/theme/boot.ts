import { applyChoice, readChoice } from "./theme.ts";

applyChoice(
  document.documentElement,
  readChoice(() => localStorage),
);

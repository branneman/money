// A rule's category in words: its name, or, when the rule is skipped or follows a merge, the
// name with what happened to it.
import { rulesCopy } from "../copy.ts";
import type { CategoryState } from "./change.ts";

export const categoryLabel = (state: CategoryState): string => {
  switch (state.kind) {
    case "live":
      return state.name;
    case "deleted":
      return rulesCopy.deleted(state.name);
    case "merged":
      return rulesCopy.merged(state.name, state.into);
    case "unknown":
      return rulesCopy.unknown;
  }
};

// The rule the app applies before any rule: a transfer between two accounts of the same owners
// has no category. It is not stored, so it has an id of its own, which Transactions and the
// addresses understand wherever a stored rule's id is read.
import { rulesCopy } from "../copy.ts";

export const OWN_RULE_ID = "own-accounts";

export const isBuiltIn = (id: string): boolean => id === OWN_RULE_ID;

// The title a rule chip shows for a built-in rule, or null when the id is a stored rule's.
export const builtInTitleOf = (id: string): string | null =>
  isBuiltIn(id) ? rulesCopy.builtInTitle : null;

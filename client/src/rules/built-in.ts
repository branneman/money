// The rule the app applies before any rule: a transfer between two accounts of the same owners
// has no category. It is not stored, so it has an id of its own, which Transactions and the
// addresses understand wherever a stored rule's id is read. It leads Between us, unnumbered,
// and is read like a rule but has no Edit.
import type { OwnNumbers, Rule, Transaction } from "@money/shared";

import { rulesCopy } from "../copy.ts";
import type { Tab } from "../data/bands.ts";
import type { Household } from "../household.ts";
import type { Row } from "../transactions/query.ts";
import { conditionsOf } from "./conditions.ts";
import type { ConditionRow } from "./conditions.ts";
import { byNewest } from "./lists.ts";

// A rule's id, which no stored rule can have, since theirs start "r-". OWN_ACCOUNTS in
// ../transactions/query.ts is spelt the same but is another thing: the key that stands where
// a category would be. The two are kept apart on purpose, and either may change alone.
export const OWN_RULE_ID = "own-accounts";

export const isBuiltIn = (id: string): boolean => id === OWN_RULE_ID;

// The title a rule chip shows for a built-in rule, or null when the id is a stored rule's.
export const builtInTitleOf = (id: string): string | null =>
  isBuiltIn(id) ? rulesCopy.builtInTitle : null;

// What can be read beside the list or in a sheet: a stored rule, or the built-in rule, which
// has only its id.
export type Readable = Rule | typeof OWN_RULE_ID;

export const readableId = (readable: Readable): string =>
  readable === OWN_RULE_ID ? readable : readable.id;

// The rules a tab shows, as they can be read: in Between us, the built-in rule first.
export const withBuiltIn = (tab: Tab, shown: readonly Rule[]): readonly Readable[] =>
  tab === "between-us" ? [OWN_RULE_ID, ...shown] : shown;

// How many of the latest it takes are shown, as a rule's are.
const LATEST = 4;

// The built-in rule read, as a stored rule's Reading is, without what only a stored rule has.
export type BuiltInReading = {
  place: string;
  title: string;
  // Under the title: why it has no Edit.
  line: string;
  conditions: ConditionRow[];
  category: string;
  takes: number;
  latest: Transaction[];
};

// Over the lens's rows and the numbers of its own accounts. It takes every row the store found
// to be between own accounts; its accounts are said as a rule's counterparty accounts are.
export const builtInReadingOf = (
  rows: readonly Row[],
  own: OwnNumbers,
  names: ReadonlyMap<string, string>,
  household: Household,
): BuiltInReading => {
  const taken = rows
    .filter((row) => row.categorised.own)
    .map((row) => row.transaction)
    .sort(byNewest);
  // The lens's own accounts, as a rule naming their numbers as counterparty accounts reads; no
  // row when none of them has a number, as a rule has none for a condition it does not hold.
  const numbers = [...own.keys()];
  const accounts: ConditionRow[] =
    numbers.length === 0
      ? []
      : conditionsOf({ counterparty_accounts: numbers }, names, household).map((row) => ({
          ...row,
          condition: "accounts",
          label: rulesCopy.builtInAccounts,
        }));
  return {
    place: rulesCopy.builtInPlace,
    title: rulesCopy.builtInTitle,
    line: rulesCopy.builtInLine,
    conditions: [
      {
        condition: "counterpartyAccounts",
        label: rulesCopy.counterpartyAccounts,
        value: rulesCopy.builtInCounterparty,
      },
      ...accounts,
    ],
    category: rulesCopy.builtInCategory,
    takes: taken.length,
    latest: taken.slice(0, LATEST),
  };
};

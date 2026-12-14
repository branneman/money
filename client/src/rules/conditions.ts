// A rule's conditions as rows, a label and a value each, for reading a rule beside the list or
// in its sheet. They come in the editor's order, so that when a rule is edited each field can
// stand where its row stood. The category is not a condition, and the reader adds it.
import type { Match } from "@money/shared";

import { matchWords, rulesCopy } from "../copy.ts";
import { formatAmount, formatDate } from "../format.ts";
import type { Household } from "../household.ts";
import { accountsWords } from "./describe.ts";

export type Condition =
  | "counterparty"
  | "description"
  | "direction"
  | "counterpartyAccounts"
  | "accounts"
  | "amount"
  | "dates"
  | "takesFrom";

export const CONDITION_ORDER: readonly Condition[] = [
  "counterparty",
  "description",
  "direction",
  "counterpartyAccounts",
  "accounts",
  "amount",
  "dates",
  "takesFrom",
];

export type ConditionRow = { condition: Condition; label: string; value: string };

const quoted = (phrases: readonly string[]): string =>
  phrases.map(matchWords.quote).join(matchWords.or);

// Amounts are in euros, as the editor takes them.
const euros = (amount: number): string => formatAmount(amount, "EUR");

// The dates a rule holds, in words, or null for none. The Date ranges list shows them too.
export const datesOf = (match: Match): string | null => {
  const { date_from: from, date_to: to } = match;
  if (from !== undefined && to !== undefined)
    return rulesCopy.conditions.dateRange(formatDate(from), formatDate(to));
  if (from !== undefined) return rulesCopy.conditions.from(formatDate(from));
  if (to !== undefined) return rulesCopy.conditions.upTo(formatDate(to));
  return null;
};

const amountOf = (match: Match): string | null => {
  const { amount_min: min, amount_max: max } = match;
  if (min !== undefined && max !== undefined)
    return rulesCopy.conditions.amountRange(euros(min), euros(max));
  if (min !== undefined) return rulesCopy.conditions.atLeast(euros(min));
  if (max !== undefined) return rulesCopy.conditions.atMost(euros(max));
  return null;
};

// One condition's rows: none when the rule does not hold it, and two for a text that has both
// phrases and a pattern, which the editor cannot show but a rule can hold.
const rowsOf = (
  condition: Condition,
  match: Match,
  names: ReadonlyMap<string, string>,
  household: Household,
): ConditionRow[] => {
  const row = (label: string, value: string | null): ConditionRow[] =>
    value === null ? [] : [{ condition, label, value }];
  const name = (key: string): string => names.get(key) ?? key;
  switch (condition) {
    case "counterparty":
      return [
        ...row(
          rulesCopy.counterparty,
          match.counterparty_contains === undefined ? null : quoted(match.counterparty_contains),
        ),
        ...row(
          rulesCopy.counterpartyPattern,
          match.counterparty_name === undefined ? null : matchWords.quote(match.counterparty_name),
        ),
      ];
    case "description":
      return [
        ...row(
          rulesCopy.description,
          match.description_contains === undefined ? null : quoted(match.description_contains),
        ),
        ...row(
          rulesCopy.descriptionPattern,
          match.description === undefined ? null : matchWords.quote(match.description),
        ),
      ];
    case "direction":
      return row(
        rulesCopy.money,
        match.direction === undefined
          ? null
          : match.direction === "in"
            ? rulesCopy.moneyIn
            : rulesCopy.moneyOut,
      );
    case "counterpartyAccounts":
      return row(
        rulesCopy.counterpartyAccounts,
        match.counterparty_accounts === undefined
          ? null
          : accountsWords(match.counterparty_accounts, household),
      );
    case "accounts":
      return row(
        rulesCopy.accounts,
        match.accounts === undefined ? null : match.accounts.map(name).join(matchWords.or),
      );
    case "amount":
      return row(rulesCopy.conditions.amount, amountOf(match));
    case "dates":
      return row(rulesCopy.conditions.dates, datesOf(match));
    case "takesFrom":
      return row(
        rulesCopy.conditions.takesOver,
        match.takes_from === undefined ? null : match.takes_from.map(name).join(matchWords.list),
      );
  }
};

export const conditionsOf = (
  match: Match,
  names: ReadonlyMap<string, string>,
  household: Household,
): ConditionRow[] =>
  CONDITION_ORDER.flatMap((condition) => rowsOf(condition, match, names, household));

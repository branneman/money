// The three tabs of the Rules screen, and the order the stored list keeps. A rule's tab is
// worked out from the rule itself, never stored, so an older list reads correctly as it is.
import type { Rule } from "@money/shared";

import { householdAccountOf } from "../household.ts";
import type { Household } from "../household.ts";

export type Tab = "between-us" | "common" | "date-ranges";

// As shown, which is the order the rules are checked in.
export const TABS: readonly Tab[] = ["between-us", "common", "date-ranges"];

// The order the list is stored in: a Date range acts on top of the rest, so it comes first.
const STORED: readonly Tab[] = ["date-ranges", "between-us", "common"];

// Dates win: a rule with a day is a Date range, whoever it is with.
export const tabOf = (rule: Rule, household: Household): Tab => {
  if (rule.match.date_from !== undefined || rule.match.date_to !== undefined) return "date-ranges";
  const accounts = rule.match.counterparty_accounts ?? [];
  return accounts.some((number) => householdAccountOf(number, household) !== null)
    ? "between-us"
    : "common";
};

// The rules of each tab, in the order the list stores them.
export const bandsOf = (rules: readonly Rule[], household: Household): Record<Tab, Rule[]> => {
  const bands: Record<Tab, Rule[]> = { "between-us": [], common: [], "date-ranges": [] };
  for (const rule of rules) bands[tabOf(rule, household)].push(rule);
  return bands;
};

// Stable: date-ranges, then between-us, then common.
export const inBands = (rules: readonly Rule[], household: Household): Rule[] => {
  const bands = bandsOf(rules, household);
  return STORED.flatMap((tab) => bands[tab]);
};

// Whether the stored list already reads Date ranges, Between us, Common, as every save writes
// it. A list written before the bands may not, until it is put in order.
export const inBandOrder = (rules: readonly Rule[], household: Household): boolean =>
  inBands(rules, household).every((rule, i) => rule === rules[i]);

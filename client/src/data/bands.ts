// The three tabs of the Rules screen, and the order the stored list keeps. A rule's tab is
// worked out from the rule itself, never stored, so an older list reads correctly as it is.
import type { Rule } from "@money/shared";

import { householdAccountOf } from "../household.ts";
import type { Household } from "../household.ts";

export type Tab = "between-us" | "common" | "date-ranges";

// As shown, which is the order the rules are checked in.
export const TABS: readonly Tab[] = ["between-us", "common", "date-ranges"];

// The tabs the screen offers: Date ranges only while the set still has a dated rule. A new rule
// cannot be dated (trips took that over), so the tab goes once the last one is moved or deleted.
export const tabsShown = (counts: Readonly<Record<Tab, number>>): Tab[] =>
  TABS.filter((tab) => tab !== "date-ranges" || counts["date-ranges"] > 0);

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

// The rules that move up when the list is put in order: a rule moves up when a rule stored
// before it belongs to a later band. Only Date ranges and Between us can; Common rules only
// shift down. Tabs with nothing moved are left out, and rules keep their stored order.
export const rulesMovedUp = (
  rules: readonly Rule[],
  household: Household,
): { tab: Tab; rules: Rule[] }[] => {
  const rank = (tab: Tab): number => STORED.indexOf(tab);
  const moved: Record<Tab, Rule[]> = { "between-us": [], common: [], "date-ranges": [] };
  let latest = -1;
  for (const rule of rules) {
    const tab = tabOf(rule, household);
    if (rank(tab) < latest) moved[tab].push(rule);
    latest = Math.max(latest, rank(tab));
  }
  return (["date-ranges", "between-us"] as const)
    .filter((tab) => moved[tab].length > 0)
    .map((tab) => ({ tab, rules: moved[tab] }));
};

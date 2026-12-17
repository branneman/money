// What a rule reads as, beside the list on a laptop or in its sheet on a phone, worked out
// from the lens so both draw the same thing: its tab and, in Between us, where it is checked;
// its title; its conditions and category; what it takes; what it shares with another Common
// rule, or why it takes none; and the latest it takes.
import type { Category, Overlap, Rule, Transaction } from "@money/shared";

import { rulesCopy } from "../copy.ts";
import { tabOf } from "../data/bands.ts";
import type { Household } from "../household.ts";
import type { Row } from "../transactions/query.ts";
import { categoryState } from "./change.ts";
import type { CategoryState } from "./change.ts";
import { conditionsOf } from "./conditions.ts";
import type { ConditionRow } from "./conditions.ts";
import { byNewest, latestTaken, rulesOfTab } from "./lists.ts";
import { overlapsOfRule } from "./overlaps.ts";
import type { RuleOverlap } from "./overlaps.ts";
import type { RuleStats } from "./stats.ts";

// How many of the latest it takes are shown.
const LATEST = 4;

// A rule's name, or its category's when it has none, as the inbox's rules have none.
export const titleOf = (rule: Rule, categories: readonly Category[]): string => {
  if (rule.name !== undefined && rule.name !== "") return rule.name;
  const state = categoryState(rule.category, categories);
  return state.kind === "unknown" ? rulesCopy.untitled : state.name;
};

// A rule's title in an overlap's words, where it is named beside another Common rule. An
// unnamed rule, as every inbox "Always" rule is, is titled by its category, so a Groceries row
// could read "Also matched by Groceries: 3", with a key "Open Groceries". There an unnamed rule
// adds its first phrase, "Groceries (albert heijn)", or none when it has no phrase.
export const overlapTitleOf = (rule: Rule, categories: readonly Category[]): string => {
  const title = titleOf(rule, categories);
  if (rule.name !== undefined && rule.name !== "") return title;
  const phrase = rule.match.counterparty_contains?.[0] ?? rule.match.description_contains?.[0];
  return phrase === undefined ? title : rulesCopy.titleWithPhrase(title, phrase);
};

// Another Common rule that matches some of the same transactions, and whether this one comes
// first and keeps them.
export type SharedWith = {
  other: string;
  title: string;
  keeps: boolean;
  transactions: Transaction[];
};

// Each rule's title by its id, among these rules: as titleOf gives it, or as `title` does. A
// rule named that is not among them is a fault upstream: counts and overlaps are worked out from
// the same rules.
export const titlesIn = (
  rules: readonly Rule[],
  categories: readonly Category[],
  title: (rule: Rule, categories: readonly Category[]) => string = titleOf,
): ((id: string) => string) => {
  const titles = new Map(rules.map((r) => [r.id, title(r, categories)]));
  return (id) => {
    const title = titles.get(id);
    if (title === undefined) throw new Error("a rule named is not among the lens's rules");
    return title;
  };
};

// The titles overlaps name rules by (overlapTitleOf), by id, among these rules.
export const overlapTitlesIn = (
  rules: readonly Rule[],
  categories: readonly Category[],
): ((id: string) => string) => titlesIn(rules, categories, overlapTitleOf);

// A rule's overlaps, each with the other rule's title and the transactions newest first: the
// one place they are worked out, for its row in the list, the rule read and the edit's warning.
// `overlapTitleOfId` is overlapTitlesIn's, so two unnamed rules of one category read apart.
export const sharedOf = (
  overlaps: readonly RuleOverlap[],
  overlapTitleOfId: (id: string) => string,
): SharedWith[] =>
  overlaps.map((o) => ({
    other: o.other,
    title: overlapTitleOfId(o.other),
    keeps: o.keeps,
    transactions: [...o.transactions].sort(byNewest),
  }));

export type Reading = {
  rule: Rule;
  // "Between us · checked second of three", or the tab alone.
  place: string;
  title: string;
  conditions: ConditionRow[];
  category: CategoryState;
  takes: number;
  byHand: number;
  // In Common only; the other tabs have no overlaps.
  shared: SharedWith[];
  // It takes none, and everything it matches is between own accounts: it can be deleted.
  ownOnly: boolean;
  // It takes none, and a trip took everything it matches.
  tripOnly: boolean;
  // The title of the earlier rule that catches everything this one matches, unless an overlap
  // already says so.
  shadowedBy: string | null;
  latest: Transaction[];
};

export type ReadingLens = {
  // Every rule of the lens, as stored.
  rules: readonly Rule[];
  rows: readonly Row[];
  stats: readonly RuleStats[];
  overlaps: readonly Overlap[];
  categories: readonly Category[];
  // Category ids, and the uncategorised mark, to the words for them.
  names: ReadonlyMap<string, string>;
  household: Household;
};

export const readingOf = (rule: Rule, lens: ReadingLens): Reading => {
  const { rules, rows, stats, overlaps, categories, names, household } = lens;
  const titleOfId = titlesIn(rules, categories);
  const counts = stats.find((s) => s.id === rule.id);
  if (counts === undefined) throw new Error("a rule has no counts");

  const tab = tabOf(rule, household);
  const band = rulesOfTab(rules, tab, household);
  const checked =
    tab === "between-us"
      ? rulesCopy.checked(band.findIndex((r) => r.id === rule.id) + 1, band.length)
      : null;
  const shared =
    tab === "common"
      ? sharedOf(overlapsOfRule(overlaps, rule.id), overlapTitlesIn(rules, categories))
      : [];
  // In Common the overlap with the rule that catches it says why it takes none. A rule of
  // another tab can catch it too, and then nothing else says so.
  const { shadowedBy } = counts;
  return {
    rule,
    place: rulesCopy.inTab(rulesCopy.tabs[tab], checked),
    title: titleOf(rule, categories),
    conditions: conditionsOf(rule.match, names, household),
    category: categoryState(rule.category, categories),
    takes: counts.takes,
    byHand: counts.byHand,
    shared,
    ownOnly: counts.ownOnly,
    tripOnly: counts.tripOnly,
    shadowedBy:
      shadowedBy === null || shared.some((s) => s.other === shadowedBy)
        ? null
        : titleOfId(shadowedBy),
    latest: latestTaken(rows, rule.id, LATEST).map((row) => row.transaction),
  };
};

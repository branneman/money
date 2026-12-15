// Each tab's rules as its list shows them: Between us as stored, since that is the order they
// are checked in; Common searched and sorted, since its order should not matter; Date ranges
// newest first, their dates leading their words. Which rule is read, and the latest a rule
// took, for reading it.
import { identityOf } from "@money/shared";
import type { Match, Rule, Transaction } from "@money/shared";

import { matchWords } from "../copy.ts";
import { bandsOf } from "../data/bands.ts";
import type { Tab } from "../data/bands.ts";
import { LOCALE } from "../format.ts";
import type { Household } from "../household.ts";
import type { Row } from "../transactions/query.ts";
import { datesOf } from "./conditions.ts";

export type CommonSort = "category" | "counterparty" | "takes";

// As offered, the default first.
export const COMMON_SORTS: readonly CommonSort[] = ["category", "counterparty", "takes"];

// In stored order.
export const rulesOfTab = (rules: readonly Rule[], tab: Tab, household: Household): Rule[] =>
  bandsOf(rules, household)[tab];

// What the screen knows of a rule, for searching and sorting Common.
export type CommonLook = {
  // Its name, or its category's.
  nameOf: (rule: Rule) => string;
  // Its conditions in words.
  wordsOf: (rule: Rule) => string;
  categoryNameOf: (rule: Rule) => string;
  takesOf: (rule: Rule) => number;
};

const fold = (text: string): string => text.normalize("NFKC").toLowerCase();

const collator = new Intl.Collator(LOCALE);

// What a rule is sorted by under "By counterparty": its first phrase, or its pattern without
// the anchors and brackets it starts with, so "^corner shop" sorts among the c's. Null for a
// rule that names no counterparty.
const counterpartyOf = (rule: Rule): string | null => {
  const first = rule.match.counterparty_contains?.[0] ?? rule.match.counterparty_name;
  return first === undefined ? null : first.replace(/^(?:\\b|[^\p{L}\p{N}])+/u, "");
};

const comparing =
  (sort: CommonSort, look: CommonLook) =>
  (a: Rule, b: Rule): number => {
    switch (sort) {
      case "category": {
        const byCategory = collator.compare(look.categoryNameOf(a), look.categoryNameOf(b));
        return byCategory !== 0 ? byCategory : collator.compare(look.nameOf(a), look.nameOf(b));
      }
      case "counterparty": {
        const x = counterpartyOf(a);
        const y = counterpartyOf(b);
        if (x === null || y === null) return (x === null ? 1 : 0) - (y === null ? 1 : 0);
        return collator.compare(x, y);
      }
      case "takes":
        return look.takesOf(b) - look.takesOf(a);
    }
  };

// The rules a search finds, in any case, by name, words or category, then sorted; rules that
// sort alike keep their stored order.
export const commonView = (
  rules: readonly Rule[],
  query: string,
  sort: CommonSort,
  look: CommonLook,
): Rule[] => {
  const needle = fold(query.trim());
  const found =
    needle === ""
      ? [...rules]
      : rules.filter((rule) =>
          [look.nameOf(rule), look.wordsOf(rule), look.categoryNameOf(rule)].some((text) =>
            fold(text).includes(needle),
          ),
        );
  return found.sort(comparing(sort, look));
};

// A Date range's day: its from date, or its to date when it has none. Every Date range has
// one; a rule with neither would go last.
const dayOf = (rule: Rule): string | null => rule.match.date_from ?? rule.match.date_to ?? null;

// By date_from, or date_to when there is none, newest first; ties in stored order.
export const newestFirst = (rules: readonly Rule[]): Rule[] =>
  [...rules].sort((a, b) => {
    const x = dayOf(a);
    const y = dayOf(b);
    if (x === y) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return x < y ? 1 : -1;
  });

// A Date range's dates first, as the list is sorted by them, then any other condition.
export const dateRangeWords = (match: Match, wordsOf: (match: Match) => string): string => {
  const rest: Match = { ...match };
  delete rest.date_from;
  delete rest.date_to;
  const others = Object.keys(rest).length === 0 ? null : wordsOf(rest);
  return [datesOf(match), others].filter((part) => part !== null).join(matchWords.phrases);
};

// The rule read beside the list or in its sheet. On a laptop, the one chosen, or the tab's
// first shown when none is, so a rule is always read while the tab shows one; on a phone, the
// one chosen while its sheet is open; nothing until the width is known. In Between us the
// built-in rule is shown first (withBuiltIn in ./built-in.ts), and can be read as any other.
export const ruleRead = <T>(
  chosen: T | null,
  shown: readonly T[],
  wide: boolean | null,
  sheetOpen: boolean,
): T | null => {
  if (wide === null) return null;
  if (wide) return chosen ?? shown[0] ?? null;
  return sheetOpen ? chosen : null;
};

// Newest first; a day's transactions in the order the transactions table gives them.
export const byNewest = (x: Transaction, y: Transaction): number => {
  if (x.date !== y.date) return x.date < y.date ? 1 : -1;
  const ix = identityOf(x);
  const iy = identityOf(y);
  return ix < iy ? -1 : ix > iy ? 1 : 0;
};

// The n newest rows this rule categorised, newest first.
export const latestTaken = (rows: readonly Row[], ruleId: string, n: number): Row[] =>
  rows
    .filter(({ categorised: c }) => !c.own && c.why.kind === "rule" && c.why.ruleId === ruleId)
    .sort((a, b) => byNewest(a.transaction, b.transaction))
    .slice(0, n);

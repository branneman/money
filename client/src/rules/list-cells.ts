// What one row of the rule list shows of a rule, worked out from what the screen looks up.
import type { Match, Rule } from "@money/shared";

import type { Tab } from "../data/bands.ts";
import type { CategoryState } from "./change.ts";
import { dateRangeWords } from "./lists.ts";
import type { SharedWith } from "./reading.ts";

// What the list shows of a rule, as the screen looks it up.
export type ListLook = {
  // Its name, or its category's.
  titleOf: (rule: Rule) => string;
  wordsOf: (match: Match) => string;
  categoryOf: (rule: Rule) => CategoryState;
  takesOf: (rule: Rule) => number;
  // The other Common rules it shares transactions with.
  sharedOf: (rule: Rule) => SharedWith[];
  // It takes none, since everything it matches is between own accounts.
  ownOnlyOf: (rule: Rule) => boolean;
};

export type Cells = {
  // Between us only: where it is checked.
  order: number | null;
  // Null in Common, which leads with the category.
  title: string | null;
  words: string;
  category: CategoryState;
  takes: number;
  shared: SharedWith[];
  ownOnly: boolean;
};

export const cellsOf = (tab: Tab, rule: Rule, index: number, look: ListLook): Cells => {
  const category = look.categoryOf(rule);
  const takes = look.takesOf(rule);
  const ownOnly = look.ownOnlyOf(rule);
  switch (tab) {
    case "between-us":
      return {
        order: index + 1,
        title: look.titleOf(rule),
        words: look.wordsOf(rule.match),
        category,
        takes,
        ownOnly,
        shared: [],
      };
    case "common":
      return {
        order: null,
        title: null,
        words: look.wordsOf(rule.match),
        category,
        takes,
        ownOnly,
        shared: look.sharedOf(rule),
      };
    case "date-ranges":
      return {
        order: null,
        title: look.titleOf(rule),
        words: dateRangeWords(rule.match, look.wordsOf),
        category,
        takes,
        ownOnly,
        shared: [],
      };
  }
};

// Why a transaction has its category, for the sheet: by hand (who, the day, and what the
// rules would give without it, and by which rule), by which rule, or nothing matched; or that
// it has none, being between own accounts, whatever override is stored on it. A rule is
// named by its title, as the Rules screen names it, and never by its place in the stored list:
// the screen numbers only Between us, and putting an older list in order moves every place.
import { categoriseOne } from "@money/shared";
import type { Category, Rule } from "@money/shared";
import { titleOf } from "../rules/reading.ts";
import type { Row } from "./query.ts";

export type Explanation =
  | {
      kind: "hand";
      by: string;
      day: string;
      // The category the rules would give without it, and the title of the rule that would, or
      // null when none matches.
      without: { category: string | null; rule: string | null };
    }
  | { kind: "rule"; rule: Rule; title: string }
  | { kind: "none" }
  | { kind: "own" };

// The rule the categorising names, where it says it is.
const ruleAt = (rules: readonly Rule[], index: number, id: string): Rule => {
  const rule = rules[index];
  if (rule?.id !== id) throw new Error("the rule is not where the categorising said");
  return rule;
};

export const explain = (
  row: Row,
  rules: readonly Rule[],
  categories: readonly Category[],
): Explanation => {
  if (row.categorised.own) return { kind: "own" };
  const { why } = row.categorised;
  switch (why.kind) {
    case "hand": {
      const without = categoriseOne(row.transaction, rules, new Map(), categories);
      return {
        kind: "hand",
        by: why.by,
        // The server's clock, as `YYYY-MM-DDTHH:MM:SSZ`: the day is its first ten characters.
        day: why.at.slice(0, 10),
        without: {
          category: without.category,
          rule:
            without.why.kind === "rule"
              ? titleOf(ruleAt(rules, without.why.index, without.why.ruleId), categories)
              : null,
        },
      };
    }
    case "rule": {
      const rule = ruleAt(rules, why.index, why.ruleId);
      return { kind: "rule", rule, title: titleOf(rule, categories) };
    }
    case "none":
      return { kind: "none" };
  }
};

// What the sheet offers about the category: to set one by hand, to send one set by hand back
// to the rules, and the rule to open. A transfer between own accounts has no category, so
// none: an override on it would do nothing.
export type Actions = { byHand: boolean; backToRule: boolean; openRule: Rule | null };

export const actionsOf = (why: Explanation): Actions => ({
  byHand: why.kind !== "own",
  backToRule: why.kind === "hand",
  openRule: why.kind === "rule" ? why.rule : null,
});

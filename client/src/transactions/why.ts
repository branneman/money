// Why a transaction has its category, for the sheet: by hand (who, the day, and what the
// rules would give without it), by which rule, or nothing matched.
import { categoriseOne } from "@money/shared";
import type { Categorised, Category, Rule } from "@money/shared";
import type { Row } from "./query.ts";

export type Explanation =
  | { kind: "hand"; by: string; day: string; without: Categorised }
  | { kind: "rule"; position: number; rule: Rule }
  | { kind: "none" };

export const explain = (
  row: Row,
  rules: readonly Rule[],
  categories: readonly Category[],
): Explanation => {
  const { why } = row.categorised;
  switch (why.kind) {
    case "hand":
      return {
        kind: "hand",
        by: why.by,
        // The server's clock, as `YYYY-MM-DDTHH:MM:SSZ`: the day is its first ten characters.
        day: why.at.slice(0, 10),
        without: categoriseOne(row.transaction, rules, new Map(), categories),
      };
    case "rule": {
      const rule = rules[why.index];
      if (rule?.id !== why.ruleId) throw new Error("the rule is not where the categorising said");
      return { kind: "rule", position: why.index + 1, rule };
    }
    case "none":
      return { kind: "none" };
  }
};

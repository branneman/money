// In the editor, when the other person changed the same rule since it was opened: their
// version in words, with its category, and that applying again (or deleting) replaces it.
import type { Category, Rule } from "@money/shared";

import { rulesCopy } from "../copy.ts";
import sheet from "../ui/Sheet.module.css";
import { categoryState } from "./change.ts";
import { categoryLabel } from "./category-label.ts";
import styles from "./Rules.module.css";

export function Meanwhile({
  rule,
  deleting,
  categories,
  wordsOf,
}: {
  // Their version of the rule.
  rule: Rule;
  deleting: boolean;
  categories: readonly Category[];
  wordsOf: (rule: Rule) => string;
}) {
  return (
    <section className={styles.meanwhile}>
      <p className={sheet.line}>{rulesCopy.meanwhile}</p>
      <p className={sheet.line}>{wordsOf(rule)}</p>
      <p className={sheet.line}>
        {rulesCopy.category(categoryLabel(categoryState(rule.category, categories)))}
      </p>
      <p className={sheet.line}>
        {deleting ? rulesCopy.meanwhileDelete : rulesCopy.meanwhileReplace}
      </p>
    </section>
  );
}

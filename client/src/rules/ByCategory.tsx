// The rules grouped by the category they give, read-only: the order is changed in the other
// view. Each rule keeps its number, so the two views can be read side by side.
import type { Category, Rule } from "@money/shared";

import { rulesCopy } from "../copy.ts";
import { byCategory } from "./change.ts";
import { categoryLabel } from "./RuleItem.tsx";
import styles from "./Rules.module.css";

export function ByCategory({
  rules,
  categories,
  wordsOf,
}: {
  rules: readonly Rule[];
  categories: readonly Category[];
  wordsOf: (rule: Rule) => string;
}) {
  return (
    <>
      <p className={styles.hint}>{rulesCopy.byCategoryHint}</p>
      {byCategory(rules, categories).map((group) => (
        <section key={group.key} className={styles.categoryGroup}>
          <h2 className={group.state.kind === "live" ? styles.groupHeading : styles.problem}>
            {group.state.kind === "unknown" ? rulesCopy.unknownGroup : categoryLabel(group.state)}
          </h2>
          <ul className={styles.plain}>
            {group.entries.map(({ rule, position }) => (
              <li key={rule.id} className={styles.entry}>
                <span className={styles.entryName}>{rulesCopy.rule(position, rule.name)}</span>
                <span className={styles.words}>{wordsOf(rule)}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}

// One rule in the ordered list: its number and name, its conditions in words, its category
// (said plainly when deleted or merged), what it takes, and the warning when an earlier rule
// catches everything it matches. ▲ and ▼ move it (the first has no ▲, the last no ▼); the
// preview of a move sits underneath.
// Its heading carries the rule's id, so an address like /rules#r-… can bring focus to it.
import type { Rule } from "@money/shared";
import type { ReactNode } from "react";

import { rulesCopy, tableCopy } from "../copy.ts";
import controls from "../ui/controls.module.css";
import type { CategoryState } from "./change.ts";
import styles from "./Rules.module.css";
import type { RuleStats } from "./stats.ts";

export const categoryLabel = (state: CategoryState): string => {
  switch (state.kind) {
    case "live":
      return state.name;
    case "deleted":
      return rulesCopy.deleted(state.name);
    case "merged":
      return rulesCopy.merged(state.name, state.into);
    case "unknown":
      return rulesCopy.unknown;
  }
};

export function RuleItem({
  rule,
  position,
  last,
  words,
  category,
  stats,
  shadowPosition,
  saving,
  onMove,
  onEdit,
  children,
}: {
  rule: Rule;
  position: number;
  last: boolean;
  words: string;
  category: CategoryState;
  stats: RuleStats;
  // The number of the earlier rule that catches everything this one matches, if any.
  shadowPosition: number | null;
  saving: boolean;
  onMove: (by: -1 | 1) => void;
  onEdit: (element: HTMLElement) => void;
  children?: ReactNode;
}) {
  return (
    <li className={styles.rule}>
      <h2 id={rule.id} tabIndex={-1} className={styles.ruleHeading}>
        {rulesCopy.rule(position, rule.name)}
      </h2>
      <p className={styles.words}>{words}</p>
      <p className={category.kind === "live" ? styles.line : styles.problem}>
        {rulesCopy.category(categoryLabel(category))}
      </p>
      <p className={styles.hint}>
        {rulesCopy.takes(stats.takes)}
        {tableCopy.dot}
        {rulesCopy.byHand(stats.byHand)}
      </p>
      {shadowPosition === null ? null : (
        <p className={styles.problem}>{rulesCopy.shadowed(shadowPosition)}</p>
      )}
      <div className={styles.actions}>
        {position === 1 ? null : (
          <button
            type="button"
            className={controls.button}
            data-move="up"
            aria-label={rulesCopy.moveUp(position)}
            disabled={saving}
            onClick={() => onMove(-1)}
          >
            {rulesCopy.up}
          </button>
        )}
        {last ? null : (
          <button
            type="button"
            className={controls.button}
            data-move="down"
            aria-label={rulesCopy.moveDown(position)}
            disabled={saving}
            onClick={() => onMove(1)}
          >
            {rulesCopy.down}
          </button>
        )}
        <button
          type="button"
          className={controls.button}
          aria-label={rulesCopy.editRule(position)}
          onClick={(event) => onEdit(event.currentTarget)}
        >
          {rulesCopy.edit}
        </button>
      </div>
      {children}
    </li>
  );
}

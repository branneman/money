// The bar under the table while something is selected, or while a date range is filtered:
// how many are selected and their total, and what can be done with them. A category set by
// hand leaves out the transfers between own accounts, and the bar says how many; with only
// those selected there is none to set.
import type { Category } from "@money/shared";

import { tableCopy } from "../copy.ts";
import controls from "../ui/controls.module.css";
import { CategoryPicker } from "./CategoryPicker.tsx";
import styles from "./Transactions.module.css";

export function SelectionBar({
  count,
  total,
  handCount,
  ownCount,
  datedRule,
  categories,
  saving,
  onSetByHand,
  onBackToRules,
  onDatedRule,
  onClear,
}: {
  count: number;
  // The selection's total, as money, or the words for several currencies.
  total: string;
  // How many of the selected were set by hand.
  handCount: number;
  // How many of the selected are between own accounts.
  ownCount: number;
  // Whether the filtered dates allow a dated rule.
  datedRule: boolean;
  categories: readonly Category[];
  saving: boolean;
  onSetByHand: (category: Category) => void;
  onBackToRules: () => void;
  onDatedRule: (opener: HTMLElement) => void;
  onClear: () => void;
}) {
  if (count === 0 && !datedRule) return null;
  return (
    <section className={styles.selection} aria-label={tableCopy.selection}>
      {count === 0 ? null : (
        <>
          <div className={styles.inline}>
            <p className={styles.line}>{tableCopy.selected(count, total)}</p>
            <button type="button" className={controls.button} onClick={onClear}>
              {tableCopy.clearSelection}
            </button>
          </div>
          {count === ownCount ? null : (
            <CategoryPicker
              categories={categories}
              action={tableCopy.setByHand}
              saving={saving}
              onPick={onSetByHand}
            />
          )}
          {ownCount === 0 ? null : <p className={styles.hint}>{tableCopy.ownLeft(ownCount)}</p>}
          <div className={styles.inline}>
            <button
              type="button"
              className={controls.button}
              disabled={saving || handCount === 0}
              onClick={onBackToRules}
            >
              {tableCopy.removeHand(handCount)}
            </button>
            {handCount === 0 ? <p className={styles.hint}>{tableCopy.noneByHand}</p> : null}
          </div>
        </>
      )}
      {datedRule ? (
        <div className={styles.inline}>
          <button
            type="button"
            className={controls.button}
            disabled={saving}
            onClick={(event) => onDatedRule(event.currentTarget)}
          >
            {tableCopy.datedRule}
          </button>
        </div>
      ) : null}
    </section>
  );
}

// The bar under the table while something is selected, or while a date range is filtered:
// how many are selected and their total, and what can be done with them. A category set by
// hand leaves out the transfers between own accounts, and the bar says how many; with only
// those selected there is none to set. Marking as one-off leaves out those transfers and the
// rows already marked, whose notes stay; taking the marks away touches only the marked. Adding to
// a trip leaves out those transfers and the payments already in the trip chosen; taking out of
// a trip touches only the payments added to one. When dates are filtered, a trip can be made
// of them.
import type { Category, Trip } from "@money/shared";

import { oneOffCopy, tableCopy } from "../copy.ts";
import controls from "../ui/controls.module.css";
import { CategoryPicker } from "./CategoryPicker.tsx";
import styles from "./Transactions.module.css";
import { TripPicker } from "./TripSection.tsx";

export function SelectionBar({
  count,
  total,
  handCount,
  ownCount,
  markableCount,
  markedCount,
  makeTrip,
  trips,
  addableCount,
  removableCount,
  categories,
  saving,
  onSetByHand,
  onBackToRules,
  onMark,
  onUnmark,
  onAddToTrip,
  onRemoveFromTrip,
  onMakeTrip,
  onClear,
}: {
  count: number;
  // The selection's total, as money, or the words for several currencies.
  total: string;
  // How many of the selected were set by hand.
  handCount: number;
  // How many of the selected are between own accounts.
  ownCount: number;
  // How many of the selected can be marked as one-off, and how many are marked.
  markableCount: number;
  markedCount: number;
  // Whether the filtered dates allow a trip to be made of them.
  makeTrip: boolean;
  // The lens's trips, the choices in order, and how many of the selected adding to the one
  // chosen would change (any trip when none is chosen), and how many can be taken out of one.
  trips: readonly Trip[];
  addableCount: (tripId: string | null) => number;
  removableCount: number;
  categories: readonly Category[];
  saving: boolean;
  onSetByHand: (category: Category) => void;
  onBackToRules: () => void;
  onMark: () => void;
  onUnmark: () => void;
  onAddToTrip: (tripId: string) => void;
  onRemoveFromTrip: () => void;
  onMakeTrip: (opener: HTMLElement) => void;
  onClear: () => void;
}) {
  if (count === 0 && !makeTrip) return null;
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
          <div className={styles.inline}>
            <button
              type="button"
              className={controls.button}
              disabled={saving || markableCount === 0}
              onClick={onMark}
            >
              {oneOffCopy.markSelected(markableCount)}
            </button>
            <button
              type="button"
              className={controls.button}
              disabled={saving || markedCount === 0}
              onClick={onUnmark}
            >
              {oneOffCopy.unmarkSelected(markedCount)}
            </button>
          </div>
          {count === ownCount ? null : (
            <TripPicker
              trips={trips}
              adding={(tripId) => {
                const n = addableCount(tripId);
                return { words: tableCopy.addToTrip(n), rests: n === 0 };
              }}
              saving={saving}
              onPick={onAddToTrip}
            />
          )}
          <div className={styles.inline}>
            <button
              type="button"
              className={controls.button}
              disabled={saving || removableCount === 0}
              onClick={onRemoveFromTrip}
            >
              {tableCopy.removeFromTrip(removableCount)}
            </button>
          </div>
        </>
      )}
      {makeTrip ? (
        <div className={styles.inline}>
          <button
            type="button"
            className={controls.button}
            disabled={saving}
            onClick={(event) => onMakeTrip(event.currentTarget)}
          >
            {tableCopy.makeTrip}
          </button>
        </div>
      ) : null}
    </section>
  );
}

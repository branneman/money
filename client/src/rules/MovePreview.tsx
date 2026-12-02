// Under a rule that ▲ or ▼ would move: what the move changes, and Save or Cancel. After the
// other person saved first, it is worked out over their rules and offers to apply the move
// again, or says the move no longer applies.
import type { Move } from "@money/shared";

import { rulesCopy, saveCopy } from "../copy.ts";
import controls from "../ui/controls.module.css";
import { movedCount } from "./change.ts";
import type { RulePreview } from "./change.ts";
import { Preview } from "./Preview.tsx";
import styles from "./Rules.module.css";

const summaryOf = (moves: readonly Move[]): string => {
  const n = movedCount(moves);
  return n === 0 ? rulesCopy.previewNone : rulesCopy.summary(n);
};

export function MovePreview({
  change,
  stale,
  saving,
  nameOf,
  onSave,
  onCancel,
}: {
  change: RulePreview;
  stale: boolean;
  saving: boolean;
  nameOf: (category: string | null) => string;
  onSave: () => void;
  onCancel: () => void;
}) {
  return (
    <div className={styles.pending}>
      {stale ? <p className={styles.line}>{saveCopy.stale}</p> : null}
      {change.kind === "change" ? (
        <Preview moves={change.moves} summary={summaryOf(change.moves)} nameOf={nameOf} />
      ) : (
        <p className={styles.line}>
          {change.kind === "gone" ? rulesCopy.noLonger : rulesCopy.unchanged}
        </p>
      )}
      <div className={styles.actions}>
        {change.kind === "change" ? (
          <button
            type="button"
            className={`${controls.button} ${controls.primary}`}
            disabled={saving}
            onClick={onSave}
          >
            {stale ? rulesCopy.applyAgain : rulesCopy.save}
          </button>
        ) : null}
        <button type="button" className={controls.button} disabled={saving} onClick={onCancel}>
          {rulesCopy.cancel}
        </button>
      </div>
    </div>
  );
}

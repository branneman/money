// The one step that puts a list stored in an older order into bands: a sheet that says what
// moves and what changes category, as the editor does, and saves only on "Put in order". Back,
// Escape and Cancel close it and save nothing. When the other person saved first, the store
// takes their rules, what changes is worked out again over them, and the same step can be
// applied again on top.
import type { OwnerSet, Rule } from "@money/shared";
import { useState } from "react";

import { rulesMovedUp } from "../data/bands.ts";

import type { Api } from "../api.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { rulesCopy, tableCopy } from "../copy.ts";
import type { Store } from "../data/store.ts";
import type { Household } from "../household.ts";
import type { Notice } from "../transactions/use-override-save.ts";
import controls from "../ui/controls.module.css";
import sheet from "../ui/Sheet.module.css";
import { Sheet } from "../ui/Sheet.tsx";
import { Preview } from "./Preview.tsx";
import { titlesIn } from "./reading.ts";
import { summaryOf } from "./RuleEdit.tsx";
import { useRuleSave } from "./use-rule-save.ts";
import styles from "./Rules.module.css";

export function PutInOrder({
  store,
  lens,
  api,
  csrf,
  onStore,
  household,
  nameOf,
  onClose,
  onDone,
  returnFocus,
}: {
  store: Store;
  lens: OwnerSet;
  api: Api;
  csrf: string;
  onStore: (update: (current: Store) => Store) => void;
  household: Household;
  nameOf: (category: string | null) => string;
  // Cancel, Escape or Back: nothing is saved.
  onClose: () => void;
  // Saved, or found already in order: the words for the screen.
  onDone: (text: string) => void;
  returnFocus: () => void;
}) {
  const { saving, previewOf, save } = useRuleSave({ store, lens, api, csrf, onStore });
  const [notice, setNotice] = useState<Notice | null>(null);
  const [again, setAgain] = useState(false);
  const change = previewOf({ kind: "order" });
  const stored = store.data.rules[lens.key]?.rules ?? [];
  const movedUp = rulesMovedUp(stored, household);
  const titleOf = titlesIn(stored, store.data.categories.categories);
  const names = (rules: readonly Rule[]): string => rules.map((r) => titleOf(r.id)).join(", ");
  const movedCount = movedUp.reduce((n, m) => n + m.rules.length, 0);

  const submit = async (): Promise<void> => {
    setNotice(null);
    const outcome = await save({ kind: "order" });
    switch (outcome.kind) {
      case "saved":
        onDone(rulesCopy.putInOrderDone(movedCount, outcome.moved));
        return;
      case "same":
        onDone(rulesCopy.unchanged);
        return;
      case "gone":
        throw new Error("putting in order named a rule that is not there");
      case "stale":
        setAgain(true);
        setNotice(outcome.notice);
        return;
      case "failed":
        setNotice(outcome.notice);
        return;
    }
  };

  return (
    <Sheet
      title={rulesCopy.putInOrderTitle}
      shows="put in order"
      closable={false}
      onClose={onClose}
      returnFocus={returnFocus}
      actions={
        <>
          <button type="button" className={controls.button} onClick={onClose}>
            {rulesCopy.cancel}
          </button>
          <button
            type="button"
            className={`${controls.button} ${controls.primary}`}
            disabled={saving}
            onClick={() => void submit()}
          >
            {again ? rulesCopy.applyAgain : rulesCopy.putInOrder}
          </button>
        </>
      }
    >
      <div className={styles.edit}>
        <p className={sheet.line}>{rulesCopy.putInOrderHelp}</p>
        {movedUp.map((m) => (
          <p key={m.tab} className={sheet.line}>
            {m.tab === "date-ranges"
              ? rulesCopy.movesToTop(m.rules.length, names(m.rules))
              : rulesCopy.movesAboveCommon(m.rules.length, names(m.rules))}
          </p>
        ))}
        <Preview
          moves={change.kind === "change" ? change.moves : null}
          summary={summaryOf(change)}
          nameOf={nameOf}
          household={household}
        />
        <SaveStatus
          message={saving ? tableCopy.saving : (notice?.text ?? null)}
          problem={!saving && notice?.problem === true}
          reloadLabel={saving ? null : (notice?.reloadLabel ?? null)}
        />
      </div>
    </Sheet>
  );
}

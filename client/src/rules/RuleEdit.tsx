// A rule edited where it is read, as the panel's or the sheet's parts: its rows turned into
// fields, the latest it takes into "What changes", and Cancel and Save where Edit was; "Delete
// this rule" last, which leads to what deleting changes. The screen holds the edit
// (editing.ts) and draws the panel or the sheet, so one stays in place as reading turns into
// editing and back; this works out what the edit shows and does. A rule is checked as the
// server will check it before anything is sent, and each field says its own problem, focus
// going to the first. Before it is saved, the edit says what it changes, and when the rule
// would share transactions with another Common rule, which of the two keeps them. When the
// other person saved first, the store takes their rules, the preview is worked out again over
// them, and Save applies the edit again on top.
import type { OwnerSet, Rule } from "@money/shared";
import { useDeferredValue, useEffect, useId, useMemo, useRef } from "react";

import type { Api } from "../api.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { rulesCopy, tableCopy } from "../copy.ts";
import type { Tab } from "../data/bands.ts";
import type { Store } from "../data/store.ts";
import type { Household } from "../household.ts";
import { told } from "../transactions/use-override-save.ts";
import controls from "../ui/controls.module.css";
import sheet from "../ui/Sheet.module.css";
import { changedMeanwhile, inOrderLine, movedCount } from "./change.ts";
import type { RulePreview } from "./change.ts";
import { ConditionFields } from "./ConditionFields.tsx";
import {
  addable,
  checkedPlaces,
  editTab,
  placeLine,
  ruleEditOf,
  sentChecked,
  withCondition,
} from "./editing.ts";
import type { EditState } from "./editing.ts";
import { FieldProblem } from "./FieldProblem.tsx";
import { heldAsIs, othersTicked, ownerGroups, ruleOf } from "./form.ts";
import type { RuleForm } from "./form.ts";
import { Meanwhile } from "./Meanwhile.tsx";
import { overlapsAfter } from "./overlaps.ts";
import { Preview } from "./Preview.tsx";
import { overlapTitlesIn, sharedOf, titleOf } from "./reading.ts";
import type { SharedWith } from "./reading.ts";
import { Overlapping } from "./RulePanel.tsx";
import type { Side } from "./RulePanel.tsx";
import styles from "./Rules.module.css";
import type { RuleSaved } from "./use-rule-save.ts";
import { useRuleSave } from "./use-rule-save.ts";

// How an edit ended: the words for the screen, and the rule to read next with its tab, or
// null when it was deleted.
export type EditDone = { id: string; text: string; chosen: { id: string; tab: Tab } | null };

export const summaryOf = (change: RulePreview | null): string => {
  if (change === null) return rulesCopy.previewIncomplete;
  if (change.kind === "gone") return rulesCopy.noLonger;
  if (change.kind === "same") return rulesCopy.previewSame;
  const n = movedCount(change.moves);
  return n === 0 ? rulesCopy.previewNone : rulesCopy.summary(n);
};

export function useRuleEdit({
  editing,
  onEditing,
  store,
  lens,
  api,
  csrf,
  onStore,
  household,
  nameOf,
  wordsOf,
  onCancel,
  onDone,
}: {
  editing: EditState | null;
  onEditing: (update: (editing: EditState) => EditState) => void;
  store: Store;
  lens: OwnerSet;
  api: Api;
  csrf: string;
  onStore: (update: (current: Store) => Store) => void;
  household: Household;
  nameOf: (category: string | null) => string;
  // A rule's conditions in words.
  wordsOf: (rule: Rule) => string;
  onCancel: () => void;
  onDone: (done: EditDone) => void;
}): Side | null {
  const id = useId();
  const categories = store.data.categories.categories;
  const { saving, rules, rows, own, previewOf, save } = useRuleSave({
    store,
    lens,
    api,
    csrf,
    onStore,
  });
  const groups = useMemo(() => ownerGroups(household), [household]);
  // What changes, and any overlap, follow the typing as soon as they can.
  const lagging = useDeferredValue(editing);
  const change = useMemo((): RulePreview | null => {
    if (lagging === null) return null;
    if (lagging.mode === "delete") return previewOf({ kind: "remove", id: lagging.id });
    if (lagging.form === null) return null;
    const made = ruleOf(lagging.form, lagging.id, lens.accounts, household, own, lagging.base);
    return made.ok ? previewOf(ruleEditOf(lagging, made.rule, rules, household)) : null;
  }, [lagging, lens.accounts, household, own, rules, previewOf]);
  const shares = useMemo((): SharedWith[] => {
    if (lagging === null || lagging.mode === "delete" || change === null) return [];
    const after = change.kind === "change" ? change.rules : change.kind === "same" ? rules : null;
    if (after === null) return [];
    return sharedOf(
      overlapsAfter(after, rows, household, lagging.id),
      overlapTitlesIn(after, categories),
    );
  }, [lagging, change, rules, rows, household, categories]);

  // A Save that found problems: once they are drawn, focus goes to the first.
  const body = useRef<HTMLDivElement>(null);
  const toProblem = useRef(false);
  useEffect(() => {
    if (!toProblem.current) return;
    toProblem.current = false;
    body.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
  });

  if (editing === null) return null;

  const { id: editId, base, form, mode } = editing;
  // This edit, and not one begun after it while a save was on its way.
  const update = (next: (editing: EditState) => EditState): void =>
    onEditing((current) => (current.id === editId ? next(current) : current));
  const updateForm = (changes: Partial<RuleForm>): void =>
    update((current) =>
      current.form === null ? current : { ...current, form: { ...current.form, ...changes } },
    );

  // The fields say their problems as they are typed, once Save has been tried.
  const now = form === null ? null : ruleOf(form, editId, lens.accounts, household, own, base);
  const problems = editing.tried && now !== null && !now.ok ? now.problems : {};
  // Save was tried with fields to change: the status line says so, as a problem.
  const fix = editing.tried && now !== null && !now.ok && mode === "edit";
  const tab = editTab(editing, household);
  const places = tab === "between-us" ? checkedPlaces(rules, editId, household) : null;
  // The other person's version of the rule, when they changed it since the edit began, or
  // whether they deleted it.
  const theirs = base === null ? null : changedMeanwhile(base, rules);
  const deleted = base !== null && !rules.some((r) => r.id === base.id);
  const blocked = change?.kind === "gone";
  // On a list stored in an older order, the save puts it in order too, and says so.
  const inOrder = change?.kind === "change" ? inOrderLine(change.alsoInOrder, change.moves) : null;

  const finish = (outcome: RuleSaved, done: (moved: number) => string): void => {
    switch (outcome.kind) {
      case "saved":
        onDone({
          id: editId,
          text: done(outcome.moved),
          chosen: mode === "delete" ? null : { id: editId, tab },
        });
        return;
      case "same":
        onDone({ id: editId, text: rulesCopy.unchanged, chosen: { id: editId, tab } });
        return;
      case "gone":
        update((current) => ({ ...current, notice: told(rulesCopy.noLonger) }));
        return;
      case "stale":
        update((current) => ({ ...current, again: true, notice: outcome.notice }));
        return;
      case "failed":
        update((current) => ({ ...current, notice: outcome.notice }));
        return;
    }
  };

  const submit = async (): Promise<void> => {
    update((current) => ({ ...current, notice: null }));
    if (mode === "delete") {
      finish(await save({ kind: "remove", id: editId }), rulesCopy.deletedRule);
      return;
    }
    if (now === null) throw new Error("Save was pressed on a rule the fields cannot hold");
    update((current) => ({ ...current, tried: true }));
    if (!now.ok) {
      toProblem.current = true;
      return;
    }
    finish(
      await save(ruleEditOf(editing, now.rule, rules, household)),
      base === null ? rulesCopy.added : rulesCopy.saved,
    );
  };

  const switchTo = (next: EditState["mode"]): void =>
    update((current) => ({ ...current, mode: next, notice: null, again: false }));

  const actions = (
    <>
      <button type="button" className={controls.button} onClick={onCancel}>
        {rulesCopy.cancel}
      </button>
      {mode === "edit" && form !== null ? (
        <button
          type="button"
          className={`${controls.button} ${controls.primary}`}
          disabled={saving || blocked}
          onClick={() => void submit()}
        >
          {editing.again ? rulesCopy.applyAgain : rulesCopy.save}
        </button>
      ) : null}
    </>
  );

  const content = (
    <div ref={body} className={styles.edit}>
      {deleted ? (
        <p className={sheet.line}>{rulesCopy.deletedMeanwhile}</p>
      ) : theirs === null ? null : (
        <Meanwhile
          rule={theirs}
          deleting={mode === "delete"}
          categories={categories}
          wordsOf={wordsOf}
        />
      )}
      {mode === "delete" ? (
        <p className={sheet.line}>{rulesCopy.deleteHelp}</p>
      ) : form === null ? (
        <>
          <p className={sheet.line}>{base === null ? null : wordsOf(base)}</p>
          <p className={sheet.hint}>{rulesCopy.cannotEdit}</p>
        </>
      ) : (
        <ConditionFields
          id={id}
          form={form}
          shown={editing.shown}
          offered={addable(editing)}
          problems={problems}
          held={base === null ? null : heldAsIs(base)}
          categories={categories}
          nameOf={nameOf}
          accounts={lens.accounts}
          groups={groups}
          own={own}
          checked={
            places === null
              ? null
              : {
                  places,
                  place: sentChecked(editing.checked, tab, places) ?? places.current,
                }
          }
          onChange={updateForm}
          onOthersLeft={() =>
            update((current) =>
              current.form === null
                ? current
                : { ...current, form: othersTicked(current.form, household, own) },
            )
          }
          onAdd={(condition) => update((current) => withCondition(current, condition, categories))}
          onChecked={(place) => update((current) => ({ ...current, checked: place }))}
        />
      )}

      {mode === "edit" && form === null ? null : (
        <Preview
          moves={change?.kind === "change" ? change.moves : null}
          summary={summaryOf(change)}
          nameOf={nameOf}
          household={household}
        >
          {inOrder === null ? null : <p className={styles.hint}>{inOrder}</p>}
          {shares.map((shared) => (
            <Overlapping
              key={shared.other}
              words={rulesCopy.sharesAfter(shared.title, shared.transactions.length)}
              hint={rulesCopy.sharesHint}
              shared={shared}
              household={household}
            />
          ))}
        </Preview>
      )}

      {mode === "delete" ? (
        <div className={styles.actions}>
          <button
            type="button"
            className={`${controls.button} ${controls.primary}`}
            disabled={saving || blocked}
            onClick={() => void submit()}
          >
            {editing.again ? rulesCopy.applyAgain : rulesCopy.deleteConfirm}
          </button>
          <button
            type="button"
            className={controls.button}
            disabled={saving}
            onClick={() => switchTo("edit")}
          >
            {rulesCopy.keep}
          </button>
        </div>
      ) : base === null || deleted ? null : (
        <div className={styles.part}>
          <div className={styles.actions}>
            <button
              type="button"
              className={controls.button}
              disabled={saving}
              onClick={() => switchTo("delete")}
            >
              {rulesCopy.delete}
            </button>
          </div>
        </div>
      )}

      {/* A problem no field owns, beside the save's own words. */}
      <FieldProblem id={`${id}-rule-problem`} text={problems.rule} />
      <SaveStatus
        message={saving ? tableCopy.saving : (editing.notice?.text ?? (fix ? rulesCopy.fix : null))}
        problem={!saving && (editing.notice === null ? fix : editing.notice.problem)}
        reloadLabel={saving ? null : (editing.notice?.reloadLabel ?? null)}
      />
    </div>
  );

  return {
    place: placeLine(editing, tab, household),
    title: base === null ? rulesCopy.newTitle : titleOf(base, categories),
    actions,
    body: content,
    shows: `edit ${editId}`,
    cancel: onCancel,
  };
}

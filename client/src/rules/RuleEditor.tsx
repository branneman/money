// A rule, new or existing, in a sheet: its fields, the preview of what the change would move,
// and Save. A rule is checked as the server will check it before anything is sent, and each
// field says its own problem. Deleting is previewed the same way. When the other person saved
// first, the store takes their rules, the preview is worked out again over them, and the same
// button applies the change again.
import type { OwnerSet, Rule } from "@money/shared";
import { useDeferredValue, useEffect, useId, useMemo, useState } from "react";

import type { Api } from "../api.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { rulesCopy, tableCopy } from "../copy.ts";
import type { RuleEdit } from "../data/edits.ts";
import { newId } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { told } from "../transactions/use-override-save.ts";
import type { Notice } from "../transactions/use-override-save.ts";
import controls from "../ui/controls.module.css";
import { Sheet } from "../ui/Sheet.tsx";
import sheet from "../ui/Sheet.module.css";
import { movedCount } from "./change.ts";
import type { RulePreview } from "./change.ts";
import { emptyForm, formOf, ruleOf } from "./form.ts";
import type { RuleForm } from "./form.ts";
import { MORE_FIELDS, MoreFields, usesMore } from "./MoreFields.tsx";
import { Preview } from "./Preview.tsx";
import { RuleFields } from "./RuleFields.tsx";
import type { RuleSaved } from "./use-rule-save.ts";
import { useRuleSave } from "./use-rule-save.ts";

// The rule being edited and its number, or null for a new one.
export type Editing = { rule: Rule; position: number } | null;

type Mode = "edit" | "delete";

const summaryOf = (change: RulePreview | null): string => {
  if (change === null) return rulesCopy.previewIncomplete;
  if (change.kind === "gone") return rulesCopy.noLonger;
  if (change.kind === "same") return rulesCopy.previewSame;
  const n = movedCount(change.moves);
  return n === 0 ? rulesCopy.previewNone : rulesCopy.summary(n);
};

export function RuleEditor({
  editing,
  words,
  store,
  lens,
  api,
  csrf,
  nameOf,
  onStore,
  onDone,
  onClose,
  returnFocus,
}: {
  editing: Editing;
  // The rule's conditions in words, for a rule the fields cannot show.
  words: string | null;
  store: Store;
  lens: OwnerSet;
  api: Api;
  csrf: string;
  nameOf: (category: string | null) => string;
  onStore: (update: (current: Store) => Store) => void;
  onDone: (text: string) => void;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const id = useId();
  const [ruleId] = useState(
    () => editing?.rule.id ?? newId("r", (bytes) => crypto.getRandomValues(bytes)),
  );
  // Null for a rule the fields cannot hold; it can still be deleted.
  const [initial] = useState<RuleForm | null>(() =>
    editing === null ? emptyForm() : formOf(editing.rule),
  );
  const [form, setForm] = useState<RuleForm>(() => initial ?? emptyForm());
  const [mode, setMode] = useState<Mode>("edit");
  const [tried, setTried] = useState(false);
  const [moreOpen, setMoreOpen] = useState(() => initial !== null && usesMore(initial));
  const [notice, setNotice] = useState<Notice | null>(null);
  const [again, setAgain] = useState(false);
  // Counts the tries of a Save that found problems; each moves focus to the first of them.
  const [refused, setRefused] = useState(0);
  const { saving, previewOf, save } = useRuleSave({ store, lens, api, csrf, onStore });

  const isNew = editing === null;
  const editOf = (rule: Rule): RuleEdit =>
    isNew ? { kind: "append", rule } : { kind: "replace", rule };

  // The fields say their problems as they are typed, once Save has been tried; the preview
  // follows the typing as soon as it can.
  const now = ruleOf(form, ruleId, lens.accounts);
  const problems = tried && !now.ok ? now.problems : {};
  const deferred = useDeferredValue(form);
  const made = useMemo(
    () => ruleOf(deferred, ruleId, lens.accounts),
    [deferred, ruleId, lens.accounts],
  );
  const change = useMemo((): RulePreview | null => {
    if (mode === "delete") return previewOf({ kind: "remove", id: ruleId });
    if (initial === null || !made.ok) return null;
    return previewOf(
      isNew ? { kind: "append", rule: made.rule } : { kind: "replace", rule: made.rule },
    );
  }, [mode, initial, made, isNew, ruleId, previewOf]);

  const finish = (outcome: RuleSaved, done: (moved: number) => string): void => {
    switch (outcome.kind) {
      case "saved":
        onDone(done(outcome.moved));
        return;
      case "same":
        onDone(rulesCopy.unchanged);
        return;
      case "gone":
        setNotice(told(rulesCopy.noLonger));
        return;
      case "stale":
        setAgain(true);
        setNotice(outcome.notice);
        return;
      case "failed":
        setNotice(outcome.notice);
        return;
    }
  };

  const submit = async (): Promise<void> => {
    setNotice(null);
    if (mode === "delete") {
      finish(await save({ kind: "remove", id: ruleId }), rulesCopy.deletedRule);
      return;
    }
    setTried(true);
    if (!now.ok) {
      if (MORE_FIELDS.some((field) => field in now.problems)) setMoreOpen(true);
      setRefused((n) => n + 1);
      return;
    }
    finish(await save(editOf(now.rule)), isNew ? rulesCopy.added : rulesCopy.saved);
  };

  useEffect(() => {
    if (refused === 0) return;
    document.querySelector<HTMLElement>('dialog[open] [aria-invalid="true"]')?.focus();
  }, [refused]);

  const switchTo = (next: Mode): void => {
    setMode(next);
    setNotice(null);
    setAgain(false);
  };

  const update = (changes: Partial<RuleForm>): void => setForm((f) => ({ ...f, ...changes }));
  const title = isNew ? rulesCopy.newTitle : rulesCopy.rule(editing.position, editing.rule.name);
  const blocked = change?.kind === "gone";

  return (
    <Sheet title={title} onClose={onClose} returnFocus={returnFocus}>
      {isNew ? <p className={sheet.hint}>{rulesCopy.newHelp}</p> : null}
      {mode === "delete" ? (
        <p className={sheet.line}>{rulesCopy.deleteHelp}</p>
      ) : initial === null ? (
        <>
          <p className={sheet.line}>{words}</p>
          <p className={sheet.hint}>{rulesCopy.cannotEdit}</p>
        </>
      ) : (
        <>
          <RuleFields
            id={id}
            form={form}
            problems={problems}
            categories={store.data.categories.categories}
            onChange={update}
          />
          <MoreFields
            id={id}
            form={form}
            problems={problems}
            accounts={lens.accounts}
            categories={store.data.categories.categories}
            nameOf={nameOf}
            open={moreOpen}
            onOpen={setMoreOpen}
            onChange={update}
          />
        </>
      )}

      {mode === "edit" && initial === null ? null : (
        <Preview
          moves={change?.kind === "change" ? change.moves : null}
          summary={summaryOf(change)}
          nameOf={nameOf}
        />
      )}

      <div className={sheet.actions}>
        {mode === "edit" && initial !== null ? (
          <button
            type="button"
            className={`${controls.button} ${controls.primary}`}
            disabled={saving || blocked}
            onClick={() => void submit()}
          >
            {again ? rulesCopy.applyAgain : rulesCopy.save}
          </button>
        ) : null}
        {mode === "edit" && !isNew ? (
          <button type="button" className={controls.button} onClick={() => switchTo("delete")}>
            {rulesCopy.delete}
          </button>
        ) : null}
        {mode === "delete" ? (
          <>
            <button
              type="button"
              className={`${controls.button} ${controls.primary}`}
              disabled={saving || blocked}
              onClick={() => void submit()}
            >
              {again ? rulesCopy.applyAgain : rulesCopy.deleteConfirm}
            </button>
            {initial === null ? null : (
              <button type="button" className={controls.button} onClick={() => switchTo("edit")}>
                {rulesCopy.keep}
              </button>
            )}
          </>
        ) : null}
      </div>

      <SaveStatus
        message={
          saving
            ? tableCopy.saving
            : (notice?.text ?? (tried && !now.ok && mode === "edit" ? rulesCopy.fix : null))
        }
        reloadLabel={saving ? null : (notice?.reloadLabel ?? null)}
      />
    </Sheet>
  );
}

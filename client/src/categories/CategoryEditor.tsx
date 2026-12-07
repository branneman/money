// A category, new or existing, in a sheet: its name, description and group; and, for an existing
// one, merging into another or deleting, each after a preview of what it moves among the
// person's own transactions. When the other person saved first, the store takes their
// categories, the preview is worked out again over them, and the same button applies the
// change again.
import { GROUPS, UNCATEGORISED, deepEqual } from "@money/shared";
import type { Category, Group } from "@money/shared";
import { useId, useMemo, useState } from "react";

import { SaveStatus } from "../app/SaveStatus.tsx";
import { categoriesCopy, tableCopy } from "../copy.ts";
import type { CategoryEdit } from "../data/edits.ts";
import { newId } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { inUse } from "../inbox/queue.ts";
import { categoryState } from "../rules/change.ts";
import { Preview } from "../rules/Preview.tsx";
import { refused } from "../transactions/use-override-save.ts";
import type { Notice } from "../transactions/use-override-save.ts";
import controls from "../ui/controls.module.css";
import sheet from "../ui/Sheet.module.css";
import { Sheet } from "../ui/Sheet.tsx";
import styles from "./Categories.module.css";
import { categoryPreview } from "./change.ts";
import type { CategoryPreview } from "./change.ts";
import { LOCALE } from "../format.ts";
import { refusalText } from "./use-category-save.ts";
import type { CategorySaved } from "./use-category-save.ts";

type Mode = "edit" | "merge" | "delete";

const stateWords = (category: Category, categories: readonly Category[]): string | null => {
  const state = categoryState(category.id, categories);
  if (state.kind === "deleted") return categoriesCopy.stateDeleted;
  if (state.kind === "merged") return categoriesCopy.stateMerged(state.into);
  return null;
};

export function CategoryEditor({
  editing,
  store,
  saving,
  save,
  onDone,
  onClose,
  returnFocus,
}: {
  // The category being edited as it was when opened, or null for a new one.
  editing: Category | null;
  store: Store;
  saving: boolean;
  save: (edit: CategoryEdit) => Promise<CategorySaved>;
  onDone: (text: string) => void;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const id = useId();
  const [newCategoryId] = useState(() => newId("c", (bytes) => crypto.getRandomValues(bytes)));
  const [name, setName] = useState(editing?.name ?? "");
  const [description, setDescription] = useState(editing?.description ?? "");
  const [group, setGroup] = useState<Group>(editing?.group ?? "day-to-day");
  const [into, setInto] = useState("");
  const [mode, setMode] = useState<Mode>("edit");
  const [tried, setTried] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [again, setAgain] = useState(false);

  const categories = store.data.categories.categories;
  const names = useMemo(
    () =>
      new Map([
        ...categories.map((c) => [c.id, c.name] as const),
        [UNCATEGORISED, tableCopy.uncategorised] as const,
      ]),
    [categories],
  );
  const nameOf = (category: string | null): string =>
    category === null ? tableCopy.uncategorised : (names.get(category) ?? category);

  const targetId = editing?.id ?? newCategoryId;
  const trimmed = name.trim();
  const edit = (): CategoryEdit | null => {
    if (mode === "delete") return { kind: "delete", id: targetId };
    if (mode === "merge") return into === "" ? null : { kind: "merge", id: targetId, into };
    if (trimmed === "") return null;
    return editing === null
      ? { kind: "add", category: { id: targetId, name: trimmed, description, group } }
      : { kind: "update", id: targetId, name: trimmed, description, group };
  };
  const pending = edit();

  // What delete and merge would move, over the categories as they are now. Memoised on
  // what the edit is made of, not on `pending`, which is a new object every render.
  const change = useMemo((): CategoryPreview | null => {
    if (mode === "delete") return categoryPreview(store, { kind: "delete", id: targetId });
    if (mode === "merge" && into !== "")
      return categoryPreview(store, { kind: "merge", id: targetId, into });
    return null;
  }, [mode, targetId, into, store]);

  // The other person's version of this category, when they changed it since it was opened.
  const current = editing === null ? null : categories.find((c) => c.id === editing.id);
  const theirs =
    editing !== null && !deepEqual(current ?? null, editing) ? (current ?? null) : null;

  const submit = async (): Promise<void> => {
    setNotice(null);
    setTried(true);
    if (pending === null) return;
    const outcome = await save(pending);
    switch (outcome.kind) {
      case "saved":
        onDone(doneText(pending));
        return;
      case "refused":
        setNotice(refused(refusalText(outcome.reason, aboutName(pending))));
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

  // The name a refusal is about: the one being typed, or the category's own.
  const aboutName = (about: CategoryEdit): string => {
    if (about.kind === "add") return about.category.name;
    if (about.kind === "update") return about.name;
    return nameOf(targetId);
  };

  const doneText = (done: CategoryEdit): string => {
    if (done.kind === "add") return categoriesCopy.added;
    if (done.kind === "delete") return categoriesCopy.deleted(nameOf(done.id));
    if (done.kind === "merge") return categoriesCopy.merged(nameOf(done.id), nameOf(done.into));
    return categoriesCopy.saved;
  };

  const switchTo = (next: Mode): void => {
    setMode(next);
    setNotice(null);
    setAgain(false);
  };

  const summary = (): string => {
    if (mode === "merge" && change === null) return categoriesCopy.mergePreviewWait;
    if (change === null || change.kind === "refused") return "";
    const n = change.moves.reduce((sum, move) => sum + move.transactions.length, 0);
    return n === 0 ? categoriesCopy.previewNone : categoriesCopy.summary(n);
  };
  const refusedNow = change?.kind === "refused" ? change.reason : null;
  const mergeTargets = categories
    .filter((c) => inUse(c) && c.id !== targetId)
    .sort((a, b) => a.name.localeCompare(b.name, LOCALE, { sensitivity: "base" }));
  const theirState = theirs === null ? null : stateWords(theirs, categories);
  const primary = (label: string) => (
    <button
      type="button"
      className={`${controls.button} ${controls.primary}`}
      disabled={saving || refusedNow !== null}
      onClick={() => void submit()}
    >
      {again ? categoriesCopy.applyAgain : label}
    </button>
  );

  return (
    <Sheet
      title={editing === null ? categoriesCopy.newTitle : categoriesCopy.editCategory(editing.name)}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      {editing !== null && theirs === null && current === undefined ? (
        <p className={sheet.problem}>{categoriesCopy.gone}</p>
      ) : null}
      {theirs === null ? null : (
        <section className={styles.meanwhile}>
          <p className={sheet.line}>{categoriesCopy.meanwhile}</p>
          <p className={sheet.line}>
            {categoriesCopy.theirs(theirs.name, categoriesCopy.groupNames[theirs.group])}
          </p>
          {theirState === null ? null : <p className={sheet.line}>{theirState}</p>}
          <p className={sheet.line}>{categoriesCopy.meanwhileApply}</p>
        </section>
      )}

      {mode === "edit" ? (
        <>
          <div className={sheet.label}>
            <label htmlFor={`${id}-name`}>{categoriesCopy.name}</label>
            <input
              id={`${id}-name`}
              className={controls.field}
              value={name}
              maxLength={100}
              aria-invalid={tried && trimmed === ""}
              aria-describedby={tried && trimmed === "" ? `${id}-name-problem` : undefined}
              onChange={(event) => setName(event.target.value)}
            />
            {tried && trimmed === "" ? (
              <p id={`${id}-name-problem`} className={sheet.problem}>
                {categoriesCopy.nameRequired}
              </p>
            ) : null}
          </div>
          <div className={sheet.label}>
            <label htmlFor={`${id}-description`}>{categoriesCopy.description}</label>
            <textarea
              id={`${id}-description`}
              className={controls.field}
              rows={3}
              value={description}
              maxLength={1000}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>
          <div className={sheet.label}>
            <label htmlFor={`${id}-group`}>{categoriesCopy.group}</label>
            <select
              id={`${id}-group`}
              className={controls.select}
              value={group}
              onChange={(event) => setGroup(event.target.value as Group)}
            >
              {GROUPS.map((g) => (
                <option key={g} value={g}>
                  {categoriesCopy.groupNames[g]}
                </option>
              ))}
            </select>
          </div>
        </>
      ) : mode === "merge" ? (
        <>
          <p className={sheet.line}>{categoriesCopy.mergeHelp}</p>
          <div className={sheet.label}>
            <label htmlFor={`${id}-into`}>{categoriesCopy.mergeInto}</label>
            <select
              id={`${id}-into`}
              className={controls.select}
              value={into}
              onChange={(event) => setInto(event.target.value)}
            >
              <option value="">{categoriesCopy.chooseTarget}</option>
              {mergeTargets.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>
        </>
      ) : (
        <p className={sheet.line}>{categoriesCopy.deleteHelp}</p>
      )}

      {mode === "edit" ? null : (
        <>
          <Preview
            moves={change?.kind === "change" ? change.moves : null}
            summary={refusedNow === null ? summary() : refusalText(refusedNow, nameOf(targetId))}
            nameOf={nameOf}
          />
          <p className={sheet.hint}>{categoriesCopy.partnerPrivate}</p>
        </>
      )}

      <div className={sheet.actions}>
        {mode === "edit" ? primary(categoriesCopy.save) : null}
        {mode === "merge" ? primary(categoriesCopy.confirmMerge) : null}
        {mode === "delete" ? primary(categoriesCopy.confirmDelete) : null}
        {mode === "edit" && editing !== null ? (
          <>
            <button
              type="button"
              className={controls.button}
              disabled={saving}
              onClick={() => switchTo("merge")}
            >
              {categoriesCopy.merge}
            </button>
            <button
              type="button"
              className={controls.button}
              disabled={saving}
              onClick={() => switchTo("delete")}
            >
              {categoriesCopy.delete}
            </button>
          </>
        ) : null}
        {mode === "edit" ? null : (
          <button
            type="button"
            className={controls.button}
            disabled={saving}
            onClick={() => switchTo("edit")}
          >
            {categoriesCopy.keep}
          </button>
        )}
      </div>

      <SaveStatus
        message={saving ? tableCopy.saving : (notice?.text ?? null)}
        problem={!saving && notice?.problem === true}
        reloadLabel={saving ? null : (notice?.reloadLabel ?? null)}
      />
    </Sheet>
  );
}

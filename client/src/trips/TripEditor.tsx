// A trip edited where it is read, as the panel's or the sheet's parts: its fields, the latest it
// takes into "What changes", and Cancel and Save where Edit was; "Delete this trip" last, which
// leads to what deleting changes. The screen holds the edit (editing.ts) and draws the panel or
// the sheet, so one stays in place as reading turns into editing and back; this works out what
// the edit shows and does. A trip is checked as the server will check it before anything is
// sent, and an overlap is said at the dates. When the other person saved first, the store takes
// their trips and the edit is put again on top once, unless they changed the same trip: then
// theirs is shown and Save says "Apply again".
import {
  EMPTY_OVERRIDES,
  EMPTY_RULES,
  EMPTY_TRIPS,
  applyTripChange,
  categoriseAll,
  deepEqual,
  preview,
} from "@money/shared";
import type { Group, Move, OwnerSet, TripChange } from "@money/shared";
import { useDeferredValue, useEffect, useId, useMemo, useRef, useState } from "react";

import type { Api } from "../api.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { CategoryOptions } from "../categories/CategoryOptions.tsx";
import { TakesTicks } from "../categories/TakesTicks.tsx";
import { takesSections } from "../categories/totals.ts";
import { tableCopy, tripsCopy } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import { ownNumbersOf, withTrips } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { formatDateRange } from "../format.ts";
import { householdOf } from "../household.ts";
import { inUse } from "../inbox/queue.ts";
import { categoryLabel } from "../rules/category-label.ts";
import { categoryState } from "../rules/change.ts";
import { FieldProblem } from "../rules/FieldProblem.tsx";
import { Preview } from "../rules/Preview.tsx";
import type { Side } from "../rules/RulePanel.tsx";
import { toggled } from "../transactions/selection.ts";
import { told } from "../transactions/use-change-save.ts";
import controls from "../ui/controls.module.css";
import sheet from "../ui/Sheet.module.css";
import { changeOf, changedMeanwhile, formProblems, problemsShown } from "./editing.ts";
import type { TripEditState } from "./editing.ts";
import { problemWords, saveTripChange } from "./save.ts";
import type { TripSaved } from "./save.ts";
import styles from "./Trips.module.css";

// Saving one change to the lens's trips against the trips the store holds, and handing the
// store the document that comes back: the saved one, or the other person's.
export const useTripSave = ({
  store,
  lens,
  api,
  csrf,
  onStore,
}: {
  store: Store;
  lens: OwnerSet;
  api: Api;
  csrf: string;
  onStore: (update: (current: Store) => Store) => void;
}) => {
  const [saving, setSaving] = useState(false);
  const doc = store.data.trips[lens.key] ?? EMPTY_TRIPS;
  const save = async (change: TripChange): Promise<TripSaved> => {
    setSaving(true);
    try {
      const saved = await saveTripChange((c) => api.saveTrips(csrf, lens.key, c), change, doc);
      const taken = saved.kind === "failed" ? null : saved.document;
      if (taken !== null) onStore((current) => withTrips(current, lens, taken));
      return saved;
    } finally {
      setSaving(false);
    }
  };
  return { saving, doc, save };
};

const SPENDING: ReadonlySet<Group> = new Set(["fixed-costs", "day-to-day", "irregular"]);

// What the edit changes: the moves it makes, or why it makes none.
type Change = { kind: "change"; change: TripChange; moves: Move[] } | { kind: "same" } | null;

export type TripDone = { id: string; text: string; chosen: string | null };

export function useTripEdit({
  editing,
  onEditing,
  store,
  lens,
  api,
  csrf,
  onStore,
  onCancel,
  onDone,
}: {
  editing: TripEditState | null;
  onEditing: (update: (editing: TripEditState) => TripEditState) => void;
  store: Store;
  lens: OwnerSet;
  api: Api;
  csrf: string;
  onStore: (update: (current: Store) => Store) => void;
  onCancel: () => void;
  onDone: (done: TripDone) => void;
}): Side | null {
  const id = useId();
  const categories = store.data.categories.categories;
  const { saving, doc, save } = useTripSave({ store, lens, api, csrf, onStore });
  const household = useMemo(() => householdOf(store.data), [store.data]);
  const rows = useMemo(() => rowsOf(store, lens), [store, lens]);
  const transactions = useMemo(() => rows.map((r) => r.transaction), [rows]);
  const own = useMemo(() => ownNumbersOf(store.data, lens), [store.data, lens]);
  const rules = (store.data.rules[lens.key] ?? EMPTY_RULES).rules;
  const overrides = (store.data.overrides[lens.key] ?? EMPTY_OVERRIDES).overrides;
  const nameOf = (category: string | null): string =>
    category === null
      ? tableCopy.uncategorised
      : categoryLabel(categoryState(category, categories));

  // What changes follows the typing as soon as it can.
  const lagging = useDeferredValue(editing);
  const change = useMemo((): Change => {
    if (lagging === null) return null;
    const others = doc.trips.filter((trip) => trip.id !== lagging.id);
    if (lagging.mode === "edit" && Object.keys(formProblems(lagging.form, others)).length > 0)
      return null;
    const made = changeOf(lagging, doc.version);
    const trips = applyTripChange(doc.trips, made);
    if (deepEqual(trips, doc.trips)) return { kind: "same" };
    const after = categoriseAll(transactions, rules, overrides, categories, own, trips);
    return { kind: "change", change: made, moves: preview(transactions, store.categorised, after) };
  }, [lagging, doc, transactions, rules, overrides, categories, own, store.categorised]);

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
  const update = (next: (editing: TripEditState) => TripEditState): void =>
    onEditing((current) => (current.id === editId ? next(current) : current));
  const updateForm = (changes: Partial<typeof form>): void =>
    update((current) => ({ ...current, form: { ...current.form, ...changes } }));

  const others = doc.trips.filter((trip) => trip.id !== editId);
  const found = formProblems(form, others);
  const problems = mode === "delete" ? found : problemsShown(form, found, editing.tried);
  const fix = editing.tried && Object.keys(found).length > 0 && mode === "edit";
  // The other person's version of the trip, when they changed it since the edit began, or
  // whether they deleted it.
  const theirs = base === null ? null : changedMeanwhile(base, doc.trips);
  const deleted = base !== null && !doc.trips.some((trip) => trip.id === base.id);
  const sections = takesSections(categories);
  const ticked = new Set(form.takesFrom);
  const options = sections.flatMap((s) => s.options);
  // Every category of the spending groups.
  const live = categories.filter((c) => inUse(c) && SPENDING.has(c.group));
  // A category no longer in use stays chosen until another is.
  const current = form.category === "" ? null : categoryState(form.category, categories);

  const finish = (saved: TripSaved): void => {
    switch (saved.kind) {
      case "saved":
        onDone({
          id: editId,
          text:
            mode === "delete"
              ? tripsCopy.deletedTrip
              : base === null
                ? tripsCopy.addedTrip
                : tripsCopy.savedTrip,
          chosen: mode === "delete" ? null : editId,
        });
        return;
      case "theirs":
        update((c) => ({ ...c, again: true, refused: [], notice: told(tripsCopy.theirsShown) }));
        return;
      case "stale":
        update((c) => ({ ...c, again: true, refused: [], notice: saved.notice }));
        return;
      case "invalid": {
        // The positions the server names are in the document after the change.
        const after = applyTripChange(saved.document?.trips ?? doc.trips, changeOf(editing, 0));
        update((c) => ({ ...c, refused: problemWords(saved.problems, after), notice: null }));
        return;
      }
      case "failed":
        update((c) => ({ ...c, notice: saved.notice }));
        return;
    }
  };

  const submit = async (): Promise<void> => {
    update((c) => ({ ...c, notice: null, refused: [] }));
    if (mode === "edit") {
      update((c) => ({ ...c, tried: true }));
      if (Object.keys(found).length > 0) {
        toProblem.current = true;
        return;
      }
    }
    if (change?.kind === "same") {
      onDone({ id: editId, text: tripsCopy.unchanged, chosen: base === null ? null : editId });
      return;
    }
    finish(await save(changeOf(editing, doc.version)));
  };

  const summary =
    change === null
      ? tripsCopy.previewIncomplete
      : change.kind === "same"
        ? tripsCopy.unchanged
        : change.moves.length === 0
          ? tripsCopy.previewNone
          : tripsCopy.summary(change.moves.reduce((n, m) => n + m.transactions.length, 0));

  const actions = (
    <>
      <button type="button" className={controls.button} onClick={onCancel}>
        {tripsCopy.cancel}
      </button>
      {mode === "edit" ? (
        <button
          type="button"
          className={`${controls.button} ${controls.primary}`}
          disabled={saving || deleted}
          onClick={() => void submit()}
        >
          {editing.again ? tripsCopy.applyAgain : tripsCopy.save}
        </button>
      ) : null}
    </>
  );

  const field = (
    key: "name" | "from" | "to",
    label: string,
    type: "text" | "date",
    extra: { hint?: string } = {},
  ) => (
    <div className={sheet.label}>
      <label htmlFor={`${id}-${key}`}>{label}</label>
      <input
        id={`${id}-${key}`}
        type={type}
        className={controls.field}
        value={form[key]}
        placeholder={extra.hint}
        // Twice the limit, so a longer name pasted in is told it is too long, at the field, and
        // not cut short without a word. The limit itself (100) is held by the form's check.
        maxLength={key === "name" ? 200 : undefined}
        aria-invalid={problems[key] !== undefined}
        aria-describedby={problems[key] === undefined ? undefined : `${id}-${key}-problem`}
        onChange={(event) => updateForm({ [key]: event.target.value })}
      />
      <FieldProblem id={`${id}-${key}-problem`} text={problems[key]} />
    </div>
  );

  const content = (
    <div ref={body} className={styles.edit}>
      {deleted ? (
        <p className={sheet.line}>{tripsCopy.deletedMeanwhile}</p>
      ) : theirs === null ? null : (
        <p className={sheet.line}>
          {tripsCopy.changedMeanwhile(
            theirs.name,
            formatDateRange(theirs.from, theirs.to),
            nameOf(theirs.category),
            theirs.payments.length,
          )}
        </p>
      )}
      {mode === "delete" ? (
        <p className={sheet.line}>{tripsCopy.deleteHelp}</p>
      ) : (
        <>
          {field("name", tripsCopy.name, "text", { hint: tripsCopy.nameHint })}
          <div className={styles.dateFields}>
            {field("from", tripsCopy.from, "date")}
            {field("to", tripsCopy.to, "date")}
          </div>
          <div className={sheet.label}>
            <label htmlFor={`${id}-category`}>{tripsCopy.category}</label>
            <select
              id={`${id}-category`}
              className={controls.select}
              value={form.category}
              aria-invalid={problems.category !== undefined}
              aria-describedby={
                problems.category === undefined ? undefined : `${id}-category-problem`
              }
              onChange={(event) => updateForm({ category: event.target.value })}
            >
              <option value="">{tableCopy.chooseCategory}</option>
              {current !== null && current.kind !== "live" ? (
                <option value={form.category}>{categoryLabel(current)}</option>
              ) : null}
              <CategoryOptions categories={live} />
            </select>
            <FieldProblem id={`${id}-category-problem`} text={problems.category} />
          </div>
          <fieldset className={sheet.group}>
            <legend className={sheet.legend}>{tripsCopy.takesOverLegend}</legend>
            <p className={sheet.hint}>{tripsCopy.takesOverHint}</p>
            <TakesTicks
              sections={sections}
              tick={(option) => (
                <label key={option} className={sheet.tick}>
                  <input
                    type="checkbox"
                    checked={ticked.has(option)}
                    onChange={() =>
                      updateForm({
                        takesFrom: options.filter((o) => toggled(ticked, option).has(o)),
                      })
                    }
                  />
                  {nameOf(option === "uncategorised" ? null : option)}
                </label>
              )}
            />
          </fieldset>
        </>
      )}

      <Preview
        moves={change?.kind === "change" ? change.moves : null}
        summary={summary}
        nameOf={nameOf}
        household={household}
      />

      {mode === "delete" ? (
        <div className={styles.actions}>
          <button
            type="button"
            className={`${controls.button} ${controls.primary}`}
            disabled={saving || deleted}
            onClick={() => void submit()}
          >
            {editing.again ? tripsCopy.applyAgain : tripsCopy.deleteConfirm}
          </button>
          <button
            type="button"
            className={controls.button}
            disabled={saving}
            onClick={() => update((c) => ({ ...c, mode: "edit", notice: null, again: false }))}
          >
            {tripsCopy.keep}
          </button>
        </div>
      ) : base === null || deleted ? null : (
        <div className={styles.actions}>
          <button
            type="button"
            className={controls.button}
            disabled={saving}
            onClick={() => update((c) => ({ ...c, mode: "delete", notice: null, again: false }))}
          >
            {tripsCopy.delete}
          </button>
        </div>
      )}

      {editing.refused.length === 0 ? null : (
        <ul className={styles.refused}>
          {editing.refused.map((line, index) => (
            <li key={index} className={sheet.problem}>
              {line}
            </li>
          ))}
        </ul>
      )}
      <SaveStatus
        message={saving ? tableCopy.saving : (editing.notice?.text ?? (fix ? tripsCopy.fix : null))}
        problem={!saving && (editing.notice === null ? fix : editing.notice.problem)}
        reloadLabel={saving ? null : (editing.notice?.reloadLabel ?? null)}
      />
    </div>
  );

  return {
    place: tripsCopy.place,
    title: base === null ? tripsCopy.newTitle : base.name,
    actions,
    body: content,
    shows: `edit ${editId}`,
    cancel: onCancel,
  };
}

// A rule for the filtered dates, the way a holiday is done: a name, a category, and the
// categories it takes over on those days, with the preview of what moves before it is saved
// first in Date ranges. When the other person saved first, the store takes their rules,
// the preview is worked out again over them, and the same button applies it again.
import { EMPTY_OVERRIDES, EMPTY_TRIPS, UNCATEGORISED } from "@money/shared";
import type { Move, OwnerSet } from "@money/shared";
import { useId, useMemo, useState } from "react";

import type { Api } from "../api.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { failedNotice } from "../app/save-outcome.ts";
import { datedCopy, inboxCopy, tableCopy } from "../copy.ts";
import { applyRuleEdit } from "../data/edits.ts";
import { rowsOf } from "../data/rows.ts";
import { newId, ownNumbersOf, withRules } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { formatDate } from "../format.ts";
import { householdOf } from "../household.ts";
import { CategoryOptions } from "../categories/CategoryOptions.tsx";
import { TakesTicks } from "../categories/TakesTicks.tsx";
import { takesSections } from "../categories/totals.ts";
import { inUse } from "../inbox/queue.ts";
import { alsoPutsInOrder, inOrderLine } from "../rules/change.ts";
import controls from "../ui/controls.module.css";
import { MovedList } from "../ui/MovedList.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import styles from "../ui/Sheet.module.css";
import { datedRule, datedRulePreview, defaultTakesFrom } from "./dated-rule.ts";
import { toggled } from "./selection.ts";
import { told } from "./use-change-save.ts";
import type { Notice } from "./use-change-save.ts";

// The transactions of one move shown at most, when it is opened.
const SHOWN = 50;

const moveKey = (move: Move): string => JSON.stringify([move.from, move.to]);

export function DatedRuleSheet({
  from,
  to,
  store,
  lens,
  api,
  csrf,
  nameOf,
  onStore,
  onMade,
  onClose,
  returnFocus,
}: {
  from: string;
  to: string;
  store: Store;
  lens: OwnerSet;
  api: Api;
  csrf: string;
  nameOf: (category: string | null) => string;
  onStore: (update: (current: Store) => Store) => void;
  onMade: (text: string) => void;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const id = useId();
  const categories = store.data.categories.categories;
  const live = useMemo(() => categories.filter(inUse), [categories]);
  const [ruleId] = useState(() => newId("r", (bytes) => crypto.getRandomValues(bytes)));
  const [name, setName] = useState("");
  const [nameTried, setNameTried] = useState(false);
  const [category, setCategory] = useState("");
  const [ticked, setTicked] = useState<ReadonlySet<string>>(
    () => new Set(defaultTakesFrom(categories)),
  );
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [again, setAgain] = useState(false);

  // In the order they are offered, so the rule reads the same whichever was ticked first.
  const sections = useMemo(() => takesSections(categories), [categories]);
  const options = sections.flatMap((s) => s.options);
  const takesFrom = options.filter((o) => ticked.has(o));
  const takesKey = takesFrom.join(" ");

  const doc = store.data.rules[lens.key];
  const rules = useMemo(() => doc?.rules ?? [], [doc]);
  const version = doc?.version ?? 0;
  const overrides = (store.data.overrides[lens.key] ?? EMPTY_OVERRIDES).overrides;
  const trips = (store.data.trips[lens.key] ?? EMPTY_TRIPS).trips;
  const transactions = useMemo(() => rowsOf(store, lens).map((r) => r.transaction), [store, lens]);
  const household = useMemo(() => householdOf(store.data), [store.data]);
  const own = useMemo(() => ownNumbersOf(store.data, lens), [store.data, lens]);

  const moves = useMemo(() => {
    if (category === "" || takesKey === "") return null;
    const rule = datedRule({
      id: ruleId,
      name: "",
      from,
      to,
      category,
      takesFrom: takesKey.split(" "),
    });
    // "Before" is the store's own categorising, which already covers the lens under `rules`.
    const before = store.categorised;
    return datedRulePreview(
      { transactions, rules, overrides, categories, household, own, trips, before },
      rule,
    );
  }, [
    category,
    takesKey,
    ruleId,
    from,
    to,
    transactions,
    rules,
    overrides,
    categories,
    household,
    own,
    trips,
    store,
  ]);
  const moving = (moves ?? []).reduce((n, m) => n + m.transactions.length, 0);
  // On a list stored in an older order, the save puts it in order too, and says so.
  const inOrder = inOrderLine(alsoPutsInOrder(rules, household), moves);

  const nameProblem = name.trim() === "";

  const save = async (): Promise<void> => {
    setNameTried(true);
    if (nameProblem || category === "" || takesFrom.length === 0) return;
    const trimmed = name.trim();
    const rule = datedRule({ id: ruleId, name: trimmed, from, to, category, takesFrom });
    const next = applyRuleEdit(rules, { kind: "add", rule }, household);
    if (next === null) {
      setNotice(told(datedCopy.exists));
      return;
    }
    const moved = moving;
    setSaving(true);
    setNotice(null);
    try {
      const result = await api.saveRules(csrf, lens.key, version, next);
      if (result.kind === "ok") {
        onStore((s) => withRules(s, lens, result.document));
        onMade(datedCopy.made(trimmed, moved));
        return;
      }
      if (result.kind === "stale") {
        // Their rules at once; the preview follows them, and the button applies ours again.
        onStore((s) => withRules(s, lens, result.current));
        setAgain(true);
      }
      setNotice(failedNotice(result));
    } finally {
      setSaving(false);
    }
  };

  // One line for a screen reader, not the whole list, each time the preview changes.
  const summary =
    moves === null
      ? category === ""
        ? datedCopy.chooseCategory
        : datedCopy.previewNone
      : moves.length === 0
        ? datedCopy.previewNone
        : datedCopy.summary(moving);

  return (
    <Sheet title={datedCopy.title} onClose={onClose} returnFocus={returnFocus}>
      <p className={styles.line}>{datedCopy.dates(formatDate(from), formatDate(to))}</p>
      <p className={styles.hint}>{datedCopy.help}</p>

      <div className={styles.label}>
        <label htmlFor={`${id}-name`}>{datedCopy.name}</label>
        <input
          id={`${id}-name`}
          type="text"
          className={controls.field}
          value={name}
          maxLength={100}
          placeholder={datedCopy.nameHint}
          aria-invalid={nameTried && nameProblem}
          aria-describedby={nameTried && nameProblem ? `${id}-name-problem` : undefined}
          onChange={(event) => setName(event.target.value)}
        />
        {nameTried && nameProblem ? (
          <p id={`${id}-name-problem`} className={styles.problem}>
            {datedCopy.nameNeeded}
          </p>
        ) : null}
      </div>

      {live.length === 0 ? (
        <p className={styles.hint}>{tableCopy.noCategories}</p>
      ) : (
        <label className={styles.label}>
          {datedCopy.category}
          <select
            className={controls.select}
            value={category}
            onChange={(event) => setCategory(event.target.value)}
          >
            <option value="">{tableCopy.chooseCategory}</option>
            <CategoryOptions categories={live} />
          </select>
        </label>
      )}

      <fieldset className={styles.group}>
        <legend className={styles.legend}>{datedCopy.takesOver}</legend>
        <p className={styles.hint}>{datedCopy.takesOverHint}</p>
        <TakesTicks
          sections={sections}
          tick={(option) => (
            <label key={option} className={styles.tick}>
              <input
                type="checkbox"
                checked={ticked.has(option)}
                onChange={() => setTicked(toggled(ticked, option))}
              />
              {nameOf(option === UNCATEGORISED ? null : option)}
            </label>
          )}
        />
        {takesFrom.length === 0 ? <p className={styles.problem}>{datedCopy.tickOne}</p> : null}
      </fieldset>

      <section className={styles.section}>
        <h3 className={styles.heading}>{datedCopy.preview}</h3>
        <p className={styles.hint} aria-live="polite">
          {summary}
        </p>
        {moves === null || moves.length === 0 ? null : (
          <ul className={styles.moves}>
            {moves.map((move) => {
              const key = moveKey(move);
              const open = opened.has(key);
              return (
                <li key={key} className={styles.move}>
                  <span>
                    {datedCopy.move(nameOf(move.from), nameOf(move.to), move.transactions.length)}
                  </span>
                  <button
                    type="button"
                    className={`${controls.button} ${controls.disclosure}`}
                    aria-expanded={open}
                    onClick={() => setOpened(toggled(opened, key))}
                  >
                    {open ? datedCopy.hide : datedCopy.show}
                  </button>
                  {open ? (
                    <MovedList
                      transactions={move.transactions}
                      shown={SHOWN}
                      andMore={datedCopy.andMore}
                    />
                  ) : null}
                </li>
              );
            })}
          </ul>
        )}
        {inOrder === null ? null : <p className={styles.hint}>{inOrder}</p>}
      </section>

      <div className={styles.actions}>
        <button
          type="button"
          className={`${controls.button} ${controls.primary}`}
          disabled={saving || category === "" || takesFrom.length === 0}
          onClick={() => void save()}
        >
          {again ? inboxCopy.applyAgain : datedCopy.save}
        </button>
      </div>

      <SaveStatus
        message={saving ? tableCopy.saving : (notice?.text ?? null)}
        problem={!saving && notice?.problem === true}
        reloadLabel={saving ? null : (notice?.reloadLabel ?? null)}
      />
    </Sheet>
  );
}

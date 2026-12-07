// The household's categories, the same for both people and not following the lens: by group, each
// with its description and this year's total over what the person can see. Adding and editing
// (and from there merging and deleting) happen in a sheet; deleted and merged ones are folded
// at the bottom, where they can be brought back.
import { useMemo, useRef, useState } from "react";

import type { Category } from "@money/shared";
import type { ScreenProps } from "../app/screen.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { categoriesCopy, labels, tableCopy } from "../copy.ts";
import type { CategoryEdit } from "../data/edits.ts";
import { formatAmount } from "../format.ts";
import { refused, told } from "../transactions/use-override-save.ts";
import type { Notice } from "../transactions/use-override-save.ts";
import controls from "../ui/controls.module.css";
import styles from "./Categories.module.css";
import { CategoryEditor } from "./CategoryEditor.tsx";
import { Retired } from "./Retired.tsx";
import { groupsOf, retiredOf, thisYear, yearTotals } from "./totals.ts";
import { refusalText, useCategorySave } from "./use-category-save.ts";

export function Categories(props: ScreenProps) {
  const { store, headingRef } = props;
  const [editor, setEditor] = useState<{ editing: Category | null } | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const { saving, save } = useCategorySave(props);
  // The year is today's, read once when the screen opens.
  const [year] = useState(() => thisYear(new Date()));

  const categories = store.data.categories.categories;
  const groups = useMemo(() => groupsOf(categories), [categories]);
  const retired = useMemo(() => retiredOf(categories), [categories]);
  const totals = useMemo(
    () => yearTotals(store.data.transactions, store.categorised, year),
    [store, year],
  );
  const nameOf = (id: string): string => categories.find((c) => c.id === id)?.name ?? id;

  const openEditor = (editing: Category | null, element: HTMLElement): void => {
    opener.current = element;
    setNotice(null);
    setEditor({ editing });
  };

  const returnFocus = (): void => {
    const element = opener.current;
    if (element?.isConnected === true) element.focus();
    else headingRef.current?.focus();
  };

  // Restoring and unmerging need no preview: nothing is lost, and the name check is the
  // categories' own.
  const bringBack = async (category: Category): Promise<void> => {
    setNotice(null);
    const merged = category.deleted !== true;
    const edit: CategoryEdit = merged
      ? { kind: "unmerge", id: category.id }
      : { kind: "restore", id: category.id };
    const outcome = await save(edit);
    switch (outcome.kind) {
      case "saved":
        setNotice(
          told(
            merged
              ? categoriesCopy.unmerged(category.name)
              : categoriesCopy.restored(category.name),
          ),
        );
        return;
      case "refused":
        setNotice(refused(refusalText(outcome.reason, category.name)));
        return;
      case "stale":
        // Their categories are in the store; the list shows them, and the button is still there.
        setNotice(outcome.notice);
        return;
      case "failed":
        setNotice(outcome.notice);
        return;
    }
  };

  return (
    <div className={styles.screen}>
      <h1 ref={headingRef} tabIndex={-1}>
        {labels.categories}
      </h1>
      <p className={styles.hint}>{categoriesCopy.intro}</p>

      <div className={styles.actions}>
        <button
          type="button"
          className={controls.button}
          onClick={(event) => openEditor(null, event.currentTarget)}
        >
          {categoriesCopy.add}
        </button>
      </div>

      {/* Always on the page, so its words are heard when they arrive. */}
      <SaveStatus
        message={saving ? tableCopy.saving : (notice?.text ?? null)}
        problem={!saving && notice?.problem === true}
        reloadLabel={saving ? null : (notice?.reloadLabel ?? null)}
      />

      {groups.length === 0 ? <p>{categoriesCopy.empty}</p> : null}
      {groups.map(({ group, categories: members }) => (
        <section key={group} className={styles.group}>
          <h2 className={styles.groupHeading}>{categoriesCopy.groupNames[group]}</h2>
          <ul className={styles.list}>
            {members.map((category) => {
              const total = totals.get(category.id);
              return (
                <li key={category.id} className={styles.item}>
                  <div className={styles.head}>
                    <h3 className={styles.name}>{category.name}</h3>
                    <button
                      type="button"
                      className={controls.button}
                      aria-label={categoriesCopy.editCategory(category.name)}
                      onClick={(event) => openEditor(category, event.currentTarget)}
                    >
                      {categoriesCopy.edit}
                    </button>
                  </div>
                  <p className={category.description === "" ? styles.hint : styles.line}>
                    {category.description === ""
                      ? categoriesCopy.noDescription
                      : category.description}
                  </p>
                  <p className={`${styles.line} tabular`}>
                    {total === undefined
                      ? categoriesCopy.noTotal(year)
                      : categoriesCopy.total(
                          year,
                          total.currency === null
                            ? tableCopy.mixedCurrencies
                            : formatAmount(total.amount, total.currency),
                        )}
                  </p>
                </li>
              );
            })}
          </ul>
        </section>
      ))}

      <Retired
        categories={retired}
        into={nameOf}
        saving={saving}
        onBack={(c) => void bringBack(c)}
      />

      {editor === null ? null : (
        <CategoryEditor
          editing={editor.editing}
          store={store}
          saving={saving}
          save={save}
          onDone={(text) => {
            setEditor(null);
            setNotice(told(text));
          }}
          onClose={() => setEditor(null)}
          returnFocus={returnFocus}
        />
      )}
    </div>
  );
}

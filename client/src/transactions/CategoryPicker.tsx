// A category to set by hand: a native select of the categories in use, and the button that
// sets it. Native, so it works by touch and by keyboard without a widget library.
import type { Category } from "@money/shared";
import { useId, useState } from "react";

import { tableCopy } from "../copy.ts";
import { inUse } from "../inbox/queue.ts";
import { LOCALE } from "../format.ts";
import controls from "../ui/controls.module.css";
import styles from "./Transactions.module.css";

const byName = (a: Category, b: Category): number =>
  a.name.localeCompare(b.name, LOCALE, { sensitivity: "base" });

export function CategoryPicker({
  categories,
  action,
  saving,
  onPick,
}: {
  categories: readonly Category[];
  // The button's words.
  action: string;
  saving: boolean;
  onPick: (category: Category) => void;
}) {
  const id = useId();
  const [chosen, setChosen] = useState("");
  const live = categories.filter(inUse).sort(byName);
  const category = live.find((c) => c.id === chosen);

  if (live.length === 0) return <p className={styles.hint}>{tableCopy.noCategories}</p>;
  return (
    <div className={styles.picker}>
      <label className={styles.label} htmlFor={id}>
        {tableCopy.categoryToSet}
      </label>
      <div className={styles.inline}>
        <select
          id={id}
          className={controls.select}
          value={chosen}
          onChange={(event) => setChosen(event.target.value)}
        >
          <option value="">{tableCopy.chooseCategory}</option>
          {live.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={controls.button}
          disabled={saving || category === undefined}
          onClick={() => {
            if (category !== undefined) onPick(category);
          }}
        >
          {action}
        </button>
      </div>
    </div>
  );
}

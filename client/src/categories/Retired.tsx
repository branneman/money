// The folded section at the bottom: deleted and merged categories, each with its way back.
import type { Category } from "@money/shared";

import { categoriesCopy } from "../copy.ts";
import controls from "../ui/controls.module.css";
import styles from "./Categories.module.css";

export function Retired({
  categories,
  into,
  saving,
  onBack,
}: {
  // Already in the order to show.
  categories: readonly Category[];
  // The name of the category a merged one went into.
  into: (id: string) => string;
  saving: boolean;
  onBack: (category: Category) => void;
}) {
  return (
    <details>
      <summary className={styles.summary}>{categoriesCopy.retired}</summary>
      <div className={styles.fold}>
        {categories.length === 0 ? (
          <p className={styles.hint}>{categoriesCopy.retiredEmpty}</p>
        ) : (
          <ul className={styles.list}>
            {categories.map((category) => {
              const merged = category.deleted !== true && category.merged_into !== undefined;
              return (
                <li key={category.id} className={styles.item}>
                  <div className={styles.head}>
                    <div>
                      <h3 className={styles.name}>{category.name}</h3>
                      <p className={styles.hint}>
                        {merged && category.merged_into !== undefined
                          ? categoriesCopy.mergedInto(into(category.merged_into))
                          : categoriesCopy.deletedMark}
                      </p>
                    </div>
                    <button
                      type="button"
                      className={controls.button}
                      disabled={saving}
                      aria-label={
                        merged
                          ? categoriesCopy.unmergeNamed(category.name)
                          : categoriesCopy.restoreNamed(category.name)
                      }
                      onClick={() => onBack(category)}
                    >
                      {merged ? categoriesCopy.unmerge : categoriesCopy.restore}
                    </button>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </details>
  );
}

// What a change to the categories would do, worked out before it is saved: the new document, and
// which of the person's own transactions (across all their lenses) change category.
import { preview } from "@money/shared";
import type { CategoriesDocument, Move } from "@money/shared";
import { applyCategoryEdit } from "../data/edits.ts";
import type { CategoryEdit } from "../data/edits.ts";
import { withCategories } from "../data/store.ts";
import type { Store } from "../data/store.ts";

export type CategoryPreview =
  | { kind: "refused"; reason: "gone" | "name-taken" | "not-in-use" }
  | { kind: "change"; document: CategoriesDocument; moves: Move[] };

export const categoryPreview = (store: Store, edit: CategoryEdit): CategoryPreview => {
  const result = applyCategoryEdit(store.data.categories.categories, edit);
  if (result.kind === "refused") return result;
  const document = { version: store.data.categories.version, categories: result.categories };
  const after = withCategories(store, document).categorised;
  return {
    kind: "change",
    document,
    moves: preview(store.data.transactions, store.categorised, after),
  };
};

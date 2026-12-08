// Saving one change to the household's categories against the version the store holds now. A
// stale save hands the store the other person's categories at once, so the screen and every
// preview follow them, and the same edit can be applied again on top.
import type { Category } from "@money/shared";
import { useState } from "react";

import type { Api } from "../api.ts";
import { categoriesCopy } from "../copy.ts";
import type { CategoryEdit } from "../data/edits.ts";
import { withCategories } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { refused, told } from "../transactions/use-override-save.ts";
import type { Notice } from "../transactions/use-override-save.ts";
import { saveCategoryEdit } from "./save-edit.ts";
import type { CategorySaved } from "./save-edit.ts";

export type { CategorySaved } from "./save-edit.ts";

// A refusal as a notice. Only a taken name needs the person to act, so only it carries the
// signal dot; a category already gone, or no longer in use, is the other person's change
// standing, which is information.
export const refusalNotice = (reason: "gone" | "name-taken" | "not-in-use", name: string): Notice =>
  (reason === "name-taken" ? refused : told)(refusalText(reason, name));

// A refusal in words; `name` is the one the edit was about.
export const refusalText = (reason: "gone" | "name-taken" | "not-in-use", name: string): string => {
  switch (reason) {
    case "name-taken":
      return categoriesCopy.nameTaken(name);
    case "gone":
      return categoriesCopy.gone;
    case "not-in-use":
      return categoriesCopy.notInUse;
  }
};

export const useCategorySave = ({
  store,
  api,
  csrf,
  onStore,
}: {
  store: Store;
  api: Api;
  csrf: string;
  onStore: (update: (current: Store) => Store) => void;
}) => {
  const [saving, setSaving] = useState(false);
  const { version, categories } = store.data.categories;

  const save = async (edit: CategoryEdit): Promise<CategorySaved> => {
    setSaving(true);
    try {
      const send = (v: number, list: Category[]) => api.saveCategories(csrf, v, list);
      const { outcome, document } = await saveCategoryEdit(send, categories, version, edit);
      if (document !== null) onStore((s) => withCategories(s, document));
      return outcome;
    } finally {
      setSaving(false);
    }
  };

  return { saving, save };
};

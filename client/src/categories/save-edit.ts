// One change to the household's categories, worked out over the categories as they are and sent
// against the version they came from. What comes back says how it went, and which document the
// store should take: the saved one, or, when the other person saved first, theirs.
import type { CategoriesDocument, Category } from "@money/shared";
import type { SaveResult } from "../api.ts";
import { outcomeMessage, reloadLabelOf } from "../app/save-outcome.ts";
import { applyCategoryEdit } from "../data/edits.ts";
import type { CategoryEdit } from "../data/edits.ts";
import type { Notice } from "../transactions/use-override-save.ts";

export type CategorySaved =
  | { kind: "saved" }
  // The other person saved first; their categories are the document to take.
  | { kind: "stale"; notice: Notice }
  // Over the categories as they are, the edit cannot be made.
  | { kind: "refused"; reason: "gone" | "name-taken" | "not-in-use" }
  | { kind: "failed"; notice: Notice };

export const saveCategoryEdit = async (
  send: (version: number, categories: Category[]) => Promise<SaveResult<CategoriesDocument>>,
  categories: readonly Category[],
  version: number,
  edit: CategoryEdit,
): Promise<{ outcome: CategorySaved; document: CategoriesDocument | null }> => {
  const applied = applyCategoryEdit(categories, edit);
  if (applied.kind === "refused")
    return { outcome: { kind: "refused", reason: applied.reason }, document: null };
  const result = await send(version, applied.categories);
  if (result.kind === "ok") return { outcome: { kind: "saved" }, document: result.document };
  const text = outcomeMessage(result);
  if (text === null) throw new Error("a save that worked has nothing to report as failed");
  const notice = { text, reloadLabel: reloadLabelOf(result) };
  return result.kind === "stale"
    ? { outcome: { kind: "stale", notice }, document: result.current }
    : { outcome: { kind: "failed", notice }, document: null };
};

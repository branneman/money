// Sending a change to the overrides, as "When the other person saved first" says: too large a
// change is not sent at all; a stale one is rebased on the newer version and sent once more,
// and whatever the other person changed in between stays as they set it.
import type { OverrideChange, OverridesDocument } from "@money/shared";
import type { SaveResult } from "../api.ts";
import { fitsInOneSave, rebaseOverrideChange } from "../data/edits.ts";

type Save = (change: OverrideChange) => Promise<SaveResult<OverridesDocument>>;

export type Sent =
  | { kind: "too-many"; count: number }
  | { kind: "saved"; document: OverridesDocument; conflicts: number }
  // The other person had changed every one of them: nothing more was sent.
  | { kind: "conflicted"; current: OverridesDocument; conflicts: number }
  | {
      kind: "failed";
      result: Exclude<SaveResult<OverridesDocument>, { kind: "ok" }>;
      // The newest version a stale answer showed, for the store, or null for none.
      latest: OverridesDocument | null;
    };

const entries = (change: OverrideChange): number => change.set.length + change.clear.length;

export const sendOverrides = async (
  save: Save,
  change: OverrideChange,
  base: OverridesDocument,
): Promise<Sent> => {
  if (!fitsInOneSave(change)) return { kind: "too-many", count: entries(change) };
  const first = await save(change);
  if (first.kind === "ok") return { kind: "saved", document: first.document, conflicts: 0 };
  if (first.kind !== "stale") return { kind: "failed", result: first, latest: null };

  const latest = first.current;
  const rebased = rebaseOverrideChange(change, base, latest);
  const conflicts = rebased.conflicts.length;
  if (entries(rebased.change) === 0) return { kind: "conflicted", current: latest, conflicts };
  const second = await save(rebased.change);
  if (second.kind === "ok") return { kind: "saved", document: second.document, conflicts };
  return {
    kind: "failed",
    result: second,
    latest: second.kind === "stale" ? second.current : latest,
  };
};

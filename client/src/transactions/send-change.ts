// Sending a change to a list kept per transaction (the overrides, the one-offs), as "When the
// other person saved first" says: too large a change is not sent at all; a stale one is rebased
// on the newer version and sent once more, and whatever the other person changed in between
// stays as they set it.
import type { TransactionRef } from "@money/shared";
import type { SaveResult } from "../api.ts";
import { fitsInOneSave } from "../data/edits.ts";
import type { ListChange, Rebased } from "../data/edits.ts";

export type Sent<D> =
  | { kind: "too-many"; count: number }
  | { kind: "saved"; document: D; conflicts: number }
  // The other person had changed every one of them: nothing more was sent.
  | { kind: "conflicted"; current: D; conflicts: number }
  | {
      kind: "failed";
      result: Exclude<SaveResult<D>, { kind: "ok" }>;
      // The newest version a stale answer showed, for the store, or null for none.
      latest: D | null;
    };

const entries = (change: ListChange<{ transaction: TransactionRef }>): number =>
  change.set.length + change.clear.length;

export const sendChange = async <C extends ListChange<{ transaction: TransactionRef }>, D>(
  save: (change: C) => Promise<SaveResult<D>>,
  change: C,
  base: D,
  rebase: (change: C, base: D, current: D) => Rebased<C>,
): Promise<Sent<D>> => {
  if (!fitsInOneSave(change)) return { kind: "too-many", count: entries(change) };
  const first = await save(change);
  if (first.kind === "ok") return { kind: "saved", document: first.document, conflicts: 0 };
  if (first.kind !== "stale") return { kind: "failed", result: first, latest: null };

  const latest = first.current;
  const rebased = rebase(change, base, latest);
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

// Saving one change to the lens's What recurs list, against the version it came from. A stale
// save is put again once, on top of the newer list. What the other person has already answered,
// the same series or category under another id, is dropped from it and named. If they changed
// one of the same costs or dismissals, nothing is sent and their version is shown. A refusal
// comes back as its problems.
import {
  answeredCategories,
  answeredRefs,
  applyRecurringChange,
  deepEqual,
  transactionKey,
} from "@money/shared";
import type { Dismissal, RecurringChange, RecurringCost, RecurringDocument } from "@money/shared";

import type { SaveResult } from "../api.ts";
import { recursCopy } from "../copy.ts";
import { failedNotice } from "../app/save-outcome.ts";
import type { Notice } from "../transactions/use-change-save.ts";

type Entry = RecurringCost | Dismissal;

// Whether the current list answers what `entry` answers under an id that is not its own.
const answeredElsewhere = (entry: Entry, current: RecurringDocument): boolean => {
  if ("category" in entry.of) {
    const holder = answeredCategories(current).get(entry.of.category);
    return holder !== undefined && holder !== entry.id;
  }
  if (!("series" in entry.of)) return false;
  const refs = answeredRefs(current);
  return entry.of.series.some((anchor) => {
    const holder = refs.get(transactionKey(anchor));
    return holder !== undefined && holder !== entry.id;
  });
};

export type Reapplied =
  // `change` is null when nothing is left to send; `dropped` names what was already answered.
  | { change: RecurringChange | null; dropped: string[] }
  // The other person changed one of the same entries; they are as they are now, none when
  // deleted.
  | { theirs: Entry[] };

// `mine` was made against `base`; `current` is what is stored now. `dismissalNames` says what a
// dismissal of mine was of, since a dismissal has no name of its own.
export const reapplyRecurringChange = (
  mine: RecurringChange,
  base: RecurringDocument,
  current: RecurringDocument,
  dismissalNames: ReadonlyMap<string, string> = new Map(),
): Reapplied => {
  const dropped: string[] = [];
  const put = mine.put.filter((cost) => {
    if (!answeredElsewhere(cost, current)) return true;
    dropped.push(cost.name);
    return false;
  });
  const dismiss = mine.dismiss.filter((dismissal) => {
    if (!answeredElsewhere(dismissal, current)) return true;
    const name = dismissalNames.get(dismissal.id);
    if (name === undefined) throw new Error("a dismissal was made with no name for it");
    dropped.push(name);
    return false;
  });
  const idOf = (entries: readonly Entry[]) => new Map(entries.map((e) => [e.id, e] as const));
  const before = idOf([...base.costs, ...base.dismissed]);
  const now = idOf([...current.costs, ...current.dismissed]);
  const touched = new Set([
    ...put.map((c) => c.id),
    ...dismiss.map((d) => d.id),
    ...mine.remove,
    ...mine.restore,
  ]);
  const changed = [...touched].filter((id) => !deepEqual(before.get(id), now.get(id)));
  if (changed.length > 0) return { theirs: changed.flatMap((id) => now.get(id) ?? []) };
  if (put.length + dismiss.length + mine.remove.length + mine.restore.length === 0)
    return { change: null, dropped };
  return {
    change: { ...mine, put, dismiss, version: current.version },
    dropped,
  };
};

export type RecurringSaved =
  | { kind: "saved"; document: RecurringDocument; dropped: string[] }
  // Everything the change said had already been answered: nothing was sent.
  | { kind: "answered"; dropped: string[]; document: RecurringDocument }
  // The other person changed one of the same entries: nothing was applied over it.
  | { kind: "theirs"; document: RecurringDocument }
  // `sent` is the costs of the document the refused change would have made.
  | {
      kind: "invalid";
      problems: string[];
      sent: RecurringCost[];
      document: RecurringDocument | null;
    }
  | { kind: "stale"; notice: Notice; document: RecurringDocument }
  | { kind: "failed"; notice: Notice };

export const saveRecurringChange = async (
  send: (change: RecurringChange) => Promise<SaveResult<RecurringDocument>>,
  mine: RecurringChange,
  base: RecurringDocument,
  dismissalNames: ReadonlyMap<string, string>,
): Promise<RecurringSaved> => {
  const first = await send(mine);
  if (first.kind === "ok") return { kind: "saved", document: first.document, dropped: [] };
  if (first.kind === "invalid")
    return {
      kind: "invalid",
      problems: first.problems,
      sent: applyRecurringChange(base, mine).costs,
      document: null,
    };
  if (first.kind !== "stale") return { kind: "failed", notice: failedNotice(first) };
  const again = reapplyRecurringChange(mine, base, first.current, dismissalNames);
  if ("theirs" in again) return { kind: "theirs", document: first.current };
  if (again.change === null)
    return { kind: "answered", dropped: again.dropped, document: first.current };
  const second = await send(again.change);
  if (second.kind === "ok")
    return { kind: "saved", document: second.document, dropped: again.dropped };
  if (second.kind === "invalid")
    return {
      kind: "invalid",
      problems: second.problems,
      sent: applyRecurringChange(first.current, again.change).costs,
      document: first.current,
    };
  if (second.kind === "stale")
    return { kind: "stale", notice: failedNotice(second), document: second.current };
  return { kind: "failed", notice: failedNotice(second) };
};

// The server's problems name positions in the document after the change; a person is told the
// costs by name. A problem that names no cost is said in general.
export const problemWords = (
  problems: readonly string[],
  after: readonly RecurringCost[],
): string[] =>
  problems.map((problem) => {
    const at = /^costs\[(\d+)\]/.exec(problem);
    const name = at === null ? undefined : after[Number(at[1])]?.name;
    return name === undefined ? recursCopy.problemOther : recursCopy.problemCost(name);
  });

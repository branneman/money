import type { Dismissal, RecurringCost, RecurringDocument, TransactionRef } from "./documents.ts";
import type { RecurringChange } from "./validate.ts";

export const transactionKey = (ref: TransactionRef): string =>
  JSON.stringify([ref.account, ref.source, ref.id]);

export const replaceOrAdd = <T extends { id: string }>(
  stored: readonly T[],
  put: readonly T[],
  drop: readonly string[],
): T[] => {
  const incoming = new Map(put.map((entry) => [entry.id, entry]));
  const dropped = new Set(drop);
  const kept = stored
    .filter((entry) => !dropped.has(entry.id))
    .map((entry) => incoming.get(entry.id) ?? entry);
  const present = new Set(kept.map((entry) => entry.id));
  return [...kept, ...put.filter((entry) => !present.has(entry.id))];
};

// Puts replace by id or add (in the stored place, new ones last), removes and restores drop.
// The server sets the version.
export const applyRecurringChange = (
  stored: RecurringDocument,
  change: RecurringChange,
): Omit<RecurringDocument, "version"> => ({
  costs: replaceOrAdd<RecurringCost>(stored.costs, change.put, change.remove),
  dismissed: replaceOrAdd<Dismissal>(stored.dismissed, change.dismiss, change.restore),
});

// The identity of each anchor, to the id of the cost or dismissal that holds it.
export const answeredRefs = (doc: RecurringDocument): Map<string, string> => {
  const answered = new Map<string, string>();
  [...doc.costs, ...doc.dismissed].forEach((entry) => {
    if ("series" in entry.of)
      entry.of.series.forEach((anchor) => answered.set(transactionKey(anchor), entry.id));
  });
  return answered;
};

// Each category answered, to the id of the cost or dismissal it is the `of` of.
export const answeredCategories = (doc: RecurringDocument): Map<string, string> => {
  const answered = new Map<string, string>();
  [...doc.costs, ...doc.dismissed].forEach((entry) => {
    if ("category" in entry.of) answered.set(entry.of.category, entry.id);
  });
  return answered;
};

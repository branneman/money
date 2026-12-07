import { cleanText, counterpartyKey, identityOf, phraseMatches } from "@money/shared";
import type { Category, Rule, Transaction } from "@money/shared";
import { LOCALE } from "../format.ts";
import type { Row } from "../transactions/query.ts";

export const MOST_USED = 6;

export const uncategorisedCount = (rows: readonly Row[]): number =>
  rows.filter((r) => r.categorised.category === null).length;

// What the inbox says once its queue is empty. What still waits is whatever is uncategorised:
// the skipped rows, less any a rule or the other person categorised since they were skipped.
export type EndOfQueue = { kind: "done" } | { kind: "waiting"; waiting: number };

export const endOfQueue = (rows: readonly Row[]): EndOfQueue => {
  const waiting = uncategorisedCount(rows);
  return waiting === 0 ? { kind: "done" } : { kind: "waiting", waiting };
};

// The uncategorised rows that were not skipped, newest first. The same date keeps the
// identity's order, so the card does not jump about between renders.
export const uncategorisedQueue = (rows: readonly Row[], skipped: ReadonlySet<string>): Row[] =>
  rows
    .filter((r) => r.categorised.category === null && !skipped.has(identityOf(r.transaction)))
    .sort((a, b) => {
      if (a.transaction.date !== b.transaction.date)
        return a.transaction.date < b.transaction.date ? 1 : -1;
      const x = identityOf(a.transaction);
      const y = identityOf(b.transaction);
      return x < y ? -1 : x > y ? 1 : 0;
    });

// The rule "Always" writes: one phrase on the counterparty, and no direction, so refunds follow.
export const alwaysRule = (input: { id: string; phrase: string; category: string }): Rule => ({
  id: input.id,
  category: input.category,
  match: { counterparty_contains: [input.phrase] },
});

// How many uncategorised rows the phrase would take.
export const wouldTake = (phrase: string, rows: readonly Row[]): number =>
  rows.filter(
    (r) =>
      r.categorised.category === null &&
      r.transaction.counterparty_name !== null &&
      phraseMatches(phrase, r.transaction.counterparty_name),
  ).length;

// Why "Always" cannot be used with this phrase on this transaction, or null when it can. A
// phrase that cleans to nothing is refused by the server; one that is not in this
// transaction's own name would save a rule that does not even take this one.
export const phraseProblem = (
  phrase: string,
  transaction: Transaction,
): "empty" | "not-in-name" | null => {
  if (cleanText(phrase) === "") return "empty";
  const name = transaction.counterparty_name;
  if (name === null || counterpartyKey(transaction) === null || !phraseMatches(phrase, name))
    return "not-in-name";
  return null;
};

export const inUse = (c: Category): boolean => c.deleted !== true && c.merged_into === undefined;

const byName = (a: Category, b: Category): number =>
  a.name.localeCompare(b.name, LOCALE, { sensitivity: "base" });

// The categories to choose from. With a search: every category in use whose name has it.
// Without: the suggestion, then the categories in use that most of the lens's rows have.
export const categoryChoices = (
  rows: readonly Row[],
  categories: readonly Category[],
  suggestion: string | null,
  search: string,
): Category[] => {
  const live = categories.filter(inUse);
  const needle = search.trim().toLowerCase();
  if (needle !== "") return live.filter((c) => c.name.toLowerCase().includes(needle)).sort(byName);
  const counts = new Map<string, number>();
  for (const { categorised } of rows)
    if (categorised.category !== null)
      counts.set(categorised.category, (counts.get(categorised.category) ?? 0) + 1);
  const suggested = live.find((c) => c.id === suggestion);
  const used = live
    .filter((c) => c.id !== suggested?.id && (counts.get(c.id) ?? 0) > 0)
    .sort((a, b) => (counts.get(b.id) ?? 0) - (counts.get(a.id) ?? 0) || byName(a, b))
    .slice(0, MOST_USED);
  return suggested === undefined ? used : [suggested, ...used];
};

import {
  cleanText,
  counterpartyKey,
  identityOf,
  isUncategorised,
  phraseMatches,
} from "@money/shared";
import type { Category, Rule, Transaction } from "@money/shared";
import type { Row } from "../transactions/query.ts";

// A transfer between own accounts has no category, and is not waiting for one.
export const uncategorisedCount = (rows: readonly Row[]): number =>
  rows.filter((r) => isUncategorised(r.categorised)).length;

// What the inbox says once its queue is empty. What still waits is whatever is uncategorised:
// the skipped rows, less any a rule or the other person categorised since they were skipped.
export type EndOfQueue = { kind: "done" } | { kind: "waiting"; waiting: number };

export const endOfQueue = (rows: readonly Row[]): EndOfQueue => {
  const waiting = uncategorisedCount(rows);
  return waiting === 0 ? { kind: "done" } : { kind: "waiting", waiting };
};

// The orders the queue can be shown in: newest first, the largest amount first, in or out,
// or the counterparty with the most uncategorised first, so one "Always" takes as many as it can.
export const INBOX_ORDERS = ["newest", "largest", "counterparty"] as const;
export type InboxOrder = (typeof INBOX_ORDERS)[number];

// The order is kept for the next visit while the page lasts; anything else read back is the default.
export const ORDER_KEY = "money.inbox.order";

export const orderOf = (kept: unknown): InboxOrder =>
  INBOX_ORDERS.find((order) => order === kept) ?? "newest";

// Newest first. The same date keeps the identity's order, so the card does not jump about
// between renders.
const newestFirst = (a: Row, b: Row): number => {
  if (a.transaction.date !== b.transaction.date)
    return a.transaction.date < b.transaction.date ? 1 : -1;
  const x = identityOf(a.transaction);
  const y = identityOf(b.transaction);
  return x < y ? -1 : x > y ? 1 : 0;
};

const largestFirst = (a: Row, b: Row): number =>
  Math.abs(b.transaction.amount) - Math.abs(a.transaction.amount) || newestFirst(a, b);

// The counterparties by how many of theirs wait, most first, each one's newest first. A tie
// goes to the one with the newer transaction. A transaction without a counterparty key is a
// counterparty of its own, since "Always" cannot take it with others.
const byCounterparty = (rows: readonly Row[]): Row[] => {
  const counterparties = new Map<string, Row[]>();
  for (const r of [...rows].sort(newestFirst)) {
    const key = counterpartyKey(r.transaction);
    const counterparty = key === null ? `\u0000${identityOf(r.transaction)}` : key;
    const found = counterparties.get(counterparty);
    if (found === undefined) counterparties.set(counterparty, [r]);
    else found.push(r);
  }
  // Map keeps the order of first arrival, so counterparties with as many waiting stay newest first.
  return [...counterparties.values()].sort((a, b) => b.length - a.length).flat();
};

// The uncategorised rows that were not skipped, in the order chosen.
export const uncategorisedQueue = (
  rows: readonly Row[],
  skipped: ReadonlySet<string>,
  order: InboxOrder = "newest",
): Row[] => {
  const waiting = rows.filter(
    (r) => isUncategorised(r.categorised) && !skipped.has(identityOf(r.transaction)),
  );
  switch (order) {
    case "newest":
      return waiting.sort(newestFirst);
    case "largest":
      return waiting.sort(largestFirst);
    case "counterparty":
      return byCounterparty(waiting);
  }
};

// How many in the queue share the row's counterparty key; a row without one is alone.
export const sameCounterparty = (queue: readonly Row[], row: Row): number => {
  const key = counterpartyKey(row.transaction);
  return key === null ? 1 : queue.filter((r) => counterpartyKey(r.transaction) === key).length;
};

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
      isUncategorised(r.categorised) &&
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

// The pot suggested for a transfer out of savings: Irregular costs, when the costs it is made of
// were paid from the lens's other accounts since the transfer out before it. Pure.
import { resolveCategory, transactionKey } from "@money/shared";
import type { Category, Pot, PotsDocument, SavingsMovement } from "@money/shared";
import type { CostLine } from "../recurs/list.ts";
import { countedRows } from "../totals/counting.ts";
import { calendarMonth } from "../totals/months.ts";
import type { Row } from "../transactions/query.ts";
import type { PotsState } from "./holds.ts";

// `since` is the day of the transfer out before, after which payments count, or the start, from
// which they do, `fromStart` saying which. `parts` name each cost with what it paid, largest first; `accounts` are the
// accounts the payments were made from.
export type Suggestion = {
  pot: string;
  since: string;
  fromStart: boolean;
  total: number;
  parts: Array<{ name: string; amount: number }>;
  accounts: string[];
};

// What one cost paid, and from which accounts.
type Paid = { name: string; amount: number; accounts: string[] };

export type PaidInput = {
  state: PotsState;
  doc: PotsDocument;
  // The ticked costs of What recurs, its list's `saved`, and the payments its series costs are
  // made of, its list's `leaveOut`, which no category's spending counts.
  ticked: readonly CostLine[];
  leaveOut: ReadonlySet<string>;
  rows: readonly Row[];
  categories: readonly Category[];
  lensAccounts: readonly string[];
  // The lens's savings accounts, from lensSavingsOf: their payments are not counted.
  savings: { all: readonly string[] };
};

// The days payments count on: after the transfer out before, or from the start, to `to`.
type Span = { since: string; after: boolean; to: string };

const within = (span: Span, date: string): boolean =>
  (span.after ? date > span.since : date >= span.since) && date <= span.to;

const spent = (rows: readonly Row[]): number =>
  rows.reduce((total, { transaction }) => total - transaction.amount, 0);

const paidOf = (name: string, rows: readonly Row[]): Paid => ({
  name,
  amount: spent(rows),
  accounts: [...new Set(rows.map((row) => row.transaction.account))],
});

// What each ticked cost paid in the span from the lens's accounts that are not savings: a series'
// payments, and a category's spending as Totals counts it, one-offs included, less the payments
// of every series cost on the list, as What recurs leaves them out. Nonzero only.
const paidBy = (input: PaidInput, span: Span): Paid[] => {
  const { ticked, leaveOut, rows, categories, lensAccounts, savings } = input;
  const others = new Set(lensAccounts.filter((account) => !savings.all.includes(account)));
  const counts = ({ transaction }: Row): boolean =>
    others.has(transaction.account) &&
    transaction.currency === "EUR" &&
    within(span, transaction.date);
  return ticked
    .flatMap((line): Paid[] => {
      const of = line.cost.of;
      if ("series" in of) {
        if (line.series === null) return [];
        return [paidOf(line.cost.name, line.series.payments.filter(counts))];
      }
      if (!("category" in of) || line.state !== "counts") return [];
      const category = resolveCategory(of.category, categories);
      if (category === null) throw new Error("a counted cost's category is not in use");
      const own = rows.filter(
        (row) =>
          !row.categorised.own &&
          row.categorised.category === category &&
          counts(row) &&
          !leaveOut.has(transactionKey(row.transaction)),
      );
      const { counted } = countedRows({
        rows: own,
        categories,
        months: new Set(own.map((row) => calendarMonth(row.transaction.date))),
        leaveOutOneOffs: false,
      });
      return [
        paidOf(
          line.cost.name,
          counted.map((c) => c.row),
        ),
      ];
    })
    .filter((part) => part.amount !== 0)
    .toSorted((a, b) => b.amount - a.amount);
};

const irregularOpenOn = (doc: PotsDocument, day: string): Pot | null =>
  doc.pots.find(
    (pot) => pot.kind === "irregular" && (pot.closed === undefined || day <= pot.closed),
  ) ?? null;

const total = (parts: readonly Paid[]): number => parts.reduce((sum, part) => sum + part.amount, 0);

// The suggestion for one movement out of savings; null when the costs paid nothing since the
// one before, or there is no Irregular costs pot to draw on that day.
export const suggestion = (input: PaidInput & { movement: SavingsMovement }): Suggestion | null => {
  const { state, doc, movement } = input;
  if (doc.start === null) return null;
  const pot = irregularOpenOn(doc, movement.date);
  if (pot === null) return null;
  const key = transactionKey(movement.ref);
  const index = state.out.findIndex((o) => transactionKey(o.ref) === key);
  if (index === -1) throw new Error("the movement is not one out of the lens's savings");
  const before = index === 0 ? undefined : state.out[index - 1];
  const span: Span =
    before === undefined
      ? { since: doc.start.date, after: false, to: movement.date }
      : { since: before.date, after: true, to: movement.date };
  const paid = paidBy(input, span);
  const sum = total(paid);
  if (sum <= 0) return null;
  return {
    pot: pot.id,
    since: span.since,
    fromStart: !span.after,
    total: sum,
    parts: paid.map(({ name, amount }) => ({ name, amount })),
    accounts: [...new Set(paid.flatMap((part) => part.accounts))].sort(),
  };
};

// What the costs paid since the last movement out of savings, or the start, to today, for the
// Irregular costs pot's line; null with no start or no Irregular costs pot open today.
export const paidSinceLastOut = (
  input: PaidInput & { today: string },
): { since: string; total: number } | null => {
  const { state, doc, today } = input;
  if (doc.start === null || irregularOpenOn(doc, today) === null) return null;
  const last = state.out.at(-1);
  const span: Span =
    last === undefined
      ? { since: doc.start.date, after: false, to: today }
      : { since: last.date, after: true, to: today };
  return { since: span.since, total: total(paidBy(input, span)) };
};

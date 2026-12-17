// The widths of the table's columns that never cut their words short: the date, the account,
// the amount and the category, each as wide as the widest it holds in the whole result, not
// only the rows drawn, so a page drawn later never widens a column.
//
// Measuring every row's words would be slow, so each column is reduced to the few texts that
// can be its widest first. Hanken Grotesk's digits are tabular, as are those of the face shown
// until it arrives, so every digit is as wide as any other: a date is as wide as any other
// with as many digits in its day, the same month and a year or none, and an amount as wide as
// any other with as many digits and the same sign and currency, so the largest stands for all.
import type { Transaction, Why } from "@money/shared";

import { oneOffCopy, tableCopy } from "../copy.ts";
import { formatColumnAmount, formatShortDate } from "../format.ts";
import { categoryKeyOf } from "./query.ts";
import type { Row } from "./query.ts";

// Widths in em, at the rows' text size.
export type ColumnWidths = { date: number; account: number; amount: number; category: number };

// A category's cell may begin with the signal dot that marks what is uncategorised.
export type CategoryText = { text: string; dot: boolean };

export type Samples = {
  date: string[];
  account: string[];
  amount: string[];
  category: CategoryText[];
};

// The signal dot and its margin, 0.5em each, as `signalDot` in ui/controls.module.css draws it.
const DOT_EM = 1;

// A little over what the words measure, so rounding in the layout never cuts the last letter.
const SLACK_EM = 0.05;

// How a category was given, which decides the mark after its name. A transfer between own
// accounts carries no mark, as an uncategorised one does not, and no dot. A one-off carries its
// own mark after that one.
type Kind = Why["kind"];
const KINDS: readonly Kind[] = ["none", "rule", "hand", "trip"];
type Marks = { kind: Kind; oneOff: boolean };

// A trip's mark is the trip's name, so a trip's row is measured on its own, not by kind.
const markOf = (kind: Kind): string =>
  kind === "hand" ? tableCopy.markHand : kind === "rule" ? tableCopy.markRule : "";

// The texts that can be widest in each column: one date per shape, the largest amount per
// sign and currency, every account shown, every category with each pair of marks it carries,
// and the column's head.
export const samplesOf = (
  rows: readonly Row[],
  accounts: readonly string[],
  thisYear: number,
  nameOf: (category: string | null) => string,
  tripNameOf: (tripId: string) => string,
): Samples => {
  // One pass that makes nothing per row, as it runs over the whole result each time the
  // result changes: a date's shape and an amount's sign are indexes, not keys.
  const year = `${thisYear}-`;
  // By month, then by one digit in the day or two, then by this year or another.
  const dates: (string | undefined)[] = Array.from({ length: 48 });
  // By currency, then by money out, none, or in.
  const largest = new Map<string, (Transaction | undefined)[]>();
  // By category, then by how it was given, then by whether it is a one-off.
  const categories = new Map<string | null, (Marks | undefined)[]>();
  // A row in a trip, by its category, the trip and whether it is a one-off: the trip's name
  // is what follows the category, and differs from trip to trip.
  const inTrips = new Map<string, CategoryText>();
  for (const { transaction: t, categorised: c, oneOff } of rows) {
    const d = t.date;
    const month = (d.charCodeAt(5) - 48) * 10 + d.charCodeAt(6) - 49;
    const shape = month * 4 + (d.charCodeAt(8) === 48 ? 0 : 2) + (d.startsWith(year) ? 0 : 1);
    if (dates[shape] === undefined) dates[shape] = d;

    let sides = largest.get(t.currency);
    if (sides === undefined) {
      sides = [undefined, undefined, undefined];
      largest.set(t.currency, sides);
    }
    const side = Math.sign(t.amount) + 1;
    const before = sides[side];
    if (before === undefined || Math.abs(t.amount) > Math.abs(before.amount)) sides[side] = t;

    const key = categoryKeyOf(c);
    if (!c.own && c.why.kind === "trip") {
      const id = `${key}\u0000${c.why.tripId}\u0000${oneOff === null ? 0 : 1}`;
      if (!inTrips.has(id)) {
        inTrips.set(id, {
          text:
            nameOf(key) +
            tableCopy.dot +
            tripNameOf(c.why.tripId) +
            (oneOff === null ? "" : tableCopy.dot + oneOffCopy.rowMark),
          dot: false,
        });
      }
      continue;
    }
    let marks = categories.get(key);
    if (marks === undefined) {
      marks = Array.from({ length: KINDS.length * 2 });
      categories.set(key, marks);
    }
    const kind = c.own ? "none" : c.why.kind;
    const slot = KINDS.indexOf(kind) * 2 + (oneOff === null ? 0 : 1);
    if (marks[slot] === undefined) marks[slot] = { kind, oneOff: oneOff !== null };
  }

  const shown = <T>(items: readonly (T | undefined)[]): T[] =>
    items.filter((item): item is T => item !== undefined);
  return {
    date: [tableCopy.columns.date, ...shown(dates).map((iso) => formatShortDate(iso, thisYear))],
    account: [tableCopy.columns.account, ...accounts],
    amount: [
      tableCopy.columns.amount,
      ...[...largest.values()].flatMap((sides) =>
        shown(sides).map((t) => formatColumnAmount(t.amount, t.currency)),
      ),
    ],
    category: [
      { text: tableCopy.columns.category, dot: false },
      ...[...categories].flatMap(([category, marks]) =>
        shown(marks).map(({ kind, oneOff }) => {
          const mark = markOf(kind);
          return {
            text:
              nameOf(category) +
              (mark === "" ? "" : tableCopy.dot + mark) +
              (oneOff ? tableCopy.dot + oneOffCopy.rowMark : ""),
            dot: category === null,
          };
        }),
      ),
      ...inTrips.values(),
    ],
  };
};

// The widest of each column's texts, given what a text measures in em.
export const widthsOf = (samples: Samples, measure: (text: string) => number): ColumnWidths => {
  const widest = (texts: readonly string[]): number => Math.max(...texts.map(measure)) + SLACK_EM;
  return {
    date: widest(samples.date),
    account: widest(samples.account),
    amount: widest(samples.amount),
    category:
      Math.max(...samples.category.map((c) => measure(c.text) + (c.dot ? DOT_EM : 0))) + SLACK_EM,
  };
};

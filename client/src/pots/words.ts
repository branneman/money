// What the Pots screen says, as words: the lead and its accounts, what waits on a pot, each
// pot's plan and fill, Not in a pot, the month just ended, the note when What recurs has
// changed, and each move and each thing that went in or out of a pot. Pure; today is passed in.
import type { Draw, Pot, PotMove, PotsDocument, SavingsMovement } from "@money/shared";

import { chartCopy, potsCopy } from "../copy.ts";
import { formatAmount, formatDayLong, formatMonthName, formatOrdinal } from "../format.ts";
import type { RecurList } from "../recurs/list.ts";
import { euros } from "../recurs/words.ts";
import { lastComplete } from "../totals/months.ts";
import type { PotEvent, PotLine, PotsState } from "./holds.ts";
import type { Suggestion } from "./suggest.ts";

// A pot's name by its id, and Not in a pot for none.
export type PotNames = ReadonlyMap<string, string>;

const yearOf = (today: string): number => Number(today.slice(0, 4));

// A day as the screen says it: "12 December", with its year when it is not this one.
export const dayOf = (date: string, today: string): string => formatDayLong(date, yearOf(today));

const nameOf = (names: PotNames, pot: string | null): string => {
  if (pot === null) return potsCopy.notInPot;
  const name = names.get(pot);
  if (name === undefined) throw new Error("a pot named is not among the pots");
  return name;
};

// Whole euros with a sign either way: +€510, −€1,000.
const signed = (cents: number): string => (cents > 0 ? `+${euros(cents)}` : euros(cents));

const sum = (amounts: readonly number[]): number => amounts.reduce((a, b) => a + b, 0);

// Whether a pot is open on a day: until the day it closes, when what it held moves to Not in
// a pot.
export const openOn = (pot: Pot, day: string): boolean =>
  pot.closed === undefined || pot.closed > day;

export const noSavingsLine = (members: readonly string[]): string =>
  potsCopy.noSavings(chartCopy.lensName(members));

export const leadLine = (balance: number): string => potsCopy.lead(euros(balance));

export const beforeStartLine = (balance: number): string =>
  `${leadLine(balance)} ${potsCopy.beforeStart}`;

export const accountLine = (account: PotsState["accounts"][number], today: string): string =>
  account.checked === null
    ? potsCopy.accountCounted(account.account, euros(account.balance))
    : potsCopy.accountChecked(
        account.account,
        euros(account.balance),
        dayOf(account.checked, today),
      );

export const waitingLine = (movement: SavingsMovement, today: string): string =>
  potsCopy.waiting(euros(-movement.amount), dayOf(movement.date, today));

export const unmatchedLine = (state: PotsState): string | null =>
  state.unmatched.length === 0 ? null : potsCopy.unmatched(state.unmatched.length);

// Irregular costs: What recurs' ticked costs that count, and their year; a pot of its own: the
// most it fills to, or nothing.
export const planCell = (line: PotLine, list: RecurList): string => {
  if (line.pot.kind === "own") return line.upTo === null ? "" : potsCopy.upTo(euros(line.upTo));
  const counting = list.saved.filter((cost) => cost.state === "counts").length;
  if (list.saved.length === 0) return potsCopy.nothingTicked;
  return counting === 0
    ? potsCopy.noneCounts(list.saved.length)
    : potsCopy.planIrregular(counting, euros(list.savedYear));
};

export const fillsCell = (line: PotLine): string => {
  if (line.position === null) return potsCopy.notInPlan;
  if (line.full) return potsCopy.full;
  return potsCopy.fills(formatOrdinal(line.position), euros(line.month));
};

export const restCell = (state: PotsState): { plan: string; waiting: string | null } => ({
  plan: potsCopy.theRest,
  waiting: state.waitingTotal === 0 ? null : potsCopy.lessWaiting(euros(state.waitingTotal)),
});

// What the current plan asks each month of every pot in it.
export const savingsMonth = (state: PotsState): number =>
  sum(state.lines.filter((line) => line.position !== null).map((line) => line.month));

// The month just ended: the last complete one since the start; null when none has ended yet.
export const monthLine = (state: PotsState, today: string, names: PotNames): string | null => {
  const ended = lastComplete(today);
  const fill = state.months.find((m) => m.month === ended);
  if (fill === undefined) return null;
  const month = formatMonthName(fill.month);
  const took = sum(fill.given.map((g) => g.amount));
  if (fill.cameIn < fill.asked) {
    const short = euros(fill.asked - fill.cameIn);
    if (fill.cameIn === 0) return potsCopy.monthNothingShort(month, short);
    const got = fill.given
      .filter((g) => g.amount < g.asked)
      .map((g) =>
        g.amount === 0
          ? potsCopy.monthGotNothing(nameOf(names, g.pot), euros(g.asked))
          : potsCopy.monthGot(nameOf(names, g.pot), euros(g.amount), euros(g.asked)),
      );
    return potsCopy.monthShort(month, euros(fill.cameIn), short, got);
  }
  if (fill.cameIn === 0) return potsCopy.monthNothing(month);
  if (took === 0) return potsCopy.monthNone(month, euros(fill.cameIn));
  if (fill.rest === 0) return potsCopy.monthAll(month, euros(fill.cameIn));
  return potsCopy.monthRest(month, euros(fill.cameIn), euros(took), euros(fill.rest));
};

// When What recurs now sets aside a euro or more other than the Irregular costs pot's month in
// the current plan; null otherwise, or with no Irregular costs pot open.
export const recursNote = (state: PotsState, list: RecurList, today: string): string | null => {
  const line = state.lines.find((l) => l.pot.kind === "irregular" && openOn(l.pot, today));
  if (line === undefined) return null;
  if (Math.abs(list.savedMonth - line.month) < 100) return null;
  return potsCopy.recursNote(euros(list.savedMonth), line.pot.name, euros(line.month));
};

// The moves holds.ts counts, from the start to today, newest first.
export const movesShown = (doc: PotsDocument, today: string): PotMove[] => {
  const start = doc.start;
  if (start === null) return [];
  return doc.moves
    .filter((move) => move.date >= start.date && move.date <= today)
    .toSorted((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0));
};

export type MoveLine = {
  date: string;
  from: string;
  to: string;
  note: string | null;
  amount: string;
};

export const moveLine = (move: PotMove, names: PotNames, today: string): MoveLine => ({
  date: dayOf(move.date, today),
  from: nameOf(names, move.from),
  to: nameOf(names, move.to),
  note: move.note ?? null,
  amount: euros(move.amount),
});

const moveOf = (event: PotEvent): PotMove => {
  if (event.move === undefined) throw new Error("a move's event has no move");
  return event.move;
};

const noted = (what: string, move: PotMove): string =>
  move.note === undefined ? what : potsCopy.withNote(what, move.note);

const eventWhat = (event: PotEvent, names: PotNames): string => {
  switch (event.kind) {
    case "start":
      return potsCopy.eventStart;
    case "fill": {
      if (event.month === undefined) throw new Error("a fill has no month");
      return potsCopy.eventFill(formatMonthName(event.month));
    }
    case "move-in": {
      const move = moveOf(event);
      return noted(potsCopy.eventMoveIn(nameOf(names, move.from)), move);
    }
    case "move-out": {
      const move = moveOf(event);
      return noted(potsCopy.eventMoveOut(nameOf(names, move.to)), move);
    }
    case "draw":
      return potsCopy.eventDraw;
    case "closed":
      return potsCopy.eventClosed;
  }
};

export const eventLine = (
  event: PotEvent,
  names: PotNames,
  today: string,
): { date: string; what: string; amount: string } => ({
  date: dayOf(event.date, today),
  what: eventWhat(event, names),
  amount: signed(event.amount),
});

// What the Irregular costs pot's costs paid since the last money out of savings, when anything.
export const paidSinceLine = (paid: { since: string; total: number } | null): string | null =>
  paid === null || paid.total <= 0 ? null : potsCopy.paidSince(euros(paid.total));

// Euros, whole when the amount is, otherwise to the cent: a difference of €0.40 is not €0.
export const preciseEuros = (cents: number): string =>
  cents % 100 === 0 ? euros(cents) : formatAmount(cents, "EUR");

// What a check against the bank found, as the difference from what was counted.
export const differenceLine = (cents: number): string => {
  if (cents === 0) return potsCopy.checkSame;
  return cents > 0
    ? potsCopy.checkMore(preciseEuros(cents))
    : potsCopy.checkLess(preciseEuros(-cents));
};

// The movement a sheet answers: from the savings account to the account on the other side.
export const movementLine = (movement: SavingsMovement, savings: string, today: string): string =>
  movement.other === null
    ? potsCopy.movementOutside(savings, dayOf(movement.date, today))
    : potsCopy.movementFrom(savings, movement.other, dayOf(movement.date, today));

// Why Irregular costs is suggested: what its costs paid since the last money out, or the start.
export const suggestionLine = (suggestion: Suggestion, today: string): string => {
  const words = suggestion.fromStart ? potsCopy.suggestionStart : potsCopy.suggestionSince;
  return words(
    dayOf(suggestion.since, today),
    euros(suggestion.total),
    suggestion.accounts,
    suggestion.parts
      .map((part) => potsCopy.suggestionPart(part.name, euros(part.amount)))
      .join(", "),
  );
};

// An answer as it stands: each pot it came from, with its share.
export const answeredLine = (draw: Draw, names: PotNames): string =>
  potsCopy.answeredNow(
    draw.from.map((share) => potsCopy.share(nameOf(names, share.pot), preciseEuros(share.amount))),
  );

// What each pot holds: the start, each month's fill in the order of that month's plan, the moves
// by hand, each draw's shares, and a closed pot's holdings going to Not in a pot. Not in a pot is
// the balance less the pots, so what waits on a pot and every correction land there. Pure; the
// day is passed in.
import { transactionKey } from "@money/shared";
import type {
  Draw,
  Plan,
  Pot,
  PotMove,
  PotsDocument,
  PotsStart,
  SavingsMovement,
} from "@money/shared";
import { calendarMonth, monthsBetween } from "../totals/months.ts";
import type { Month } from "../totals/months.ts";
import { accountBalance, corrections } from "./balance.ts";

// One thing that changed what a pot holds; `amount` is signed, as the pot sees it.
export type PotEvent = {
  kind: "start" | "fill" | "move-in" | "move-out" | "draw" | "closed";
  date: string;
  amount: number;
  month?: Month;
  move?: PotMove;
  draw?: Draw;
};

// A pot to today. `month` and `upTo` are the current month's plan's, 0 and null when the pot is
// not in it; `position` is its place in that plan, from 1.
export type PotLine = {
  pot: Pot;
  holds: number;
  month: number;
  upTo: number | null;
  position: number | null;
  full: boolean;
  events: PotEvent[];
};

// One month's fill: what came in, what the plan could take (each pot's month, less what its
// most kept out), what each pot was given against what it asked, and the rest, Not in a pot.
export type MonthFill = {
  month: Month;
  cameIn: number;
  asked: number;
  given: Array<{ pot: string; amount: number; asked: number }>;
  rest: number;
};

// `balance` is the open savings accounts' to today. `waiting` are the movements out with no
// draw, oldest first, and `waitingTotal` what they took out, positive. `out` is every movement
// out on or after the start, answered or waiting, oldest first. `unmatched` are the draws that
// answer none of them: their transfer is no longer in the history, and they move no pot.
export type PotsState = {
  balance: number;
  accounts: Array<{ account: string; balance: number; checked: string | null }>;
  lines: PotLine[];
  notInPot: number;
  waiting: SavingsMovement[];
  waitingTotal: number;
  months: MonthFill[];
  out: SavingsMovement[];
  unmatched: Draw[];
};

export type PotsInput = {
  doc: PotsDocument;
  movements: Readonly<Record<string, readonly SavingsMovement[]>>;
  // The lens's savings accounts, from lensSavingsOf.
  savings: { all: readonly string[]; open: readonly string[] };
  today: string;
};

const movementsOf = (
  movements: PotsInput["movements"],
  account: string,
): readonly SavingsMovement[] => {
  const found = movements[account];
  if (found === undefined) throw new Error("a savings account of the lens has no movements");
  return found;
};

const byDate = (a: { date: string }, b: { date: string }): number =>
  a.date < b.date ? -1 : a.date > b.date ? 1 : 0;

// On one day: the start, then the fill, then what was done by hand or drawn, then the closing.
const RANK: Record<PotEvent["kind"], number> = {
  start: 0,
  fill: 1,
  "move-in": 2,
  "move-out": 2,
  draw: 2,
  closed: 3,
};

const byDateThenKind = (a: PotEvent, b: PotEvent): number =>
  byDate(a, b) || RANK[a.kind] - RANK[b.kind];

const sum = (amounts: readonly number[]): number => amounts.reduce((a, b) => a + b, 0);

// The plan of a month: the one with the latest `from` at or before it.
export const planOf = (plans: readonly Plan[], month: Month): Plan | null =>
  plans.reduce<Plan | null>(
    (chosen, plan) =>
      plan.from <= month && (chosen === null || plan.from > chosen.from) ? plan : chosen,
    null,
  );

const balanceOf = (input: PotsInput): Pick<PotsState, "balance" | "accounts"> => {
  const { doc, movements, savings, today } = input;
  const accounts = savings.open.map((account) => {
    const list = movementsOf(movements, account);
    const found = corrections(list, doc.checks, account);
    const checked = found.filter((c) => c.date <= today).at(-1)?.date ?? null;
    return { account, balance: accountBalance(list, found, today), checked };
  });
  return { balance: sum(accounts.map((a) => a.balance)), accounts };
};

// What comes in and goes out: the movements of the lens's savings accounts, closed ones
// included, from the start to today, less those between two of them.
const flowsOf = (input: PotsInput, start: PotsStart): SavingsMovement[] => {
  const { movements, savings, today } = input;
  const lens = new Set(savings.all);
  return savings.all
    .flatMap((account) => movementsOf(movements, account))
    .filter(
      (movement) =>
        movement.date >= start.date &&
        movement.date <= today &&
        (movement.other === null || !lens.has(movement.other)),
    )
    .toSorted(byDate);
};

export const potsState = (input: PotsInput): PotsState => {
  const { doc, today } = input;
  const { balance, accounts } = balanceOf(input);
  const start = doc.start;
  if (start === null)
    return {
      balance,
      accounts,
      lines: [],
      notInPot: balance,
      waiting: [],
      waitingTotal: 0,
      months: [],
      out: [],
      unmatched: [],
    };

  const flows = flowsOf(input, start);
  const cameIn = flows.filter((movement) => movement.amount > 0);
  const out = flows.filter((movement) => movement.amount < 0);
  const potById = new Map(doc.pots.map((pot) => [pot.id, pot]));
  const events = new Map<string, PotEvent[]>(doc.pots.map((pot) => [pot.id, []]));
  const add = (pot: string, event: PotEvent): void => {
    const list = events.get(pot);
    if (list === undefined) throw new Error("a pot named is not among the pots");
    list.push(event);
  };
  const eventsOf = (pot: string): PotEvent[] => {
    const list = events.get(pot);
    if (list === undefined) throw new Error("a pot named is not among the pots");
    return list;
  };

  for (const { pot, amount } of start.holds) add(pot, { kind: "start", date: start.date, amount });
  for (const move of doc.moves.filter((m) => m.date >= start.date && m.date <= today)) {
    if (move.from !== null)
      add(move.from, { kind: "move-out", date: move.date, amount: -move.amount, move });
    if (move.to !== null)
      add(move.to, { kind: "move-in", date: move.date, amount: move.amount, move });
  }
  const drawOf = new Map(doc.draws.map((draw) => [transactionKey(draw.of), draw]));
  const waiting: SavingsMovement[] = [];
  const answered = new Set<string>();
  for (const movement of out) {
    const draw = drawOf.get(transactionKey(movement.ref));
    if (draw === undefined) {
      waiting.push(movement);
      continue;
    }
    answered.add(transactionKey(movement.ref));
    for (const share of draw.from)
      if (share.pot !== null)
        add(share.pot, { kind: "draw", date: movement.date, amount: -share.amount, draw });
  }

  // What a pot held at the start of a day: its start, and everything dated before the day.
  const heldAtStartOf = (pot: string, day: string): number =>
    sum(
      eventsOf(pot)
        .filter((event) => event.kind === "start" || event.date < day)
        .map((event) => event.amount),
    );
  // A pot takes nothing from the month it closes in.
  const closedBy = (pot: Pot, month: Month): boolean =>
    pot.closed !== undefined && calendarMonth(pot.closed) <= month;

  const startMonth = calendarMonth(start.date);
  const months = monthsBetween(startMonth, calendarMonth(today)).map((month): MonthFill => {
    // A month's fill counts from its first day, or from the start in the start's month.
    const day = month === startMonth ? start.date : `${month}-01`;
    const came = sum(
      cameIn.filter((movement) => calendarMonth(movement.date) === month).map((m) => m.amount),
    );
    let left = came;
    const given: MonthFill["given"] = [];
    for (const entry of planOf(doc.plans, month)?.fill ?? []) {
      const pot = potById.get(entry.pot);
      if (pot === undefined) throw new Error("a plan names a pot that is not among the pots");
      if (closedBy(pot, month)) continue;
      const room =
        entry.upTo === undefined
          ? entry.month
          : Math.min(entry.month, Math.max(0, entry.upTo - heldAtStartOf(pot.id, day)));
      const amount = Math.min(room, left);
      left -= amount;
      given.push({ pot: pot.id, amount, asked: room });
      if (amount > 0) add(pot.id, { kind: "fill", date: day, amount, month });
    }
    return { month, cameIn: came, asked: sum(given.map((g) => g.asked)), given, rest: left };
  });

  for (const pot of doc.pots) {
    const closed = pot.closed;
    if (closed === undefined || closed > today) continue;
    const held = sum(
      eventsOf(pot.id)
        .filter((event) => event.date <= closed)
        .map((event) => event.amount),
    );
    add(pot.id, { kind: "closed", date: closed, amount: -held });
  }

  const current = planOf(doc.plans, calendarMonth(today));
  const lines = doc.pots.map((pot): PotLine => {
    const list = eventsOf(pot.id).toSorted(byDateThenKind);
    const holds = sum(list.map((event) => event.amount));
    const index = current === null ? -1 : current.fill.findIndex((e) => e.pot === pot.id);
    const entry = index === -1 || current === null ? null : current.fill[index];
    const upTo = entry?.upTo ?? null;
    return {
      pot,
      holds,
      month: entry === null ? 0 : entry.month,
      upTo,
      position: index === -1 ? null : index + 1,
      full: upTo !== null && holds >= upTo,
      events: list,
    };
  });

  return {
    balance,
    accounts,
    lines,
    notInPot: balance - sum(lines.map((l) => l.holds)),
    waiting,
    waitingTotal: -sum(waiting.map((movement) => movement.amount)),
    months,
    out,
    unmatched: doc.draws.filter((draw) => !answered.has(transactionKey(draw.of))),
  };
};

// How many movements out wait on a pot, for the menu.
export const waitingCount = (input: PotsInput): number => potsState(input).waiting.length;

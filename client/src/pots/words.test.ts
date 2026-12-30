import assert from "node:assert/strict";
import { test } from "node:test";

import { EMPTY_POTS } from "@money/shared";
import type { Pot, PotMove, PotsDocument, SavingsMovement } from "@money/shared";
import type { CostLine, RecurList } from "../recurs/list.ts";
import type { MonthFill, PotEvent, PotLine, PotsState } from "./holds.ts";
import {
  accountLine,
  answeredLine,
  beforeStartLine,
  eventLine,
  fillsCell,
  leadLine,
  monthLine,
  moveLine,
  movementLine,
  movesShown,
  noSavingsLine,
  openOn,
  paidSinceLine,
  planCell,
  recursNote,
  restCell,
  savingsMonth,
  suggestionLine,
  unmatchedLine,
  waitingLine,
} from "./words.ts";

const TODAY = "2026-12-30";

const IRR: Pot = { id: "pt-irregular1", name: "Irregular costs", kind: "irregular" };
const BUF: Pot = { id: "pt-buffer01", name: "Buffer", kind: "own" };
const CAR: Pot = { id: "pt-newcar01", name: "New car", kind: "own" };
const names = new Map([IRR, BUF, CAR].map((pot) => [pot.id, pot.name]));

const potLine = (pot: Pot, rest: Partial<PotLine> = {}): PotLine => ({
  pot,
  holds: 0,
  month: 0,
  upTo: null,
  position: null,
  full: false,
  events: [],
  ...rest,
});

const state = (rest: Partial<PotsState> = {}): PotsState => ({
  balance: 0,
  accounts: [],
  lines: [],
  notInPot: 0,
  waiting: [],
  waitingTotal: 0,
  months: [],
  out: [],
  unmatched: [],
  ...rest,
});

const costLine = (n: number, state: CostLine["state"]): CostLine => ({
  cost: {
    id: `rc-cost${String(n)}`,
    name: `Cost ${String(n)}`,
    of: { hand: true },
    basis: "own",
    save: true,
  },
  series: null,
  years: null,
  shown: [],
  state,
  under: null,
  year: state === "counts" ? 1200 : null,
  month: state === "counts" ? 100 : null,
  next: null,
});

// What recurs' list with `counting` ticked costs that count and `idle` ticked ones that do not.
const list = (counting: number, savedYear: number, savedMonth: number, idle = 0): RecurList => {
  const saved = [
    ...Array.from({ length: counting }, (_, i) => costLine(i, "counts")),
    ...Array.from({ length: idle }, (_, i) => costLine(counting + i, "not-found")),
  ];
  return {
    found: [],
    saved,
    notSaved: [],
    dismissed: [],
    savedYear,
    savedMonth,
    notSavedMonth: 0,
    counting,
    total: saved.length,
    leaveOut: new Set(),
  };
};

const movement = (date: string, amount: number): SavingsMovement => ({
  date,
  amount,
  ref: { account: "joint", source: "api", id: date },
  other: "joint",
});

test("a lens with no savings account is named as the chart screens name it", () => {
  assert.equal(noSavingsLine(["mila"]), "Mila has no savings account, so there are no pots.");
  assert.equal(
    noSavingsLine(["mila", "tom"]),
    "Ours has no savings account, so there are no pots.",
  );
});

test("the lead, before the start and after it", () => {
  assert.equal(
    beforeStartLine(1842000),
    "The savings hold €18,420. Pots start on the day you start them: what is in savings then is shared out over them, and what comes in after fills them.",
  );
  assert.equal(leadLine(1842000), "The savings hold €18,420.");
});

test("each savings account, counted from opening or with its last check", () => {
  assert.equal(
    accountLine({ account: "bnkb-joint-savings", balance: 1605638, checked: null }, TODAY),
    "bnkb-joint-savings holds €16,056, counted from €0 at opening.",
  );
  assert.equal(
    accountLine({ account: "bnkb-joint-savings", balance: 1605638, checked: "2026-12-01" }, TODAY),
    "bnkb-joint-savings holds €16,056, with a check against the bank on 1 December.",
  );
  assert.equal(
    accountLine({ account: "s", balance: -5000, checked: "2025-12-01" }, TODAY),
    "s holds −€50, with a check against the bank on 1 December 2025.",
  );
});

test("a transfer out that waits on a pot", () => {
  assert.equal(
    waitingLine(movement("2026-12-12", -120000), TODAY),
    "€1,200 moved out of savings on 12 December is not from a pot yet.",
  );
});

test("the plan of Irregular costs is What recurs', of a pot of its own its most", () => {
  assert.equal(planCell(potLine(IRR), list(8, 811400, 67617)), "8 costs, €8,114 a year");
  assert.equal(planCell(potLine(IRR), list(1, 12000, 1000)), "1 cost, €120 a year");
  assert.equal(planCell(potLine(IRR), list(0, 0, 0)), "Nothing is ticked in What recurs yet");
  // Ticked, but none counts now: as What recurs' lead says it.
  assert.equal(planCell(potLine(IRR), list(0, 0, 0, 2)), "2 costs ticked, and none counts now");
  assert.equal(planCell(potLine(IRR), list(1, 12000, 1000, 2)), "1 cost, €120 a year");
  assert.equal(planCell(potLine(BUF, { upTo: 900000 }), list(8, 0, 0)), "Up to €9,000");
  assert.equal(planCell(potLine(CAR), list(8, 0, 0)), "");
});

test("what a pot fills: its place and month, full, or not in the plan", () => {
  assert.equal(fillsCell(potLine(IRR, { position: 1, month: 67600 })), "1st · €676 a month");
  assert.equal(fillsCell(potLine(CAR, { position: 3, month: 5000 })), "3rd · €50 a month");
  assert.equal(
    fillsCell(potLine(BUF, { position: 2, month: 20000, upTo: 900000, full: true })),
    "Full",
  );
  assert.equal(fillsCell(potLine(CAR)), "Not in the plan");
});

test("not in a pot is the rest, less what waits on a pot", () => {
  assert.deepEqual(restCell(state()), { plan: "The rest", waiting: null });
  assert.deepEqual(restCell(state({ waitingTotal: 120000 })), {
    plan: "The rest",
    waiting: "Less the €1,200 waiting on a pot",
  });
});

test("the savings' month is what the current plan asks of every pot in it", () => {
  const lines = [
    potLine(IRR, { position: 1, month: 67600 }),
    potLine(BUF, { position: 2, month: 20000 }),
    potLine(CAR, { month: 0 }),
  ];
  assert.equal(savingsMonth(state({ lines })), 87600);
});

const fill = (month: string, cameIn: number, given: MonthFill["given"]): MonthFill => {
  const asked = given.reduce((sum, g) => sum + g.asked, 0);
  const took = given.reduce((sum, g) => sum + g.amount, 0);
  return { month, cameIn, asked, given, rest: cameIn - took };
};

test("the month just ended, short of the plan and not", () => {
  const short = fill("2026-11", 77000, [
    { pot: IRR.id, amount: 67600, asked: 67600 },
    { pot: BUF.id, amount: 9400, asked: 20000 },
    { pot: CAR.id, amount: 0, asked: 5000 },
  ]);
  const over = fill("2026-11", 120000, [
    { pot: IRR.id, amount: 67600, asked: 67600 },
    { pot: BUF.id, amount: 20000, asked: 20000 },
    { pot: CAR.id, amount: 23000, asked: 23000 },
  ]);
  const exact = fill("2026-11", 87600, [
    { pot: IRR.id, amount: 67600, asked: 67600 },
    { pot: BUF.id, amount: 20000, asked: 20000 },
  ]);
  const current = fill("2026-12", 5000, [{ pot: IRR.id, amount: 5000, asked: 67600 }]);
  const at = (months: MonthFill[]) => monthLine(state({ months }), TODAY, names);
  assert.equal(
    at([short, current]),
    "In November €770 came in: €156 short of the plan, so Buffer got €94 of its €200 and New car got nothing of its €50.",
  );
  assert.equal(
    at([over, current]),
    "In November €1,200 came in: the pots took €1,106, and €94 is not in a pot.",
  );
  assert.equal(at([exact]), "In November €876 came in, and the pots took it all.");
  assert.equal(
    at([fill("2026-11", 0, [{ pot: IRR.id, amount: 0, asked: 67600 }])]),
    "In November nothing came in: €676 short of the plan.",
  );
  assert.equal(
    at([fill("2026-11", 50000, [])]),
    "In November €500 came in, and none of it went to a pot.",
  );
  assert.equal(at([fill("2026-11", 0, [])]), "In November nothing came in.");
  // Only the current month: none has ended since the start.
  assert.equal(at([current]), null);
  assert.equal(at([]), null);
});

test("the note when What recurs sets aside a euro or more other than the plan", () => {
  const lines = [potLine(IRR, { position: 1, month: 67600 }), potLine(BUF)];
  assert.equal(
    recursNote(state({ lines }), list(8, 828000, 69000), TODAY),
    "What recurs now sets aside €690 a month; Irregular costs takes €676.",
  );
  assert.equal(recursNote(state({ lines }), list(8, 811290, 67699), TODAY), null);
  assert.equal(
    recursNote(state({ lines }), list(8, 0, 67700), TODAY),
    "What recurs now sets aside €677 a month; Irregular costs takes €676.",
  );
  assert.equal(recursNote(state({ lines: [potLine(BUF)] }), list(8, 828000, 69000), TODAY), null);
  const closed = potLine({ ...IRR, closed: "2026-11-01" }, { month: 0 });
  assert.equal(recursNote(state({ lines: [closed] }), list(8, 828000, 69000), TODAY), null);
  // Closing later than today, it is still open.
  const closing = potLine({ ...IRR, closed: "2027-01-31" }, { month: 67600 });
  assert.equal(
    recursNote(state({ lines: [closing] }), list(8, 828000, 69000), TODAY),
    "What recurs now sets aside €690 a month; Irregular costs takes €676.",
  );
});

test("answers whose transfer is no longer in the history", () => {
  const draw = { of: { account: "a", source: "api" as const, id: "x" }, from: [] };
  assert.equal(unmatchedLine(state()), null);
  assert.equal(
    unmatchedLine(state({ unmatched: [draw] })),
    "1 answer is about a transfer no longer in your history.",
  );
  assert.equal(
    unmatchedLine(state({ unmatched: [draw, draw] })),
    "2 answers are about transfers no longer in your history.",
  );
});

const move: PotMove = {
  id: "pm-mv4t2x9q",
  date: "2026-08-05",
  from: BUF.id,
  to: CAR.id,
  amount: 50000,
  note: "A start on the car",
};
const bare: PotMove = { id: move.id, date: move.date, from: move.from, to: move.to, amount: 50000 };

test("a move between pots, and one to or from not in a pot", () => {
  assert.deepEqual(moveLine(move, names, TODAY), {
    date: "5 August",
    from: "Buffer",
    to: "New car",
    note: "A start on the car",
    amount: "€500",
  });
  assert.deepEqual(moveLine({ ...bare, from: null }, names, TODAY), {
    date: "5 August",
    from: "Not in a pot",
    to: "New car",
    note: null,
    amount: "€500",
  });
});

test("what went in and out of a pot, each with its day and signed amount", () => {
  const event = (e: Partial<PotEvent>): PotEvent => ({
    kind: "start",
    date: "2026-07-01",
    amount: 0,
    ...e,
  });
  const at = (e: Partial<PotEvent>) => eventLine(event(e), names, TODAY);
  assert.deepEqual(at({ amount: 300000 }), {
    date: "1 July",
    what: "Held at the start",
    amount: "+€3,000",
  });
  assert.deepEqual(at({ kind: "fill", amount: 51044, month: "2026-07" }), {
    date: "1 July",
    what: "Filled for July",
    amount: "+€510",
  });
  assert.deepEqual(at({ kind: "move-in", date: "2026-08-05", amount: 50000, move }), {
    date: "5 August",
    what: "Moved from Buffer: A start on the car",
    amount: "+€500",
  });
  assert.deepEqual(at({ kind: "move-out", date: "2026-08-05", amount: -50000, move: bare }), {
    date: "5 August",
    what: "Moved to New car",
    amount: "−€500",
  });
  assert.deepEqual(at({ kind: "draw", date: "2025-07-17", amount: -100000 }), {
    date: "17 July 2025",
    what: "Taken out of savings",
    amount: "−€1,000",
  });
  assert.deepEqual(at({ kind: "closed", date: "2026-11-01", amount: -2000 }), {
    date: "1 November",
    what: "Closed, what it held to Not in a pot",
    amount: "−€20",
  });
});

test("what the costs paid since the last money out, when they paid anything", () => {
  assert.equal(
    paidSinceLine({ since: "2026-11-14", total: 248000 }),
    "€2,480 of its costs were paid from the current account since the last money out of this pot. That money is still in savings.",
  );
  assert.equal(paidSinceLine({ since: "2026-11-14", total: 0 }), null);
  assert.equal(paidSinceLine(null), null);
});

test("a pot is open until the day it closes", () => {
  assert.equal(openOn(IRR, TODAY), true);
  assert.equal(openOn({ ...IRR, closed: "2026-12-31" }, TODAY), true);
  assert.equal(openOn({ ...IRR, closed: "2026-12-30" }, TODAY), false);
});

test("the moves shown are those from the start to today, newest first", () => {
  const at = (id: string, date: string): PotMove => ({ ...bare, id, date });
  const doc: PotsDocument = {
    ...EMPTY_POTS,
    start: { date: "2026-07-01", holds: [] },
    moves: [
      at("pm-aaaaaaaa", "2026-08-05"),
      at("pm-bbbbbbbb", "2026-12-31"),
      at("pm-cccccccc", "2026-09-01"),
    ],
  };
  assert.deepEqual(
    movesShown(doc, TODAY).map((m) => m.id),
    ["pm-cccccccc", "pm-aaaaaaaa"],
  );
  assert.deepEqual(movesShown({ ...doc, start: null }, TODAY), []);
});

test("the movement a sheet answers, the reason for the suggestion and the answer as it stands", () => {
  const movement: SavingsMovement = {
    date: "2026-12-12",
    amount: -120000,
    ref: { account: "bnkb-joint", source: "api", id: "t1" },
    other: "bnkb-joint",
  };
  assert.equal(
    movementLine(movement, "bnkb-joint-savings", TODAY),
    "From bnkb-joint-savings to bnkb-joint, on 12 December.",
  );
  assert.equal(
    movementLine({ ...movement, other: null }, "bnkb-joint-savings", TODAY),
    "Out of bnkb-joint-savings, on 12 December.",
  );
  const suggestion = {
    pot: IRR.id,
    since: "2026-11-14",
    fromStart: false,
    total: 118600,
    parts: [
      { name: "Holidays", amount: 103100 },
      { name: "Clothes", amount: 15500 },
    ],
    accounts: ["bnkb-joint"],
  };
  assert.equal(
    suggestionLine(suggestion, TODAY),
    "Since the last money out of it, on 14 November, €1,186 of its costs were paid from bnkb-joint: Holidays €1,031, Clothes €155.",
  );
  assert.equal(
    suggestionLine(
      { ...suggestion, fromStart: true, accounts: ["bnkb-card", "bnkb-joint"] },
      TODAY,
    ),
    "Since pots started, on 14 November, €1,186 of its costs were paid from bnkb-card and bnkb-joint: Holidays €1,031, Clothes €155.",
  );
  assert.equal(
    answeredLine(
      {
        of: movement.ref,
        from: [
          { pot: IRR.id, amount: 100000 },
          { pot: null, amount: 20050 },
        ],
      },
      names,
    ),
    "Now from Irregular costs, €1,000 and Not in a pot, €200.50.",
  );
});

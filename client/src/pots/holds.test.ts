import assert from "node:assert/strict";
import { test } from "node:test";

import { EMPTY_POTS, savingsMovements } from "@money/shared";
import type { Config, PotsDocument, SavingsMovement, Transaction } from "@money/shared";
import { potsState, waitingCount } from "./holds.ts";
import type { PotEvent, PotLine, PotsState } from "./holds.ts";

const IRR = "pt-irregular1";
const BUF = "pt-buffer01";

const m = (
  account: string,
  date: string,
  amount: number,
  id: string,
  other: string | null = "joint",
): SavingsMovement => ({ date, amount, ref: { account, source: "api", id }, other });

const savings = { all: ["save", "save2", "old"], open: ["save", "save2"] };

const base: PotsDocument = {
  ...EMPTY_POTS,
  version: 3,
  start: {
    date: "2026-10-01",
    holds: [
      { pot: IRR, amount: 100000 },
      { pot: BUF, amount: 50000 },
    ],
  },
  pots: [
    { id: IRR, name: "Irregular costs", kind: "irregular" },
    { id: BUF, name: "Buffer", kind: "own" },
  ],
  plans: [
    {
      from: "2026-10",
      fill: [
        { pot: IRR, month: 60000 },
        { pot: BUF, month: 20000, upTo: 80000 },
      ],
    },
  ],
};

const filled = [
  m("save", "2026-09-10", 200000, "s0"),
  m("save", "2026-10-03", 100000, "s1"),
  m("save", "2026-11-04", 70000, "s2"),
  m("save", "2026-12-02", 50000, "s3"),
];

const run = (
  doc: PotsDocument,
  movements: Record<string, SavingsMovement[]>,
  today = "2026-12-30",
): PotsState => potsState({ doc, movements, savings, today });

const withSave = (save: SavingsMovement[]): Record<string, SavingsMovement[]> => ({
  save,
  save2: [],
  old: [],
});

const line = (state: PotsState, pot: string): PotLine => {
  const found = state.lines.find((l) => l.pot.id === pot);
  if (found === undefined) throw new Error("no line for the pot");
  return found;
};

const holds = (state: PotsState): Record<string, number> =>
  Object.fromEntries(state.lines.map((l) => [l.pot.id, l.holds]));

const brief = (events: readonly PotEvent[]) =>
  events.map(({ kind, date, amount }) => ({ kind, date, amount }));

test("with no start there is the balance and its accounts, and no pots", () => {
  const state = run({ ...EMPTY_POTS }, withSave(filled));
  assert.equal(state.balance, 420000);
  assert.deepEqual(state.accounts, [
    { account: "save", balance: 420000, checked: null },
    { account: "save2", balance: 0, checked: null },
  ]);
  assert.deepEqual(state.lines, []);
  assert.deepEqual(state.months, []);
  assert.deepEqual(state.waiting, []);
  assert.equal(state.waitingTotal, 0);
  assert.equal(state.notInPot, 420000);
});

test("a savings account of the lens with no movements given is an error", () => {
  assert.throws(() => run(base, { save: filled, old: [] }));
});

test("each month's fill goes to the plan's pots in order, each up to its month, the rest not in a pot", () => {
  const state = run(base, withSave(filled));
  assert.deepEqual(state.months, [
    {
      month: "2026-10",
      cameIn: 100000,
      asked: 80000,
      given: [
        { pot: IRR, amount: 60000, asked: 60000 },
        { pot: BUF, amount: 20000, asked: 20000 },
      ],
      rest: 20000,
    },
    {
      // The buffer held 70000 at the start of the month and fills up to 80000.
      month: "2026-11",
      cameIn: 70000,
      asked: 70000,
      given: [
        { pot: IRR, amount: 60000, asked: 60000 },
        { pot: BUF, amount: 10000, asked: 10000 },
      ],
      rest: 0,
    },
    {
      // A shortfall: the plan asked for 60000 and 50000 came in.
      month: "2026-12",
      cameIn: 50000,
      asked: 60000,
      given: [
        { pot: IRR, amount: 50000, asked: 60000 },
        { pot: BUF, amount: 0, asked: 0 },
      ],
      rest: 0,
    },
  ]);
  assert.equal(state.balance, 420000);
  assert.deepEqual(holds(state), { [IRR]: 270000, [BUF]: 80000 });
  // What was not in a pot at the start, and October's rest.
  assert.equal(state.notInPot, 50000 + 20000);
  assert.deepEqual(brief(line(state, IRR).events), [
    { kind: "start", date: "2026-10-01", amount: 100000 },
    { kind: "fill", date: "2026-10-01", amount: 60000 },
    { kind: "fill", date: "2026-11-01", amount: 60000 },
    { kind: "fill", date: "2026-12-01", amount: 50000 },
  ]);
  assert.equal(line(state, IRR).events[1]?.month, "2026-10");
});

test("a line has its place, its month and its most in the current plan, and is full at its most", () => {
  const state = run(base, withSave(filled));
  const irregular = line(state, IRR);
  assert.deepEqual(
    [irregular.position, irregular.month, irregular.upTo, irregular.full],
    [1, 60000, null, false],
  );
  const buffer = line(state, BUF);
  assert.deepEqual(
    [buffer.position, buffer.month, buffer.upTo, buffer.full],
    [2, 20000, 80000, true],
  );
});

test("a pot not in the current plan has no place and takes nothing", () => {
  const doc: PotsDocument = {
    ...base,
    plans: [...base.plans, { from: "2026-12", fill: [{ pot: IRR, month: 60000 }] }],
  };
  const state = run(doc, withSave(filled));
  const buffer = line(state, BUF);
  assert.deepEqual([buffer.position, buffer.month, buffer.upTo], [null, 0, null]);
  assert.deepEqual(state.months[2]?.given, [{ pot: IRR, amount: 50000, asked: 60000 }]);
});

test("a fill up to an amount is counted on what the pot held at the start of the month", () => {
  // A move into the buffer in October does not change what October gives it.
  const doc: PotsDocument = {
    ...base,
    moves: [{ id: "pm-aaaaaaaa", date: "2026-10-15", from: null, to: BUF, amount: 5000 }],
  };
  const state = run(doc, withSave(filled));
  assert.deepEqual(state.months[0]?.given[1], { pot: BUF, amount: 20000, asked: 20000 });
  // It held 75000 at the start of November.
  assert.deepEqual(state.months[1]?.given[1], { pot: BUF, amount: 5000, asked: 5000 });
  assert.equal(line(state, BUF).holds, 80000);
});

test("the current month's fill is what came in so far", () => {
  const movements = withSave([...filled, m("save", "2026-12-20", 30000, "s4")]);
  const early = run(base, movements, "2026-12-15");
  assert.equal(early.months[2]?.cameIn, 50000);
  assert.equal(early.months[2]?.rest, 0);
  const late = run(base, movements, "2026-12-30");
  assert.equal(late.months[2]?.cameIn, 80000);
  assert.deepEqual(late.months[2]?.given[0], { pot: IRR, amount: 60000, asked: 60000 });
  assert.equal(late.months[2]?.rest, 20000);
});

test("a plan from a later month leaves the months before it as they were", () => {
  const changed: PotsDocument = {
    ...base,
    plans: [
      ...base.plans,
      {
        from: "2026-12",
        fill: [
          { pot: BUF, month: 30000, upTo: 100000 },
          { pot: IRR, month: 10000 },
        ],
      },
    ],
  };
  const before = run(base, withSave(filled));
  const after = run(changed, withSave(filled));
  assert.deepEqual(after.months.slice(0, 2), before.months.slice(0, 2));
  const toNovember = (state: PotsState, pot: string) =>
    line(state, pot).events.filter((event) => event.date <= "2026-11-30");
  assert.deepEqual(toNovember(after, IRR), toNovember(before, IRR));
  assert.deepEqual(toNovember(after, BUF), toNovember(before, BUF));
  // December is filled by the new plan, in its order.
  assert.deepEqual(after.months[2], {
    month: "2026-12",
    cameIn: 50000,
    asked: 30000,
    given: [
      { pot: BUF, amount: 20000, asked: 20000 },
      { pot: IRR, amount: 10000, asked: 10000 },
    ],
    rest: 20000,
  });
});

test("with no plan for a month what came in is not in a pot", () => {
  const state = run({ ...base, plans: [] }, withSave(filled));
  assert.deepEqual(state.months[0], {
    month: "2026-10",
    cameIn: 100000,
    asked: 0,
    given: [],
    rest: 100000,
  });
  assert.equal(state.notInPot, 420000 - 150000);
});

test("a correction goes to not in a pot and is in no month's coming in", () => {
  // The bank showed 375000 at the end of 15 November; the archive counts 370000.
  const doc: PotsDocument = {
    ...base,
    checks: [{ id: "pc-aaaaaaaa", account: "save", date: "2026-11-15", balance: 375000 }],
  };
  const plain = run(base, withSave(filled));
  const state = run(doc, withSave(filled));
  assert.equal(state.balance, 425000);
  assert.equal(state.notInPot, plain.notInPot + 5000);
  assert.deepEqual(state.months, plain.months);
  assert.deepEqual(state.lines, plain.lines);
  assert.deepEqual(state.accounts[0], { account: "save", balance: 425000, checked: "2026-11-15" });
});

test("a check before the start corrects the balance and is no pot's", () => {
  const doc: PotsDocument = {
    ...base,
    checks: [{ id: "pc-aaaaaaaa", account: "save", date: "2026-09-20", balance: 190000 }],
  };
  const plain = run(base, withSave(filled));
  const state = run(doc, withSave(filled));
  assert.equal(state.balance, 410000);
  assert.equal(state.notInPot, plain.notInPot - 10000);
  assert.deepEqual(state.lines, plain.lines);
});

test("a transfer between two savings accounts of the lens is neither in nor out", () => {
  const movements = {
    save: [...filled, m("save", "2026-11-20", -30000, "x1", "save2")],
    save2: [m("save2", "2026-11-21", 30000, "x2", "save")],
    old: [],
  };
  const plain = run(base, withSave(filled));
  const state = run(base, movements);
  assert.equal(state.balance, plain.balance);
  assert.deepEqual(state.months, plain.months);
  assert.deepEqual(state.waiting, []);
  assert.deepEqual(state.accounts, [
    { account: "save", balance: 390000, checked: null },
    { account: "save2", balance: 30000, checked: null },
  ]);
});

test("what comes into a closed savings account of the lens fills the pots, and is not in the balance", () => {
  const movements = { ...withSave(filled), old: [m("old", "2026-10-10", 10000, "o1")] };
  const state = run(base, movements);
  assert.equal(state.balance, 420000);
  assert.equal(state.months[0]?.cameIn, 110000);
  assert.deepEqual(
    state.accounts.map((a) => a.account),
    ["save", "save2"],
  );
});

// Moves and draws, with no plan, so only they move money between the pots.
const out1 = m("save", "2026-10-20", -30000, "out1");
const out2 = m("save", "2026-11-05", -8000, "out2", null);
const drawn = withSave([
  m("save", "2026-09-10", 200000, "s0"),
  m("save", "2026-09-15", -5000, "early"),
  m("save", "2026-10-03", 100000, "s1"),
  out1,
  out2,
]);
const moved: PotsDocument = {
  ...base,
  plans: [],
  moves: [
    { id: "pm-aaaaaaaa", date: "2026-10-05", from: BUF, to: IRR, amount: 10000, note: "Tyres" },
    { id: "pm-bbbbbbbb", date: "2026-10-06", from: IRR, to: null, amount: 5000 },
  ],
};
const split: PotsDocument = {
  ...moved,
  draws: [
    {
      of: out1.ref,
      from: [
        { pot: IRR, amount: 20000 },
        { pot: null, amount: 10000 },
      ],
    },
  ],
};

test("a pot holds its start, its moves and its share of each draw", () => {
  const state = run(split, drawn);
  assert.equal(state.balance, 200000 - 5000 + 100000 - 30000 - 8000);
  assert.deepEqual(holds(state), { [IRR]: 85000, [BUF]: 40000 });
  assert.deepEqual(brief(line(state, IRR).events), [
    { kind: "start", date: "2026-10-01", amount: 100000 },
    { kind: "move-in", date: "2026-10-05", amount: 10000 },
    { kind: "move-out", date: "2026-10-06", amount: -5000 },
    { kind: "draw", date: "2026-10-20", amount: -20000 },
  ]);
  assert.equal(line(state, IRR).events[1]?.move?.note, "Tyres");
  assert.deepEqual(line(state, IRR).events[3]?.draw, split.draws[0]);
  assert.deepEqual(brief(line(state, BUF).events), [
    { kind: "start", date: "2026-10-01", amount: 50000 },
    { kind: "move-out", date: "2026-10-05", amount: -10000 },
  ]);
});

test("not in a pot is the balance less the pots, and agrees with what moved it", () => {
  const state = run(split, drawn);
  assert.equal(state.notInPot, state.balance - 85000 - 40000);
  const atStart = 200000 - 5000 - 150000;
  const october = 100000;
  const moveIn = 5000;
  const drawnFromIt = 10000;
  const waiting = 8000;
  assert.equal(state.notInPot, atStart + october + moveIn - drawnFromIt - waiting);
});

test("a movement out with no draw waits, before the start none does", () => {
  const state = run(split, drawn);
  assert.deepEqual(state.waiting, [out2]);
  assert.equal(state.waitingTotal, 8000);
  assert.equal(waitingCount({ doc: split, movements: drawn, savings, today: "2026-12-30" }), 1);
  assert.equal(waitingCount({ doc: moved, movements: drawn, savings, today: "2026-12-30" }), 2);
});

test("a waiting movement lowers not in a pot, and its draw moves the amount, not the balance", () => {
  const waiting = run(moved, drawn);
  const answered = run(split, drawn);
  assert.deepEqual(waiting.waiting, [out1, out2]);
  assert.equal(waiting.waitingTotal, 38000);
  assert.equal(answered.balance, waiting.balance);
  assert.equal(line(answered, IRR).holds, line(waiting, IRR).holds - 20000);
  assert.equal(answered.notInPot, waiting.notInPot + 20000);
  assert.equal(line(answered, BUF).holds, line(waiting, BUF).holds);
});

test("a pot can hold less than nothing", () => {
  const doc: PotsDocument = {
    ...moved,
    draws: [{ of: out1.ref, from: [{ pot: BUF, amount: 30000 }] }],
  };
  // 50000 at the start, 10000 moved out, 30000 drawn.
  assert.equal(line(run(doc, drawn), BUF).holds, 10000);
  const deeper: PotsDocument = {
    ...doc,
    start: { date: "2026-10-01", holds: [{ pot: BUF, amount: 5000 }] },
    moves: [],
  };
  assert.equal(line(run(deeper, drawn), BUF).holds, -25000);
});

test("a draw still answers its movement once the savings account's own row arrives", () => {
  const config: Config = {
    banks: {},
    imports: {},
    accounts: {
      joint: { bank: "bnka", iban: "NL00BNKA0000000001" },
      save: { bank: "bnka", iban: "NL00BNKA0000000002", savings: true },
    },
  };
  const row = (
    account: string,
    source: "api" | "import",
    id: string,
    date: string,
    amount: number,
    counterparty: string,
  ): Transaction => ({
    account,
    source,
    id,
    date,
    value_date: null,
    amount,
    currency: "EUR",
    counterparty_name: null,
    counterparty_account: counterparty,
    description: "",
    code: null,
    original_amount: null,
    original_currency: null,
    first_seen: "2026-01-01T00:00:00Z",
    revised: false,
  });
  const deposit = row("joint", "api", "j0", "2026-09-10", -200000, "NL00BNKA0000000002");
  const back = row("joint", "api", "j1", "2026-10-20", 30000, "NL00BNKA0000000002");
  const own = row("save", "import", "s1", "2026-10-21", -30000, "NL00BNKA0000000001");
  const lens = { all: ["save"], open: ["save"] };
  const beforeExport = savingsMovements([deposit, back], config, ["save"]);
  const afterExport = savingsMovements([deposit, back, own], config, ["save"]);
  const answeredBy = beforeExport["save"]?.find((movement) => movement.amount < 0);
  if (answeredBy === undefined) throw new Error("no movement out");
  const doc: PotsDocument = {
    ...base,
    plans: [],
    draws: [{ of: answeredBy.ref, from: [{ pot: IRR, amount: 30000 }] }],
  };
  const today = "2026-12-30";
  const before = potsState({ doc, movements: beforeExport, savings: lens, today });
  const after = potsState({ doc, movements: afterExport, savings: lens, today });
  assert.deepEqual(before.waiting, []);
  assert.deepEqual(after.waiting, []);
  assert.equal(line(after, IRR).holds, 70000);
  assert.deepEqual(after.lines, before.lines);
  assert.equal(after.balance, before.balance);
});

test("a closed pot's holdings go to not in a pot on its day, and it takes nothing from then", () => {
  const doc: PotsDocument = {
    ...base,
    pots: [base.pots[0], { ...base.pots[1], closed: "2026-11-10" }],
  };
  const state = run(doc, withSave(filled));
  const buffer = line(state, BUF);
  assert.equal(buffer.holds, 0);
  assert.deepEqual(brief(buffer.events), [
    { kind: "start", date: "2026-10-01", amount: 50000 },
    { kind: "fill", date: "2026-10-01", amount: 20000 },
    { kind: "closed", date: "2026-11-10", amount: -70000 },
  ]);
  assert.deepEqual(state.months[1], {
    month: "2026-11",
    cameIn: 70000,
    asked: 60000,
    given: [{ pot: IRR, amount: 60000, asked: 60000 }],
    rest: 10000,
  });
  assert.equal(state.notInPot, 420000 - 270000);
});

test("pots that start mid-month are filled from the start's day", () => {
  const doc: PotsDocument = {
    ...base,
    start: { date: "2026-10-02", holds: base.start?.holds ?? [] },
  };
  const state = run(doc, withSave(filled));
  assert.deepEqual(brief(line(state, IRR).events).slice(0, 2), [
    { kind: "start", date: "2026-10-02", amount: 100000 },
    { kind: "fill", date: "2026-10-02", amount: 60000 },
  ]);
});

test("a draw that answers no movement is held apart, and moves no pot", () => {
  const gone = {
    of: { account: "joint", source: "api" as const, id: "gone" },
    from: [{ pot: IRR, amount: 9000 }],
  };
  const doc: PotsDocument = { ...split, draws: [...split.draws, gone] };
  const state = run(doc, drawn);
  assert.deepEqual(state.unmatched, [gone]);
  assert.deepEqual(holds(state), holds(run(split, drawn)));
  assert.deepEqual(run(split, drawn).unmatched, []);
  assert.deepEqual(run({ ...EMPTY_POTS, draws: [gone] }, drawn).unmatched, []);
});

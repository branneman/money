import assert from "node:assert/strict";
import { test } from "node:test";
import type { SavingsMovement } from "../savings/movements.ts";
import { EMPTY_POTS, type PotsDocument, type PotsStart } from "./document.ts";
import { parsePots, parsePotsChange, potsChangeProblems, type PotsChange } from "./validate.ts";

const IRR = "pt-4k8m2q7w";
const BUF = "pt-9x3d5t1p";
const ref = (id: string) => ({ account: "joint", source: "api" as const, id });

const example: PotsDocument = {
  version: 7,
  start: { date: "2026-10-01", holds: [{ pot: IRR, amount: 316200 }] },
  pots: [
    { id: IRR, name: "Irregular costs", kind: "irregular" },
    { id: BUF, name: "Buffer", kind: "own" },
  ],
  plans: [
    {
      from: "2026-10",
      fill: [
        { pot: IRR, month: 67600 },
        { pot: BUF, month: 20000, upTo: 900000 },
      ],
    },
  ],
  moves: [
    { id: "pm-2w8e4r6y", date: "2026-11-03", from: BUF, to: null, amount: 40000, note: "Tyres" },
  ],
  draws: [{ of: ref("20261212-1"), from: [{ pot: IRR, amount: 120000 }] }],
  checks: [{ id: "pc-7n3b5v1c", account: "savings", date: "2026-12-01", balance: 1844000 }],
};
const clone = (): PotsDocument => structuredClone(example);
const refused = (doc: unknown, part: string) => {
  const result = parsePots(doc);
  assert.equal(result.ok, false, `expected a refusal for ${part}`);
  if (!result.ok) {
    assert.ok(
      result.problems.some((problem) => problem.includes(part)),
      `${part} not in ${JSON.stringify(result.problems)}`,
    );
  }
};
const withKey = (pick: (doc: PotsDocument) => object) =>
  edit((d) => Object.assign(pick(d), { x: 1 }));
const edit = (change: (doc: PotsDocument) => void) => {
  const doc = clone();
  change(doc);
  return doc;
};

test("parsePots accepts the example and the empty document", () => {
  assert.equal(parsePots(example).ok, true);
  assert.equal(parsePots(EMPTY_POTS).ok, true);
  assert.equal(parsePots(edit((d) => (d.start!.holds = []))).ok, true);
  assert.equal(parsePots(edit((d) => (d.checks[0].balance = -5))).ok, true);
  assert.equal(parsePots(edit((d) => (d.plans[0].fill[0].month = 0))).ok, true);
});

test("parsePots refuses what no pot, move, draw or check may hold", () => {
  refused(
    edit((d) => (d.pots[0].id = "pt-X")),
    "pots[0]: id",
  );
  refused(
    edit((d) => (d.pots[0].name = "  ")),
    "pots[0]: name",
  );
  refused(
    edit((d) => (d.pots[0].name = "a\nb")),
    "pots[0]: name",
  );
  refused(
    edit((d) => (d.pots[0].name = "x".repeat(61))),
    "pots[0]: name",
  );
  refused(
    edit((d) => (d.pots[0].closed = "2026-02-30")),
    "pots[0]: closed",
  );
  refused(
    edit((d) => (d.moves[0].note = "a\nb")),
    "moves[0]: note",
  );
  refused(
    edit((d) => (d.moves[0].note = "x".repeat(201))),
    "moves[0]: note",
  );
  refused(
    edit((d) => (d.moves[0].amount = 0)),
    "moves[0]: amount",
  );
  refused(
    edit((d) => (d.moves[0].amount = 1.5)),
    "moves[0]: amount",
  );
  refused(
    edit((d) => (d.moves[0].date = "2026-13-01")),
    "moves[0]: date",
  );
  refused(
    edit((d) => (d.plans[0].from = "2026-00")),
    "plans[0]: from",
  );
  refused(
    edit((d) => (d.plans[0].fill[0].month = -1)),
    "fill[0]: month",
  );
  refused(
    edit((d) => (d.plans[0].fill[1].upTo = 0)),
    "fill[1]: upTo",
  );
  refused(
    edit((d) => (d.draws[0].from[0].amount = 0)),
    "draws[0].from[0]: amount",
  );
  refused(
    edit((d) => (d.start!.holds[0].amount = 0)),
    "start.holds[0]: amount",
  );
  refused(
    edit((d) => (d.checks[0].balance = 100_000_001)),
    "checks[0]: balance",
  );
  refused(
    edit((d) => (d.checks[0].id = "pm-7n3b5v1c")),
    "checks[0]: id",
  );
  refused(
    edit((d) => (d.checks[0].date = "x")),
    "checks[0]: date",
  );
});

test("parsePots refuses an unknown key anywhere", () => {
  refused(
    withKey((d) => d),
    "document has a key",
  );
  refused(
    withKey((d) => d.pots[0]),
    "pots[0]: has a key",
  );
  refused(
    withKey((d) => d.plans[0]),
    "plans[0]: has a key",
  );
  refused(
    withKey((d) => d.plans[0].fill[0]),
    "fill[0]: has a key",
  );
  refused(
    withKey((d) => d.moves[0]),
    "moves[0]: has a key",
  );
  refused(
    withKey((d) => d.draws[0]),
    "draws[0]: has a key",
  );
  refused(
    withKey((d) => d.draws[0].from[0]),
    "from[0]: has a key",
  );
  refused(
    withKey((d) => d.draws[0].of),
    "draws[0].of",
  );
  refused(
    withKey((d) => d.checks[0]),
    "checks[0]: has a key",
  );
  refused(
    withKey((d) => d.start!),
    "start: has a key",
  );
  refused(
    edit((d) => delete (d.start as Partial<PotsStart>).holds),
    "start: holds",
  );
  refused(
    withKey((d) => d.start!.holds[0]),
    "start.holds[0]: has a key",
  );
});

test("parsePots refuses what does not hold together", () => {
  refused(
    edit((d) => d.pots.push({ id: "pt-aaaaaaaa", name: "B", kind: "irregular" })),
    "more than one irregular",
  );
  refused(
    edit((d) => d.pots.push({ ...d.pots[1] })),
    "pots[2]: the pot id is already used",
  );
  refused(
    edit((d) => d.plans[0].fill.push({ pot: IRR, month: 1 })),
    "fill[2]: the pot is already in the plan",
  );
  refused(
    edit((d) => d.start!.holds.push({ pot: IRR, amount: 1 })),
    "start.holds[1]: the pot is already",
  );
  refused(
    edit((d) => (d.plans[0].fill[0].pot = "pt-zzzzzzzz")),
    "fill[0]: the pot is not in the pots",
  );
  refused(
    edit((d) => (d.moves[0].to = "pt-zzzzzzzz")),
    "moves[0]: to is not in the pots",
  );
  refused(
    edit((d) => (d.start!.holds[0].pot = "pt-zzzzzzzz")),
    "start.holds[0]: the pot is not",
  );
  refused(
    edit((d) => (d.draws[0].from[0].pot = "pt-zzzzzzzz")),
    "draws[0].from[0]: the pot is not",
  );
  refused(
    edit((d) => (d.moves[0].to = BUF)),
    "moves[0]: from and to are the same",
  );
  refused(
    edit((d) => (d.moves[0].from = null)),
    "moves[0]: from and to are the same",
  );
  refused(
    edit((d) => (d.draws[0].from = [])),
    "draws[0]: from",
  );
  refused(
    edit((d) => d.draws[0].from.push({ pot: IRR, amount: 1 })),
    "from[1]: the pot is already in the draw",
  );
  refused(
    edit((d) => d.draws.push(structuredClone(d.draws[0]))),
    "draws[1]: the transaction already",
  );
  refused(
    edit((d) => (d.start = { date: "2026-10-01" } as never)),
    "start: holds",
  );
});

test("parsePots holds dates to the start and to a pot's closing", () => {
  refused(
    edit((d) => (d.plans[0].from = "2026-09")),
    "plans[0]: from is before the start's month",
  );
  refused(
    edit((d) => (d.moves[0].date = "2026-09-30")),
    "moves[0]: date is before the start",
  );
  refused(
    edit((d) => (d.checks[0].date = "2026-09-30")),
    "checks[0]: date is before the start",
  );
  refused(
    edit((d) => (d.pots[1].closed = "2026-09-30")),
    "pots[1]: closed is before the start",
  );
  refused(
    edit((d) => (d.pots[1].closed = "2026-10-20")),
    "moves[0]: from is a pot closed",
  );
  refused(
    edit((d) => {
      d.pots[1].closed = "2026-10-20";
      d.moves = [];
      d.plans.push({ from: "2026-11", fill: [{ pot: BUF, month: 1 }] });
    }),
    "plans[1].fill[0]: the pot is closed",
  );
  assert.equal(parsePots(edit((d) => (d.pots[1].closed = "2026-11-03"))).ok, true);
  const sameMonth = edit((d) => {
    d.pots[1].closed = "2026-10-20";
    d.moves = [];
  });
  assert.equal(parsePots(sameMonth).ok, true);
});

test("parsePots wants plans strictly in month order", () => {
  const plan = (from: string) => ({ from, fill: [] });
  refused(
    edit((d) => (d.plans = [plan("2026-11"), plan("2026-10")])),
    "plans[1]: the plans are not",
  );
  refused(
    edit((d) => (d.plans = [plan("2026-10"), plan("2026-10")])),
    "plans[1]: the month already",
  );
  assert.equal(parsePots(edit((d) => d.plans.push(plan("2026-11")))).ok, true);
});

test("a problem names a position and never a value", () => {
  const result = parsePots(edit((d) => (d.pots[0].name = "Secret\nname")));
  assert.equal(result.ok, false);
  if (!result.ok) assert.ok(!result.problems.join("").includes("Secret"));
});

const changeRefused = (value: unknown, part: string) => {
  const result = parsePotsChange(value);
  assert.equal(result.ok, false, `expected a refusal for ${part}`);
  if (!result.ok)
    assert.ok(
      result.problems.some((problem) => problem.includes(part)),
      `${part} not in ${JSON.stringify(result.problems)}`,
    );
};

test("parsePotsChange refuses an empty change and an unknown key", () => {
  changeRefused({ version: 1 }, "the change is empty");
  changeRefused({ version: 1, put: {}, remove: { moves: [] } }, "the change is empty");
  changeRefused({ version: 1, plan: { from: "2026-10", fill: [] }, x: 1 }, "change: has a key");
  changeRefused({ version: 1, put: { x: [] }, plan: example.plans[0] }, "change.put: has a key");
  changeRefused({ version: 1, put: { moves: [{ id: "bad" }] } }, "change.put.moves[0]");
  changeRefused({ version: 1, remove: { moves: ["bad"] } }, "change.remove.moves[0]: is not");
  changeRefused({ version: 1, remove: { draws: [{ account: "A" }] } }, "change.remove.draws[0]");
  changeRefused({ version: "1", plan: example.plans[0] }, "change: version");
});

test("parsePotsChange refuses a start without holds", () => {
  changeRefused({ version: 1, start: { date: "2026-10-01" } }, "change.start: holds is not a list");
});

test("parsePotsChange accepts a whole change and refuses an entry named twice", () => {
  const whole: PotsChange = {
    version: 7,
    start: example.start!,
    plan: example.plans[0],
    put: { pots: example.pots, moves: example.moves, draws: example.draws, checks: example.checks },
    remove: { moves: ["pm-aaaaaaaa"], draws: [ref("x")], checks: ["pc-aaaaaaaa"] },
  };
  assert.equal(parsePotsChange(whole).ok, true);
  changeRefused(
    { version: 1, put: { moves: [example.moves[0], example.moves[0]] } },
    "change.put.moves[1]: the entry is already in this change",
  );
  changeRefused(
    { version: 1, put: { draws: [example.draws[0], example.draws[0]] } },
    "change.put.draws[1]: the entry is already in this change",
  );
  changeRefused(
    { version: 1, put: { moves: example.moves }, remove: { moves: ["pm-2w8e4r6y"] } },
    "change.remove.moves[0]: the entry is already in this change",
  );
});

test("parsePotsChange holds a put to the limits", () => {
  const pot = (i: number) => ({
    id: `pt-${String(i).padStart(8, "0")}`,
    name: "P",
    kind: "own" as const,
  });
  const check = (i: number) => ({
    id: `pc-${String(i).padStart(8, "0")}`,
    account: "savings",
    date: "2026-12-01",
    balance: 0,
  });
  assert.equal(
    parsePotsChange({ version: 1, put: { pots: Array.from({ length: 50 }, (_, i) => pot(i)) } }).ok,
    true,
  );
  changeRefused(
    { version: 1, put: { pots: Array.from({ length: 51 }, (_, i) => pot(i)) } },
    "change.put.pots: has more than 50",
  );
  changeRefused(
    { version: 1, put: { checks: Array.from({ length: 501 }, (_, i) => check(i)) } },
    "change.put.checks: has more than 500",
  );
});

test("parsePots holds the document to 50 pots and 500 checks", () => {
  const pot = (i: number) => ({
    id: `pt-${String(i).padStart(8, "0")}`,
    name: "P",
    kind: "own" as const,
  });
  refused(
    { ...EMPTY_POTS, pots: Array.from({ length: 51 }, (_, i) => pot(i)) },
    "pots: there are more than 50 pots",
  );
  refused(
    {
      ...EMPTY_POTS,
      checks: Array.from({ length: 501 }, (_, i) => ({
        id: `pc-${String(i).padStart(8, "0")}`,
        account: "savings",
        date: "2026-12-01",
        balance: 0,
      })),
    },
    "checks: there are more than 500 checks",
  );
});

// ---- Against what is stored and the archive

const movement = (
  id: string,
  amount: number,
  other: string | null = null,
  date = "2026-12-12",
): SavingsMovement => ({
  date,
  amount,
  ref: ref(id),
  other,
});
const set = {
  savings: ["savings", "savings-two"],
  movements: {
    savings: [
      movement("out", -120000),
      movement("in", 5000),
      movement("early", -100, null, "2026-09-30"),
      movement("internal", -100, "savings-two"),
      movement("to-current", -100, "joint"),
    ],
    "savings-two": [movement("two-out", -300)],
  },
  month: "2026-12",
};
const base = { ...clone(), draws: [], moves: [], checks: [] };
const put = (draw: unknown): PotsChange => ({ version: 7, put: { draws: [draw as never] } });
const problemsOf = (change: PotsChange, stored: PotsDocument = base) =>
  potsChangeProblems(change, stored, set);
const has = (problems: string[], part: string) =>
  assert.ok(
    problems.some((problem) => problem.includes(part)),
    `${part} not in ${JSON.stringify(problems)}`,
  );

test("potsChangeProblems accepts a draw of a movement out whose shares add up", () => {
  assert.deepEqual(problemsOf(put({ of: ref("out"), from: [{ pot: IRR, amount: 120000 }] })), []);
  assert.deepEqual(
    problemsOf(
      put({
        of: ref("out"),
        from: [
          { pot: IRR, amount: 100000 },
          { pot: null, amount: 20000 },
        ],
      }),
    ),
    [],
  );
  assert.deepEqual(problemsOf(put({ of: ref("two-out"), from: [{ pot: BUF, amount: 300 }] })), []);
});

test("potsChangeProblems refuses a draw that does not answer a movement out", () => {
  const draw = (id: string, amount: number) => put({ of: ref(id), from: [{ pot: IRR, amount }] });
  has(problemsOf(draw("nothing", 1)), "not a movement out");
  has(problemsOf(draw("in", 5000)), "not a movement out");
  has(problemsOf(draw("early", 100)), "before the start");
  has(problemsOf(draw("internal", 100)), "between savings accounts");
  has(problemsOf(draw("out", 119999)), "do not add up");
  has(problemsOf(draw("out", 120001)), "do not add up");
  has(problemsOf(draw("out", 120000), { ...base, start: null }), "no start");
  has(
    problemsOf(
      { ...draw("out", 120000), start: { date: "2026-12-13", holds: [] } },
      { ...base, start: null },
    ),
    "the movement is before the start",
  );
});

test("potsChangeProblems refuses a share of a pot closed before the movement", () => {
  const closed = { ...base, pots: [base.pots[0], { ...base.pots[1], closed: "2026-12-01" }] };
  const noPlan = { ...closed, plans: [], start: null };
  const change: PotsChange = {
    version: 7,
    start: { date: "2026-10-01", holds: [] },
    put: { draws: [{ of: ref("out"), from: [{ pot: BUF, amount: 120000 }] }] },
  };
  has(problemsOf(change, noPlan), "closed before the movement");
});

test("potsChangeProblems refuses closing a pot that a stored draw takes from", () => {
  const stored: PotsDocument = {
    ...base,
    draws: [{ of: ref("out"), from: [{ pot: IRR, amount: 120000 }] }],
  };
  const close = (closed: string): PotsChange => ({
    version: 7,
    put: { pots: [{ ...base.pots[0], closed }] },
  });
  has(
    problemsOf(close("2026-12-01"), stored),
    "draws[0].from[0]: the pot is closed before the movement",
  );
  assert.deepEqual(problemsOf(close("2026-12-12"), stored), []);
});

test("potsChangeProblems refuses a remove of what is not stored", () => {
  const problems = problemsOf({
    version: 7,
    remove: { moves: ["pm-aaaaaaaa"], checks: ["pc-aaaaaaaa"], draws: [ref("out")] },
  });
  has(problems, "remove.moves[0]");
  has(problems, "remove.checks[0]");
  has(problems, "remove.draws[0]");
});

test("potsChangeProblems refuses a start when one is set, and for a set with no savings", () => {
  has(problemsOf({ version: 7, start: { date: "2026-11-01", holds: [] } }), "already set");
  const fresh = { ...EMPTY_POTS, version: 2 };
  assert.deepEqual(
    potsChangeProblems({ version: 2, start: { date: "2026-11-01", holds: [] } }, fresh, set),
    [],
  );
  has(
    potsChangeProblems({ version: 2, start: { date: "2026-11-01", holds: [] } }, fresh, {
      savings: [],
      movements: {},
      month: "2026-12",
    }),
    "no savings account",
  );
});

test("potsChangeProblems refuses a check of an account that is not a savings account of the set", () => {
  const check = (account: string) => ({
    version: 7,
    put: { checks: [{ id: "pc-aaaaaaaa", account, date: "2026-12-01", balance: 5 }] },
  });
  assert.deepEqual(problemsOf(check("savings")), []);
  has(problemsOf(check("joint")), "not a savings account of the set");
});

test("potsChangeProblems validates the whole document after the change", () => {
  has(
    problemsOf({
      version: 7,
      put: { moves: [{ id: "pm-aaaaaaaa", date: "2026-09-01", from: IRR, to: null, amount: 5 }] },
    }),
    "before the start",
  );
  has(problemsOf({ version: 7, plan: { from: "2026-09", fill: [] } }), "before the start's month");
});

test("potsChangeProblems refuses a plan that begins before last month, and takes this month's and last month's", () => {
  const planFrom = (from: string): PotsChange => ({ version: 7, plan: { from, fill: [] } });
  has(problemsOf(planFrom("2026-10")), "change.plan: from is a month that is past");
  assert.deepEqual(problemsOf(planFrom("2026-11")), []);
  assert.deepEqual(problemsOf(planFrom("2026-12")), []);
  assert.deepEqual(problemsOf(planFrom("2027-01")), []);
  const january = { ...set, month: "2027-01" };
  assert.deepEqual(potsChangeProblems(planFrom("2026-12"), base, january), []);
  has(potsChangeProblems(planFrom("2026-11"), base, january), "is a month that is past");
});

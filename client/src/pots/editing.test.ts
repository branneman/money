import assert from "node:assert/strict";
import { test } from "node:test";

import { EMPTY_POTS } from "@money/shared";
import type {
  Check,
  Draw,
  PotMove,
  PotsChange,
  PotsDocument,
  SavingsMovement,
  TransactionRef,
} from "@money/shared";

import type { SaveResult } from "../api.ts";
import {
  checkChange,
  checkFound,
  checkFormOf,
  checkOf,
  checkProblems,
  checkRemoved,
  drawChange,
  drawRemoved,
  moveChange,
  moveOf,
  moveProblems,
  mergedRows,
  moved,
  NOT_IN_A_POT,
  orderChange,
  planRowsOf,
  potAdded,
  potClosed,
  potEdited,
  potFormOf,
  potProblems,
  reapplyPotsChange,
  recursTaken,
  savePotsChange,
  splitDraw,
  splitPlaced,
  startChange,
  startProblems,
  wholeDraw,
} from "./editing.ts";
import { differenceLine } from "./words.ts";

const TODAY = "2026-12-14";
const IRR = "pt-irregular1";
const BUF = "pt-buffer0001";
const CAR = "pt-newcar0001";

const ref = (id: string): TransactionRef => ({ account: "joint", source: "api", id });
const out = (id: string, amount: number, date = "2026-12-12"): SavingsMovement => ({
  date,
  amount: -amount,
  ref: ref(id),
  other: "joint",
});

const doc: PotsDocument = {
  version: 7,
  start: { date: "2026-10-01", holds: [{ pot: IRR, amount: 300000 }] },
  pots: [
    { id: IRR, name: "Irregular costs", kind: "irregular" },
    { id: BUF, name: "Buffer", kind: "own" },
    { id: CAR, name: "New car", kind: "own" },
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
  moves: [],
  draws: [],
  checks: [],
};

test("Start pots makes Irregular costs, its plan from this month and what it starts with", () => {
  assert.deepEqual(
    startChange({ doc: EMPTY_POTS, today: TODAY, id: IRR, monthly: 69033.4, holds: 316200 }),
    {
      version: 0,
      start: { date: TODAY, holds: [{ pot: IRR, amount: 316200 }] },
      put: { pots: [{ id: IRR, name: "Irregular costs", kind: "irregular" }] },
      plan: { from: "2026-12", fill: [{ pot: IRR, month: 69033 }] },
    },
  );
  // Starting with nothing in it holds nothing, and nothing ticked takes €0.
  assert.deepEqual(
    startChange({ doc: EMPTY_POTS, today: TODAY, id: IRR, monthly: 0, holds: 0 }).start,
    { date: TODAY, holds: [] },
  );
});

test("the start is held to what the savings hold today", () => {
  assert.equal(startProblems("3000", 1842000), null);
  assert.equal(startProblems("0", 1842000), null);
  assert.equal(startProblems("18420", 1842000), null);
  assert.equal(startProblems("18420,01", 1842000), "That is more than the savings hold, €18,420.");
  assert.equal(startProblems("1", -500), "That is more than the savings hold, −€5.");
  assert.equal(startProblems("", 1842000), "Enter an amount, like 480 or 12,50.");
  assert.equal(startProblems("lots", 1842000), "Enter an amount, like 480 or 12,50.");
});

test("a pot added is saved with its place at the end of the plan from this month", () => {
  assert.deepEqual(
    potAdded(doc, { name: " Holiday ", month: "150", upTo: "" }, "pt-holiday001", TODAY),
    {
      version: 7,
      put: { pots: [{ id: "pt-holiday001", name: "Holiday", kind: "own" }] },
      plan: {
        from: "2026-12",
        fill: [...doc.plans[0].fill, { pot: "pt-holiday001", month: 15000 }],
      },
    },
  );
  // With no monthly amount it is not in the plan, and the plan is not saved.
  assert.deepEqual(potAdded(doc, { name: "Gifts", month: "", upTo: "" }, "pt-gifts00001", TODAY), {
    version: 7,
    put: { pots: [{ id: "pt-gifts00001", name: "Gifts", kind: "own" }] },
  });
});

test("an edit saves the name and the plan from this month, each only when it changed", () => {
  const buffer = doc.pots[1];
  assert.deepEqual(potFormOf(buffer, doc, TODAY), {
    name: "Buffer",
    month: "200.00",
    upTo: "9000.00",
  });
  assert.deepEqual(potFormOf(doc.pots[2], doc, TODAY), { name: "New car", month: "", upTo: "" });
  assert.equal(potEdited(doc, buffer, potFormOf(buffer, doc, TODAY), TODAY), null);
  assert.deepEqual(
    potEdited(doc, buffer, { name: "Rainy day", month: "200", upTo: "9000" }, TODAY),
    {
      version: 7,
      put: { pots: [{ ...buffer, name: "Rainy day" }] },
    },
  );
  assert.deepEqual(potEdited(doc, buffer, { name: "Buffer", month: "250", upTo: "" }, TODAY), {
    version: 7,
    plan: {
      from: "2026-12",
      fill: [
        { pot: IRR, month: 67600 },
        { pot: BUF, month: 25000 },
      ],
    },
  });
  // Emptying the monthly amount takes it out of the plan; giving one puts it in, last.
  assert.deepEqual(potEdited(doc, buffer, { name: "Buffer", month: "", upTo: "" }, TODAY)?.plan, {
    from: "2026-12",
    fill: [{ pot: IRR, month: 67600 }],
  });
  assert.deepEqual(
    potEdited(doc, doc.pots[2], { name: "New car", month: "50", upTo: "" }, TODAY)?.plan?.fill.at(
      -1,
    ),
    { pot: CAR, month: 5000 },
  );
});

test("a plan already saved for this month is the one changed", () => {
  const twice: PotsDocument = {
    ...doc,
    plans: [...doc.plans, { from: "2026-12", fill: [{ pot: BUF, month: 10000 }] }],
  };
  assert.deepEqual(
    potEdited(twice, doc.pots[1], { name: "Buffer", month: "120", upTo: "" }, TODAY)?.plan,
    {
      from: "2026-12",
      fill: [{ pot: BUF, month: 12000 }],
    },
  );
});

test("the fields of a pot are checked as the server checks them", () => {
  assert.deepEqual(potProblems({ name: "Buffer", month: "200", upTo: "9000" }), {});
  assert.deepEqual(potProblems({ name: "Buffer", month: "0", upTo: "" }), {});
  assert.deepEqual(potProblems({ name: "  ", month: "x", upTo: "0" }), {
    name: "The pot needs a name.",
    month: "Enter an amount, like 480 or 12,50.",
    upTo: "The amount must be more than nothing.",
  });
  assert.deepEqual(potProblems({ name: "a".repeat(61), month: "1000001", upTo: "" }), {
    name: "A name can be 60 characters at most.",
    month: "That amount is too large.",
  });
  assert.deepEqual(potProblems({ name: "Buffer", month: "", upTo: "100" }), {
    upTo: "A pot fills up to an amount only when it takes something each month.",
  });
});

test("closing a pot closes it today and takes it out of the plan from this month", () => {
  assert.deepEqual(potClosed(doc, doc.pots[1], TODAY), {
    version: 7,
    put: { pots: [{ ...doc.pots[1], closed: TODAY }] },
    plan: { from: "2026-12", fill: [{ pot: IRR, month: 67600 }] },
  });
  // A pot not in the plan changes no plan.
  assert.deepEqual(potClosed(doc, doc.pots[2], TODAY), {
    version: 7,
    put: { pots: [{ ...doc.pots[2], closed: TODAY }] },
  });
});

test("the order: the plan's pots in its order, then the open pots not in it, saved from this month", () => {
  const closedOne: PotsDocument = {
    ...doc,
    pots: [...doc.pots, { id: "pt-closed00001", name: "Old", kind: "own", closed: "2026-11-01" }],
  };
  const rows = planRowsOf(closedOne, TODAY);
  assert.deepEqual(rows, [
    { pot: IRR, month: "676.00", upTo: "" },
    { pot: BUF, month: "200.00", upTo: "9000.00" },
    { pot: CAR, month: "", upTo: "" },
  ]);
  assert.equal(orderChange(doc, rows, TODAY), null);
  const reordered = moved(rows, 2, -1);
  assert.deepEqual(moved(reordered, 1, 1), rows);
  assert.deepEqual(
    reordered.map((r) => r.pot),
    [IRR, CAR, BUF],
  );
  assert.deepEqual(moved(rows, 0, -1), rows);
  const withCar = reordered.map((r) => (r.pot === CAR ? { ...r, month: "50" } : r));
  assert.deepEqual(orderChange(doc, withCar, TODAY), {
    version: 7,
    plan: {
      from: "2026-12",
      fill: [
        { pot: IRR, month: 67600 },
        { pot: CAR, month: 5000 },
        { pot: BUF, month: 20000, upTo: 900000 },
      ],
    },
  });
});

test("What recurs' new amount is taken from this month", () => {
  assert.deepEqual(recursTaken(doc, doc.pots[0], 69000, TODAY), {
    version: 7,
    plan: {
      from: "2026-12",
      fill: [
        { pot: IRR, month: 69000 },
        { pot: BUF, month: 20000, upTo: 900000 },
      ],
    },
  });
  // Not in the plan, it goes first.
  const without: PotsDocument = {
    ...doc,
    plans: [{ from: "2026-10", fill: [{ pot: BUF, month: 20000 }] }],
  };
  assert.deepEqual(recursTaken(without, doc.pots[0], 69000, TODAY).plan?.fill, [
    { pot: IRR, month: 69000 },
    { pot: BUF, month: 20000 },
  ]);
});

test("a move, between two pots or with Not in a pot, its note optional", () => {
  const form = {
    from: BUF,
    to: NOT_IN_A_POT,
    amount: "400",
    date: "2026-11-03",
    note: " Winter tyres ",
  };
  const start = "2026-10-01";
  assert.deepEqual(moveProblems(form, start, TODAY), {});
  const move = moveOf(form, "pm-move000001");
  assert.deepEqual(move, {
    id: "pm-move000001",
    date: "2026-11-03",
    from: BUF,
    to: null,
    amount: 40000,
    note: "Winter tyres",
  });
  assert.deepEqual(moveChange(doc, move), { version: 7, put: { moves: [move] } });
  const noNote = moveOf({ ...form, note: "  " }, "pm-move000002");
  assert.equal("note" in noNote, false);
  assert.deepEqual(
    moveProblems(
      { from: "", to: "", amount: "0", date: "2026-09-30", note: "x".repeat(201) },
      start,
      TODAY,
    ),
    {
      from: "Choose where it comes from.",
      to: "Choose where it goes.",
      amount: "The amount must be more than nothing.",
      date: "Pots started on 1 October; the day cannot be before it.",
      note: "A note can be 200 characters at most.",
    },
  );
  assert.deepEqual(moveProblems({ ...form, to: BUF, date: "2026-12-15" }, start, TODAY), {
    to: "From and to must not be the same.",
    date: "The day cannot be after today.",
  });
  assert.deepEqual(moveProblems({ ...form, from: NOT_IN_A_POT, to: NOT_IN_A_POT }, start, TODAY), {
    to: "From and to must not be the same.",
  });
  assert.deepEqual(moveProblems({ ...form, date: "" }, start, TODAY), { date: "Enter a day." });
});

test("a draw whole is one share of the movement's size, a split adds up or is not made", () => {
  const movement = out("t1", 120000);
  const whole = wholeDraw(movement, IRR);
  assert.deepEqual(whole, { of: ref("t1"), from: [{ pot: IRR, amount: 120000 }] });
  assert.deepEqual(wholeDraw(movement, null).from, [{ pot: null, amount: 120000 }]);
  assert.deepEqual(drawChange(doc, whole), { version: 7, put: { draws: [whole] } });

  const split = { [IRR]: "1000", [BUF]: "200", [NOT_IN_A_POT]: "" };
  assert.deepEqual(splitPlaced(split), 120000);
  assert.deepEqual(splitDraw(movement, split), {
    of: ref("t1"),
    from: [
      { pot: IRR, amount: 100000 },
      { pot: BUF, amount: 20000 },
    ],
  });
  assert.deepEqual(splitDraw(movement, { ...split, [NOT_IN_A_POT]: "0,50" })?.from, undefined);
  assert.equal(splitPlaced({ ...split, [NOT_IN_A_POT]: "0,50" }), 120050);
  assert.deepEqual(splitDraw(out("t2", 120050), { ...split, [NOT_IN_A_POT]: "0,50" })?.from, [
    { pot: IRR, amount: 100000 },
    { pot: BUF, amount: 20000 },
    { pot: null, amount: 50 },
  ]);
  assert.equal(splitDraw(movement, { [IRR]: "1100" }), null);
  // A share that is not an amount places nothing and is never saved.
  assert.equal(splitPlaced({ [IRR]: "1200", [BUF]: "lots" }), null);
  assert.equal(splitDraw(movement, { [IRR]: "1200", [BUF]: "lots" }), null);
});

test("an answer removed waits again, and answers about transfers no longer there are removed together", () => {
  const draws: Draw[] = [
    { of: ref("t1"), from: [{ pot: IRR, amount: 100 }] },
    { of: ref("t2"), from: [{ pot: BUF, amount: 100 }] },
  ];
  assert.deepEqual(drawRemoved(doc, draws), {
    version: 7,
    remove: { draws: [ref("t1"), ref("t2")] },
  });
});

test("a check: the account, the day, the balance the bank shows, which may be 0 or less", () => {
  const accounts = ["bnkb-joint-savings"];
  const start = "2026-10-01";
  assert.deepEqual(checkFormOf(accounts, start, TODAY), {
    account: "bnkb-joint-savings",
    date: "2026-12-13",
    balance: "",
  });
  // Yesterday is before a start made today: the start then.
  assert.equal(checkFormOf(accounts, TODAY, TODAY).date, TODAY);
  const form = { account: "bnkb-joint-savings", date: "2026-12-01", balance: "18.440" };
  assert.deepEqual(checkProblems(form, accounts, start, TODAY), {});
  const check = checkOf(form, "pc-check000001");
  assert.deepEqual(check, {
    id: "pc-check000001",
    account: "bnkb-joint-savings",
    date: "2026-12-01",
    balance: 1844000,
  });
  assert.equal(checkOf({ ...form, balance: "0" }, "pc-x00000001").balance, 0);
  assert.equal(checkOf({ ...form, balance: "-12,50" }, "pc-x00000001").balance, -1250);
  assert.equal(checkOf({ ...form, balance: "−12.50" }, "pc-x00000001").balance, -1250);
  assert.deepEqual(checkChange(doc, check), { version: 7, put: { checks: [check] } });
  assert.deepEqual(checkRemoved(doc, check.id), { version: 7, remove: { checks: [check.id] } });
  assert.deepEqual(
    checkProblems({ account: "other", date: "2026-12-15", balance: "x" }, accounts, start, TODAY),
    {
      account: "Choose the account.",
      date: "The day cannot be after today.",
      balance: "Enter the balance, like 18420 or -12,50.",
    },
  );
});

test("what a check found, said as the difference from what was counted", () => {
  const movements = {
    save: [
      { date: "2026-10-02", amount: 1000000, ref: ref("s1"), other: "joint" },
      { date: "2026-11-02", amount: -14000, ref: ref("s2"), other: "joint" },
    ],
  };
  const check: Check = {
    id: "pc-check000001",
    account: "save",
    date: "2026-12-01",
    balance: 1000000,
  };
  const after: PotsDocument = { ...doc, checks: [check] };
  assert.equal(checkFound(movements, after, check), 14000);
  assert.equal(differenceLine(14000), "€140 more than counted, added to Not in a pot.");
  assert.equal(differenceLine(-14000), "€140 less than counted, taken from Not in a pot.");
  assert.equal(differenceLine(0), "The same as counted.");
  // Cents are said when it is not a whole number of euros.
  assert.equal(differenceLine(-40), "€0.40 less than counted, taken from Not in a pot.");
});

// ---- A save held back by a newer document

const move = (id: string, amount = 100): PotMove => ({
  id,
  date: "2026-12-01",
  from: BUF,
  to: null,
  amount,
});
const newer = (changes: Partial<PotsDocument>): PotsDocument => ({
  ...doc,
  version: 8,
  ...changes,
});

test("a change the newer document did not touch is put again on top of it", () => {
  const mine: PotsChange = { version: 7, put: { moves: [move("pm-mine00001")] } };
  const theirs = newer({ moves: [move("pm-theirs0001")], draws: [wholeDraw(out("t9", 50), IRR)] });
  assert.deepEqual(reapplyPotsChange(mine, doc, theirs), {
    change: { ...mine, version: 8 },
    theirs: false,
  });
  // A plan of an earlier month, and a pot the change does not name, do not stop it either.
  const plan: PotsChange = recursTaken(doc, doc.pots[0], 69000, TODAY);
  const added = newer({ pots: [...doc.pots, { id: "pt-gifts00001", name: "Gifts", kind: "own" }] });
  assert.deepEqual(reapplyPotsChange(plan, doc, added), {
    change: { ...plan, version: 8 },
    theirs: false,
  });
});

test("both people answer the same waiting transfer: the second is theirs, not a refusal", () => {
  const movement = out("t1", 120000);
  const mine = drawChange(doc, wholeDraw(movement, IRR));
  const theirs = newer({ draws: [wholeDraw(movement, BUF)] });
  assert.deepEqual(reapplyPotsChange(mine, doc, theirs), { change: null, theirs: true });
  // And an answer removed that they changed meanwhile.
  const answered = { ...doc, draws: [wholeDraw(movement, IRR)] };
  const removal = drawRemoved(answered, [wholeDraw(movement, IRR)]);
  assert.deepEqual(reapplyPotsChange(removal, answered, { ...theirs, draws: [] }), {
    change: null,
    theirs: true,
  });
});

test("each kind of theirs: the same pot, move, check, the plan of the same month, or the start", () => {
  const buffer = doc.pots[1];
  const renamed = potEdited(doc, buffer, { name: "Rainy day", month: "200", upTo: "9000" }, TODAY);
  if (renamed === null) throw new Error("the edit changed nothing");
  assert.equal(
    reapplyPotsChange(
      renamed,
      doc,
      newer({ pots: [doc.pots[0], { ...buffer, name: "Spare" }, doc.pots[2]] }),
    ).theirs,
    true,
  );

  const withMove = { ...doc, moves: [move("pm-mine00001")] };
  const moveAgain = moveChange(withMove, move("pm-mine00001", 200));
  assert.equal(
    reapplyPotsChange(moveAgain, withMove, {
      ...withMove,
      version: 8,
      moves: [move("pm-mine00001", 300)],
    }).theirs,
    true,
  );
  const removeMove: PotsChange = { version: 7, remove: { moves: ["pm-mine00001"] } };
  assert.equal(
    reapplyPotsChange(removeMove, withMove, { ...withMove, version: 8, moves: [] }).theirs,
    true,
  );

  const check: Check = { id: "pc-check000001", account: "save", date: "2026-12-01", balance: 100 };
  const withCheck = { ...doc, checks: [check] };
  assert.equal(
    reapplyPotsChange(checkRemoved(withCheck, check.id), withCheck, {
      ...withCheck,
      version: 8,
      checks: [],
    }).theirs,
    true,
  );
  assert.equal(
    reapplyPotsChange(checkChange(doc, check), doc, newer({ checks: [{ ...check, balance: 200 }] }))
      .theirs,
    true,
  );

  const order = recursTaken(doc, doc.pots[0], 69000, TODAY);
  const theirPlan = newer({
    plans: [...doc.plans, { from: "2026-12", fill: [{ pot: IRR, month: 70000 }] }],
  });
  assert.equal(reapplyPotsChange(order, doc, theirPlan).theirs, true);

  const before: PotsDocument = { ...EMPTY_POTS };
  const start = startChange({ doc: before, today: TODAY, id: IRR, monthly: 0, holds: 0 });
  assert.equal(
    reapplyPotsChange(start, before, { ...before, version: 1, start: { date: TODAY, holds: [] } })
      .theirs,
    true,
  );
});

const sent: PotsChange[] = [];
const sender =
  (answers: SaveResult<PotsDocument>[]) =>
  (change: PotsChange): Promise<SaveResult<PotsDocument>> => {
    sent.push(change);
    const answer = answers.shift();
    if (answer === undefined) throw new Error("sent more than expected");
    return Promise.resolve(answer);
  };

test("a stale save is sent again once on top of the newer document, or theirs is shown", async () => {
  sent.length = 0;
  const mine = moveChange(doc, move("pm-mine00001"));
  const theirs = newer({ moves: [move("pm-theirs0001")] });
  const done = { ...theirs, version: 9, moves: [...theirs.moves, move("pm-mine00001")] };
  const saved = await savePotsChange(
    sender([
      { kind: "stale", current: theirs },
      { kind: "ok", document: done },
    ]),
    mine,
    doc,
  );
  assert.deepEqual(saved, { kind: "saved", document: done });
  assert.deepEqual(sent, [mine, { ...mine, version: 8 }]);

  sent.length = 0;
  const same = newer({ moves: [move("pm-mine00001", 999)] });
  const held = await savePotsChange(sender([{ kind: "stale", current: same }]), mine, doc);
  assert.deepEqual(held, { kind: "theirs", document: same });
  assert.equal(sent.length, 1);

  const refused = await savePotsChange(sender([{ kind: "invalid", problems: ["x"] }]), mine, doc);
  assert.deepEqual(refused, { kind: "invalid", document: null });
  const failed = await savePotsChange(sender([{ kind: "unavailable" }]), mine, doc);
  assert.equal(failed.kind, "failed");
});

test("a pot the other person closed meanwhile does not come back into the plan on Apply again", () => {
  const rows = planRowsOf(doc, TODAY).map((r) => (r.pot === CAR ? { ...r, month: "50" } : r));
  const mine = orderChange(doc, rows, TODAY);
  if (mine === null) throw new Error("the order changed nothing");
  const closed = potClosed(doc, doc.pots[1], TODAY);
  const theirs = newer({
    pots: doc.pots.map((p) => (p.id === BUF ? { ...p, closed: TODAY } : p)),
    plans: [...doc.plans, closed.plan ?? doc.plans[0]],
  });
  assert.equal(reapplyPotsChange(mine, doc, theirs).theirs, true);
  // Apply again builds on their document: Buffer is in no plan from this month.
  assert.deepEqual(orderChange(theirs, rows, TODAY)?.plan, {
    from: "2026-12",
    fill: [
      { pot: IRR, month: 67600 },
      { pot: CAR, month: 5000 },
    ],
  });
  // And an edit of the pot they closed renames it, keeping its closing, and plans nothing.
  assert.deepEqual(
    potEdited(theirs, doc.pots[1], { name: "Rainy day", month: "250", upTo: "" }, TODAY),
    { version: 8, put: { pots: [{ ...doc.pots[1], name: "Rainy day", closed: TODAY }] } },
  );
  assert.equal(
    potEdited(theirs, doc.pots[1], { name: "Buffer", month: "250", upTo: "" }, TODAY),
    null,
  );
});

test("a pot the other person added meanwhile is kept, at the end, on Apply again", () => {
  const rows = moved(planRowsOf(doc, TODAY), 1, -1);
  const gifts = { id: "pt-gifts00001", name: "Gifts", kind: "own" as const };
  const theirs = newer({
    pots: [...doc.pots, gifts],
    plans: [
      ...doc.plans,
      { from: "2026-12", fill: [...doc.plans[0].fill, { pot: gifts.id, month: 3000 }] },
    ],
  });
  assert.deepEqual(
    mergedRows(rows, planRowsOf(theirs, TODAY)).map((r) => r.pot),
    [BUF, IRR, CAR, gifts.id],
  );
  assert.deepEqual(orderChange(theirs, rows, TODAY)?.plan?.fill, [
    { pot: BUF, month: 20000, upTo: 900000 },
    { pot: IRR, month: 67600 },
    { pot: gifts.id, month: 3000 },
  ]);
});

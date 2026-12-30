// What the Pots screen's sheets save, each as one change to the lens's document: the start, a
// pot added, edited or closed, the plan from this month, a move, an answer to a transfer out of
// savings, and a check against the bank; the fields each sheet checks as the server will; and a
// change held back by the other person's newer document, put again on top of it unless they
// changed the same thing. Pure; today is passed in.
import { deepEqual, isIsoDate, transactionKey } from "@money/shared";
import type {
  Check,
  Draw,
  Plan,
  PlanEntry,
  Pot,
  PotMove,
  PotsChange,
  PotsDocument,
  SavingsMovement,
  Share,
  TransactionRef,
} from "@money/shared";

import type { SaveResult } from "../api.ts";
import { failedNotice } from "../app/save-outcome.ts";
import { potsCopy } from "../copy.ts";
import { formatDayLong } from "../format.ts";
import { euros } from "../recurs/words.ts";
import { calendarMonth } from "../totals/months.ts";
import { noteOf } from "../transactions/one-offs.ts";
import { parseAmountText } from "../transactions/filters.ts";
import type { Notice } from "../transactions/use-change-save.ts";
import { corrections } from "./balance.ts";
import { planOf } from "./holds.ts";
import { openOn } from "./words.ts";

const MAX_AMOUNT = 100_000_000;
const MAX_NAME = 60;
const MAX_NOTE = 200;

// Not in a pot, as a choice in a select or a share of a split: never a pot's id.
export const NOT_IN_A_POT = "not-in-a-pot";

const potOrNull = (choice: string): string | null => (choice === NOT_IN_A_POT ? null : choice);

// Cents as a field shows them: 150050 as "1500.50".
const typedOf = (cents: number): string => (cents / 100).toFixed(2);

// An amount typed: null for nothing typed, "invalid" for anything that is not plainly one.
const typed = (text: string): number | null | "invalid" => parseAmountText(text);

// What is wrong with an amount that must be typed, from `least` cents.
const amountProblem = (text: string, least: number): string | undefined => {
  const cents = typed(text);
  if (cents === null || cents === "invalid") return potsCopy.amountNeeded;
  if (cents < least) return potsCopy.amountNotZero;
  return cents > MAX_AMOUNT ? potsCopy.amountTooBig : undefined;
};

const centsOf = (text: string): number => {
  const cents = typed(text);
  if (cents === null || cents === "invalid")
    throw new Error("an amount was used from a field that was not checked");
  return cents;
};

const dayProblem = (day: string, start: string, today: string): string | undefined => {
  if (!isIsoDate(day)) return potsCopy.dateNeeded;
  if (day < start) return potsCopy.dateBeforeStart(formatDayLong(start, Number(today.slice(0, 4))));
  return day > today ? potsCopy.dateAfterToday : undefined;
};

// ---- The plan from this month

// The plan of this month as it stands, less any pot closed.
const currentFill = (doc: PotsDocument, today: string): PlanEntry[] => {
  const closed = new Set(doc.pots.filter((pot) => pot.closed !== undefined).map((pot) => pot.id));
  return (planOf(doc.plans, calendarMonth(today))?.fill ?? []).filter((e) => !closed.has(e.pot));
};

const planFrom = (today: string, fill: PlanEntry[]): Plan => ({ from: calendarMonth(today), fill });

// ---- Start pots

// The start's amount is held to what the savings hold today, and never less than nothing.
export const startProblems = (text: string, balance: number): string | null => {
  const problem = amountProblem(text, 0);
  if (problem !== undefined) return problem;
  return centsOf(text) > Math.max(balance, 0) ? potsCopy.startTooMuch(euros(balance)) : null;
};

export const startCents = (text: string): number => centsOf(text);

// Pots start today: Irregular costs, made now, takes What recurs' month, rounded to cents, and
// holds what the household gives it of today's balance; the rest is Not in a pot.
export const startChange = ({
  doc,
  today,
  id,
  monthly,
  holds,
}: {
  doc: PotsDocument;
  today: string;
  id: string;
  monthly: number;
  holds: number;
}): PotsChange => ({
  version: doc.version,
  start: { date: today, holds: holds > 0 ? [{ pot: id, amount: holds }] : [] },
  put: { pots: [{ id, name: potsCopy.irregularName, kind: "irregular" }] },
  plan: planFrom(today, [{ pot: id, month: Math.round(monthly) }]),
});

// ---- A pot

// The monthly amount empty keeps a pot out of the plan; up-to empty is no limit.
export type PotForm = { name: string; month: string; upTo: string };

export const potFormOf = (pot: Pot, doc: PotsDocument, today: string): PotForm => {
  const entry = currentFill(doc, today).find((e) => e.pot === pot.id);
  return {
    name: pot.name,
    month: entry === undefined ? "" : typedOf(entry.month),
    upTo: entry?.upTo === undefined ? "" : typedOf(entry.upTo),
  };
};

// The name as it is saved: a pasted tab or line break is a space, then trimmed.
const nameOf = (text: string): string => noteOf(text) ?? "";

type PlanFields = Pick<PotForm, "month" | "upTo">;

const planProblems = (form: PlanFields): Partial<Record<keyof PlanFields, string>> => {
  const problems: Partial<Record<keyof PlanFields, string>> = {};
  if (form.month.trim() !== "") {
    const month = amountProblem(form.month, 0);
    if (month !== undefined) problems.month = month;
  }
  if (form.upTo.trim() !== "") {
    const upTo = amountProblem(form.upTo, 1);
    if (upTo !== undefined) problems.upTo = upTo;
    else if (form.month.trim() === "") problems.upTo = potsCopy.upToNeedsMonthly;
  }
  return problems;
};

export const potProblems = (form: PotForm): Partial<Record<keyof PotForm, string>> => {
  const problems: Partial<Record<keyof PotForm, string>> = {};
  const name = nameOf(form.name);
  if (name === "") problems.name = potsCopy.nameNeeded;
  else if (name.length > MAX_NAME) problems.name = potsCopy.nameTooLong;
  return { ...problems, ...planProblems(form) };
};

// The pot's place in a plan, or null when it is not in it.
const entryOf = (pot: string, form: PlanFields): PlanEntry | null => {
  if (form.month.trim() === "") return null;
  const month = centsOf(form.month);
  return form.upTo.trim() === "" ? { pot, month } : { pot, month, upTo: centsOf(form.upTo) };
};

// A pot of their own, last in the plan from this month when it takes something each month.
export const potAdded = (
  doc: PotsDocument,
  form: PotForm,
  id: string,
  today: string,
): PotsChange => {
  const entry = entryOf(id, form);
  const pot: Pot = { id, name: nameOf(form.name), kind: "own" };
  return {
    version: doc.version,
    put: { pots: [pot] },
    ...(entry === null ? {} : { plan: planFrom(today, [...currentFill(doc, today), entry]) }),
  };
};

// The name, and the plan from this month, each saved only when it changed; null when neither.
// Built on the pot as `doc` holds it: one closed meanwhile, by the other person, takes no place
// in the plan, and keeps its closing.
export const potEdited = (
  doc: PotsDocument,
  pot: Pot,
  form: PotForm,
  today: string,
): PotsChange | null => {
  const stored = doc.pots.find((p) => p.id === pot.id) ?? pot;
  const fill = currentFill(doc, today);
  const entry = openOn(stored, today) ? entryOf(stored.id, form) : null;
  const placed = fill.some((e) => e.pot === stored.id);
  const next =
    entry === null
      ? fill.filter((e) => e.pot !== stored.id)
      : placed
        ? fill.map((e) => (e.pot === stored.id ? entry : e))
        : [...fill, entry];
  const name = nameOf(form.name);
  const renamed = name !== stored.name;
  const replanned = !deepEqual(next, fill);
  if (!renamed && !replanned) return null;
  return {
    version: doc.version,
    ...(renamed ? { put: { pots: [{ ...stored, name }] } } : {}),
    ...(replanned ? { plan: planFrom(today, next) } : {}),
  };
};

// Closed today: what it held goes to Not in a pot, and it leaves the plan from this month.
export const potClosed = (doc: PotsDocument, pot: Pot, today: string): PotsChange => {
  const fill = currentFill(doc, today);
  const without = fill.filter((e) => e.pot !== pot.id);
  return {
    version: doc.version,
    put: { pots: [{ ...pot, closed: today }] },
    ...(without.length === fill.length ? {} : { plan: planFrom(today, without) }),
  };
};

// Irregular costs takes What recurs' amount from this month; not in the plan, it goes first.
export const recursTaken = (
  doc: PotsDocument,
  pot: Pot,
  amount: number,
  today: string,
): PotsChange => {
  const fill = currentFill(doc, today);
  const month = Math.round(amount);
  const next = fill.some((e) => e.pot === pot.id)
    ? fill.map((e) => (e.pot === pot.id ? { ...e, month } : e))
    : [{ pot: pot.id, month }, ...fill];
  return { version: doc.version, plan: planFrom(today, next) };
};

// ---- The order

// One pot in Change the order, as its fields: the plan's pots in its order, then the open pots
// not in it, with no monthly amount.
export type PlanRow = { pot: string } & PlanFields;

export const planRowsOf = (doc: PotsDocument, today: string): PlanRow[] => {
  const fill = currentFill(doc, today);
  const open = doc.pots.filter((pot) => openOn(pot, today));
  const openIds = new Set(open.map((pot) => pot.id));
  const inPlan = new Set(fill.map((e) => e.pot));
  return [
    ...fill
      .filter((e) => openIds.has(e.pot))
      .map((e) => ({
        pot: e.pot,
        month: typedOf(e.month),
        upTo: e.upTo === undefined ? "" : typedOf(e.upTo),
      })),
    ...open
      .filter((pot) => !inPlan.has(pot.id))
      .map((pot) => ({ pot: pot.id, month: "", upTo: "" })),
  ];
};

// The row at `index` one place up (-1) or down (1); at either end the rows as they are.
export const moved = (rows: readonly PlanRow[], index: number, by: -1 | 1): PlanRow[] => {
  const other = index + by;
  if (other < 0 || other >= rows.length) return [...rows];
  const next = [...rows];
  [next[index], next[other]] = [next[other], next[index]];
  return next;
};

export const planRowProblems = (row: PlanRow): Partial<Record<keyof PlanFields, string>> =>
  planProblems(row);

// The rows as typed, held to the pots open now: a pot closed meanwhile is left out, and one
// added meanwhile goes at the end, as a new pot is placed, with its place in `fresh` (the rows
// planRowsOf makes of the document as it is now).
export const mergedRows = (rows: readonly PlanRow[], fresh: readonly PlanRow[]): PlanRow[] => {
  const open = new Set(fresh.map((row) => row.pot));
  const kept = rows.filter((row) => open.has(row.pot));
  const known = new Set(kept.map((row) => row.pot));
  return [...kept, ...fresh.filter((row) => !known.has(row.pot))];
};

// The plan from this month the rows make, held to the pots open in `doc`; null when it is the
// plan already.
export const orderChange = (
  doc: PotsDocument,
  rows: readonly PlanRow[],
  today: string,
): PotsChange | null => {
  const fill = mergedRows(rows, planRowsOf(doc, today)).flatMap(
    (row) => entryOf(row.pot, row) ?? [],
  );
  if (deepEqual(fill, currentFill(doc, today))) return null;
  return { version: doc.version, plan: planFrom(today, fill) };
};

// ---- A move

// `from` and `to` are a pot's id, NOT_IN_A_POT, or "" for not chosen yet.
export type MoveForm = { from: string; to: string; amount: string; date: string; note: string };

export const moveProblems = (
  form: MoveForm,
  start: string,
  today: string,
): Partial<Record<keyof MoveForm, string>> => {
  const problems: Partial<Record<keyof MoveForm, string>> = {};
  if (form.from === "") problems.from = potsCopy.fromNeeded;
  if (form.to === "") problems.to = potsCopy.toNeeded;
  else if (form.to === form.from) problems.to = potsCopy.sameBoth;
  const amount = amountProblem(form.amount, 1);
  if (amount !== undefined) problems.amount = amount;
  const date = dayProblem(form.date, start, today);
  if (date !== undefined) problems.date = date;
  if ((noteOf(form.note) ?? "").length > MAX_NOTE) problems.note = potsCopy.noteTooLong;
  return problems;
};

export const moveOf = (form: MoveForm, id: string): PotMove => {
  const note = noteOf(form.note);
  return {
    id,
    date: form.date,
    from: potOrNull(form.from),
    to: potOrNull(form.to),
    amount: centsOf(form.amount),
    ...(note === null ? {} : { note }),
  };
};

export const moveChange = (doc: PotsDocument, move: PotMove): PotsChange => ({
  version: doc.version,
  put: { moves: [move] },
});

// ---- An answer to a transfer out of savings

// The whole movement from one pot, or from Not in a pot.
export const wholeDraw = (movement: SavingsMovement, pot: string | null): Draw => ({
  of: movement.ref,
  from: [{ pot, amount: -movement.amount }],
});

// A split as typed: each pot's id, or NOT_IN_A_POT, with the amount it gives.
export type SplitForm = Readonly<Record<string, string>>;

// What the split places, in cents; null while a share is not an amount.
export const splitPlaced = (form: SplitForm): number | null => {
  let placed = 0;
  for (const text of Object.values(form)) {
    const cents = typed(text);
    if (cents === "invalid") return null;
    placed += cents ?? 0;
  }
  return placed;
};

// The draw the split makes, its shares in the form's order, those of nothing left out; null
// unless it adds up to the movement.
export const splitDraw = (movement: SavingsMovement, form: SplitForm): Draw | null => {
  if (splitPlaced(form) !== -movement.amount) return null;
  const from: Share[] = Object.entries(form).flatMap(([choice, text]) => {
    const cents = typed(text);
    return typeof cents === "number" && cents > 0
      ? [{ pot: potOrNull(choice), amount: cents }]
      : [];
  });
  return { of: movement.ref, from };
};

// The fields of a split begun from the answer it changes, or from nothing.
export const splitFormOf = (choices: readonly string[], draw: Draw | null): SplitForm =>
  Object.fromEntries(
    choices.map((choice) => {
      const share = draw?.from.find((s) => (s.pot ?? NOT_IN_A_POT) === choice);
      return [choice, share === undefined ? "" : typedOf(share.amount)];
    }),
  );

export const drawChange = (doc: PotsDocument, draw: Draw): PotsChange => ({
  version: doc.version,
  put: { draws: [draw] },
});

export const drawRemoved = (doc: PotsDocument, draws: readonly Draw[]): PotsChange => ({
  version: doc.version,
  remove: { draws: draws.map((draw) => draw.of) },
});

// ---- A check against the bank

export type CheckForm = { account: string; date: string; balance: string };

const dayBefore = (day: string): string =>
  new Date(Date.parse(`${day}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10);

// The first account, and yesterday, or the start when pots started today.
export const checkFormOf = (
  accounts: readonly string[],
  start: string,
  today: string,
): CheckForm => {
  const yesterday = dayBefore(today);
  return { account: accounts[0] ?? "", date: yesterday < start ? start : yesterday, balance: "" };
};

// A balance as typed, with a minus first for less than nothing.
const signedCents = (text: string): number | null => {
  const trimmed = text.trim();
  const negative = trimmed.startsWith("-") || trimmed.startsWith("−");
  const cents = typed(negative ? trimmed.slice(1) : trimmed);
  if (cents === null || cents === "invalid") return null;
  return negative ? -cents : cents;
};

export const checkProblems = (
  form: CheckForm,
  accounts: readonly string[],
  start: string,
  today: string,
): Partial<Record<keyof CheckForm, string>> => {
  const problems: Partial<Record<keyof CheckForm, string>> = {};
  if (!accounts.includes(form.account)) problems.account = potsCopy.accountNeeded;
  const date = dayProblem(form.date, start, today);
  if (date !== undefined) problems.date = date;
  const balance = signedCents(form.balance);
  if (balance === null) problems.balance = potsCopy.balanceNeeded;
  else if (Math.abs(balance) > MAX_AMOUNT) problems.balance = potsCopy.amountTooBig;
  return problems;
};

export const checkOf = (form: CheckForm, id: string): Check => {
  const balance = signedCents(form.balance);
  if (balance === null) throw new Error("a check was made from fields that were not checked");
  return { id, account: form.account, date: form.date, balance };
};

export const checkChange = (doc: PotsDocument, check: Check): PotsChange => ({
  version: doc.version,
  put: { checks: [check] },
});

export const checkRemoved = (doc: PotsDocument, id: string): PotsChange => ({
  version: doc.version,
  remove: { checks: [id] },
});

// What a check saved found: the bank's balance less the one counted, with the checks before it.
export const checkFound = (
  movements: Readonly<Record<string, readonly SavingsMovement[]>>,
  doc: PotsDocument,
  check: Check,
): number => {
  const list = movements[check.account];
  if (list === undefined) throw new Error("a check's account has no movements");
  const found = corrections(list, doc.checks, check.account).find((c) => c.check.id === check.id);
  if (found === undefined) throw new Error("a check saved is not in the document");
  return found.amount;
};

// ---- Saving against a newer document

// Whether the newer document holds each of `keys` as the one sent against did.
const unchanged = <T>(
  sent: readonly T[],
  newer: readonly T[],
  keyOf: (item: T) => string,
  keys: readonly string[],
): boolean => {
  const before = new Map(sent.map((item) => [keyOf(item), item]));
  const now = new Map(newer.map((item) => [keyOf(item), item]));
  return keys.every((key) => deepEqual(before.get(key), now.get(key)));
};

// `change` was made against `sent`; `newer` is what is stored now. Theirs when the other person
// changed a pot, move, draw (by what it answers) or check the change also puts or removes, or
// the plan of the same month, or set the start; otherwise the change on top of `newer`.
export const reapplyPotsChange = (
  change: PotsChange,
  sent: PotsDocument,
  newer: PotsDocument,
): { change: PotsChange | null; theirs: boolean } => {
  const put = change.put ?? {};
  const remove = change.remove ?? {};
  const planOfMonth = (doc: PotsDocument, from: string): Plan | undefined =>
    doc.plans.find((plan) => plan.from === from);
  const drawKey = (draw: Draw): string => transactionKey(draw.of);
  const same =
    deepEqual(sent.start, newer.start) &&
    (change.plan === undefined ||
      deepEqual(planOfMonth(sent, change.plan.from), planOfMonth(newer, change.plan.from))) &&
    unchanged(
      sent.pots,
      newer.pots,
      (pot) => pot.id,
      (put.pots ?? []).map((pot) => pot.id),
    ) &&
    unchanged(sent.moves, newer.moves, (move) => move.id, [
      ...(put.moves ?? []).map((move) => move.id),
      ...(remove.moves ?? []),
    ]) &&
    unchanged(sent.checks, newer.checks, (check) => check.id, [
      ...(put.checks ?? []).map((check) => check.id),
      ...(remove.checks ?? []),
    ]) &&
    unchanged(sent.draws, newer.draws, drawKey, [
      ...(put.draws ?? []).map(drawKey),
      ...(remove.draws ?? []).map((ref: TransactionRef) => transactionKey(ref)),
    ]);
  return same
    ? { change: { ...change, version: newer.version }, theirs: false }
    : { change: null, theirs: true };
};

export type PotsSaved =
  | { kind: "saved"; document: PotsDocument }
  // The other person changed the same thing first: nothing was applied over it.
  | { kind: "theirs"; document: PotsDocument }
  // Refused; `document` is the newer one it was put on top of, if it was.
  | { kind: "invalid"; document: PotsDocument | null }
  | { kind: "failed"; notice: Notice; document: PotsDocument | null };

// One change sent against the version it came from; a stale one is put again once, on top of
// the newer document, unless reapplyPotsChange says it is theirs.
export const savePotsChange = async (
  send: (change: PotsChange) => Promise<SaveResult<PotsDocument>>,
  mine: PotsChange,
  base: PotsDocument,
): Promise<PotsSaved> => {
  const first = await send(mine);
  if (first.kind === "ok") return { kind: "saved", document: first.document };
  if (first.kind === "invalid") return { kind: "invalid", document: null };
  if (first.kind !== "stale")
    return { kind: "failed", notice: failedNotice(first), document: null };
  const again = reapplyPotsChange(mine, base, first.current);
  if (again.change === null) return { kind: "theirs", document: first.current };
  const second = await send(again.change);
  if (second.kind === "ok") return { kind: "saved", document: second.document };
  if (second.kind === "invalid") return { kind: "invalid", document: first.current };
  return {
    kind: "failed",
    notice: failedNotice(second),
    document: second.kind === "stale" ? second.current : first.current,
  };
};

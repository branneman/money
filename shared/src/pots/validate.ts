// The pots document's gate, on the pattern of the recurring document's: everything not
// explicitly allowed is refused, every problem is collected, and a problem names a position and
// never a value from the document, because the logs leave the host.
import { ACCOUNT_KEY } from "../archive/record.ts";
import type { TransactionRef } from "../categories/documents.ts";
import { transactionKey } from "../categories/recurring.ts";
import {
  MONTH,
  NOTE_PROBLEM,
  hasOnly,
  isCount,
  isLineOrControl,
  isNote,
  isString,
  outcome,
  refProblems,
} from "../categories/shapes.ts";
import type { Parsed } from "../categories/validate.ts";
import { isIsoDate } from "../util/dates.ts";
import { isObject } from "../util/guards.ts";
import type { SavingsMovement } from "../savings/movements.ts";
import { applyPotsChange } from "./change.ts";
import {
  CHECK_ID,
  MOVE_ID,
  POT_ID,
  type Check,
  type Draw,
  type Move,
  type Plan,
  type Pot,
  type PotsDocument,
  type PotsStart,
} from "./document.ts";

export type PotsChange = {
  version: number;
  start?: PotsStart;
  plan?: Plan;
  put?: { pots?: Pot[]; moves?: Move[]; draws?: Draw[]; checks?: Check[] };
  remove?: { moves?: string[]; draws?: TransactionRef[]; checks?: string[] };
};

const MAX_POTS = 50;
const MAX_MOVES = 5000;
const MAX_DRAWS = 5000;
const MAX_CHECKS = 500;
const MAX_NAME = 60;
const MAX_AMOUNT = 100_000_000;

const isInt = (value: unknown, min: number, max: number): boolean =>
  Number.isSafeInteger(value) && (value as number) >= min && (value as number) <= max;
const isDay = (value: unknown): boolean => isString(value) && isIsoDate(value);
const isMonth = (value: unknown): boolean => isString(value) && MONTH.test(value);
const isPotId = (value: unknown): boolean => isString(value) && POT_ID.test(value);
const isPotOrNull = (value: unknown): boolean => value === null || isPotId(value);
const isName = (value: unknown): boolean =>
  isString(value) &&
  value.length >= 1 &&
  value.length <= MAX_NAME &&
  value.trim() !== "" &&
  ![...value].some(isLineOrControl);

// ---- Shapes: one entry, on its own

const objectProblems = (entry: unknown, keys: readonly string[], at: string): string[] => {
  if (!isObject(entry)) return [`${at}: is not an object`];
  return hasOnly(entry, keys) ? [] : [`${at}: has a key that is not known`];
};

const potShapeProblems = (entry: unknown, at: string): string[] => {
  const problems = objectProblems(entry, ["id", "name", "kind", "closed"], at);
  if (!isObject(entry) || problems.length > 0) return problems;
  if (!isPotId(entry.id)) problems.push(`${at}: id is not a pot id`);
  if (!isName(entry.name))
    problems.push(`${at}: name is not text of 1 to ${MAX_NAME} characters on one line`);
  if (entry.kind !== "irregular" && entry.kind !== "own") problems.push(`${at}: kind is not known`);
  if (entry.closed !== undefined && !isDay(entry.closed))
    problems.push(`${at}: closed is not a day`);
  return problems;
};

const fillShapeProblems = (entry: unknown, at: string): string[] => {
  const problems = objectProblems(entry, ["pot", "month", "upTo"], at);
  if (!isObject(entry) || problems.length > 0) return problems;
  if (!isPotId(entry.pot)) problems.push(`${at}: pot is not a pot id`);
  if (!isInt(entry.month, 0, MAX_AMOUNT))
    problems.push(`${at}: month is not a whole number of cents from 0 to ${MAX_AMOUNT}`);
  if (entry.upTo !== undefined && !isInt(entry.upTo, 1, MAX_AMOUNT))
    problems.push(`${at}: upTo is not a whole number of cents from 1 to ${MAX_AMOUNT}`);
  return problems;
};

const planShapeProblems = (entry: unknown, at: string): string[] => {
  const problems = objectProblems(entry, ["from", "fill"], at);
  if (!isObject(entry) || problems.length > 0) return problems;
  if (!isMonth(entry.from)) problems.push(`${at}: from is not a month`);
  if (!Array.isArray(entry.fill)) problems.push(`${at}: fill is not a list`);
  else
    entry.fill.forEach((fill, i) => problems.push(...fillShapeProblems(fill, `${at}.fill[${i}]`)));
  return problems;
};

const moveShapeProblems = (entry: unknown, at: string): string[] => {
  const problems = objectProblems(entry, ["id", "date", "from", "to", "amount", "note"], at);
  if (!isObject(entry) || problems.length > 0) return problems;
  if (!isString(entry.id) || !MOVE_ID.test(entry.id)) problems.push(`${at}: id is not a move id`);
  if (!isDay(entry.date)) problems.push(`${at}: date is not a day`);
  if (!isPotOrNull(entry.from)) problems.push(`${at}: from is not a pot id or null`);
  if (!isPotOrNull(entry.to)) problems.push(`${at}: to is not a pot id or null`);
  if (isPotOrNull(entry.from) && isPotOrNull(entry.to) && entry.from === entry.to)
    problems.push(`${at}: from and to are the same`);
  if (!isInt(entry.amount, 1, MAX_AMOUNT))
    problems.push(`${at}: amount is not a whole number of cents from 1 to ${MAX_AMOUNT}`);
  if (entry.note !== undefined && !isNote(entry.note)) problems.push(`${at}: ${NOTE_PROBLEM}`);
  return problems;
};

const shareShapeProblems = (entry: unknown, at: string): string[] => {
  const problems = objectProblems(entry, ["pot", "amount"], at);
  if (!isObject(entry) || problems.length > 0) return problems;
  if (!isPotOrNull(entry.pot)) problems.push(`${at}: pot is not a pot id or null`);
  if (!isInt(entry.amount, 1, MAX_AMOUNT))
    problems.push(`${at}: amount is not a whole number of cents from 1 to ${MAX_AMOUNT}`);
  return problems;
};

const drawShapeProblems = (entry: unknown, at: string): string[] => {
  const problems = objectProblems(entry, ["of", "from"], at);
  if (!isObject(entry) || problems.length > 0) return problems;
  problems.push(...refProblems(entry.of).map((problem) => `${at}.of: ${problem}`));
  if (!Array.isArray(entry.from) || entry.from.length === 0)
    problems.push(`${at}: from is not a list of at least one share`);
  else
    entry.from.forEach((share, i) =>
      problems.push(...shareShapeProblems(share, `${at}.from[${i}]`)),
    );
  return problems;
};

const checkShapeProblems = (entry: unknown, at: string): string[] => {
  const problems = objectProblems(entry, ["id", "account", "date", "balance"], at);
  if (!isObject(entry) || problems.length > 0) return problems;
  if (!isString(entry.id) || !CHECK_ID.test(entry.id)) problems.push(`${at}: id is not a check id`);
  if (!isString(entry.account) || !ACCOUNT_KEY.test(entry.account))
    problems.push(`${at}: account is not a valid key`);
  if (!isDay(entry.date)) problems.push(`${at}: date is not a day`);
  if (!isInt(entry.balance, -MAX_AMOUNT, MAX_AMOUNT))
    problems.push(`${at}: balance is not a whole number of cents within ${MAX_AMOUNT}`);
  return problems;
};

const startShapeProblems = (entry: unknown, at: string): string[] => {
  const problems = objectProblems(entry, ["date", "holds"], at);
  if (!isObject(entry) || problems.length > 0) return problems;
  if (!isDay(entry.date)) problems.push(`${at}: date is not a day`);
  if (!Array.isArray(entry.holds)) {
    problems.push(`${at}: holds is not a list`);
    return problems;
  }
  entry.holds.forEach((hold, i) => {
    const holdAt = `${at}.holds[${i}]`;
    const shape = objectProblems(hold, ["pot", "amount"], holdAt);
    problems.push(...shape);
    if (!isObject(hold) || shape.length > 0) return;
    if (!isPotId(hold.pot)) problems.push(`${holdAt}: pot is not a pot id`);
    if (!isInt(hold.amount, 1, MAX_AMOUNT))
      problems.push(`${holdAt}: amount is not a whole number of cents from 1 to ${MAX_AMOUNT}`);
  });
  return problems;
};

// ---- The document, whole (every entry already has a good shape)

const duplicates = <T>(items: readonly T[], keyOf: (item: T) => string): number[] => {
  const seen = new Set<string>();
  return items.flatMap((item, index) => {
    const key = keyOf(item);
    if (seen.has(key)) return [index];
    seen.add(key);
    return [];
  });
};

const monthOf = (day: string): string => day.slice(0, 7);

const potsWholeProblems = (doc: PotsDocument): string[] => {
  const problems: string[] = [];
  const known = new Map(doc.pots.map((pot) => [pot.id, pot]));
  const at = (name: string, index: number) => `${name}[${index}]`;
  duplicates(doc.pots, (pot) => pot.id).forEach((i) =>
    problems.push(`${at("pots", i)}: the pot id is already used`),
  );
  if (doc.pots.filter((pot) => pot.kind === "irregular").length > 1)
    problems.push("pots: there is more than one irregular pot");
  const missing = (id: string | null) => id !== null && !known.has(id);
  const start = doc.start;

  if (start !== null) {
    doc.pots.forEach((pot, i) => {
      if (pot.closed !== undefined && pot.closed < start.date)
        problems.push(`${at("pots", i)}: closed is before the start`);
    });
    duplicates(start.holds, (hold) => hold.pot).forEach((i) =>
      problems.push(`start.holds[${i}]: the pot is already in the start`),
    );
    start.holds.forEach((hold, i) => {
      if (missing(hold.pot)) problems.push(`start.holds[${i}]: the pot is not in the pots`);
    });
  }

  duplicates(doc.plans, (plan) => plan.from).forEach((i) =>
    problems.push(`${at("plans", i)}: the month already has a plan`),
  );
  doc.plans.forEach((plan, i) => {
    if (i > 0 && plan.from < doc.plans[i - 1].from)
      problems.push(`${at("plans", i)}: the plans are not in month order`);
    if (start !== null && plan.from < monthOf(start.date))
      problems.push(`${at("plans", i)}: from is before the start's month`);
    duplicates(plan.fill, (entry) => entry.pot).forEach((j) =>
      problems.push(`${at("plans", i)}.fill[${j}]: the pot is already in the plan`),
    );
    plan.fill.forEach((entry, j) => {
      const pot = known.get(entry.pot);
      if (pot === undefined)
        problems.push(`${at("plans", i)}.fill[${j}]: the pot is not in the pots`);
      else if (pot.closed !== undefined && plan.from > monthOf(pot.closed))
        problems.push(`${at("plans", i)}.fill[${j}]: the pot is closed before the plan's month`);
    });
  });

  doc.moves.forEach((move, i) => {
    if (start !== null && move.date < start.date)
      problems.push(`${at("moves", i)}: date is before the start`);
    [move.from, move.to].forEach((id, side) => {
      if (id === null) return;
      const pot = known.get(id);
      const name = side === 0 ? "from" : "to";
      if (pot === undefined) problems.push(`${at("moves", i)}: ${name} is not in the pots`);
      else if (pot.closed !== undefined && move.date > pot.closed)
        problems.push(`${at("moves", i)}: ${name} is a pot closed before the date`);
    });
  });
  duplicates(doc.moves, (move) => move.id).forEach((i) =>
    problems.push(`${at("moves", i)}: the move id is already used`),
  );

  doc.draws.forEach((draw, i) => {
    duplicates(draw.from, (share) => String(share.pot)).forEach((j) =>
      problems.push(`${at("draws", i)}.from[${j}]: the pot is already in the draw`),
    );
    draw.from.forEach((share, j) => {
      if (missing(share.pot))
        problems.push(`${at("draws", i)}.from[${j}]: the pot is not in the pots`);
    });
  });
  duplicates(doc.draws, (draw) => transactionKey(draw.of)).forEach((i) =>
    problems.push(`${at("draws", i)}: the transaction already has a draw`),
  );

  doc.checks.forEach((check, i) => {
    if (start !== null && check.date < start.date)
      problems.push(`${at("checks", i)}: date is before the start`);
  });
  duplicates(doc.checks, (check) => check.id).forEach((i) =>
    problems.push(`${at("checks", i)}: the check id is already used`),
  );

  if (doc.pots.length > MAX_POTS) problems.push(`pots: there are more than ${MAX_POTS} pots`);
  if (doc.moves.length > MAX_MOVES) problems.push(`moves: there are more than ${MAX_MOVES} moves`);
  if (doc.draws.length > MAX_DRAWS) problems.push(`draws: there are more than ${MAX_DRAWS} draws`);
  if (doc.checks.length > MAX_CHECKS)
    problems.push(`checks: there are more than ${MAX_CHECKS} checks`);
  return problems;
};

const DOCUMENT_KEYS = ["version", "start", "pots", "plans", "moves", "draws", "checks"];
const LISTS = [
  ["pots", potShapeProblems],
  ["plans", planShapeProblems],
  ["moves", moveShapeProblems],
  ["draws", drawShapeProblems],
  ["checks", checkShapeProblems],
] as const;

export const parsePots = (value: unknown): Parsed<PotsDocument> => {
  if (!isObject(value)) return outcome(["pots: the document is not an object"], null as never);
  const problems: string[] = [];
  if (!hasOnly(value, DOCUMENT_KEYS))
    problems.push("pots: the document has a key that is not known");
  if (!isCount(value.version)) problems.push("pots: version is not a whole number from 0");
  if (value.start !== null) problems.push(...startShapeProblems(value.start, "start"));
  LISTS.forEach(([name, shapeProblems]) => {
    const list = value[name];
    if (!Array.isArray(list)) problems.push(`pots: ${name} is not a list`);
    else list.forEach((entry, i) => problems.push(...shapeProblems(entry, `${name}[${i}]`)));
  });
  if (problems.length > 0) return outcome(problems, null as never);
  const doc = value as unknown as PotsDocument;
  return outcome(potsWholeProblems(doc), doc);
};

// ---- The change

const CHANGE_KEYS = ["version", "start", "plan", "put", "remove"];
const PUT_KEYS = ["pots", "moves", "draws", "checks"];
const REMOVE_KEYS = ["moves", "draws", "checks"];

const listOf = (
  parent: Record<string, unknown>,
  key: string,
  at: string,
  problems: string[],
): unknown[] => {
  const list = parent[key];
  if (list === undefined) return [];
  if (!Array.isArray(list)) {
    problems.push(`${at}.${key}: is not a list`);
    return [];
  }
  return list;
};

export const parsePotsChange = (value: unknown): Parsed<PotsChange> => {
  if (!isObject(value)) return outcome(["change: the change is not an object"], null as never);
  const problems: string[] = [];
  if (!hasOnly(value, CHANGE_KEYS)) problems.push("change: has a key that is not known");
  if (!isCount(value.version)) problems.push("change: version is not a whole number from 0");
  if (value.start !== undefined) problems.push(...startShapeProblems(value.start, "change.start"));
  if (value.plan !== undefined) problems.push(...planShapeProblems(value.plan, "change.plan"));
  const sections = (key: "put" | "remove", keys: readonly string[]) => {
    const section = value[key];
    if (section === undefined) return null;
    const at = `change.${key}`;
    if (!isObject(section)) {
      problems.push(`${at}: is not an object`);
      return null;
    }
    if (!hasOnly(section, keys)) problems.push(`${at}: has a key that is not known`);
    return { section, at };
  };
  const put = sections("put", PUT_KEYS);
  const remove = sections("remove", REMOVE_KEYS);
  let entries = 0;
  const named = new Set<string>();
  const note = (at: string, key: string) => {
    if (named.has(key)) problems.push(`${at}: the entry is already in this change`);
    named.add(key);
  };
  const idsOfPut = (
    key: string,
    shape: (entry: unknown, at: string) => string[],
    kind: string,
    max: number,
  ) => {
    if (put === null) return;
    const list = listOf(put.section, key, put.at, problems);
    entries += list.length;
    if (list.length > max) problems.push(`${put.at}.${key}: has more than ${max} entries`);
    list.forEach((entry, i) => {
      const at = `${put.at}.${key}[${i}]`;
      const shaped = shape(entry, at);
      problems.push(...shaped);
      if (shaped.length > 0 || !isObject(entry)) return;
      note(
        at,
        kind === "draw"
          ? `draw:${transactionKey(entry.of as TransactionRef)}`
          : `${kind}:${entry.id as string}`,
      );
    });
  };
  idsOfPut("pots", potShapeProblems, "pot", MAX_POTS);
  idsOfPut("moves", moveShapeProblems, "move", MAX_MOVES);
  idsOfPut("draws", drawShapeProblems, "draw", MAX_DRAWS);
  idsOfPut("checks", checkShapeProblems, "check", MAX_CHECKS);
  const idsOfRemove = (key: string, pattern: RegExp, kind: string, what: string) => {
    if (remove === null) return;
    const list = listOf(remove.section, key, remove.at, problems);
    entries += list.length;
    list.forEach((id, i) => {
      const at = `${remove.at}.${key}[${i}]`;
      if (!isString(id) || !pattern.test(id)) problems.push(`${at}: is not a ${what}`);
      else note(at, `${kind}:${id}`);
    });
  };
  idsOfRemove("moves", MOVE_ID, "move", "move id");
  idsOfRemove("checks", CHECK_ID, "check", "check id");
  if (remove !== null) {
    const list = listOf(remove.section, "draws", remove.at, problems);
    entries += list.length;
    list.forEach((ref, i) => {
      const at = `${remove.at}.draws[${i}]`;
      const shape = refProblems(ref);
      problems.push(...shape.map((problem) => `${at}: ${problem}`));
      if (shape.length === 0) note(at, `draw:${transactionKey(ref as TransactionRef)}`);
    });
  }
  if (value.start === undefined && value.plan === undefined && entries === 0)
    problems.push("change: the change is empty");
  return outcome(problems, value as PotsChange);
};

// ---- Changes against what is stored, and the archive

export type PotsSet = {
  savings: readonly string[];
  movements: Readonly<Record<string, readonly SavingsMovement[]>>;
  // The server's current month, "YYYY-MM", from its own clock: a plan may not begin earlier than
  // the month before it, which leaves a month's slack for a local month that is not UTC's.
  month: string;
};

const monthBefore = (month: string): string => {
  const year = Number(month.slice(0, 4));
  const number = Number(month.slice(5, 7));
  return number === 1
    ? `${String(year - 1).padStart(4, "0")}-12`
    : `${month.slice(0, 5)}${String(number - 1).padStart(2, "0")}`;
};

export const potsChangeProblems = (
  change: PotsChange,
  stored: PotsDocument,
  set: PotsSet,
): string[] => {
  const problems: string[] = [];
  const storedMoves = new Set(stored.moves.map((move) => move.id));
  const storedChecks = new Set(stored.checks.map((check) => check.id));
  const storedDraws = new Set(stored.draws.map((draw) => transactionKey(draw.of)));
  (change.remove?.moves ?? []).forEach((id, i) => {
    if (!storedMoves.has(id)) problems.push(`change.remove.moves[${i}]: the move is not stored`);
  });
  (change.remove?.checks ?? []).forEach((id, i) => {
    if (!storedChecks.has(id)) problems.push(`change.remove.checks[${i}]: the check is not stored`);
  });
  (change.remove?.draws ?? []).forEach((ref, i) => {
    if (!storedDraws.has(transactionKey(ref)))
      problems.push(`change.remove.draws[${i}]: the draw is not stored`);
  });
  if (change.plan !== undefined && change.plan.from < monthBefore(set.month))
    problems.push("change.plan: from is a month that is past");
  if (change.start !== undefined) {
    if (stored.start !== null) problems.push("change.start: the start is already set");
    if (set.savings.length === 0) problems.push("change.start: the set has no savings account");
  }

  const start = change.start ?? stored.start;
  const applied = applyPotsChange(stored, change);
  const closedOf = new Map(applied.pots.map((pot) => [pot.id, pot.closed]));
  const movements = new Map<string, SavingsMovement>();
  set.savings.forEach((account) =>
    (set.movements[account] ?? []).forEach((movement) =>
      movements.set(transactionKey(movement.ref), movement),
    ),
  );
  (change.put?.draws ?? []).forEach((draw, i) => {
    const at = `change.put.draws[${i}]`;
    const movement = movements.get(transactionKey(draw.of));
    if (movement === undefined || movement.amount >= 0) {
      problems.push(`${at}: the transaction is not a movement out of the set's savings`);
      return;
    }
    if (start === null) problems.push(`${at}: there is no start`);
    else if (movement.date < start.date) problems.push(`${at}: the movement is before the start`);
    if (movement.other !== null && set.savings.includes(movement.other))
      problems.push(`${at}: the movement is between savings accounts of the set`);
    if (draw.from.reduce((sum, share) => sum + share.amount, 0) !== -movement.amount)
      problems.push(`${at}: the shares do not add up to the movement`);
  });
  // Every draw after the change, so that closing a pot is held to the draws already stored.
  applied.draws.forEach((draw, i) => {
    const movement = movements.get(transactionKey(draw.of));
    if (movement === undefined) return;
    draw.from.forEach((share, j) => {
      const closed = share.pot === null ? undefined : closedOf.get(share.pot);
      if (closed !== undefined && movement.date > closed)
        problems.push(`draws[${i}].from[${j}]: the pot is closed before the movement`);
    });
  });
  (change.put?.checks ?? []).forEach((check, i) => {
    if (!set.savings.includes(check.account))
      problems.push(`change.put.checks[${i}]: the account is not a savings account of the set`);
  });
  const after = parsePots({ version: stored.version, ...applied });
  if (!after.ok) problems.push(...after.problems);
  return problems;
};

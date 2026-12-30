// The server's gate for everything people save. Everything not explicitly allowed is refused:
// unknown keys, wrong types, out-of-range values. Every problem is collected, and a problem
// names a position ("rules, entry 3, match: ...") and never a value from the document, because
// the logs leave the host.
import { ACCOUNT_KEY } from "../archive/record.ts";
import { isIsoDate, isTimestamp } from "../util/dates.ts";
import { deepEqual } from "../util/equal.ts";
import { isObject, isText } from "../util/guards.ts";
import { cleanText } from "./text.ts";
import { applyRecurringChange, transactionKey } from "./recurring.ts";
import { applyTripChange, isDated, overlappingTrips } from "./trips.ts";
import {
  CATEGORY_ID,
  DISMISSAL_ID,
  GROUPS,
  RECURRING_COST_ID,
  RHYTHMS,
  RULE_ID,
  TRIP_ID,
  UNCATEGORISED,
  type CategoriesDocument,
  type Category,
  type Dismissal,
  type Match,
  type OneOff,
  type OneOffsDocument,
  type Override,
  type OverridesDocument,
  type RecurringCost,
  type RecurringDocument,
  type Rule,
  type RulesDocument,
  type TransactionRef,
  type Trip,
  type TripsDocument,
} from "./documents.ts";

export type Parsed<T> = { ok: true; value: T } | { ok: false; problems: string[] };

export type OverrideChange = {
  version: number;
  set: { transaction: TransactionRef; category: string }[];
  clear: TransactionRef[];
};

export type OneOffChange = {
  version: number;
  set: { transaction: TransactionRef; note?: string }[];
  clear: TransactionRef[];
};

export type TripChange = { version: number; put: Trip[]; remove: string[] };
export type RecurringChange = {
  version: number;
  put: RecurringCost[];
  remove: string[];
  dismiss: Dismissal[];
  restore: string[];
};

const MAX_NAME = 100;
const MAX_TRIPS = 1000;
const MAX_COSTS = 500;
const MAX_DISMISSALS = 1000;
const MAX_ANCHORS = 12;
const MAX_OWN_AMOUNT = 100_000_000;
const MAX_TRIP_PAYMENTS = 500;
const MAX_NOTE = 200;
const MAX_DESCRIPTION = 1000;
const MAX_PHRASE = 500;
const MAX_RULES = 2000;
const MAX_ACCOUNT_REFERENCE = 64;
const MAX_TRANSACTION_ID = 200;
const PERSON_KEY = /^[a-z][a-z0-9-]*$/;

export const isString = (value: unknown): value is string => typeof value === "string";
export const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;
export const hasOnly = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(value).every((key) => keys.includes(key));
const isListOf = (value: unknown, test: (item: unknown) => boolean): value is unknown[] =>
  Array.isArray(value) && value.length > 0 && value.every(test);
export const outcome = <T>(problems: string[], value: T): Parsed<T> =>
  problems.length === 0 ? { ok: true, value } : { ok: false, problems };

// The envelope: an object with exactly `version` and one list. Returns the list's entries, or
// null (with the problem recorded) when the envelope is wrong.
const envelope = (
  value: unknown,
  listKey: string,
  problems: string[],
): { version: number; entries: unknown[] } | null => {
  if (!isObject(value)) {
    problems.push(`${listKey}: the document is not an object`);
    return null;
  }
  const before = problems.length;
  if (!hasOnly(value, ["version", listKey]))
    problems.push(`${listKey}: the document has a key that is not known`);
  if (!isCount(value.version)) problems.push(`${listKey}: version is not a whole number from 0`);
  const entries = value[listKey];
  if (!Array.isArray(entries)) problems.push(`${listKey}: ${listKey} is not a list`);
  if (problems.length > before || !Array.isArray(entries)) return null;
  return { version: value.version as number, entries };
};

// ---- Categories

const CATEGORY_KEYS = ["id", "name", "description", "group", "deleted", "merged_into"];

const categoryShapeProblems = (entry: unknown): string[] => {
  if (!isObject(entry)) return ["is not an object"];
  const problems: string[] = [];
  if (!hasOnly(entry, CATEGORY_KEYS)) problems.push("has a key that is not known");
  if (!isString(entry.id) || !CATEGORY_ID.test(entry.id)) problems.push("id is not well formed");
  if (!isString(entry.name) || entry.name.trim() === "" || entry.name.length > MAX_NAME) {
    problems.push(`name is not text of 1 to ${MAX_NAME} characters`);
  }
  if (!isString(entry.description) || entry.description.length > MAX_DESCRIPTION) {
    problems.push(`description is not text of at most ${MAX_DESCRIPTION} characters`);
  }
  if (!GROUPS.includes(entry.group as never)) problems.push("group is not a known group");
  if ("deleted" in entry && entry.deleted !== true) problems.push("deleted is not true");
  if ("merged_into" in entry && !isString(entry.merged_into))
    problems.push("merged_into is not text");
  // Deleting a category that others were merged into deletes them and clears their merge.
  if ("deleted" in entry && "merged_into" in entry)
    problems.push("is both deleted and merged; it can be only one");
  return problems;
};

export const parseCategories = (value: unknown): Parsed<CategoriesDocument> => {
  const problems: string[] = [];
  const found = envelope(value, "categories", problems);
  if (found === null) return outcome(problems, undefined as never);
  const entries = found.entries;
  const at = (index: number, problem: string) =>
    problems.push(`categories, entry ${index + 1}: ${problem}`);

  const wellFormed = entries.map((entry, index) => {
    const shape = categoryShapeProblems(entry);
    shape.forEach((problem) => at(index, problem));
    return shape.length === 0;
  });
  const list = entries as Category[];

  const seenIds = new Set<string>();
  const inUse = new Map<string, number>();
  list.forEach((category, index) => {
    if (!wellFormed[index]) return;
    if (seenIds.has(category.id)) at(index, "id is used twice");
    seenIds.add(category.id);
    if (category.deleted === true || category.merged_into !== undefined) return;
    inUse.set(category.id, index);
  });

  const names = new Set<string>();
  list.forEach((category, index) => {
    if (!wellFormed[index] || !inUse.has(category.id) || inUse.get(category.id) !== index) return;
    const name = category.name.trim().toLowerCase();
    if (names.has(name)) at(index, "name is used twice among the categories in use");
    names.add(name);
  });

  list.forEach((category, index) => {
    if (!wellFormed[index] || category.merged_into === undefined) return;
    if (category.merged_into === category.id) at(index, "merged_into names the category itself");
    else if (!inUse.has(category.merged_into))
      at(index, "merged_into does not name a category in use");
  });

  return outcome(problems, { version: found.version, categories: list });
};

// ---- Rules

type ConditionCheck = (value: unknown) => boolean;

const isPattern: ConditionCheck = (value) => {
  if (!isText(value) || value.length > MAX_PHRASE) return false;
  try {
    new RegExp(value, "i");
    return true;
  } catch {
    // The pattern is the document's, and the refusal says only that it does not compile.
    return false;
  }
};
const isPhrase = (value: unknown): boolean =>
  isString(value) && value.length <= MAX_PHRASE && cleanText(value) !== "";

const CONDITIONS: Record<keyof Match, ConditionCheck> = {
  accounts: (v) => isListOf(v, (a) => isString(a) && ACCOUNT_KEY.test(a)),
  direction: (v) => v === "in" || v === "out",
  counterparty_name: isPattern,
  counterparty_accounts: (v) => isListOf(v, (a) => isText(a) && a.length <= MAX_ACCOUNT_REFERENCE),
  description: isPattern,
  amount_min: isCount,
  amount_max: isCount,
  date_from: (v) => isString(v) && isIsoDate(v),
  date_to: (v) => isString(v) && isIsoDate(v),
  counterparty_contains: (v) => isListOf(v, isPhrase),
  description_contains: (v) => isListOf(v, isPhrase),
  takes_from: (v) =>
    isListOf(v, (c) => isString(c) && (CATEGORY_ID.test(c) || c === UNCATEGORISED)),
};

const matchProblems = (match: Record<string, unknown>): string[] => {
  const problems: string[] = [];
  const known = Object.keys(CONDITIONS);
  if (!hasOnly(match, known)) problems.push("has a condition that is not known");
  for (const key of known) {
    if (key in match && !CONDITIONS[key as keyof Match](match[key])) {
      problems.push(`${key} is not valid`);
    }
  }
  const { amount_min: min, amount_max: max, date_from: from, date_to: to } = match;
  if (isCount(min) && isCount(max) && min > max) problems.push("amount_min is above amount_max");
  if (isString(from) && isString(to) && isIsoDate(from) && isIsoDate(to) && from > to) {
    problems.push("date_from is after date_to");
  }
  return problems;
};

const RULE_KEYS = ["id", "name", "category", "match"];

export const parseRules = (value: unknown): Parsed<RulesDocument> => {
  const problems: string[] = [];
  const found = envelope(value, "rules", problems);
  if (found === null) return outcome(problems, undefined as never);
  if (found.entries.length > MAX_RULES) {
    problems.push(`rules: there are more than ${MAX_RULES} rules`);
  }
  const seen = new Set<string>();
  found.entries.forEach((entry, index) => {
    const at = `rules, entry ${index + 1}`;
    if (!isObject(entry)) {
      problems.push(`${at}: is not an object`);
      return;
    }
    if (!hasOnly(entry, RULE_KEYS)) problems.push(`${at}: has a key that is not known`);
    if (!isString(entry.id) || !RULE_ID.test(entry.id))
      problems.push(`${at}: id is not well formed`);
    else if (seen.has(entry.id)) problems.push(`${at}: id is used twice`);
    else seen.add(entry.id);
    if ("name" in entry && (!isString(entry.name) || entry.name.length > MAX_NAME)) {
      problems.push(`${at}: name is not text of at most ${MAX_NAME} characters`);
    }
    if (!isString(entry.category) || !CATEGORY_ID.test(entry.category)) {
      problems.push(`${at}: category is not a category id`);
    }
    if (!isObject(entry.match)) problems.push(`${at}: match is not an object`);
    else matchProblems(entry.match).forEach((problem) => problems.push(`${at}, match: ${problem}`));
  });
  return outcome(problems, { version: found.version, rules: found.entries as Rule[] });
};

// ---- Transactions, overrides

export const refProblems = (value: unknown): string[] => {
  if (!isObject(value)) return ["transaction is not an object"];
  const problems: string[] = [];
  if (!hasOnly(value, ["account", "source", "id"]))
    problems.push("transaction has a key that is not known");
  if (!isString(value.account) || !ACCOUNT_KEY.test(value.account)) {
    problems.push("transaction account is not a valid key");
  }
  if (value.source !== "api" && value.source !== "import")
    problems.push("transaction source is not known");
  if (!isText(value.id) || value.id.length > MAX_TRANSACTION_ID) {
    problems.push(`transaction id is not text of 1 to ${MAX_TRANSACTION_ID} characters`);
  }
  return problems;
};

const refKey = (ref: TransactionRef): string => transactionKey(ref);

const OVERRIDE_KEYS = ["transaction", "category", "by", "at"];

export const parseOverrides = (value: unknown): Parsed<OverridesDocument> => {
  const problems: string[] = [];
  const found = envelope(value, "overrides", problems);
  if (found === null) return outcome(problems, undefined as never);
  const seen = new Set<string>();
  found.entries.forEach((entry, index) => {
    const at = `overrides, entry ${index + 1}`;
    if (!isObject(entry)) {
      problems.push(`${at}: is not an object`);
      return;
    }
    if (!hasOnly(entry, OVERRIDE_KEYS)) problems.push(`${at}: has a key that is not known`);
    const refIssues = refProblems(entry.transaction);
    refIssues.forEach((problem) => problems.push(`${at}: ${problem}`));
    if (!isString(entry.category) || !CATEGORY_ID.test(entry.category)) {
      problems.push(`${at}: category is not a category id`);
    }
    if (!isString(entry.by) || !PERSON_KEY.test(entry.by))
      problems.push(`${at}: by is not a person key`);
    if (!isString(entry.at) || !isTimestamp(entry.at))
      problems.push(`${at}: at is not a timestamp`);
    if (refIssues.length === 0) {
      const key = refKey(entry.transaction as TransactionRef);
      if (seen.has(key)) problems.push(`${at}: the transaction already has an override`);
      seen.add(key);
    }
  });
  return outcome(problems, { version: found.version, overrides: found.entries as Override[] });
};

// A change: what to set, each entry with its own keys and its own check, and what to clear.
const parseChange = (
  value: unknown,
  setKeys: readonly string[],
  checkSetEntry: (entry: Record<string, unknown>, at: string, problems: string[]) => void,
): { problems: string[]; value: unknown } => {
  const problems: string[] = [];
  if (!isObject(value)) return { problems: ["change: the change is not an object"], value: null };
  if (!hasOnly(value, ["version", "set", "clear"]))
    problems.push("change: has a key that is not known");
  if (!isCount(value.version)) problems.push("change: version is not a whole number from 0");
  if (!Array.isArray(value.set)) problems.push("change: set is not a list");
  if (!Array.isArray(value.clear)) problems.push("change: clear is not a list");
  if (!Array.isArray(value.set) || !Array.isArray(value.clear)) return { problems, value: null };
  if (value.set.length === 0 && value.clear.length === 0)
    problems.push("change: the change is empty");

  const seen = new Set<string>();
  const note = (at: string, ref: unknown) => {
    if (refProblems(ref).length > 0) return;
    const key = refKey(ref as TransactionRef);
    if (seen.has(key)) problems.push(`${at}: the transaction is already in this change`);
    seen.add(key);
  };
  value.set.forEach((entry, index) => {
    const at = `change, set entry ${index + 1}`;
    if (!isObject(entry)) {
      problems.push(`${at}: is not an object`);
      return;
    }
    if (!hasOnly(entry, setKeys)) problems.push(`${at}: has a key that is not known`);
    refProblems(entry.transaction).forEach((problem) => problems.push(`${at}: ${problem}`));
    checkSetEntry(entry, at, problems);
    note(at, entry.transaction);
  });
  value.clear.forEach((entry, index) => {
    const at = `change, clear entry ${index + 1}`;
    refProblems(entry).forEach((problem) => problems.push(`${at}: ${problem}`));
    note(at, entry);
  });
  return { problems, value };
};

export const parseOverrideChange = (value: unknown): Parsed<OverrideChange> => {
  const parsed = parseChange(value, ["transaction", "category"], (entry, at, problems) => {
    if (!isString(entry.category) || !CATEGORY_ID.test(entry.category)) {
      problems.push(`${at}: category is not a category id`);
    }
  });
  return outcome(parsed.problems, parsed.value as OverrideChange);
};

// C0 and C1 controls, and the two Unicode line separators.
export const isLineOrControl = (character: string): boolean => {
  const code = character.charCodeAt(0);
  return code <= 0x1f || (code >= 0x7f && code <= 0x9f) || code === 0x2028 || code === 0x2029;
};

export const isNote = (value: unknown): boolean =>
  isString(value) &&
  value.length >= 1 &&
  value.length <= MAX_NOTE &&
  value.trim() !== "" &&
  ![...value].some(isLineOrControl);

export const NOTE_PROBLEM = `note is not text of 1 to ${MAX_NOTE} characters on one line`;

const ONE_OFF_KEYS = ["transaction", "note", "by", "at"];

export const parseOneOffs = (value: unknown): Parsed<OneOffsDocument> => {
  const problems: string[] = [];
  const found = envelope(value, "one_offs", problems);
  if (found === null) return outcome(problems, undefined as never);
  const seen = new Set<string>();
  found.entries.forEach((entry, index) => {
    const at = `one_offs, entry ${index + 1}`;
    if (!isObject(entry)) {
      problems.push(`${at}: is not an object`);
      return;
    }
    if (!hasOnly(entry, ONE_OFF_KEYS)) problems.push(`${at}: has a key that is not known`);
    const refIssues = refProblems(entry.transaction);
    refIssues.forEach((problem) => problems.push(`${at}: ${problem}`));
    if ("note" in entry && !isNote(entry.note)) problems.push(`${at}: ${NOTE_PROBLEM}`);
    if (!isString(entry.by) || !PERSON_KEY.test(entry.by))
      problems.push(`${at}: by is not a person key`);
    if (!isString(entry.at) || !isTimestamp(entry.at))
      problems.push(`${at}: at is not a timestamp`);
    if (refIssues.length === 0) {
      const key = refKey(entry.transaction as TransactionRef);
      if (seen.has(key)) problems.push(`${at}: the transaction is already marked`);
      seen.add(key);
    }
  });
  return outcome(problems, { version: found.version, one_offs: found.entries as OneOff[] });
};

export const parseOneOffChange = (value: unknown): Parsed<OneOffChange> => {
  const parsed = parseChange(value, ["transaction", "note"], (entry, at, problems) => {
    if ("note" in entry && !isNote(entry.note)) problems.push(`${at}: ${NOTE_PROBLEM}`);
  });
  return outcome(parsed.problems, parsed.value as OneOffChange);
};

// ---- Trips

const TRIP_KEYS = ["id", "name", "from", "to", "category", "takes_from", "payments"];

const isTripName = (value: unknown): boolean =>
  isString(value) &&
  value.length >= 1 &&
  value.length <= MAX_NAME &&
  value.trim() !== "" &&
  ![...value].some(isLineOrControl);

const isTakesFrom = (value: unknown): boolean =>
  Array.isArray(value) &&
  value.every((c) => isString(c) && (CATEGORY_ID.test(c) || c === UNCATEGORISED));

// The shape of one trip; every problem names the trip's position and the field, never a value.
const tripShapeProblems = (entry: unknown, at: string): string[] => {
  if (!isObject(entry)) return [`${at}: is not an object`];
  const problems: string[] = [];
  if (!hasOnly(entry, TRIP_KEYS)) problems.push(`${at}: has a key that is not known`);
  if (!isString(entry.id) || !TRIP_ID.test(entry.id)) problems.push(`${at}.id: is not well formed`);
  if (!isTripName(entry.name))
    problems.push(`${at}.name: is not text of 1 to ${MAX_NAME} characters on one line`);
  const dateOk = (value: unknown) => isString(value) && isIsoDate(value);
  if (!dateOk(entry.from)) problems.push(`${at}.from: is not a date`);
  if (!dateOk(entry.to)) problems.push(`${at}.to: is not a date`);
  if (dateOk(entry.from) && dateOk(entry.to) && (entry.from as string) > (entry.to as string)) {
    problems.push(`${at}.from: is after to`);
  }
  if (!isString(entry.category) || !CATEGORY_ID.test(entry.category))
    problems.push(`${at}.category: is not a category id`);
  if (!isTakesFrom(entry.takes_from))
    problems.push(`${at}.takes_from: is not a list of category ids and "${UNCATEGORISED}"`);
  if (!Array.isArray(entry.payments)) problems.push(`${at}.payments: is not a list`);
  else if (entry.payments.length > MAX_TRIP_PAYMENTS)
    problems.push(`${at}.payments: there are more than ${MAX_TRIP_PAYMENTS} payments`);
  else
    entry.payments.forEach((payment, p) =>
      refProblems(payment).forEach((problem) => problems.push(`${at}.payments[${p}]: ${problem}`)),
    );
  return problems;
};

// What only the whole document can show: overlaps, and a payment in two trips or twice in one.
// Trips whose shape is wrong are left out, as their problems are already said.
const tripsWholeProblems = (trips: readonly Trip[], wellFormed: readonly boolean[]): string[] => {
  const problems: string[] = [];
  const good = trips.filter((_, index) => wellFormed[index]);
  const position = new Map(trips.map((trip, index) => [trip, index]));
  const indexOf = new Map(good.map((trip) => [trip.id, position.get(trip) as number]));
  const seenIds = new Set<string>();
  good.forEach((trip) => {
    if (seenIds.has(trip.id)) problems.push(`trips[${indexOf.get(trip.id)}].id: is used twice`);
    seenIds.add(trip.id);
  });
  overlappingTrips(good).forEach(([a, b]) => {
    const [first, second] = [indexOf.get(a) as number, indexOf.get(b) as number];
    problems.push(`trips[${Math.max(first, second)}]: overlaps trips[${Math.min(first, second)}]`);
  });
  const owner = new Map<string, number>();
  good.forEach((trip) => {
    const index = position.get(trip) as number;
    const own = new Set<string>();
    trip.payments.forEach((payment, p) => {
      const key = refKey(payment);
      if (own.has(key)) problems.push(`trips[${index}].payments[${p}]: is in this trip twice`);
      else if (owner.has(key))
        problems.push(`trips[${index}].payments[${p}]: is in trips[${owner.get(key)}] as well`);
      own.add(key);
      if (!owner.has(key)) owner.set(key, index);
    });
  });
  return problems;
};

export const parseTrips = (value: unknown): Parsed<TripsDocument> => {
  const problems: string[] = [];
  const found = envelope(value, "trips", problems);
  if (found === null) return outcome(problems, undefined as never);
  if (found.entries.length > MAX_TRIPS)
    problems.push(`trips: there are more than ${MAX_TRIPS} trips`);
  const wellFormed = found.entries.map((entry, index) => {
    const shape = tripShapeProblems(entry, `trips[${index}]`);
    problems.push(...shape);
    return shape.length === 0;
  });
  const list = found.entries as Trip[];
  problems.push(...tripsWholeProblems(list, wellFormed));
  return outcome(problems, { version: found.version, trips: list });
};

export const parseTripChange = (value: unknown): Parsed<TripChange> => {
  if (!isObject(value)) return outcome(["change: the change is not an object"], null as never);
  const problems: string[] = [];
  if (!hasOnly(value, ["version", "put", "remove"]))
    problems.push("change: has a key that is not known");
  if (!isCount(value.version)) problems.push("change: version is not a whole number from 0");
  if (!Array.isArray(value.put)) problems.push("change: put is not a list");
  if (!Array.isArray(value.remove)) problems.push("change: remove is not a list");
  if (!Array.isArray(value.put) || !Array.isArray(value.remove))
    return outcome(problems, null as never);
  if (value.put.length === 0 && value.remove.length === 0)
    problems.push("change: the change is empty");
  if (value.put.length > MAX_TRIPS) problems.push(`change: put has more than ${MAX_TRIPS} trips`);
  const named = new Set<string>();
  const note = (at: string, id: unknown) => {
    if (!isString(id) || !TRIP_ID.test(id)) return;
    if (named.has(id)) problems.push(`${at}: the trip is already in this change`);
    named.add(id);
  };
  value.put.forEach((entry, index) => {
    const at = `change.put[${index}]`;
    problems.push(...tripShapeProblems(entry, at));
    if (isObject(entry)) note(at, entry.id);
  });
  value.remove.forEach((id, index) => {
    const at = `change.remove[${index}]`;
    if (!isString(id) || !TRIP_ID.test(id)) problems.push(`${at}: is not a trip id`);
    note(at, id);
  });
  return outcome(problems, value as TripChange);
};

// ---- Recurring costs

const COST_KEYS = ["id", "name", "of", "basis", "own", "save"];
const BASES: Record<string, readonly string[]> = {
  series: ["latest", "last-12", "own"],
  category: ["average", "last-12", "own"],
  hand: ["own"],
};
export const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

// The kind of an `of` ("series", "category" or "hand"), or null when it is none of the allowed.
const ofKind = (of: unknown, kinds: readonly string[]): string | null => {
  if (!isObject(of)) return null;
  const keys = Object.keys(of);
  if (keys.length !== 1 || !kinds.includes(keys[0])) return null;
  return keys[0];
};

const ofShapeProblems = (of: unknown, kinds: readonly string[], at: string): string[] => {
  const kind = ofKind(of, kinds);
  if (kind === null || !isObject(of)) return [`${at}: is not one of ${kinds.join(", ")}`];
  if (kind === "hand") return of.hand === true ? [] : [`${at}.hand: is not true`];
  if (kind === "category")
    return isString(of.category) && CATEGORY_ID.test(of.category)
      ? []
      : [`${at}.category: is not a category id`];
  const anchors = of.series;
  if (!Array.isArray(anchors) || anchors.length < 1 || anchors.length > MAX_ANCHORS)
    return [`${at}.series: is not a list of 1 to ${MAX_ANCHORS} transactions`];
  return anchors.flatMap((anchor, a) =>
    refProblems(anchor).map((problem) => `${at}.series[${a}]: ${problem}`),
  );
};

const ownProblems = (own: unknown, at: string): string[] => {
  if (!isObject(own)) return [`${at}: is not an object`];
  const problems: string[] = [];
  if (!hasOnly(own, ["amount", "rhythm", "from"]))
    problems.push(`${at}: has a key that is not known`);
  if (
    !Number.isSafeInteger(own.amount) ||
    (own.amount as number) < 1 ||
    (own.amount as number) > MAX_OWN_AMOUNT
  )
    problems.push(`${at}.amount: is not a whole number from 1 to ${MAX_OWN_AMOUNT}`);
  if (!RHYTHMS.some((rhythm) => rhythm === own.rhythm)) problems.push(`${at}.rhythm: is not known`);
  if (own.from !== undefined && !(isString(own.from) && MONTH.test(own.from)))
    problems.push(`${at}.from: is not a month`);
  return problems;
};

const costShapeProblems = (entry: unknown, at: string): string[] => {
  if (!isObject(entry)) return [`${at}: is not an object`];
  const problems: string[] = [];
  if (!hasOnly(entry, COST_KEYS)) problems.push(`${at}: has a key that is not known`);
  if (!isString(entry.id) || !RECURRING_COST_ID.test(entry.id))
    problems.push(`${at}.id: is not well formed`);
  if (!isTripName(entry.name))
    problems.push(`${at}.name: is not text of 1 to ${MAX_NAME} characters on one line`);
  problems.push(...ofShapeProblems(entry.of, ["series", "category", "hand"], `${at}.of`));
  const kind = ofKind(entry.of, ["series", "category", "hand"]);
  const allowed = kind === null ? [] : BASES[kind];
  if (!isString(entry.basis) || (kind !== null && !allowed.includes(entry.basis)))
    problems.push(`${at}.basis: is not allowed for this cost`);
  if (entry.basis === "own") {
    if (entry.own === undefined) problems.push(`${at}.own: is missing`);
    else problems.push(...ownProblems(entry.own, `${at}.own`));
  } else if (entry.own !== undefined) problems.push(`${at}.own: is present without the basis own`);
  if (typeof entry.save !== "boolean") problems.push(`${at}.save: is not true or false`);
  return problems;
};

const dismissalShapeProblems = (entry: unknown, at: string): string[] => {
  if (!isObject(entry)) return [`${at}: is not an object`];
  const problems: string[] = [];
  if (!hasOnly(entry, ["id", "of"])) problems.push(`${at}: has a key that is not known`);
  if (!isString(entry.id) || !DISMISSAL_ID.test(entry.id))
    problems.push(`${at}.id: is not well formed`);
  problems.push(...ofShapeProblems(entry.of, ["series", "category"], `${at}.of`));
  return problems;
};

// What only the whole document shows: an id used twice, a transaction or a category answered
// twice. Entries whose shape is wrong are left out, as their problems are already said.
const recurringWholeProblems = (
  costs: readonly RecurringCost[],
  dismissed: readonly Dismissal[],
  costOk: readonly boolean[],
  dismissedOk: readonly boolean[],
): string[] => {
  const problems: string[] = [];
  const entries = [
    ...costs.map((entry, i) => ({ entry, at: `costs[${i}]`, ok: costOk[i] })),
    ...dismissed.map((entry, i) => ({ entry, at: `dismissed[${i}]`, ok: dismissedOk[i] })),
  ].filter((item) => item.ok);
  const ids = new Map<string, string>();
  const anchors = new Map<string, string>();
  const categories = new Map<string, string>();
  entries.forEach(({ entry, at }) => {
    if (ids.has(entry.id)) problems.push(`${at}.id: is used twice`);
    ids.set(entry.id, at);
    const of = entry.of as { series?: TransactionRef[]; category?: string };
    const own = new Set<string>();
    (of.series ?? []).forEach((anchor, a) => {
      const key = transactionKey(anchor);
      if (own.has(key)) problems.push(`${at}.of.series[${a}]: is in this entry twice`);
      else if (anchors.has(key))
        problems.push(`${at}.of.series[${a}]: is answered in ${anchors.get(key)} as well`);
      own.add(key);
      if (!anchors.has(key)) anchors.set(key, at);
    });
    if (of.category !== undefined) {
      if (categories.has(of.category))
        problems.push(`${at}.of.category: is answered in ${categories.get(of.category)} as well`);
      else categories.set(of.category, at);
    }
  });
  return problems;
};

export const parseRecurring = (value: unknown): Parsed<RecurringDocument> => {
  const problems: string[] = [];
  if (!isObject(value)) return outcome(["recurring: the document is not an object"], null as never);
  if (!hasOnly(value, ["version", "costs", "dismissed"]))
    problems.push("recurring: the document has a key that is not known");
  if (!isCount(value.version)) problems.push("recurring: version is not a whole number from 0");
  if (!Array.isArray(value.costs)) problems.push("recurring: costs is not a list");
  if (!Array.isArray(value.dismissed)) problems.push("recurring: dismissed is not a list");
  if (!Array.isArray(value.costs) || !Array.isArray(value.dismissed))
    return outcome(problems, null as never);
  if (value.costs.length > MAX_COSTS)
    problems.push(`costs: there are more than ${MAX_COSTS} costs`);
  if (value.dismissed.length > MAX_DISMISSALS)
    problems.push(`dismissed: there are more than ${MAX_DISMISSALS} dismissals`);
  const costOk = value.costs.map((entry, i) => {
    const shape = costShapeProblems(entry, `costs[${i}]`);
    problems.push(...shape);
    return shape.length === 0;
  });
  const dismissedOk = value.dismissed.map((entry, i) => {
    const shape = dismissalShapeProblems(entry, `dismissed[${i}]`);
    problems.push(...shape);
    return shape.length === 0;
  });
  const doc = value as unknown as RecurringDocument;
  problems.push(...recurringWholeProblems(doc.costs, doc.dismissed, costOk, dismissedOk));
  return outcome(problems, doc);
};

const CHANGE_KEYS = ["version", "put", "remove", "dismiss", "restore"];

export const parseRecurringChange = (value: unknown): Parsed<RecurringChange> => {
  if (!isObject(value)) return outcome(["change: the change is not an object"], null as never);
  const problems: string[] = [];
  if (!hasOnly(value, CHANGE_KEYS)) problems.push("change: has a key that is not known");
  if (!isCount(value.version)) problems.push("change: version is not a whole number from 0");
  const lists = ["put", "remove", "dismiss", "restore"] as const;
  lists.forEach((key) => {
    if (!Array.isArray(value[key])) problems.push(`change: ${key} is not a list`);
  });
  if (lists.some((key) => !Array.isArray(value[key]))) return outcome(problems, null as never);
  const [put, remove, dismiss, restore] = lists.map((key) => value[key] as unknown[]);
  if (put.length + remove.length + dismiss.length + restore.length === 0)
    problems.push("change: the change is empty");
  if (put.length > MAX_COSTS) problems.push(`change: put has more than ${MAX_COSTS} costs`);
  if (dismiss.length > MAX_DISMISSALS)
    problems.push(`change: dismiss has more than ${MAX_DISMISSALS} dismissals`);
  const named = new Set<string>();
  const note = (at: string, id: unknown, pattern: RegExp) => {
    if (!isString(id) || !pattern.test(id)) return;
    if (named.has(id)) problems.push(`${at}: the entry is already in this change`);
    named.add(id);
  };
  put.forEach((entry, index) => {
    const at = `change.put[${index}]`;
    problems.push(...costShapeProblems(entry, at));
    if (isObject(entry)) note(at, entry.id, RECURRING_COST_ID);
  });
  dismiss.forEach((entry, index) => {
    const at = `change.dismiss[${index}]`;
    problems.push(...dismissalShapeProblems(entry, at));
    if (isObject(entry)) note(at, entry.id, DISMISSAL_ID);
  });
  remove.forEach((id, index) => {
    const at = `change.remove[${index}]`;
    if (!isString(id) || !RECURRING_COST_ID.test(id)) problems.push(`${at}: is not a cost id`);
    note(at, id, RECURRING_COST_ID);
  });
  restore.forEach((id, index) => {
    const at = `change.restore[${index}]`;
    if (!isString(id) || !DISMISSAL_ID.test(id)) problems.push(`${at}: is not a dismissal id`);
    note(at, id, DISMISSAL_ID);
  });
  return outcome(problems, value as RecurringChange);
};

// ---- Changes against what is stored

export const categoriesChangeProblems = (
  next: CategoriesDocument,
  stored: CategoriesDocument,
): string[] => {
  const present = new Set(next.categories.map((category) => category.id));
  const missing = stored.categories.filter((category) => !present.has(category.id)).length;
  return missing === 0
    ? []
    : [`categories: ${missing} stored categories are missing; mark a category deleted instead`];
};

const idsOf = (categories: CategoriesDocument): Set<string> =>
  new Set(categories.categories.map((category) => category.id));

export const rulesChangeProblems = (
  next: RulesDocument,
  stored: RulesDocument,
  setAccounts: readonly string[],
  categories: CategoriesDocument,
): string[] => {
  const ids = idsOf(categories);
  const storedById = new Map(stored.rules.map((rule) => [rule.id, rule]));
  const problems: string[] = [];
  next.rules.forEach((rule, index) => {
    const at = `rules, entry ${index + 1}`;
    if (!ids.has(rule.category)) problems.push(`${at}: category is not in the categories`);
    if ((rule.match.takes_from ?? []).some((id) => id !== UNCATEGORISED && !ids.has(id))) {
      problems.push(`${at}: takes_from names a category that is not in the categories`);
    }
    const before = storedById.get(rule.id);
    const changed = before === undefined || !deepEqual(before, rule);
    if (isDated(rule) && (before === undefined || !isDated(before))) {
      problems.push(`${at}: a date range is a trip now`);
    }
    if (changed && (rule.match.accounts ?? []).some((account) => !setAccounts.includes(account))) {
      problems.push(`${at}: accounts names an account outside this set`);
    }
  });
  return problems;
};

export const overrideChangeProblems = (
  change: OverrideChange,
  setAccounts: readonly string[],
  categories: CategoriesDocument,
): string[] => {
  const ids = idsOf(categories);
  const problems: string[] = [];
  change.set.forEach((entry, index) => {
    const at = `change, set entry ${index + 1}`;
    if (!setAccounts.includes(entry.transaction.account)) {
      problems.push(`${at}: the account is outside this set`);
    }
    if (!ids.has(entry.category)) problems.push(`${at}: category is not in the categories`);
  });
  return problems;
};

export const oneOffChangeProblems = (
  change: OneOffChange,
  setAccounts: readonly string[],
): string[] =>
  change.set.flatMap((entry, index) =>
    setAccounts.includes(entry.transaction.account)
      ? []
      : [`change, set entry ${index + 1}: the account is outside this set`],
  );

export const tripChangeProblems = (
  change: TripChange,
  stored: TripsDocument,
  categories: CategoriesDocument,
  accounts: readonly string[],
): string[] => {
  const ids = idsOf(categories);
  const storedById = new Map(stored.trips.map((trip) => [trip.id, trip]));
  const problems: string[] = [];
  change.remove.forEach((id, index) => {
    if (!storedById.has(id)) problems.push(`change.remove[${index}]: the trip is not stored`);
  });
  change.put.forEach((trip, index) => {
    const at = `change.put[${index}]`;
    if (!ids.has(trip.category)) problems.push(`${at}.category: is not in the categories`);
    trip.takes_from.forEach((id, t) => {
      if (id !== UNCATEGORISED && !ids.has(id))
        problems.push(`${at}.takes_from[${t}]: is not in the categories`);
    });
    const before = new Set((storedById.get(trip.id)?.payments ?? []).map(refKey));
    trip.payments.forEach((payment, p) => {
      if (!before.has(refKey(payment)) && !accounts.includes(payment.account))
        problems.push(`${at}.payments[${p}]: the account is outside this set`);
    });
  });
  // The document after the change, whole. Shapes are right already (the change was parsed).
  const after = applyTripChange(stored.trips, change);
  problems.push(
    ...tripsWholeProblems(
      after,
      after.map(() => true),
    ),
  );
  if (after.length > MAX_TRIPS) problems.push(`trips: there would be more than ${MAX_TRIPS} trips`);
  return problems;
};

export const recurringChangeProblems = (
  change: RecurringChange,
  stored: RecurringDocument,
  categories: CategoriesDocument,
  accounts: readonly string[],
): string[] => {
  const ids = idsOf(categories);
  const costsById = new Map(stored.costs.map((cost) => [cost.id, cost]));
  const dismissedById = new Map(stored.dismissed.map((dismissal) => [dismissal.id, dismissal]));
  const problems: string[] = [];
  change.remove.forEach((id, index) => {
    if (!costsById.has(id)) problems.push(`change.remove[${index}]: the cost is not stored`);
  });
  change.restore.forEach((id, index) => {
    if (!dismissedById.has(id))
      problems.push(`change.restore[${index}]: the dismissal is not stored`);
  });
  const entryProblems = (
    list: ReadonlyArray<RecurringCost | Dismissal>,
    name: string,
    before: ReadonlyMap<string, RecurringCost | Dismissal>,
  ) =>
    list.forEach((entry, index) => {
      const at = `change.${name}[${index}]`;
      const of = entry.of as { series?: TransactionRef[]; category?: string };
      if (of.category !== undefined && !ids.has(of.category))
        problems.push(`${at}.of.category: is not in the categories`);
      const known = new Set(
        ((before.get(entry.id)?.of as { series?: TransactionRef[] } | undefined)?.series ?? []).map(
          transactionKey,
        ),
      );
      (of.series ?? []).forEach((anchor, a) => {
        if (!known.has(transactionKey(anchor)) && !accounts.includes(anchor.account))
          problems.push(`${at}.of.series[${a}]: the account is outside this set`);
      });
    });
  entryProblems(change.put, "put", costsById);
  entryProblems(change.dismiss, "dismiss", dismissedById);
  // The document after the change, whole, through the same check as a read.
  const after = parseRecurring({
    version: stored.version,
    ...applyRecurringChange(stored, change),
  });
  if (!after.ok) problems.push(...after.problems);
  return problems;
};

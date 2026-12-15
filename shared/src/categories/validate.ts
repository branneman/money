// The server's gate for everything people save. Everything not explicitly allowed is refused:
// unknown keys, wrong types, out-of-range values. Every problem is collected, and a problem
// names a position ("rules, entry 3, match: ...") and never a value from the document, because
// the logs leave the host.
import { ACCOUNT_KEY } from "../archive/record.ts";
import { isIsoDate, isTimestamp } from "../util/dates.ts";
import { deepEqual } from "../util/equal.ts";
import { isObject, isText } from "../util/guards.ts";
import { cleanText } from "./text.ts";
import {
  CATEGORY_ID,
  GROUPS,
  RULE_ID,
  UNCATEGORISED,
  type CategoriesDocument,
  type Category,
  type Match,
  type OneOff,
  type OneOffsDocument,
  type Override,
  type OverridesDocument,
  type Rule,
  type RulesDocument,
  type TransactionRef,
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

const MAX_NAME = 100;
const MAX_NOTE = 200;
const MAX_DESCRIPTION = 1000;
const MAX_PHRASE = 500;
const MAX_RULES = 2000;
const MAX_ACCOUNT_REFERENCE = 64;
const MAX_TRANSACTION_ID = 200;
const PERSON_KEY = /^[a-z][a-z0-9-]*$/;

const isString = (value: unknown): value is string => typeof value === "string";
const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;
const hasOnly = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(value).every((key) => keys.includes(key));
const isListOf = (value: unknown, test: (item: unknown) => boolean): value is unknown[] =>
  Array.isArray(value) && value.length > 0 && value.every(test);
const outcome = <T>(problems: string[], value: T): Parsed<T> =>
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

const refProblems = (value: unknown): string[] => {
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

const refKey = (ref: TransactionRef): string => JSON.stringify([ref.account, ref.source, ref.id]);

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

const isNote = (value: unknown): boolean =>
  isString(value) &&
  value.length >= 1 &&
  value.length <= MAX_NOTE &&
  value.trim() !== "" &&
  ![...value].some(isLineOrControl);

const NOTE_PROBLEM = `note is not text of 1 to ${MAX_NOTE} characters on one line`;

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

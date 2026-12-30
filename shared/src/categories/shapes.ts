// Small checks the validators share. Not exported from the package: only the validators use them.
import { ACCOUNT_KEY } from "../archive/record.ts";
import { isObject, isText } from "../util/guards.ts";
import type { Parsed } from "./validate.ts";

export const MAX_NOTE = 200;
export const MAX_TRANSACTION_ID = 200;
export const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

export const isString = (value: unknown): value is string => typeof value === "string";
export const isCount = (value: unknown): value is number =>
  Number.isSafeInteger(value) && (value as number) >= 0;
export const hasOnly = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(value).every((key) => keys.includes(key));
export const outcome = <T>(problems: string[], value: T): Parsed<T> =>
  problems.length === 0 ? { ok: true, value } : { ok: false, problems };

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

export const replaceOrAdd = <T extends { id: string }>(
  stored: readonly T[],
  put: readonly T[],
  drop: readonly string[],
): T[] => {
  const incoming = new Map(put.map((entry) => [entry.id, entry]));
  const dropped = new Set(drop);
  const kept = stored
    .filter((entry) => !dropped.has(entry.id))
    .map((entry) => incoming.get(entry.id) ?? entry);
  const present = new Set(kept.map((entry) => entry.id));
  return [...kept, ...put.filter((entry) => !present.has(entry.id))];
};

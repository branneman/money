import type { Stats } from "node:fs";
import { mkdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

import {
  EMPTY_CATEGORIES,
  EMPTY_ONE_OFFS,
  EMPTY_OVERRIDES,
  EMPTY_POTS,
  EMPTY_PREFERENCES,
  EMPTY_RECURRING,
  EMPTY_RULES,
  EMPTY_TRIPS,
  OWNER_SET_KEY,
  parseCategories,
  parseOneOffs,
  parseOverrides,
  parsePots,
  parsePreferences,
  parseRecurring,
  parseRules,
  parseTrips,
} from "@money/shared";
import type {
  CategoriesDocument,
  OneOffsDocument,
  OverridesDocument,
  Parsed,
  PotsDocument,
  PreferencesDocument,
  RecurringDocument,
  RulesDocument,
  TripsDocument,
} from "@money/shared";
import { codeOf, isRefused, writeAtomic } from "@money/shared/node";

import type { Log } from "./log.ts";

// The documents people write in the app, kept as JSON files inside APP_DATA_DIR: the categories,
// per owner set its rules, its overrides, its one-offs, its trips, its recurring costs and its
// pots, and per person their preferences. A
// missing file is the empty document at version 0. A file that is there but fails its shape is
// unreadable, and is never written over. Every write goes through one queue, so two saves never
// interleave.

export type Kind =
  | "categories"
  | "rules"
  | "overrides"
  | "one-offs"
  | "trips"
  | "recurring"
  | "pots"
  | "preferences";

type Documents = {
  categories: CategoriesDocument;
  rules: RulesDocument;
  overrides: OverridesDocument;
  "one-offs": OneOffsDocument;
  trips: TripsDocument;
  recurring: RecurringDocument;
  pots: PotsDocument;
  preferences: PreferencesDocument;
};

export type DocOf<K extends Kind> = Documents[K];

export type Read<T> = { state: "ok"; document: T } | { state: "unreadable" };

export type Saved<T> =
  | { outcome: "saved"; document: T }
  | { outcome: "stale"; current: T }
  | { outcome: "invalid"; problems: string[] }
  | { outcome: "unreadable" };

export type AppData = {
  categories(): Promise<Read<CategoriesDocument>>;
  rules(set: string): Promise<Read<RulesDocument>>;
  overrides(set: string): Promise<Read<OverridesDocument>>;
  oneOffs(set: string): Promise<Read<OneOffsDocument>>;
  trips(set: string): Promise<Read<TripsDocument>>;
  recurring(set: string): Promise<Read<RecurringDocument>>;
  pots(set: string): Promise<Read<PotsDocument>>;
  preferences(person: string): Promise<Read<PreferencesDocument>>;
  save<K extends Kind>(
    kind: K,
    set: string | null,
    basedOn: number,
    next: (current: DocOf<K>) => DocOf<K> | { problems: string[] },
  ): Promise<Saved<DocOf<K>>>;
};

const MISSING = "missing";
const REFUSED = "refused";
const FILE_MODE = 0o600;
const DIRECTORY_MODE = 0o700;

const PARSERS: { [K in Kind]: (value: unknown) => Parsed<DocOf<K>> } = {
  categories: parseCategories,
  rules: parseRules,
  overrides: parseOverrides,
  "one-offs": parseOneOffs,
  trips: parseTrips,
  recurring: parseRecurring,
  pots: parsePots,
  preferences: parsePreferences,
};

const EMPTY: { [K in Kind]: DocOf<K> } = {
  categories: EMPTY_CATEGORIES,
  rules: EMPTY_RULES,
  overrides: EMPTY_OVERRIDES,
  "one-offs": EMPTY_ONE_OFFS,
  trips: EMPTY_TRIPS,
  recurring: EMPTY_RECURRING,
  pots: EMPTY_POTS,
  preferences: EMPTY_PREFERENCES,
};

// A file this user may not read, or a directory where the file should be, is a bad file.
// Any other failure is a fault in the server or its volume, so it propagates.
const tolerated = async <R>(read: () => Promise<R>): Promise<R | null> => {
  try {
    return await read();
  } catch (error) {
    if (isRefused(error) || ["ENOENT", "EISDIR"].includes(codeOf(error) ?? "")) return null;
    throw error;
  }
};

type Looked = { identity: string; info: Stats | "missing" | "refused" };

// Only a file that is not there is missing. A path that may not be looked at is refused:
// unreadable, never empty.
const look = async (path: string): Promise<Looked> => {
  try {
    const info = await stat(path);
    return { identity: `${info.ino}:${info.mtimeMs}:${info.size}`, info };
  } catch (error) {
    const code = codeOf(error);
    if (code === "ENOENT" || code === "ENOTDIR") return { identity: MISSING, info: "missing" };
    if (isRefused(error)) return { identity: REFUSED, info: "refused" };
    throw error;
  }
};

// Not recursive: APP_DATA_DIR itself is never created here, so a missing one fails loudly.
const ensureDirectory = async (path: string): Promise<void> => {
  try {
    await mkdir(path, { mode: DIRECTORY_MODE });
  } catch (error) {
    if (codeOf(error) !== "EEXIST") throw error;
  }
};

const parseText = <K extends Kind>(kind: K, text: string): DocOf<K> | null => {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null; // not JSON: an unreadable file, reported by the caller
  }
  const parsed = PARSERS[kind](json);
  return parsed.ok ? parsed.value : null;
};

// retry: the last attempt could not read the file (as opposed to not parsing it), so it is
// made again on the next call.
type Cached = { identity: string; value: Documents[Kind] | null; retry: boolean };

export const makeAppData = (appDataDir: string, log: Log): AppData => {
  const cache = new Map<string, Cached>();

  const pathOf = (kind: Kind, set: string | null): string => {
    if (kind === "categories") {
      if (set !== null) throw new Error("categories take no set key");
      return join(appDataDir, "categories.json");
    }
    // A person's key is an owner set key too: the set of that person alone.
    if (set === null || !OWNER_SET_KEY.test(set)) throw new Error(`${kind} need an owner set key`);
    return join(appDataDir, kind, `${set}.json`);
  };

  // The identity is taken before the read, so a file replaced in between is read again.
  // A file that does not parse is remembered by its identity, so a bad file is parsed and
  // logged once per change, not on every request. A file that could not be read (a
  // permission can be fixed without touching ino, mtime or size) is tried again each call.
  const load = async <K extends Kind>(kind: K, path: string): Promise<DocOf<K> | null> => {
    const looked = await look(path);
    const cached = cache.get(path);
    if (cached !== undefined && cached.identity === looked.identity && !cached.retry) {
      return cached.value as DocOf<K> | null;
    }
    let value: DocOf<K> | null;
    let retry = false;
    if (looked.info === "missing") {
      value = EMPTY[kind];
    } else if (looked.info === "refused") {
      value = null;
      retry = true;
    } else {
      const text = await tolerated(() => readFile(path, "utf8"));
      value = text === null ? null : parseText(kind, text);
      retry = text === null;
    }
    cache.set(path, { identity: looked.identity, value, retry });
    const alreadyReported =
      cached !== undefined && cached.identity === looked.identity && cached.value === null;
    if (value === null && !alreadyReported) log.event(`document kind=${kind} unreadable`);
    return value;
  };

  const read = async <K extends Kind>(kind: K, set: string | null): Promise<Read<DocOf<K>>> => {
    const document = await load(kind, pathOf(kind, set));
    return document === null ? { state: "unreadable" } : { state: "ok", document };
  };

  let queue: Promise<unknown> = Promise.resolve();

  const save = async <K extends Kind>(
    kind: K,
    set: string | null,
    basedOn: number,
    next: (current: DocOf<K>) => DocOf<K> | { problems: string[] },
  ): Promise<Saved<DocOf<K>>> => {
    const path = pathOf(kind, set); // throws now, before anything is queued
    const run = async (): Promise<Saved<DocOf<K>>> => {
      const current = await load(kind, path);
      if (current === null) return { outcome: "unreadable" };
      if (current.version !== basedOn) {
        log.event(`document kind=${kind} outcome=stale version=${current.version}`);
        return { outcome: "stale", current };
      }
      const changed = next(current);
      if ("problems" in changed) {
        log.event(`document kind=${kind} outcome=invalid version=${current.version}`);
        return { outcome: "invalid", problems: changed.problems };
      }
      // Never write a file this store would refuse to read.
      const checked = PARSERS[kind]({ ...changed, version: basedOn + 1 });
      if (!checked.ok) {
        log.event(`document kind=${kind} outcome=invalid version=${current.version}`);
        return { outcome: "invalid", problems: checked.problems };
      }
      if (kind !== "categories") await ensureDirectory(join(appDataDir, kind));
      await writeAtomic(path, `${JSON.stringify(checked.value, null, 2)}\n`, FILE_MODE);
      // What was written is what the next read sees, whatever the clock's granularity.
      const info = await stat(path);
      cache.set(path, {
        identity: `${info.ino}:${info.mtimeMs}:${info.size}`,
        value: checked.value,
        retry: false,
      });
      log.event(`document kind=${kind} outcome=saved version=${checked.value.version}`);
      return { outcome: "saved", document: checked.value };
    };
    const result = queue.then(run);
    queue = result.catch(() => undefined); // a failed save fails its caller, not the next
    return result;
  };

  return {
    categories: () => read("categories", null),
    rules: (set) => read("rules", set),
    overrides: (set) => read("overrides", set),
    oneOffs: (set) => read("one-offs", set),
    trips: (set) => read("trips", set),
    recurring: (set) => read("recurring", set),
    pots: (set) => read("pots", set),
    preferences: (person) => read("preferences", person),
    save,
  };
};

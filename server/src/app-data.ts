import { mkdir, readFile, stat } from "node:fs/promises";
import { join } from "node:path";

import {
  EMPTY_CATEGORIES,
  EMPTY_OVERRIDES,
  EMPTY_RULES,
  OWNER_SET_KEY,
  parseCategories,
  parseOverrides,
  parseRules,
} from "@money/shared";
import type { CategoriesDocument, OverridesDocument, Parsed, RulesDocument } from "@money/shared";
import { codeOf, isRefused, writeAtomic } from "@money/shared/node";

import type { Log } from "./log.ts";

// The documents people write in the app, kept as JSON files inside APP_DATA_DIR: the
// categories, and per owner set its rules and its overrides. A missing file is the empty
// document at version 0. A file that is there but fails its shape is unreadable, and is
// never written over. Every write goes through one queue, so two saves never interleave.

export type Kind = "categories" | "rules" | "overrides";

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
  save<T extends { version: number }>(
    kind: Kind,
    set: string | null,
    basedOn: number,
    next: (current: T) => T | { problems: string[] },
  ): Promise<Saved<T>>;
};

const MISSING = "missing";
const FILE_MODE = 0o600;
const DIRECTORY_MODE = 0o700;

const PARSERS: Record<Kind, (value: unknown) => Parsed<{ version: number }>> = {
  categories: parseCategories,
  rules: parseRules,
  overrides: parseOverrides,
};

const EMPTY: Record<Kind, { version: number }> = {
  categories: EMPTY_CATEGORIES,
  rules: EMPTY_RULES,
  overrides: EMPTY_OVERRIDES,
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

// Not recursive: APP_DATA_DIR itself is never created here, so a missing one fails loudly.
const ensureDirectory = async (path: string): Promise<void> => {
  try {
    await mkdir(path, { mode: DIRECTORY_MODE });
  } catch (error) {
    if (codeOf(error) !== "EEXIST") throw error;
  }
};

const parseText = (kind: Kind, text: string): { version: number } | null => {
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    return null; // not JSON: an unreadable file, reported by the caller
  }
  const parsed = PARSERS[kind](json);
  return parsed.ok ? parsed.value : null;
};

type Cached = { identity: string; value: { version: number } | null };

export const makeAppData = (appDataDir: string, log: Log): AppData => {
  const cache = new Map<string, Cached>();
  const unreadableReported = new Map<string, string>();

  const pathOf = (kind: Kind, set: string | null): string => {
    if (kind === "categories") {
      if (set !== null) throw new Error("categories take no set key");
      return join(appDataDir, "categories.json");
    }
    if (set === null || !OWNER_SET_KEY.test(set)) throw new Error(`${kind} need an owner set key`);
    return join(appDataDir, kind, `${set}.json`);
  };

  const identityOf = (info: { ino: number; mtimeMs: number; size: number } | null): string =>
    info === null ? MISSING : `${info.ino}:${info.mtimeMs}:${info.size}`;

  // The identity is taken before the read, so a file replaced in between is read again.
  const load = async (kind: Kind, path: string): Promise<{ version: number } | null> => {
    const info = await tolerated(() => stat(path));
    const identity = identityOf(info);
    const cached = cache.get(path);
    const unreadableBefore = cached !== undefined && cached.value === null;
    // A permission can be fixed without touching ino, mtime or size, so an unreadable file
    // is tried again on every call, and reported once per change of identity.
    if (cached !== undefined && cached.identity === identity && !unreadableBefore) {
      return cached.value;
    }
    let value: { version: number } | null;
    if (info === null) {
      value = EMPTY[kind];
    } else {
      const text = await tolerated(() => readFile(path, "utf8"));
      value = text === null ? null : parseText(kind, text);
    }
    cache.set(path, { identity, value });
    if (value === null && unreadableReported.get(path) !== identity) {
      unreadableReported.set(path, identity);
      log.event(`document kind=${kind} unreadable`);
    }
    return value;
  };

  const read = async <T extends { version: number }>(
    kind: Kind,
    set: string | null,
  ): Promise<Read<T>> => {
    const value = await load(kind, pathOf(kind, set));
    return value === null ? { state: "unreadable" } : { state: "ok", document: value as T };
  };

  let queue: Promise<unknown> = Promise.resolve();

  const save = async <T extends { version: number }>(
    kind: Kind,
    set: string | null,
    basedOn: number,
    next: (current: T) => T | { problems: string[] },
  ): Promise<Saved<T>> => {
    const path = pathOf(kind, set); // throws now, before anything is queued
    const run = async (): Promise<Saved<T>> => {
      const current = await load(kind, path);
      if (current === null) return { outcome: "unreadable" };
      if (current.version !== basedOn) {
        log.event(`document kind=${kind} outcome=stale version=${current.version}`);
        return { outcome: "stale", current: current as T };
      }
      const changed = next(current as T);
      if ("problems" in changed) {
        log.event(`document kind=${kind} outcome=invalid version=${current.version}`);
        return { outcome: "invalid", problems: changed.problems };
      }
      const document = { ...changed, version: basedOn + 1 };
      if (kind !== "categories") {
        await ensureDirectory(join(appDataDir, kind));
      }
      await writeAtomic(path, `${JSON.stringify(document, null, 2)}\n`, FILE_MODE);
      // What was written is what the next read sees, whatever the clock's granularity.
      const info = await stat(path);
      cache.set(path, { identity: identityOf(info), value: document });
      log.event(`document kind=${kind} outcome=saved version=${document.version}`);
      return { outcome: "saved", document };
    };
    const result = queue.then(run);
    queue = result.catch(() => undefined); // a failed save fails its caller, not the next
    return result;
  };

  return {
    categories: () => read<CategoriesDocument>("categories", null),
    rules: (set) => read<RulesDocument>("rules", set),
    overrides: (set) => read<OverridesDocument>("overrides", set),
    save,
  };
};

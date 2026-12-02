// The three writes: PUT /api/categories, PUT /api/rules/:set and POST /api/overrides/:set.
// Rules and overrides belong to an owner set, and a person may write only the sets they are
// a member of: any other key is answered exactly as a set that does not exist.
import {
  categoriesChangeProblems,
  OWNER_SET_KEY,
  overrideChangeProblems,
  parseCategories,
  parseOverrideChange,
  parseRules,
  rulesChangeProblems,
  setsOfPerson,
} from "@money/shared";
import type { CategoriesDocument, OwnerSet, Parsed } from "@money/shared";

import { acceptPost, csrfHeader, withSession } from "./api.ts";
import type { Context } from "./api.ts";
import { csrfMatches, csrfToken } from "./auth/session.ts";
import type { Saved } from "./app-data.ts";
import { json, NOT_FOUND, REFUSED, UNAVAILABLE } from "./reply.ts";
import type { Reply } from "./reply.ts";

const WRITE_LIMIT = 524288;

type Problems = { problems: string[] };

const invalid = (problems: readonly string[]): Reply => json(400, { error: "invalid", problems });

const replyOf = (saved: Saved<unknown>): Reply => {
  switch (saved.outcome) {
    case "saved":
      return json(200, saved.document);
    case "stale":
      return json(409, { error: "stale", current: saved.current });
    case "invalid":
      return invalid(saved.problems);
    case "unreadable":
      return UNAVAILABLE;
  }
};

// The set named by a path segment, when it is one of the person's own; null otherwise.
const ownSet = (sets: readonly OwnerSet[], segment: string): OwnerSet | null => {
  let key: string;
  try {
    key = decodeURIComponent(segment);
  } catch (error) {
    if (error instanceof URIError) return null;
    throw error;
  }
  return OWNER_SET_KEY.test(key) ? (sets.find((set) => set.key === key) ?? null) : null;
};

type Write = {
  person: string;
  set: OwnerSet | null;
  body: unknown;
  categories: CategoriesDocument;
};

// The checks every write shares, in their order: the body, the session, the token, the set.
// `run` gets the person, the set (null for the categories) and the body.
const guarded = async (
  context: Context,
  segment: string | null,
  run: (write: Write, context: Context) => Promise<Reply>,
): Promise<Reply> => {
  const accepted = await acceptPost(context.request, WRITE_LIMIT);
  if (!accepted.ok) return accepted.reply;
  return withSession(context, async ({ person, key, cookie }, files) => {
    if (!csrfMatches(csrfHeader(context.request), csrfToken(cookie, key))) return REFUSED;
    let set: OwnerSet | null = null;
    if (segment !== null) {
      set = ownSet(setsOfPerson(files.serverConfig.config, person.key), segment);
      if (set === null) return NOT_FOUND;
    }
    const categories = await context.deps.appData.categories();
    if (categories.state !== "ok") return UNAVAILABLE;
    return run(
      { person: person.key, set, body: accepted.value, categories: categories.document },
      context,
    );
  });
};

const checked = <T>(parsed: Parsed<T>, use: (value: T) => Promise<Reply>): Promise<Reply> =>
  parsed.ok ? use(parsed.value) : Promise.resolve(invalid(parsed.problems));

const orProblems = <T>(problems: string[], value: T): T | Problems =>
  problems.length > 0 ? { problems } : value;

export const putCategories = (context: Context): Promise<Reply> =>
  guarded(context, null, ({ body }, { deps }) =>
    checked(parseCategories(body), async (proposed) =>
      replyOf(
        await deps.appData.save("categories", null, proposed.version, (current) =>
          orProblems(categoriesChangeProblems(proposed, current), proposed),
        ),
      ),
    ),
  );

export const putRules = (context: Context, set: string): Promise<Reply> =>
  guarded(context, set, ({ set: own, body, categories }, { deps }) =>
    checked(parseRules(body), async (proposed) => {
      const { key, accounts } = own as OwnerSet;
      return replyOf(
        await deps.appData.save("rules", key, proposed.version, (current) =>
          orProblems(rulesChangeProblems(proposed, current, accounts, categories), proposed),
        ),
      );
    }),
  );

export const postOverrides = (context: Context, set: string): Promise<Reply> =>
  guarded(context, set, ({ person, set: own, body, categories }, { deps }) =>
    checked(parseOverrideChange(body), async (change) => {
      const { key, accounts } = own as OwnerSet;
      const at = `${deps.clock().toISOString().slice(0, 19)}Z`;
      const touched = [...change.clear, ...change.set.map((entry) => entry.transaction)];
      const same = (a: (typeof touched)[number], b: (typeof touched)[number]): boolean =>
        a.account === b.account && a.source === b.source && a.id === b.id;
      return replyOf(
        await deps.appData.save("overrides", key, change.version, (current) =>
          orProblems(overrideChangeProblems(change, accounts, categories), {
            version: current.version,
            overrides: [
              ...current.overrides.filter(
                (entry) => !touched.some((ref) => same(ref, entry.transaction)),
              ),
              ...change.set.map(({ transaction, category }) => ({
                transaction,
                category,
                by: person,
                at,
              })),
            ],
          }),
        ),
      );
    }),
  );

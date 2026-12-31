// The eight writes: PUT /api/categories, PUT /api/rules/:set, POST /api/overrides/:set,
// POST /api/one-offs/:set, POST /api/trips/:set, POST /api/recurring/:set, POST /api/pots/:set
// and PUT /api/preferences. Rules, overrides, one-offs, trips, recurring costs and pots belong
// to an owner set, and a person may write only the sets they are a member of: any other key is
// answered exactly as a set that does not exist. Preferences are the person's own, so their
// route names nobody.
import {
  applyPotsChange,
  applyRecurringChange,
  applyTripChange,
  categoriesChangeProblems,
  identityOf,
  OWNER_SET_KEY,
  oneOffChangeProblems,
  overrideChangeProblems,
  parseCategories,
  parseOneOffChange,
  parseOverrideChange,
  parsePotsChange,
  parseRecurringChange,
  parsePreferences,
  parseRules,
  parseTripChange,
  potsChangeProblems,
  preferencesChangeProblems,
  recurringChangeProblems,
  rulesChangeProblems,
  setsOfPerson,
  tripChangeProblems,
} from "@money/shared";
import type { CategoriesDocument, Config, OwnerSet, Parsed } from "@money/shared";

import { acceptBody, csrfHeader, sessionOf } from "./api.ts";
import type { Context } from "./api.ts";
import { csrfMatches, csrfToken } from "./auth/session.ts";
import type { Kind, Read, Saved } from "./app-data.ts";
import type { HandlerDeps } from "./handler.ts";
import { savingsOf } from "./savings.ts";
import { crossSiteProblem } from "./http/origin.ts";
import { closing, CROSS_SITE, json, NOT_FOUND, REFUSED, UNAVAILABLE } from "./reply.ts";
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
  // Every owner set the person is a member of.
  sets: OwnerSet[];
  set: OwnerSet | null;
  body: unknown;
  categories: CategoriesDocument;
  // The configuration this request was checked against.
  config: Config;
};

// The checks every write shares, in their order: cross-site (403), the session (401), the
// body (415, 413, 400), the token (403), the set (404), the categories being readable (503).
// The session comes before the body, so nobody signed out can make the server read up to
// 512 KiB; that refusal closes the connection, since the body was never read. `run` gets the
// person, the set (null for the categories) and the body, and checks the shape next.
const guarded = async (
  context: Context,
  segment: string | null,
  run: (write: Write, context: Context) => Promise<Reply>,
): Promise<Reply> => {
  const { request, deps } = context;
  if (crossSiteProblem(request.headers) !== null) return CROSS_SITE;
  const session = await sessionOf(context);
  if (!session.ok) return closing(session.reply);
  const { signed, files } = session;
  const accepted = await acceptBody(request, WRITE_LIMIT);
  if (!accepted.ok) return accepted.reply;
  if (!csrfMatches(csrfHeader(request), csrfToken(signed.cookie, signed.key))) return REFUSED;
  const sets = setsOfPerson(files.serverConfig.config, signed.person.key);
  let set: OwnerSet | null = null;
  if (segment !== null) {
    set = ownSet(sets, segment);
    if (set === null) return NOT_FOUND;
  }
  const categories = await deps.appData.categories();
  if (categories.state !== "ok") return UNAVAILABLE;
  return run(
    {
      person: signed.person.key,
      sets,
      set,
      body: accepted.value,
      categories: categories.document,
      config: files.serverConfig.config,
    },
    context,
  );
};

// A body of the wrong shape is refused before the queue, and logged as the queue logs its own
// refusals, with the version stored now: one line for every save attempt.
const checked = async <T>(
  deps: HandlerDeps,
  kind: Kind,
  storedVersion: () => Promise<number>,
  parsed: Parsed<T>,
  use: (value: T) => Promise<Reply>,
): Promise<Reply> => {
  if (parsed.ok) return use(parsed.value);
  deps.log.event(`document kind=${kind} outcome=invalid version=${await storedVersion()}`);
  return invalid(parsed.problems);
};

// 0 when the stored document cannot be read: the save would have answered 503.
const versionOf = (read: Read<{ version: number }>): number =>
  read.state === "ok" ? read.document.version : 0;

const orProblems = <T>(problems: string[], value: T): T | Problems =>
  problems.length > 0 ? { problems } : value;

export const putCategories = (context: Context): Promise<Reply> =>
  guarded(context, null, ({ body, categories }, { deps }) =>
    checked(
      deps,
      "categories",
      () => Promise.resolve(categories.version),
      parseCategories(body),
      async (proposed) =>
        replyOf(
          await deps.appData.save("categories", null, proposed.version, (current) =>
            orProblems(categoriesChangeProblems(proposed, current), proposed),
          ),
        ),
    ),
  );

export const putRules = (context: Context, set: string): Promise<Reply> =>
  guarded(context, set, ({ set: own, body, categories }, { deps }) => {
    const { key, accounts } = own as OwnerSet;
    return checked(
      deps,
      "rules",
      async () => versionOf(await deps.appData.rules(key)),
      parseRules(body),
      async (proposed) =>
        replyOf(
          await deps.appData.save("rules", key, proposed.version, (current) =>
            orProblems(rulesChangeProblems(proposed, current, accounts, categories), proposed),
          ),
        ),
    );
  });

export const postOverrides = (context: Context, set: string): Promise<Reply> =>
  guarded(context, set, ({ person, set: own, body, categories }, { deps }) => {
    const { key, accounts } = own as OwnerSet;
    return checked(
      deps,
      "overrides",
      async () => versionOf(await deps.appData.overrides(key)),
      parseOverrideChange(body),
      async (change) => {
        const at = `${deps.clock().toISOString().slice(0, 19)}Z`;
        const touched = new Set(
          [...change.clear, ...change.set.map((entry) => entry.transaction)].map(identityOf),
        );
        return replyOf(
          await deps.appData.save("overrides", key, change.version, (current) =>
            orProblems(overrideChangeProblems(change, accounts, categories), {
              version: current.version,
              overrides: [
                ...current.overrides.filter((entry) => !touched.has(identityOf(entry.transaction))),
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
      },
    );
  });

export const postOneOffs = (context: Context, set: string): Promise<Reply> =>
  guarded(context, set, ({ person, set: own, body }, { deps }) => {
    const { key, accounts } = own as OwnerSet;
    return checked(
      deps,
      "one-offs",
      async () => versionOf(await deps.appData.oneOffs(key)),
      parseOneOffChange(body),
      async (change) => {
        const at = `${deps.clock().toISOString().slice(0, 19)}Z`;
        const touched = new Set(
          [...change.clear, ...change.set.map((entry) => entry.transaction)].map(identityOf),
        );
        return replyOf(
          await deps.appData.save("one-offs", key, change.version, (current) =>
            orProblems(oneOffChangeProblems(change, accounts), {
              version: current.version,
              one_offs: [
                ...current.one_offs.filter((entry) => !touched.has(identityOf(entry.transaction))),
                ...change.set.map(({ transaction, note }) => ({
                  transaction,
                  ...(note === undefined ? {} : { note }),
                  by: person,
                  at,
                })),
              ],
            }),
          ),
        );
      },
    );
  });

export const postTrips = (context: Context, set: string): Promise<Reply> =>
  guarded(context, set, ({ set: own, body, categories }, { deps }) => {
    const { key, accounts } = own as OwnerSet;
    return checked(
      deps,
      "trips",
      async () => versionOf(await deps.appData.trips(key)),
      parseTripChange(body),
      async (change) =>
        replyOf(
          await deps.appData.save("trips", key, change.version, (current) =>
            orProblems(tripChangeProblems(change, current, categories, accounts), {
              version: current.version,
              trips: applyTripChange(current.trips, change),
            }),
          ),
        ),
    );
  });

export const postRecurring = (context: Context, set: string): Promise<Reply> =>
  guarded(context, set, ({ set: own, body, categories }, { deps }) => {
    const { key, accounts } = own as OwnerSet;
    return checked(
      deps,
      "recurring",
      async () => versionOf(await deps.appData.recurring(key)),
      parseRecurringChange(body),
      async (change) =>
        replyOf(
          await deps.appData.save("recurring", key, change.version, (current) =>
            orProblems(recurringChangeProblems(change, current, categories, accounts), {
              version: current.version,
              ...applyRecurringChange(current, change),
            }),
          ),
        ),
    );
  });

// A draw is checked against the movements of the set's savings accounts, and a check against
// those accounts, so they are found before the save. They are read even when the change names
// no draw: closing a pot is held to the draws already stored.
export const postPots = (context: Context, set: string): Promise<Reply> =>
  guarded(context, set, ({ set: own, body, config }, { deps }) => {
    const { key, accounts } = own as OwnerSet;
    return checked(
      deps,
      "pots",
      async () => versionOf(await deps.appData.pots(key)),
      parsePotsChange(body),
      async (change) => {
        const savings = accounts.filter((account) => config.accounts[account]?.savings === true);
        const movements = await savingsOf(deps.settings.dataDir, config, savings);
        return replyOf(
          await deps.appData.save("pots", key, change.version, (current) =>
            orProblems(
              potsChangeProblems(change, current, {
                savings,
                movements,
                month: deps.clock().toISOString().slice(0, 7),
              }),
              {
                version: current.version,
                ...applyPotsChange(current, change),
              },
            ),
          ),
        );
      },
    );
  });

// Whatever was stored before, the person's whole preferences are replaced, as long as every
// default names one of their lenses and one of its accounts.
export const putPreferences = (context: Context): Promise<Reply> =>
  guarded(context, null, ({ person, sets, body }, { deps }) =>
    checked(
      deps,
      "preferences",
      async () => versionOf(await deps.appData.preferences(person)),
      parsePreferences(body),
      async (proposed) =>
        replyOf(
          await deps.appData.save("preferences", person, proposed.version, () =>
            orProblems(preferencesChangeProblems(proposed, sets), proposed),
          ),
        ),
    ),
  );

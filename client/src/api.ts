import {
  ACCOUNT_KEY,
  isIsoDate,
  parseCategories,
  parseOneOffs,
  parseOverrides,
  parsePots,
  parsePreferences,
  parseRecurring,
  parseRules,
  parseTrips,
  type CategoriesDocument,
  type Category,
  type OneOffChange,
  type OneOffsDocument,
  type OverrideChange,
  type OtherAccount,
  type OverridesDocument,
  type OwnerSet,
  type Parsed,
  type PotsChange,
  type PotsDocument,
  type PreferencesDocument,
  type RecurringChange,
  type RecurringDocument,
  type Rule,
  type RulesDocument,
  type SavingsMovement,
  type Transaction,
  type TripChange,
  type TripsDocument,
} from "@money/shared";

import { assetsIn } from "./fresh.ts";

export type Session = { person: string; accounts: string[]; csrf: string };

export type SessionResult =
  { kind: "signed-in"; session: Session } | { kind: "signed-out" } | { kind: "unavailable" };

export type LoginResult =
  | { kind: "ok" }
  | { kind: "refused" }
  | { kind: "limited"; retryAfter: number | null }
  | { kind: "unavailable" };

export type LogoutResult = { kind: "ok" } | { kind: "signed-out" } | { kind: "unavailable" };

export type Data = {
  person: string;
  lenses: OwnerSet[];
  transactions: Transaction[];
  categories: CategoriesDocument;
  rules: Record<string, RulesDocument>;
  overrides: Record<string, OverridesDocument>;
  oneOffs: Record<string, OneOffsDocument>;
  trips: Record<string, TripsDocument>;
  recurring: Record<string, RecurringDocument>;
  pots: Record<string, PotsDocument>;
  // The movements of each of the person's savings accounts, by account key, some of them seen
  // on accounts the person does not read.
  savingsMovements: Record<string, SavingsMovement[]>;
  // The IBAN of each of the person's accounts that has one, by account key, compact.
  accountNumbers: Record<string, string>;
  // The keys of the person's accounts that are savings accounts.
  savingsAccounts: string[];
  // The keys of the person's accounts that are closed.
  closedAccounts: string[];
  // The accounts of other people who share a set with the person, by account key.
  otherAccounts: Record<string, OtherAccount>;
  // The person's own choices: the account each lens opens on.
  preferences: PreferencesDocument;
};

export type DataResult =
  { kind: "ok"; data: Data } | { kind: "signed-out" } | { kind: "unavailable" };

export type SaveResult<T> =
  | { kind: "ok"; document: T }
  | { kind: "stale"; current: T }
  | { kind: "invalid"; problems: string[] }
  | { kind: "gone" }
  | { kind: "signed-out" }
  | { kind: "unavailable" };

type Fetch = typeof globalThis.fetch;

const unavailable = { kind: "unavailable" } as const;

export const parseRetryAfter = (value: string | null): number | null =>
  value !== null && /^\d+$/.test(value) ? Number(value) : null;

const isSession = (value: unknown): value is Session => {
  if (typeof value !== "object" || value === null) return false;
  const { person, accounts, csrf } = value as Record<string, unknown>;
  return (
    typeof person === "string" &&
    typeof csrf === "string" &&
    Array.isArray(accounts) &&
    accounts.every((account) => typeof account === "string")
  );
};

// Every failure to reach the server is the one "unavailable" state.
const send = async (fetch: Fetch, path: string, init: RequestInit): Promise<Response | null> => {
  try {
    return await fetch(path, { ...init, credentials: "same-origin" });
  } catch {
    // A network failure maps to unavailable, never to a throw.
    return null;
  }
};

const postJson = (body: unknown, extraHeaders: Record<string, string> = {}): RequestInit => ({
  method: "POST",
  headers: { "Content-Type": "application/json", ...extraHeaders },
  body: JSON.stringify(body),
});

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const isStrings = (value: unknown): boolean =>
  Array.isArray(value) && value.every((item) => typeof item === "string");

const isTransaction = (value: unknown): boolean =>
  isRecord(value) &&
  typeof value["account"] === "string" &&
  typeof value["source"] === "string" &&
  typeof value["id"] === "string" &&
  typeof value["date"] === "string" &&
  typeof value["amount"] === "number";

const isLens = (value: unknown): value is OwnerSet =>
  isRecord(value) &&
  typeof value["key"] === "string" &&
  isStrings(value["members"]) &&
  isStrings(value["accounts"]);

const isOtherAccount = (value: unknown): value is OtherAccount =>
  isRecord(value) &&
  Array.isArray(value["owners"]) &&
  value["owners"].length > 0 &&
  isStrings(value["owners"]) &&
  typeof value["number"] === "string";

const hasOnlyKeys = (value: Record<string, unknown>, keys: readonly string[]): boolean =>
  Object.keys(value).length === keys.length && keys.every((key) => Object.hasOwn(value, key));

const isRef = (value: unknown): boolean =>
  isRecord(value) &&
  hasOnlyKeys(value, ["account", "source", "id"]) &&
  typeof value["account"] === "string" &&
  ACCOUNT_KEY.test(value["account"]) &&
  (value["source"] === "api" || value["source"] === "import") &&
  typeof value["id"] === "string" &&
  value["id"] !== "";

const isMovement = (value: unknown): value is SavingsMovement =>
  isRecord(value) &&
  hasOnlyKeys(value, ["date", "amount", "ref", "other"]) &&
  typeof value["date"] === "string" &&
  isIsoDate(value["date"]) &&
  Number.isSafeInteger(value["amount"]) &&
  isRef(value["ref"]) &&
  (value["other"] === null || typeof value["other"] === "string");

// The movements of each savings account; null when any one is of the wrong shape.
const parseMovements = (value: unknown): Record<string, SavingsMovement[]> | null => {
  if (!isRecord(value)) return null;
  for (const movements of Object.values(value)) {
    if (!Array.isArray(movements) || !movements.every(isMovement)) return null;
  }
  return value as Record<string, SavingsMovement[]>;
};

const readJson = async (response: Response): Promise<unknown> => {
  try {
    return await response.json();
  } catch {
    // A body that is not JSON is not the server's answer: the caller treats it as unavailable.
    return undefined;
  }
};

// Every document of a record by its parser; null when any one fails.
const parseAll = <T>(
  value: unknown,
  parse: (document: unknown) => Parsed<T>,
): Record<string, T> | null => {
  if (!isRecord(value)) return null;
  const out: Record<string, T> = {};
  for (const [key, document] of Object.entries(value)) {
    const parsed = parse(document);
    if (!parsed.ok) return null;
    out[key] = parsed.value;
  }
  return out;
};

const parseData = (body: unknown): Data | null => {
  if (!isRecord(body)) return null;
  const { person, lenses, transactions, accountNumbers, savingsAccounts, closedAccounts } = body;
  const { otherAccounts } = body;
  if (typeof person !== "string") return null;
  if (!Array.isArray(lenses) || !lenses.every(isLens)) return null;
  if (!Array.isArray(transactions) || !transactions.every(isTransaction)) return null;
  if (!isRecord(accountNumbers)) return null;
  if (!Object.values(accountNumbers).every((n) => typeof n === "string")) return null;
  if (!Array.isArray(savingsAccounts) || !savingsAccounts.every((a) => typeof a === "string"))
    return null;
  if (!Array.isArray(closedAccounts) || !closedAccounts.every((a) => typeof a === "string"))
    return null;
  if (!isRecord(otherAccounts) || !Object.values(otherAccounts).every(isOtherAccount)) return null;
  const categories = parseCategories(body["categories"]);
  const rules = parseAll(body["rules"], parseRules);
  const overrides = parseAll(body["overrides"], parseOverrides);
  const oneOffs = parseAll(body["oneOffs"], parseOneOffs);
  const trips = parseAll(body["trips"], parseTrips);
  const recurring = parseAll(body["recurring"], parseRecurring);
  const pots = parseAll(body["pots"], parsePots);
  const savingsMovements = parseMovements(body["savingsMovements"]);
  const preferences = parsePreferences(body["preferences"]);
  if (
    !categories.ok ||
    rules === null ||
    overrides === null ||
    oneOffs === null ||
    trips === null ||
    recurring === null ||
    pots === null ||
    savingsMovements === null ||
    !preferences.ok
  )
    return null;
  // The server built the transactions; only their being objects is checked here.
  return {
    person,
    lenses,
    transactions: transactions as unknown as Transaction[],
    categories: categories.value,
    rules,
    overrides,
    oneOffs,
    trips,
    recurring,
    pots,
    savingsMovements,
    accountNumbers: accountNumbers as Record<string, string>,
    savingsAccounts,
    closedAccounts,
    otherAccounts: otherAccounts as Record<string, OtherAccount>,
    preferences: preferences.value,
  };
};

const saveJson = (method: "PUT" | "POST", csrf: string, body: unknown): RequestInit => ({
  method,
  headers: { "Content-Type": "application/json", "X-CSRF-Token": csrf },
  body: JSON.stringify(body),
});

const saved = async <T>(
  response: Response | null,
  parse: (document: unknown) => Parsed<T>,
): Promise<SaveResult<T>> => {
  if (response === null) return unavailable;
  if (response.status === 401) return { kind: "signed-out" };
  if (response.status === 404) return { kind: "gone" };
  if (response.status !== 200 && response.status !== 409 && response.status !== 400) {
    return unavailable;
  }
  const body = await readJson(response);
  if (response.status === 200) {
    const parsed = parse(body);
    return parsed.ok ? { kind: "ok", document: parsed.value } : unavailable;
  }
  if (!isRecord(body)) return unavailable;
  if (response.status === 409) {
    const parsed = parse(body["current"]);
    return body["error"] === "stale" && parsed.ok
      ? { kind: "stale", current: parsed.value }
      : unavailable;
  }
  const problems = body["problems"];
  return body["error"] === "invalid" &&
    Array.isArray(problems) &&
    problems.every((problem) => typeof problem === "string")
    ? { kind: "invalid", problems }
    : unavailable;
};

export const makeApi = (
  fetch: Fetch,
): {
  session(): Promise<SessionResult>;
  login(username: string, password: string): Promise<LoginResult>;
  logout(csrf: string): Promise<LogoutResult>;
  data(): Promise<DataResult>;
  saveCategories(
    csrf: string,
    version: number,
    categories: Category[],
  ): Promise<SaveResult<CategoriesDocument>>;
  saveRules(
    csrf: string,
    set: string,
    version: number,
    rules: Rule[],
  ): Promise<SaveResult<RulesDocument>>;
  saveOverrides(
    csrf: string,
    set: string,
    change: OverrideChange,
  ): Promise<SaveResult<OverridesDocument>>;
  saveOneOffs(
    csrf: string,
    set: string,
    change: OneOffChange,
  ): Promise<SaveResult<OneOffsDocument>>;
  saveTrips(csrf: string, set: string, change: TripChange): Promise<SaveResult<TripsDocument>>;
  saveRecurring(
    csrf: string,
    set: string,
    change: RecurringChange,
  ): Promise<SaveResult<RecurringDocument>>;
  savePots(csrf: string, set: string, change: PotsChange): Promise<SaveResult<PotsDocument>>;
  savePreferences(
    csrf: string,
    preferences: PreferencesDocument,
  ): Promise<SaveResult<PreferencesDocument>>;
  // The assets the server's index.html names now, or null when it could not be asked.
  servedAssets(): Promise<string[] | null>;
  // Whether a save is on its way: sent, and its answer not yet read.
  saving(): boolean;
} => {
  let saves = 0;
  const counted = async <T>(save: () => Promise<T>): Promise<T> => {
    saves += 1;
    try {
      return await save();
    } finally {
      saves -= 1;
    }
  };
  return {
    async session() {
      const response = await send(fetch, "/api/session", { method: "GET" });
      if (response === null) return unavailable;
      if (response.status === 401) return { kind: "signed-out" };
      if (response.status !== 200) return unavailable;
      let body: unknown;
      try {
        body = await response.json();
      } catch {
        // A 200 that is not JSON is not the server's answer: unavailable.
        return unavailable;
      }
      if (!isSession(body)) return unavailable;
      const { person, accounts, csrf } = body;
      return { kind: "signed-in", session: { person, accounts, csrf } };
    },

    async login(username, password) {
      const response = await send(fetch, "/api/login", postJson({ username, password }));
      if (response === null) return unavailable;
      if (response.status === 204) return { kind: "ok" };
      if (response.status === 401) return { kind: "refused" };
      if (response.status === 429) {
        return {
          kind: "limited",
          retryAfter: parseRetryAfter(response.headers.get("Retry-After")),
        };
      }
      return unavailable;
    },

    async logout(csrf) {
      const response = await send(fetch, "/api/logout", postJson({}, { "X-CSRF-Token": csrf }));
      if (response === null) return unavailable;
      if (response.status === 204) return { kind: "ok" };
      if (response.status === 401) return { kind: "signed-out" };
      return unavailable;
    },

    async data() {
      const response = await send(fetch, "/api/data", { method: "GET" });
      if (response === null) return unavailable;
      if (response.status === 401) return { kind: "signed-out" };
      if (response.status !== 200) return unavailable;
      const data = parseData(await readJson(response));
      return data === null ? unavailable : { kind: "ok", data };
    },

    saveCategories(csrf, version, categories) {
      return counted(async () => {
        const response = await send(
          fetch,
          "/api/categories",
          saveJson("PUT", csrf, { version, categories }),
        );
        return saved(response, parseCategories);
      });
    },

    saveRules(csrf, set, version, rules) {
      return counted(async () => {
        const response = await send(
          fetch,
          `/api/rules/${encodeURIComponent(set)}`,
          saveJson("PUT", csrf, { version, rules }),
        );
        return saved(response, parseRules);
      });
    },

    saveOverrides(csrf, set, change) {
      return counted(async () => {
        const response = await send(
          fetch,
          `/api/overrides/${encodeURIComponent(set)}`,
          saveJson("POST", csrf, change),
        );
        return saved(response, parseOverrides);
      });
    },

    saveOneOffs(csrf, set, change) {
      return counted(async () => {
        const response = await send(
          fetch,
          `/api/one-offs/${encodeURIComponent(set)}`,
          saveJson("POST", csrf, change),
        );
        return saved(response, parseOneOffs);
      });
    },

    saveTrips(csrf, set, change) {
      return counted(async () => {
        const response = await send(
          fetch,
          `/api/trips/${encodeURIComponent(set)}`,
          saveJson("POST", csrf, change),
        );
        return saved(response, parseTrips);
      });
    },

    saveRecurring(csrf, set, change) {
      return counted(async () => {
        const response = await send(
          fetch,
          `/api/recurring/${encodeURIComponent(set)}`,
          saveJson("POST", csrf, change),
        );
        return saved(response, parseRecurring);
      });
    },

    savePots(csrf, set, change) {
      return counted(async () => {
        const response = await send(
          fetch,
          `/api/pots/${encodeURIComponent(set)}`,
          saveJson("POST", csrf, change),
        );
        return saved(response, parsePots);
      });
    },

    savePreferences(csrf, preferences) {
      return counted(async () => {
        const response = await send(fetch, "/api/preferences", saveJson("PUT", csrf, preferences));
        return saved(response, parsePreferences);
      });
    },

    async servedAssets() {
      // Past the browser's cache too, so the answer is the page the server serves now.
      const response = await send(fetch, "/", { method: "GET", cache: "no-store" });
      if (response === null || !response.ok) return null;
      let html: string;
      try {
        html = await response.text();
      } catch {
        // A body cut off on the way learns nothing; the next check asks again.
        return null;
      }
      return assetsIn(html);
    },

    saving() {
      return saves > 0;
    },
  };
};

// What makeApi returns, for the components that are handed it.
export type Api = ReturnType<typeof makeApi>;

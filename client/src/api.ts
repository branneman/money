export type Session = { person: string; accounts: string[]; csrf: string };

export type SessionResult =
  { kind: "signed-in"; session: Session } | { kind: "signed-out" } | { kind: "unavailable" };

export type LoginResult =
  | { kind: "ok" }
  | { kind: "refused" }
  | { kind: "limited"; retryAfter: number | null }
  | { kind: "unavailable" };

export type LogoutResult = { kind: "ok" } | { kind: "signed-out" } | { kind: "unavailable" };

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

export const makeApi = (
  fetch: Fetch,
): {
  session(): Promise<SessionResult>;
  login(username: string, password: string): Promise<LoginResult>;
  logout(csrf: string): Promise<LogoutResult>;
} => ({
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
});

// What makeApi returns, for the components that are handed it.
export type Api = ReturnType<typeof makeApi>;

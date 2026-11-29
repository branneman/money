import assert from "node:assert/strict";
import { test } from "node:test";
import { makeApi, parseRetryAfter } from "./api.ts";

type Call = { input: unknown; init: RequestInit | undefined };

const fake = (
  answer: () => Promise<Response>,
): { calls: Call[]; fetch: typeof globalThis.fetch } => {
  const calls: Call[] = [];
  const fetch = ((input: unknown, init?: RequestInit) => {
    calls.push({ input, init });
    return answer();
  }) as typeof globalThis.fetch;
  return { calls, fetch };
};

const replying = (status: number, body: unknown = null, headers: Record<string, string> = {}) =>
  fake(() =>
    Promise.resolve(
      new Response(body === null || status === 204 ? null : JSON.stringify(body), {
        status,
        headers,
      }),
    ),
  );

const good = { person: "ana", accounts: ["a", "b"], csrf: "tok" };

test("session sends a same-origin GET with credentials", async () => {
  const world = replying(200, good);
  await makeApi(world.fetch).session();
  assert.equal(world.calls[0]?.input, "/api/session");
  assert.equal(world.calls[0]?.init?.method, "GET");
  assert.equal(world.calls[0]?.init?.credentials, "same-origin");
});

test("session 200 with the right shape is signed in", async () => {
  const result = await makeApi(replying(200, good).fetch).session();
  assert.deepEqual(result, { kind: "signed-in", session: good });
});

test("session 200 with a wrong shape is unavailable", async () => {
  for (const body of [
    { person: "ana", accounts: [] },
    { person: "ana", accounts: [1], csrf: "t" },
    { person: null, accounts: [], csrf: "t" },
  ]) {
    const result = await makeApi(replying(200, body).fetch).session();
    assert.deepEqual(result, { kind: "unavailable" });
  }
});

test("session 200 that is not JSON is unavailable", async () => {
  const world = fake(() => Promise.resolve(new Response("<html>", { status: 200 })));
  assert.deepEqual(await makeApi(world.fetch).session(), {
    kind: "unavailable",
  });
});

test("session 200 with an extra key is still signed in", async () => {
  const result = await makeApi(replying(200, { ...good, extra: 1 }).fetch).session();
  assert.deepEqual(result, { kind: "signed-in", session: good });
});

test("session 401 is signed out and 503 is unavailable", async () => {
  assert.deepEqual(await makeApi(replying(401).fetch).session(), {
    kind: "signed-out",
  });
  assert.deepEqual(await makeApi(replying(503).fetch).session(), {
    kind: "unavailable",
  });
});

test("a fetch that rejects is unavailable", async () => {
  const world = fake(() => Promise.reject(new TypeError("network")));
  const api = makeApi(world.fetch);
  assert.deepEqual(await api.session(), { kind: "unavailable" });
  assert.deepEqual(await api.login("a", "b"), { kind: "unavailable" });
  assert.deepEqual(await api.logout("t"), { kind: "unavailable" });
});

test("login posts exactly username and password as JSON", async () => {
  const world = replying(204);
  await makeApi(world.fetch).login("ana", "pw");
  const init = world.calls[0]?.init;
  assert.equal(world.calls[0]?.input, "/api/login");
  assert.equal(init?.method, "POST");
  assert.equal(init?.credentials, "same-origin");
  const headers = new Headers(init?.headers);
  assert.equal(headers.get("content-type"), "application/json");
  assert.equal(headers.has("x-csrf-token"), false);
  assert.deepEqual(JSON.parse(init?.body as string), {
    username: "ana",
    password: "pw",
  });
});

test("login 204 is ok, 401 is refused", async () => {
  const api = (status: number) => makeApi(replying(status).fetch).login("a", "b");
  assert.deepEqual(await api(204), { kind: "ok" });
  assert.deepEqual(await api(401), { kind: "refused" });
  assert.deepEqual(await api(500), { kind: "unavailable" });
});

test("login 429 carries Retry-After in seconds", async () => {
  const world = replying(429, null, { "Retry-After": "300" });
  assert.deepEqual(await makeApi(world.fetch).login("a", "b"), {
    kind: "limited",
    retryAfter: 300,
  });
});

test("login 429 with Retry-After missing, a date, -5 or 1.5 has retryAfter null", async () => {
  const cases: Record<string, string>[] = [
    {},
    { "Retry-After": "Wed, 21 Oct 2026 07:28:00 GMT" },
    { "Retry-After": "-5" },
    { "Retry-After": "1.5" },
  ];
  for (const headers of cases) {
    const world = replying(429, null, headers);
    assert.deepEqual(await makeApi(world.fetch).login("a", "b"), {
      kind: "limited",
      retryAfter: null,
    });
  }
});

test("parseRetryAfter accepts whole seconds only", () => {
  assert.equal(parseRetryAfter("60"), 60);
  assert.equal(parseRetryAfter(null), null);
  assert.equal(parseRetryAfter(""), null);
});

test("logout posts {} with the CSRF header", async () => {
  const world = replying(204);
  assert.deepEqual(await makeApi(world.fetch).logout("tok"), { kind: "ok" });
  const init = world.calls[0]?.init;
  assert.equal(world.calls[0]?.input, "/api/logout");
  assert.equal(init?.method, "POST");
  assert.equal(init?.credentials, "same-origin");
  const headers = new Headers(init?.headers);
  assert.equal(headers.get("x-csrf-token"), "tok");
  assert.equal(headers.get("content-type"), "application/json");
  assert.deepEqual(JSON.parse(init?.body as string), {});
});

test("logout 401 is signed out and 403 is unavailable", async () => {
  assert.deepEqual(await makeApi(replying(401).fetch).logout("t"), {
    kind: "signed-out",
  });
  assert.deepEqual(await makeApi(replying(403).fetch).logout("t"), {
    kind: "unavailable",
  });
});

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

const emptyData = {
  person: "ana",
  lenses: [{ key: "ana", members: ["ana"], accounts: ["a"] }],
  transactions: [],
  categories: { version: 0, categories: [] },
  rules: { ana: { version: 0, rules: [] } },
  overrides: { ana: { version: 0, overrides: [] } },
  oneOffs: { ana: { version: 0, one_offs: [] } },
  trips: { ana: { version: 0, trips: [] } },
  recurring: { ana: { version: 0, costs: [], dismissed: [] } },
  pots: {
    ana: { version: 0, start: null, pots: [], plans: [], moves: [], draws: [], checks: [] },
  },
  savingsMovements: {},
  accountNumbers: { a: "NL00BNKA0000000001" },
  savingsAccounts: [],
  closedAccounts: ["a"],
  otherAccounts: { b: { owners: ["ben"], number: "NL00BNKA0000000002" } },
  preferences: { version: 2, defaultAccounts: { ana: "a" } },
};

test("data parses a 200", async () => {
  const world = replying(200, emptyData);
  const result = await makeApi(world.fetch).data();
  assert.equal(world.calls[0]?.input, "/api/data");
  assert.equal(result.kind, "ok");
  if (result.kind === "ok") assert.equal(result.data.person, "ana");
  if (result.kind === "ok")
    assert.deepEqual(result.data.accountNumbers, { a: "NL00BNKA0000000001" });
  if (result.kind === "ok")
    assert.deepEqual(result.data.otherAccounts, {
      b: { owners: ["ben"], number: "NL00BNKA0000000002" },
    });
});

test("data with otherAccounts of the wrong shape is unavailable", async () => {
  for (const otherAccounts of [
    { b: { owners: "ben", number: "x" } },
    { b: { owners: [], number: "x" } },
    { b: { owners: ["ben"] } },
  ]) {
    const body = { ...emptyData, otherAccounts };
    assert.deepEqual(await makeApi(replying(200, body).fetch).data(), { kind: "unavailable" });
  }
});

test("data with savingsAccounts that is not a list of keys, or missing, is unavailable", async () => {
  for (const savingsAccounts of [{}, [3], "a"]) {
    const body = { ...emptyData, savingsAccounts };
    assert.deepEqual(await makeApi(replying(200, body).fetch).data(), { kind: "unavailable" });
  }
  const missing: Record<string, unknown> = { ...emptyData };
  delete missing["savingsAccounts"];
  assert.deepEqual(await makeApi(replying(200, missing).fetch).data(), { kind: "unavailable" });
});

test("data parses the closed accounts", async () => {
  const result = await makeApi(replying(200, emptyData).fetch).data();
  assert.equal(result.kind, "ok");
  if (result.kind === "ok") assert.deepEqual(result.data.closedAccounts, ["a"]);
});

test("data with closedAccounts that is not a list of keys, or missing, is unavailable", async () => {
  for (const closedAccounts of [{}, [3], "a"]) {
    const body = { ...emptyData, closedAccounts };
    assert.deepEqual(await makeApi(replying(200, body).fetch).data(), { kind: "unavailable" });
  }
  const missing: Record<string, unknown> = { ...emptyData };
  delete missing["closedAccounts"];
  assert.deepEqual(await makeApi(replying(200, missing).fetch).data(), { kind: "unavailable" });
});

test("data without otherAccounts is unavailable", async () => {
  const missing: Record<string, unknown> = { ...emptyData };
  delete missing["otherAccounts"];
  assert.deepEqual(await makeApi(replying(200, missing).fetch).data(), { kind: "unavailable" });
});

test("data refuses account numbers that are not text, or missing", async () => {
  const notText = { ...emptyData, accountNumbers: { a: 1 } };
  assert.deepEqual(await makeApi(replying(200, notText).fetch).data(), { kind: "unavailable" });
  const missing: Record<string, unknown> = { ...emptyData };
  delete missing["accountNumbers"];
  assert.deepEqual(await makeApi(replying(200, missing).fetch).data(), { kind: "unavailable" });
});

test("data of the wrong shape, a bad document, 401, 503 and a network failure", async () => {
  assert.deepEqual(await makeApi(replying(200, { person: "ana" }).fetch).data(), {
    kind: "unavailable",
  });
  const bad = { ...emptyData, categories: { version: "x" } };
  assert.deepEqual(await makeApi(replying(200, bad).fetch).data(), { kind: "unavailable" });
  assert.deepEqual(await makeApi(replying(401, {}).fetch).data(), { kind: "signed-out" });
  assert.deepEqual(await makeApi(replying(503, {}).fetch).data(), { kind: "unavailable" });
  const down = fake(() => Promise.reject(new TypeError("offline")));
  assert.deepEqual(await makeApi(down.fetch).data(), { kind: "unavailable" });
});

test("data carries the person's preferences, and refuses them missing or misshapen", async () => {
  const result = await makeApi(replying(200, emptyData).fetch).data();
  if (result.kind !== "ok") throw new Error("not ok");
  assert.deepEqual(result.data.preferences, { version: 2, defaultAccounts: { ana: "a" } });
  const bad = { ...emptyData, preferences: { version: 0, defaultAccounts: { ana: 1 } } };
  assert.deepEqual(await makeApi(replying(200, bad).fetch).data(), { kind: "unavailable" });
  const missing: Record<string, unknown> = { ...emptyData };
  delete missing["preferences"];
  assert.deepEqual(await makeApi(replying(200, missing).fetch).data(), { kind: "unavailable" });
});

test("savePreferences sends the whole document by PUT, with the token", async () => {
  const doc = { version: 3, defaultAccounts: { ana: "a" } };
  const world = replying(200, { ...doc, version: 4 });
  const result = await makeApi(world.fetch).savePreferences("tok", doc);
  assert.deepEqual(result, { kind: "ok", document: { ...doc, version: 4 } });
  assert.equal(world.calls[0]?.input, "/api/preferences");
  assert.equal(world.calls[0]?.init?.method, "PUT");
  assert.deepEqual(JSON.parse(world.calls[0]?.init?.body as string), doc);
});

const cats = { version: 1, categories: [] };

test("saveCategories sends a PUT with the token and maps the answers", async () => {
  const world = replying(200, cats);
  const result = await makeApi(world.fetch).saveCategories("tok", 0, []);
  assert.deepEqual(result, { kind: "ok", document: cats });
  assert.equal(world.calls[0]?.input, "/api/categories");
  assert.equal(world.calls[0]?.init?.method, "PUT");
  assert.deepEqual(world.calls[0]?.init?.headers, {
    "Content-Type": "application/json",
    "X-CSRF-Token": "tok",
  });
  assert.deepEqual(JSON.parse(world.calls[0]?.init?.body as string), {
    version: 0,
    categories: [],
  });

  const stale = await makeApi(
    replying(409, { error: "stale", current: cats }).fetch,
  ).saveCategories("tok", 0, []);
  assert.deepEqual(stale, { kind: "stale", current: cats });
  const invalid = await makeApi(
    replying(400, { error: "invalid", problems: ["p"] }).fetch,
  ).saveCategories("tok", 0, []);
  assert.deepEqual(invalid, { kind: "invalid", problems: ["p"] });
  assert.deepEqual(await makeApi(replying(404, {}).fetch).saveCategories("t", 0, []), {
    kind: "gone",
  });
  assert.deepEqual(await makeApi(replying(401, {}).fetch).saveCategories("t", 0, []), {
    kind: "signed-out",
  });
  assert.deepEqual(await makeApi(replying(500, {}).fetch).saveCategories("t", 0, []), {
    kind: "unavailable",
  });
  assert.deepEqual(await makeApi(replying(200, { nope: 1 }).fetch).saveCategories("t", 0, []), {
    kind: "unavailable",
  });
  const down = fake(() => Promise.reject(new TypeError("offline")));
  assert.deepEqual(await makeApi(down.fetch).saveCategories("t", 0, []), { kind: "unavailable" });
});

test("saveRules and saveOverrides encode the set in the path", async () => {
  const rules = replying(200, { version: 1, rules: [] });
  const r = await makeApi(rules.fetch).saveRules("tok", "ana+bo", 0, []);
  assert.equal(r.kind, "ok");
  assert.equal(rules.calls[0]?.input, "/api/rules/ana%2Bbo");
  assert.equal(rules.calls[0]?.init?.method, "PUT");

  const overrides = replying(200, { version: 1, overrides: [] });
  const o = await makeApi(overrides.fetch).saveOverrides("tok", "ana+bo", {
    version: 0,
    set: [],
    clear: [],
  });
  assert.equal(o.kind, "ok");
  assert.equal(overrides.calls[0]?.input, "/api/overrides/ana%2Bbo");
  assert.equal(overrides.calls[0]?.init?.method, "POST");
  assert.deepEqual(JSON.parse(overrides.calls[0]?.init?.body as string), {
    version: 0,
    set: [],
    clear: [],
  });
});

test("data whose one-offs do not parse is unavailable", async () => {
  const body = { ...emptyData, oneOffs: { ana: { version: 0, one_offs: "no" } } };
  assert.deepEqual(await makeApi(replying(200, body).fetch).data(), { kind: "unavailable" });
});

test("data whose trips do not parse is unavailable", async () => {
  const body = { ...emptyData, trips: { ana: { version: 0, trips: "no" } } };
  assert.deepEqual(await makeApi(replying(200, body).fetch).data(), { kind: "unavailable" });
  const without = { ...emptyData, trips: undefined };
  assert.deepEqual(await makeApi(replying(200, without).fetch).data(), { kind: "unavailable" });
});

test("data whose recurring costs do not parse is unavailable", async () => {
  const body = { ...emptyData, recurring: { ana: { version: 0, costs: "no", dismissed: [] } } };
  assert.deepEqual(await makeApi(replying(200, body).fetch).data(), { kind: "unavailable" });
  const without = { ...emptyData, recurring: undefined };
  assert.deepEqual(await makeApi(replying(200, without).fetch).data(), { kind: "unavailable" });
});

test("data whose pots do not parse is unavailable", async () => {
  const pots = { ana: { version: 0, start: null, pots: "no", plans: [], moves: [], draws: [] } };
  assert.deepEqual(await makeApi(replying(200, { ...emptyData, pots }).fetch).data(), {
    kind: "unavailable",
  });
  const without = { ...emptyData, pots: undefined };
  assert.deepEqual(await makeApi(replying(200, without).fetch).data(), { kind: "unavailable" });
});

const movement = {
  date: "2026-10-05",
  amount: 25000,
  ref: { account: "bnka-solo", source: "api", id: "solo-save" },
  other: "bnka-solo",
};

test("data carries the savings movements, by account", async () => {
  const savingsMovements = { s: [movement, { ...movement, amount: -100, other: null }] };
  const result = await makeApi(replying(200, { ...emptyData, savingsMovements }).fetch).data();
  assert.equal(result.kind, "ok");
  if (result.kind === "ok") assert.deepEqual(result.data.savingsMovements, savingsMovements);
});

test("data with savings movements of the wrong shape, or none, is unavailable", async () => {
  for (const savingsMovements of [
    undefined,
    [],
    { s: {} },
    { s: [{ ...movement, date: "2026-10" }] },
    { s: [{ ...movement, amount: 1.5 }] },
    { s: [{ ...movement, amount: "25000" }] },
    { s: [{ ...movement, other: 3 }] },
    { s: [{ ...movement, extra: true }] },
    { s: [{ date: movement.date, amount: 1, ref: movement.ref }] },
    { s: [{ ...movement, ref: { ...movement.ref, source: "bank" } }] },
    { s: [{ ...movement, ref: { ...movement.ref, name: "x" } }] },
    { s: [{ ...movement, ref: { account: "bnka-solo", source: "api" } }] },
  ]) {
    const body = { ...emptyData, savingsMovements };
    assert.deepEqual(
      await makeApi(replying(200, body).fetch).data(),
      { kind: "unavailable" },
      JSON.stringify(savingsMovements),
    );
  }
});

test("savePots posts the change to the set's pots", async () => {
  const document = {
    version: 1,
    start: { date: "2026-10-01", holds: [] },
    pots: [],
    plans: [],
    moves: [],
    draws: [],
    checks: [],
  };
  const world = replying(200, document);
  const change = { version: 0, start: { date: "2026-10-01", holds: [] } };
  const result = await makeApi(world.fetch).savePots("tok", "ana+bo", change);
  assert.deepEqual(result, { kind: "ok", document });
  assert.equal(world.calls[0]?.input, "/api/pots/ana%2Bbo");
  assert.equal(world.calls[0]?.init?.method, "POST");
  assert.deepEqual(JSON.parse(world.calls[0]?.init?.body as string), change);
});

test("saveRecurring posts the change to the set's recurring costs", async () => {
  const document = { version: 1, costs: [], dismissed: [] };
  const world = replying(200, document);
  const change = { version: 0, put: [], remove: [], dismiss: [], restore: ["rd-aaaaaaaa"] };
  const result = await makeApi(world.fetch).saveRecurring("tok", "ana+bo", change);
  assert.deepEqual(result, { kind: "ok", document });
  assert.equal(world.calls[0]?.input, "/api/recurring/ana%2Bbo");
  assert.equal(world.calls[0]?.init?.method, "POST");
  assert.deepEqual(JSON.parse(world.calls[0]?.init?.body as string), change);
});

test("saveTrips posts the change to the set's trips", async () => {
  const document = { version: 1, trips: [] };
  const world = replying(200, document);
  const change = { version: 0, put: [], remove: ["t-aaaaaaaa"] };
  const result = await makeApi(world.fetch).saveTrips("tok", "ana+bo", change);
  assert.deepEqual(result, { kind: "ok", document });
  assert.equal(world.calls[0]?.input, "/api/trips/ana%2Bbo");
  assert.equal(world.calls[0]?.init?.method, "POST");
  assert.deepEqual(JSON.parse(world.calls[0]?.init?.body as string), change);
});

test("saveOneOffs posts the change to the set's one-offs", async () => {
  const document = { version: 1, one_offs: [] };
  const world = replying(200, document);
  const change = { version: 0, set: [], clear: [] };
  const result = await makeApi(world.fetch).saveOneOffs("tok", "ana+bo", change);
  assert.deepEqual(result, { kind: "ok", document });
  assert.equal(world.calls[0]?.input, "/api/one-offs/ana%2Bbo");
  assert.equal(world.calls[0]?.init?.method, "POST");
  assert.deepEqual(JSON.parse(world.calls[0]?.init?.body as string), change);
});

test("data refuses lenses and transactions of the wrong shape", async () => {
  const lens = { ...emptyData, lenses: [{ key: "ana", members: [1], accounts: ["a"] }] };
  assert.deepEqual(await makeApi(replying(200, lens).fetch).data(), { kind: "unavailable" });
  const lens2 = { ...emptyData, lenses: [{ key: "ana", members: ["ana"], accounts: [2] }] };
  assert.deepEqual(await makeApi(replying(200, lens2).fetch).data(), { kind: "unavailable" });
  const tx = {
    ...emptyData,
    transactions: [{ account: "a", source: "api", id: "1", date: "2026-01-01" }],
  };
  assert.deepEqual(await makeApi(replying(200, tx).fetch).data(), { kind: "unavailable" });
  const ok = {
    ...emptyData,
    transactions: [{ account: "a", source: "api", id: "1", date: "2026-01-01", amount: 5 }],
  };
  assert.equal((await makeApi(replying(200, ok).fetch).data()).kind, "ok");
});

test("a 409 whose current fails its parser, a 400 with odd problems, a 200 that is not JSON", async () => {
  const api = (status: number, body: unknown) => makeApi(replying(status, body).fetch);
  assert.deepEqual(
    await api(409, { error: "stale", current: { version: "x" } }).saveCategories("t", 0, []),
    { kind: "unavailable" },
  );
  assert.deepEqual(await api(400, { error: "invalid", problems: [1] }).saveCategories("t", 0, []), {
    kind: "unavailable",
  });
  const notJson = fake(() => Promise.resolve(new Response("nope", { status: 200 })));
  assert.deepEqual(await makeApi(notJson.fetch).saveCategories("t", 0, []), {
    kind: "unavailable",
  });
});

test("saveRules and saveOverrides send the CSRF token", async () => {
  const rules = replying(200, { version: 1, rules: [] });
  await makeApi(rules.fetch).saveRules("tok", "ana", 0, []);
  assert.deepEqual(rules.calls[0]?.init?.headers, {
    "Content-Type": "application/json",
    "X-CSRF-Token": "tok",
  });
  const overrides = replying(200, { version: 1, overrides: [] });
  await makeApi(overrides.fetch).saveOverrides("tok", "ana", { version: 0, set: [], clear: [] });
  assert.deepEqual(overrides.calls[0]?.init?.headers, {
    "Content-Type": "application/json",
    "X-CSRF-Token": "tok",
  });
});

test("saving is true while a save is on its way, and false once it has an answer or failed", async () => {
  let answer: (response: Response) => void = () => undefined;
  const pending = fake(
    () =>
      new Promise<Response>((resolve) => {
        answer = resolve;
      }),
  );
  const api = makeApi(pending.fetch);
  assert.equal(api.saving(), false);
  const save = api.saveRules("tok", "ana", 0, []);
  assert.equal(api.saving(), true);
  answer(new Response(JSON.stringify({ version: 1, rules: [] }), { status: 200 }));
  await save;
  assert.equal(api.saving(), false);

  const down = makeApi(fake(() => Promise.reject(new TypeError("offline"))).fetch);
  await down.savePreferences("tok", { version: 0, defaultAccounts: {} });
  assert.equal(down.saving(), false);
});

test("asking for data is not saving", () => {
  const api = makeApi(fake(() => new Promise<Response>(() => undefined)).fetch);
  void api.data();
  assert.equal(api.saving(), false);
});

const page = (body: BodyInit, status = 200) =>
  fake(() => Promise.resolve(new Response(body, { status })));

test("servedAssets asks for / past every cache, same-origin with credentials", async () => {
  const world = page('<script src="/assets/main-AAAAAAAA.js"></script>');
  await makeApi(world.fetch).servedAssets();
  assert.equal(world.calls[0]?.input, "/");
  assert.equal(world.calls[0]?.init?.method, "GET");
  assert.equal(world.calls[0]?.init?.cache, "no-store");
  assert.equal(world.calls[0]?.init?.credentials, "same-origin");
});

test("servedAssets answers the assets the page names", async () => {
  const world = page(
    '<link href="/assets/main-BBBBBBBB.css"><script src="/assets/main-AAAAAAAA.js"></script>',
  );
  assert.deepEqual(await makeApi(world.fetch).servedAssets(), [
    "/assets/main-AAAAAAAA.js",
    "/assets/main-BBBBBBBB.css",
  ]);
});

test("servedAssets answers null when the server could not be asked", async () => {
  const down = fake(() => Promise.reject(new TypeError("offline")));
  assert.equal(await makeApi(down.fetch).servedAssets(), null);
  assert.equal(await makeApi(page("down", 503).fetch).servedAssets(), null);
  const cut = new ReadableStream({
    start(controller) {
      controller.error(new TypeError("cut"));
    },
  });
  assert.equal(await makeApi(page(cut).fetch).servedAssets(), null);
});

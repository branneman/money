import assert from "node:assert/strict";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, test } from "node:test";

import {
  makeServerWorld,
  PEOPLE,
  savingsConfig,
  savingsRecords,
  worldConfig,
} from "../testing/world.ts";
import type { ServerWorld, WorldResponse } from "../testing/world.ts";

const withWorld = async (run: (world: ServerWorld) => Promise<void>): Promise<void> => {
  const world = await makeServerWorld();
  try {
    await run(world);
  } finally {
    await world.close();
  }
};

// ana and ben share bnka-savings: ana paid into it from bnka-solo, and bnka-shared took from it.
const withSavingsWorld = async (run: (world: ServerWorld) => Promise<void>): Promise<void> => {
  const world = await makeServerWorld({ config: await savingsConfig(), records: savingsRecords() });
  try {
    await run(world);
  } finally {
    await world.close();
  }
};

type Who = { world: ServerWorld; cookie: string; csrf: string };

const signIn = async (world: ServerWorld, person: "ana" | "ben"): Promise<Who> => {
  const { status, cookie } = await world.login(PEOPLE[person].username, PEOPLE[person].password);
  assert.equal(status, 204);
  assert.ok(cookie !== null);
  return { world, cookie, csrf: (await world.session(cookie)).csrf };
};

const send = (
  who: Who,
  method: string,
  path: string,
  body: unknown,
  headers: Record<string, string> = {},
): Promise<WorldResponse> =>
  who.world.request(method, path, {
    headers: {
      Origin: who.world.url,
      "Content-Type": "application/json",
      Cookie: who.cookie,
      "X-CSRF-Token": who.csrf,
      ...headers,
    },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });

const CATEGORIES = [
  { id: "c-aaaaaaaa", name: "Food", description: "", group: "day-to-day" },
  { id: "c-bbbbbbbb", name: "Rent", description: "", group: "fixed-costs" },
];
const rule = (id: string, category = "c-aaaaaaaa", match: object = { direction: "out" }) => ({
  id,
  category,
  match,
});
const ref = (account: string, id: string) => ({ account, source: "api", id });

const putCategories = async (who: Who): Promise<void> => {
  const response = await send(who, "PUT", "/api/categories", {
    version: 0,
    categories: CATEGORIES,
  });
  assert.equal(response.status, 200);
};

const dataOf = async (who: Who) => {
  const response = await who.world.request("GET", "/api/data", {
    headers: { Cookie: who.cookie },
  });
  assert.equal(response.status, 200);
  return JSON.parse(response.body) as {
    categories: { version: number };
    rules: Record<string, { version: number; rules: { id: string }[] }>;
    overrides: Record<
      string,
      { version: number; overrides: { by: string; at: string; transaction: { id: string } }[] }
    >;
    oneOffs: Record<
      string,
      {
        version: number;
        one_offs: { by: string; at: string; note?: string; transaction: { id: string } }[];
      }
    >;
    trips: Record<string, { version: number; trips: { id: string; from: string }[] }>;
    recurring: Record<string, { version: number; costs: { id: string }[]; dismissed: unknown[] }>;
    pots: Record<string, { version: number; pots: { id: string }[]; draws: unknown[] }>;
  };
};

describe("saving documents", { concurrency: true }, () => {
  test("ana saves categories and her rules, and reads them back at version 1", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const saved = await send(ana, "PUT", "/api/rules/ana", {
        version: 0,
        rules: [rule("r-11111111")],
      });
      assert.equal(saved.status, 200);
      assert.equal((JSON.parse(saved.body) as { version: number }).version, 1);
      const data = await dataOf(ana);
      assert.equal(data.categories.version, 1);
      assert.equal(data.rules.ana.version, 1);
      assert.equal(data.rules.ana.rules[0].id, "r-11111111");
    });
  });

  test("sets a person is not in, does not exist or is not a key are all 404", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const ben = await signIn(world, "ben");
      const body = { version: 0, rules: [rule("r-11111111")] };
      assert.equal((await send(ben, "PUT", "/api/rules/ana", body)).status, 404);
      assert.equal((await send(ben, "PUT", "/api/rules/zed", body)).status, 404);
      assert.equal((await send(ben, "PUT", "/api/rules/..%2Fsecret", body)).status, 404);
      assert.equal((await send(ben, "PUT", "/api/rules/%E0%A4%A", body)).status, 404);
      assert.equal((await send(ben, "PUT", "/api/rules/", body)).status, 404);
      const change = { version: 0, set: [], clear: [] };
      assert.equal((await send(ben, "POST", "/api/overrides/ana", change)).status, 404);
      assert.equal((await dataOf(ana)).rules.ana.version, 0);
    });
  });

  test("a save on an old version is 409 with the current document", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      await send(ana, "PUT", "/api/rules/ana", { version: 0, rules: [rule("r-11111111")] });
      const stale = await send(ana, "PUT", "/api/rules/ana", {
        version: 0,
        rules: [rule("r-22222222")],
      });
      assert.equal(stale.status, 409);
      const { error, current } = JSON.parse(stale.body) as {
        error: string;
        current: { version: number; rules: { id: string }[] };
      };
      assert.equal(error, "stale");
      assert.equal(current.version, 1);
      assert.equal(current.rules[0].id, "r-11111111");
    });
  });

  test("an invalid save is 400, and its problems hold nothing from the body", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const shape = await send(ana, "PUT", "/api/rules/ana", {
        version: 0,
        rules: [{ id: "zq-secret-id" }],
      });
      const unknown = await send(ana, "PUT", "/api/rules/ana", {
        version: 0,
        rules: [rule("r-11111111", "c-zzzzzzzz")],
      });
      const outside = await send(ana, "PUT", "/api/rules/ana+ben", {
        version: 0,
        rules: [rule("r-11111111", "c-aaaaaaaa", { accounts: ["bnka-solo"] })],
      });
      for (const response of [shape, unknown, outside]) {
        assert.equal(response.status, 400);
        const parsed = JSON.parse(response.body) as { error: string; problems: string[] };
        assert.equal(parsed.error, "invalid");
        assert.ok(parsed.problems.length > 0);
        assert.equal(response.body.includes("zq-secret-id"), false);
        assert.equal(response.body.includes("c-zzzzzzzz"), false);
        assert.equal(response.body.includes("bnka-solo"), false);
      }
      const removed = await send(ana, "PUT", "/api/categories", { version: 1, categories: [] });
      assert.equal(removed.status, 400);
    });
  });

  test("a 500 KiB body reaches the validators, a 513 KiB one is 413, other routes keep 4 KiB", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const padded = (bytes: number): string => {
        const head = '{"version":0,"rules":[],"x":"';
        return `${head}${"a".repeat(bytes - head.length - 2)}"}`;
      };
      assert.equal((await send(ana, "PUT", "/api/rules/ana", padded(500 * 1024))).status, 400);
      assert.equal((await send(ana, "PUT", "/api/rules/ana", padded(513 * 1024))).status, 413);
      const big = await send(ana, "POST", "/api/logout", `{"x":"${"a".repeat(5 * 1024)}"}`);
      assert.equal(big.status, 413);
    });
  });

  test("a large valid rules body is saved", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const rules = Array.from({ length: 1500 }, (_, index) =>
        rule(`r-${String(index).padStart(8, "0")}`, "c-aaaaaaaa", {
          direction: "out",
          description_contains: ["x".repeat(150)],
        }),
      );
      const body = JSON.stringify({ version: 0, rules });
      assert.ok(body.length > 200 * 1024 && body.length < 500 * 1024, String(body.length));
      assert.equal((await send(ana, "PUT", "/api/rules/ana", body)).status, 200);
    });
  });

  test("an override carries the person and the clock, and cannot reach another set's account", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const ben = await signIn(world, "ben");
      world.clock.advance(1500);
      const set = await send(ben, "POST", "/api/overrides/ana+ben", {
        version: 0,
        set: [{ transaction: ref("bnka-shared", "shared-1"), category: "c-aaaaaaaa" }],
        clear: [],
      });
      assert.equal(set.status, 200);
      const [entry] = (await dataOf(ben)).overrides["ana+ben"].overrides;
      assert.equal(entry.by, "ben");
      assert.equal(entry.at, "2026-11-02T09:00:01Z");
      assert.equal(entry.transaction.id, "shared-1");
      const solo = await send(ana, "POST", "/api/overrides/ana+ben", {
        version: 1,
        set: [{ transaction: ref("bnka-solo", "solo-1"), category: "c-aaaaaaaa" }],
        clear: [],
      });
      assert.equal(solo.status, 400);
      const cleared = await send(ana, "POST", "/api/overrides/ana+ben", {
        version: 1,
        set: [],
        clear: [ref("bnka-shared", "shared-1")],
      });
      assert.equal(cleared.status, 200);
      assert.deepEqual((await dataOf(ana)).overrides["ana+ben"].overrides, []);
    });
  });

  test("a one-off carries the person, the clock and its note, and cannot reach another set's account", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const ben = await signIn(world, "ben");
      world.clock.advance(1500);
      const set = await send(ben, "POST", "/api/one-offs/ana+ben", {
        version: 0,
        set: [{ transaction: ref("bnka-shared", "shared-1"), note: "New washing machine" }],
        clear: [],
      });
      assert.equal(set.status, 200);
      const [entry] = (await dataOf(ben)).oneOffs["ana+ben"].one_offs;
      assert.equal(entry.by, "ben");
      assert.equal(entry.at, "2026-11-02T09:00:01Z");
      assert.equal(entry.note, "New washing machine");
      assert.equal(entry.transaction.id, "shared-1");
      const again = await send(ana, "POST", "/api/one-offs/ana+ben", {
        version: 1,
        set: [{ transaction: ref("bnka-shared", "shared-1") }],
        clear: [],
      });
      assert.equal(again.status, 200);
      const { one_offs: after } = (await dataOf(ana)).oneOffs["ana+ben"];
      assert.equal(after.length, 1);
      assert.equal(after[0].by, "ana");
      assert.equal("note" in after[0], false);
      const solo = await send(ana, "POST", "/api/one-offs/ana+ben", {
        version: 2,
        set: [{ transaction: ref("bnka-solo", "solo-1") }],
        clear: [],
      });
      assert.equal(solo.status, 400);
      const stale = await send(ana, "POST", "/api/one-offs/ana+ben", {
        version: 0,
        set: [],
        clear: [ref("bnka-shared", "shared-1")],
      });
      assert.equal(stale.status, 409);
      assert.equal((JSON.parse(stale.body) as { current: { version: number } }).current.version, 2);
      const cleared = await send(ana, "POST", "/api/one-offs/ana+ben", {
        version: 2,
        set: [],
        clear: [ref("bnka-shared", "shared-1")],
      });
      assert.equal(cleared.status, 200);
      assert.deepEqual((await dataOf(ana)).oneOffs["ana+ben"].one_offs, []);
      const foreign = { version: 0, set: [], clear: [] };
      assert.equal((await send(ben, "POST", "/api/one-offs/ana", foreign)).status, 404);
    });
  });

  test("an override change sent as one-offs is refused and logged as one-offs", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const response = await send(ana, "POST", "/api/one-offs/ana+ben", {
        version: 0,
        set: [{ transaction: ref("bnka-shared", "shared-1"), category: "c-aaaaaaaa" }],
        clear: [],
      });
      assert.equal(response.status, 400);
      assert.deepEqual(
        world.output.filter((line) => line.includes("document kind=one-offs")),
        ["document kind=one-offs outcome=invalid version=0"],
      );
    });
  });

  test("an unreadable one-offs document is 503 and the file is left as it was", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      await mkdir(join(world.appDataDir, "one-offs"));
      const path = join(world.appDataDir, "one-offs", "ana.json");
      await writeFile(path, "{ not json");
      const response = await send(ana, "POST", "/api/one-offs/ana", {
        version: 0,
        set: [],
        clear: [ref("bnka-solo", "solo-1")],
      });
      assert.equal(response.status, 503);
      assert.equal(await readFile(path, "utf8"), "{ not json");
    });
  });

  const trip = (id: string, from: string, to: string, payments: object[] = []) => ({
    id,
    name: "Zqtripname",
    from,
    to,
    category: "c-aaaaaaaa",
    takes_from: [],
    payments,
  });

  test("a trip is saved sorted newest first, and the data carries it for its set only", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const ben = await signIn(world, "ben");
      const saved = await send(ben, "POST", "/api/trips/ana+ben", {
        version: 0,
        put: [
          trip("t-aaaaaaaa", "2026-01-01", "2026-01-10"),
          trip("t-bbbbbbbb", "2026-06-01", "2026-06-10", [ref("bnka-shared", "shared-1")]),
        ],
        remove: [],
      });
      assert.equal(saved.status, 200);
      const document = JSON.parse(saved.body) as { version: number; trips: { id: string }[] };
      assert.equal(document.version, 1);
      assert.deepEqual(
        document.trips.map((t) => t.id),
        ["t-bbbbbbbb", "t-aaaaaaaa"],
      );
      assert.equal((await dataOf(ana)).trips["ana+ben"].version, 1);
      assert.equal((await dataOf(ana)).trips.ana.version, 0);
      const removed = await send(ana, "POST", "/api/trips/ana+ben", {
        version: 1,
        put: [],
        remove: ["t-aaaaaaaa"],
      });
      assert.equal(removed.status, 200);
      assert.equal((await dataOf(ben)).trips["ana+ben"].trips.length, 1);
    });
  });

  test("a trip change that is empty, overlaps, names a foreign account or is stale is refused", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const first = await send(ana, "POST", "/api/trips/ana+ben", {
        version: 0,
        put: [trip("t-aaaaaaaa", "2026-01-01", "2026-01-10")],
        remove: [],
      });
      assert.equal(first.status, 200);
      const overlap = await send(ana, "POST", "/api/trips/ana+ben", {
        version: 1,
        put: [trip("t-bbbbbbbb", "2026-01-10", "2026-01-12")],
        remove: [],
      });
      assert.equal(overlap.status, 400);
      const empty = await send(ana, "POST", "/api/trips/ana+ben", {
        version: 1,
        put: [],
        remove: [],
      });
      assert.equal(empty.status, 400);
      const foreign = await send(ana, "POST", "/api/trips/ana+ben", {
        version: 1,
        put: [trip("t-cccccccc", "2026-03-01", "2026-03-02", [ref("bnka-solo", "solo-1")])],
        remove: [],
      });
      assert.equal(foreign.status, 400);
      const unknown = await send(ana, "POST", "/api/trips/ana+ben", {
        version: 1,
        put: [],
        remove: ["t-dddddddd"],
      });
      assert.equal(unknown.status, 400);
      const stale = await send(ana, "POST", "/api/trips/ana+ben", {
        version: 0,
        put: [trip("t-eeeeeeee", "2026-05-01", "2026-05-02")],
        remove: [],
      });
      assert.equal(stale.status, 409);
      const current = (JSON.parse(stale.body) as { current: { version: number } }).current;
      assert.equal(current.version, 1);
      assert.equal((await send(ana, "POST", "/api/trips/ana+ben", "{", {})).status, 400);
      assert.equal((await send(ana, "POST", "/api/trips/zed", empty)).status, 404);
      assert.deepEqual(
        world.output.filter((line) => line.includes("document kind=trips")),
        [
          "document kind=trips outcome=saved version=1",
          "document kind=trips outcome=invalid version=1",
          "document kind=trips outcome=invalid version=1",
          "document kind=trips outcome=invalid version=1",
          "document kind=trips outcome=invalid version=1",
          "document kind=trips outcome=stale version=1",
        ],
      );
      assert.ok(!world.output.join("\n").includes("Zqtripname"));
    });
  });

  test("a trip save is logged once, with its kind and no name, and ben cannot write ana's set", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      await send(ana, "POST", "/api/trips/ana", {
        version: 0,
        put: [trip("t-aaaaaaaa", "2026-01-01", "2026-01-10")],
        remove: [],
      });
      assert.deepEqual(
        world.output.filter((line) => line.includes("document kind=trips")),
        ["document kind=trips outcome=saved version=1"],
      );
      const ben = await signIn(world, "ben");
      const change = { version: 0, put: [], remove: ["t-aaaaaaaa"] };
      assert.equal((await send(ben, "POST", "/api/trips/ana", change)).status, 404);
      const crossSite = await send(ana, "POST", "/api/trips/ana", change, {
        Origin: "https://elsewhere.example",
      });
      assert.equal(crossSite.status, 403);
      const signedOut = await world.request("POST", "/api/trips/ana", {
        headers: { Origin: world.url, "Content-Type": "application/json" },
        body: JSON.stringify(change),
      });
      assert.equal(signedOut.status, 401);
    });
  });

  test("an unreadable trips document is 503 and the file is left as it was", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      await mkdir(join(world.appDataDir, "trips"));
      const path = join(world.appDataDir, "trips", "ana.json");
      await writeFile(path, "{ not json");
      const response = await send(ana, "POST", "/api/trips/ana", {
        version: 0,
        put: [trip("t-aaaaaaaa", "2026-01-01", "2026-01-10")],
        remove: [],
      });
      assert.equal(response.status, 503);
      assert.equal(await readFile(path, "utf8"), "{ not json");
    });
  });

  const cost = (id: string, of: object, name = "Zqcostname") => ({
    id,
    name,
    of,
    basis: "own",
    own: { amount: 1200, rhythm: "monthly" },
    save: false,
  });
  const change = (put: object[], extra: object = {}) => ({
    version: 0,
    put,
    remove: [],
    dismiss: [],
    restore: [],
    ...extra,
  });

  test("a recurring cost is saved, and the data carries it for its set only", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const ben = await signIn(world, "ben");
      assert.deepEqual((await dataOf(ana)).recurring["ana+ben"], {
        version: 0,
        costs: [],
        dismissed: [],
      });
      const saved = await send(
        ben,
        "POST",
        "/api/recurring/ana+ben",
        change([cost("rc-aaaaaaaa", { series: [ref("bnka-shared", "shared-1")] })], {
          dismiss: [{ id: "rd-aaaaaaaa", of: { category: "c-bbbbbbbb" } }],
        }),
      );
      assert.equal(saved.status, 200);
      const document = JSON.parse(saved.body) as { version: number; costs: { id: string }[] };
      assert.equal(document.version, 1);
      assert.deepEqual(
        document.costs.map((c) => c.id),
        ["rc-aaaaaaaa"],
      );
      assert.equal((await dataOf(ana)).recurring["ana+ben"].version, 1);
      assert.equal((await dataOf(ana)).recurring.ana.version, 0);
      const undone = await send(ana, "POST", "/api/recurring/ana+ben", {
        version: 1,
        put: [],
        remove: ["rc-aaaaaaaa"],
        dismiss: [],
        restore: ["rd-aaaaaaaa"],
      });
      assert.equal(undone.status, 200);
      const after = (await dataOf(ben)).recurring["ana+ben"];
      assert.deepEqual([after.costs.length, after.dismissed.length], [0, 0]);
    });
  });

  test("a recurring change that is empty, foreign, unknown or stale is refused", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const url = "/api/recurring/ana+ben";
      const first = await send(ana, "POST", url, change([cost("rc-aaaaaaaa", { hand: true })]));
      assert.equal(first.status, 200);
      const next = { version: 1 };
      assert.equal((await send(ana, "POST", url, change([], next))).status, 400);
      const foreign = change([cost("rc-bbbbbbbb", { series: [ref("bnka-solo", "solo-1")] })], next);
      assert.equal((await send(ana, "POST", url, foreign)).status, 400);
      const noCategory = change([cost("rc-cccccccc", { category: "c-zzzzzzzz" })], next);
      assert.equal((await send(ana, "POST", url, noCategory)).status, 400);
      const unknown = change([], { version: 1, remove: ["rc-dddddddd"] });
      assert.equal((await send(ana, "POST", url, unknown)).status, 400);
      const stale = await send(ana, "POST", url, change([cost("rc-eeeeeeee", { hand: true })]));
      assert.equal(stale.status, 409);
      const current = (JSON.parse(stale.body) as { current: { version: number } }).current;
      assert.equal(current.version, 1);
      assert.equal((await send(ana, "POST", url, "{", {})).status, 400);
      assert.equal((await send(ana, "POST", "/api/recurring/zed", change([]))).status, 404);
      assert.deepEqual(
        world.output.filter((line) => line.includes("document kind=recurring")),
        [
          "document kind=recurring outcome=saved version=1",
          "document kind=recurring outcome=invalid version=1",
          "document kind=recurring outcome=invalid version=1",
          "document kind=recurring outcome=invalid version=1",
          "document kind=recurring outcome=invalid version=1",
          "document kind=recurring outcome=stale version=1",
        ],
      );
      assert.ok(!world.output.join("\n").includes("Zqcostname"));
    });
  });

  test("a recurring save is logged once, ben cannot write ana's set, and a big body is 413", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      await send(ana, "POST", "/api/recurring/ana", change([cost("rc-aaaaaaaa", { hand: true })]));
      assert.deepEqual(
        world.output.filter((line) => line.includes("document kind=recurring")),
        ["document kind=recurring outcome=saved version=1"],
      );
      const ben = await signIn(world, "ben");
      const body = change([], { version: 0, remove: ["rc-aaaaaaaa"] });
      assert.equal((await send(ben, "POST", "/api/recurring/ana", body)).status, 404);
      const crossSite = await send(ana, "POST", "/api/recurring/ana", body, {
        Origin: "https://elsewhere.example",
      });
      assert.equal(crossSite.status, 403);
      const signedOut = await world.request("POST", "/api/recurring/ana", {
        headers: { Origin: world.url, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.equal(signedOut.status, 401);
      const head = '{"version":0,"put":[],"x":"';
      const huge = `${head}${"a".repeat(513 * 1024 - head.length - 2)}"}`;
      assert.equal((await send(ana, "POST", "/api/recurring/ana", huge)).status, 413);
    });
  });

  test("an unreadable recurring document is 503 and the file is left as it was", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      await mkdir(join(world.appDataDir, "recurring"));
      const path = join(world.appDataDir, "recurring", "ana.json");
      await writeFile(path, "{ not json");
      const response = await send(
        ana,
        "POST",
        "/api/recurring/ana",
        change([cost("rc-aaaaaaaa", { hand: true })]),
      );
      assert.equal(response.status, 503);
      assert.equal(await readFile(path, "utf8"), "{ not json");
    });
  });

  const POT = { id: "pt-aaaaaaaa", name: "Zqpotname", kind: "irregular" };
  const START_POTS = { date: "2026-10-01", holds: [] };
  const take = ref("bnka-shared", "shared-take");
  const drawOf = (of: object, amount: number) => ({
    of,
    from: [{ pot: "pt-aaaaaaaa", amount }],
  });

  test("pots are saved, and the data carries them for their set only", async () => {
    await withSavingsWorld(async (world) => {
      const ana = await signIn(world, "ana");
      const ben = await signIn(world, "ben");
      assert.deepEqual((await dataOf(ana)).pots["ana+ben"], {
        version: 0,
        start: null,
        pots: [],
        plans: [],
        moves: [],
        draws: [],
        checks: [],
      });
      const saved = await send(ben, "POST", "/api/pots/ana+ben", {
        version: 0,
        start: START_POTS,
        put: { pots: [POT], draws: [drawOf(take, 12000)] },
      });
      assert.equal(saved.status, 200);
      const document = JSON.parse(saved.body) as { version: number; draws: unknown[] };
      assert.equal(document.version, 1);
      assert.deepEqual(document.draws, [drawOf(take, 12000)]);
      assert.equal((await dataOf(ana)).pots["ana+ben"].version, 1);
      assert.equal((await dataOf(ana)).pots.ana.version, 0);
      const undone = await send(ana, "POST", "/api/pots/ana+ben", {
        version: 1,
        remove: { draws: [take] },
      });
      assert.equal(undone.status, 200);
      assert.deepEqual((await dataOf(ben)).pots["ana+ben"].draws, []);
    });
  });

  test("a pots save may not put a plan in a month that is past", async () => {
    await withSavingsWorld(async (world) => {
      const ana = await signIn(world, "ana");
      const url = "/api/pots/ana+ben";
      const started = await send(ana, "POST", url, {
        version: 0,
        start: { date: "2026-08-01", holds: [] },
      });
      assert.equal(started.status, 200);
      // The server's clock is in November 2026: October's plan is last month's, September's is past.
      const past = await send(ana, "POST", url, {
        version: 1,
        plan: { from: "2026-09", fill: [] },
      });
      assert.equal(past.status, 400);
      assert.ok(past.body.includes("change.plan: from is a month that is past"));
      const last = await send(ana, "POST", url, {
        version: 1,
        plan: { from: "2026-10", fill: [] },
      });
      assert.equal(last.status, 200);
    });
  });

  test("a pots change that is empty, unknown, stale, not a movement out or short is refused", async () => {
    await withSavingsWorld(async (world) => {
      const ana = await signIn(world, "ana");
      const url = "/api/pots/ana+ben";
      const first = await send(ana, "POST", url, {
        version: 0,
        start: START_POTS,
        put: {
          pots: [POT],
          moves: [
            {
              id: "pm-aaaaaaaa",
              date: "2026-10-02",
              from: null,
              to: "pt-aaaaaaaa",
              amount: 500,
              note: "Zqpotnote",
            },
          ],
        },
      });
      assert.equal(first.status, 200);
      assert.equal((await send(ana, "POST", url, { version: 1 })).status, 400);
      // A movement into the savings account is answered by no pot.
      const into = { version: 1, put: { draws: [drawOf(ref("bnka-solo", "solo-save"), 25000)] } };
      assert.equal((await send(ana, "POST", url, into)).status, 400);
      const notMovement = {
        version: 1,
        put: { draws: [drawOf(ref("bnka-shared", "shared-1"), 1)] },
      };
      assert.equal((await send(ana, "POST", url, notMovement)).status, 400);
      const short = { version: 1, put: { draws: [drawOf(take, 10000)] } };
      const shortAnswer = await send(ana, "POST", url, short);
      assert.equal(shortAnswer.status, 400);
      assert.ok(shortAnswer.body.includes("the shares do not add up to the movement"));
      const unknown = { version: 1, remove: { moves: ["pm-dddddddd"] } };
      assert.equal((await send(ana, "POST", url, unknown)).status, 400);
      const stale = await send(ana, "POST", url, { version: 0, put: { pots: [POT] } });
      assert.equal(stale.status, 409);
      const current = (JSON.parse(stale.body) as { current: { version: number } }).current;
      assert.equal(current.version, 1);
      assert.equal((await send(ana, "POST", url, "{", {})).status, 400);
      assert.equal((await send(ana, "POST", "/api/pots/zed", { version: 0 })).status, 404);
      // ana's own set has no savings account, so it has no pots.
      const solo = await send(ana, "POST", "/api/pots/ana", { version: 0, start: START_POTS });
      assert.equal(solo.status, 400);
      assert.ok(solo.body.includes("the set has no savings account"));
      assert.deepEqual(
        world.output.filter((line) => line.includes("document kind=pots")),
        [
          "document kind=pots outcome=saved version=1",
          "document kind=pots outcome=invalid version=1",
          "document kind=pots outcome=invalid version=1",
          "document kind=pots outcome=invalid version=1",
          "document kind=pots outcome=invalid version=1",
          "document kind=pots outcome=invalid version=1",
          "document kind=pots outcome=stale version=1",
          "document kind=pots outcome=invalid version=0",
        ],
      );
      const printed = world.output.join("\n");
      assert.ok(!printed.includes("Zqpotname") && !printed.includes("Zqpotnote"));
    });
  });

  test("a pots save is logged once, ben cannot write ana's set, and a big body is 413", async () => {
    await withSavingsWorld(async (world) => {
      const ana = await signIn(world, "ana");
      const body = { version: 0, start: START_POTS };
      assert.equal((await send(ana, "POST", "/api/pots/ana+ben", body)).status, 200);
      assert.deepEqual(
        world.output.filter((line) => line.includes("document kind=pots")),
        ["document kind=pots outcome=saved version=1"],
      );
      const ben = await signIn(world, "ben");
      assert.equal((await send(ben, "POST", "/api/pots/ana", body)).status, 404);
      const crossSite = await send(ana, "POST", "/api/pots/ana+ben", body, {
        Origin: "https://elsewhere.example",
      });
      assert.equal(crossSite.status, 403);
      const signedOut = await world.request("POST", "/api/pots/ana+ben", {
        headers: { Origin: world.url, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.equal(signedOut.status, 401);
      const head = '{"version":0,"put":{},"x":"';
      const huge = `${head}${"a".repeat(513 * 1024 - head.length - 2)}"}`;
      assert.equal((await send(ana, "POST", "/api/pots/ana+ben", huge)).status, 413);
    });
  });

  test("an unreadable pots document is 503 and the file is left as it was", async () => {
    await withSavingsWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await mkdir(join(world.appDataDir, "pots"));
      const path = join(world.appDataDir, "pots", "ana+ben.json");
      await writeFile(path, "{ not json");
      const response = await send(ana, "POST", "/api/pots/ana+ben", {
        version: 0,
        start: START_POTS,
      });
      assert.equal(response.status, 503);
      assert.equal(await readFile(path, "utf8"), "{ not json");
    });
  });

  test("a write without the token, with a wrong one, or cross-site is 403", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      const body = { version: 0, categories: CATEGORIES };
      const noToken = await world.request("PUT", "/api/categories", {
        headers: { Origin: world.url, "Content-Type": "application/json", Cookie: ana.cookie },
        body: JSON.stringify(body),
      });
      assert.equal(noToken.status, 403);
      const wrong = await send(ana, "PUT", "/api/categories", body, { "X-CSRF-Token": "nope" });
      assert.equal(wrong.status, 403);
      const cross = await send(ana, "PUT", "/api/categories", body, {
        Origin: "http://evil.example",
      });
      assert.equal(cross.status, 403);
      const anon = await world.request("PUT", "/api/categories", {
        headers: { Origin: world.url, "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      assert.equal(anon.status, 401);
      assert.equal((await dataOf(ana)).categories.version, 0);
    });
  });

  test("a write is checked in order: cross-site, session, body, token, set", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      const huge = `{"x":"${"a".repeat(600 * 1024)}"}`;
      const body = JSON.stringify({ version: 0, rules: [] });
      const anon = (headers: Record<string, string>, sent = huge) =>
        world.request("PUT", "/api/rules/ana", {
          headers: { Origin: world.url, "Content-Type": "application/json", ...headers },
          body: sent,
        });
      // Cross-site comes first, even before the session.
      const cross = await anon({ Origin: "http://evil.example" });
      assert.equal(cross.status, 403);
      // No session: 401, before a byte of the body is read, so the connection is closed.
      const tooLarge = await anon({});
      assert.equal(tooLarge.status, 401);
      assert.equal(tooLarge.headers.connection, "close");
      assert.equal((await anon({ "Content-Type": "text/plain" }, body)).status, 401);
      assert.equal((await anon({ Cookie: `${ana.cookie}x` })).status, 401);
      // A session: the body is next, then the token, then the set.
      const noToken = { "X-CSRF-Token": "nope" };
      assert.equal((await send(ana, "PUT", "/api/rules/ana", huge, noToken)).status, 413);
      assert.equal((await send(ana, "PUT", "/api/rules/ana", "{ nope", noToken)).status, 400);
      assert.equal((await send(ana, "PUT", "/api/rules/zed", body, noToken)).status, 403);
      assert.equal((await send(ana, "PUT", "/api/rules/zed", body)).status, 404);
    });
  });

  test("a shared set is saved through its encoded key, as the client sends it", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const saved = await send(ana, "PUT", "/api/rules/ana%2Bben", {
        version: 0,
        rules: [rule("r-11111111")],
      });
      assert.equal(saved.status, 200);
      assert.equal((await dataOf(ana)).rules["ana+ben"].version, 1);
    });
  });

  test("the 404 for a set of others is the 404 for a set nobody has, headers and all", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const ben = await signIn(world, "ben");
      const body = { version: 0, rules: [rule("r-11111111")] };
      const foreign = await send(ben, "PUT", "/api/rules/ana", body);
      const unknown = await send(ben, "PUT", "/api/rules/zed", body);
      assert.equal(foreign.status, 404);
      // Every header but the date, which is the clock's, not the answer's.
      const comparable = (response: WorldResponse) => ({
        status: response.status,
        body: response.body,
        headers: Object.entries(response.headers).filter(([name]) => name !== "date"),
      });
      assert.deepEqual(comparable(foreign), comparable(unknown));
    });
  });

  test("an override change that names who made it is refused", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const response = await send(ana, "POST", "/api/overrides/ana+ben", {
        version: 0,
        set: [{ transaction: ref("bnka-shared", "shared-1"), category: "c-aaaaaaaa", by: "ben" }],
        clear: [],
      });
      assert.equal(response.status, 400);
      assert.deepEqual((await dataOf(ana)).overrides["ana+ben"].overrides, []);
    });
  });

  test("a refused shape logs one invalid line with the stored version, as the queue does", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      await send(ana, "PUT", "/api/rules/ana", { version: 0, rules: [rule("r-11111111")] });
      const lines = (kind: string) =>
        world.output.filter((line) => line.includes(`document kind=${kind} outcome=invalid`));
      // The shape, refused at the route: rules, overrides and categories.
      assert.equal((await send(ana, "PUT", "/api/rules/ana", { version: 1 })).status, 400);
      assert.equal((await send(ana, "POST", "/api/overrides/ana", { set: [] })).status, 400);
      assert.equal((await send(ana, "PUT", "/api/categories", { version: 1 })).status, 400);
      assert.deepEqual(lines("rules"), ["document kind=rules outcome=invalid version=1"]);
      assert.deepEqual(lines("overrides"), ["document kind=overrides outcome=invalid version=0"]);
      assert.deepEqual(lines("categories"), ["document kind=categories outcome=invalid version=1"]);
      // Refused inside the queue, against the categories: still one line.
      const unknown = await send(ana, "PUT", "/api/rules/ana", {
        version: 1,
        rules: [rule("r-11111111", "c-zzzzzzzz")],
      });
      assert.equal(unknown.status, 400);
      assert.equal(lines("rules").length, 2);
    });
  });

  test("wrong methods are 405, a bad body is 400", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      assert.equal((await send(ana, "POST", "/api/categories", {})).status, 405);
      assert.equal((await send(ana, "PUT", "/api/overrides/ana", {})).status, 405);
      assert.equal((await send(ana, "PUT", "/api/categories", "{ nope")).status, 400);
    });
  });

  test("a set whose account changed hands can still be saved when the old rule is unchanged", async () => {
    await withWorld(async (world) => {
      const base = await worldConfig();
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const old = rule("r-11111111", "c-aaaaaaaa", { accounts: ["bnka-solo"] });
      const first = await send(ana, "PUT", "/api/rules/ana", { version: 0, rules: [old] });
      assert.equal(first.status, 200);
      const config = structuredClone(base);
      config.accounts["bnka-solo"].owners = ["ana", "ben"];
      config.accounts["bnka-other"] = {
        bank: "bnka",
        iban: "NL00BNKA0000000003",
        consent: "alex",
        owners: ["ana"],
      };
      await world.writeConfig(config);
      await dataOf(ana);
      const added = await send(ana, "PUT", "/api/rules/ana", {
        version: 1,
        rules: [old, rule("r-22222222")],
      });
      assert.equal(added.status, 200);
      const fresh = await send(ana, "PUT", "/api/rules/ana", {
        version: 2,
        rules: [
          old,
          rule("r-22222222"),
          rule("r-33333333", "c-aaaaaaaa", { accounts: ["bnka-solo"] }),
        ],
      });
      assert.equal(fresh.status, 400);
    });
  });

  test("a person taken off the set's accounts gets 404 on their next write", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      const ben = await signIn(world, "ben");
      const body = { version: 0, rules: [rule("r-11111111")] };
      assert.equal((await send(ben, "PUT", "/api/rules/ana+ben", body)).status, 200);
      const config = structuredClone(await worldConfig());
      config.accounts["bnka-shared"].owners = ["ana"];
      await world.writeConfig(config);
      const after = await send(ben, "PUT", "/api/rules/ana+ben", { ...body, version: 1 });
      assert.equal(after.status, 404);
    });
  });

  test("an unreadable document is 503 and the file is left as it was", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      await mkdir(join(world.appDataDir, "rules"));
      const path = join(world.appDataDir, "rules", "ana.json");
      await writeFile(path, "{ not json");
      const response = await send(ana, "PUT", "/api/rules/ana", { version: 0, rules: [] });
      assert.equal(response.status, 503);
      assert.equal(await readFile(path, "utf8"), "{ not json");
    });
  });

  test("unreadable categories make a rules save 503", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await writeFile(join(world.appDataDir, "categories.json"), "{ not json");
      const response = await send(ana, "PUT", "/api/rules/ana", { version: 0, rules: [] });
      assert.equal(response.status, 503);
    });
  });

  test("the log names the outcome and no person, set or body", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await putCategories(ana);
      await send(ana, "PUT", "/api/rules/ana", { version: 0, rules: [rule("r-zqzqzqzq")] });
      await send(ana, "PUT", "/api/rules/ana", { version: 0, rules: [] });
      const text = world.output.join("\n");
      assert.ok(text.includes("document kind=rules outcome=saved version=1"));
      assert.ok(text.includes("document kind=rules outcome=stale"));
      assert.ok(text.includes("request method=PUT route=/api/rules/:set status=200"));
      for (const secret of ["ana", "ben", "zqzqzqzq", "Food", "bnka"]) {
        assert.equal(text.includes(secret), false, secret);
      }
    });
  });
});

describe("saving preferences", { concurrency: true }, () => {
  const preferencesOf = async (who: Who) => {
    const response = await who.world.request("GET", "/api/data", {
      headers: { Cookie: who.cookie },
    });
    assert.equal(response.status, 200);
    return (
      JSON.parse(response.body) as {
        preferences: { version: number; defaultAccounts: Record<string, string> };
      }
    ).preferences;
  };

  test("ana saves an account for each of her lenses, and only she reads them back", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      const ben = await signIn(world, "ben");
      assert.deepEqual(await preferencesOf(ana), { version: 0, defaultAccounts: {} });
      const defaultAccounts = { ana: "bnka-solo", "ana+ben": "bnka-shared" };
      const response = await send(ana, "PUT", "/api/preferences", { version: 0, defaultAccounts });
      assert.equal(response.status, 200);
      assert.deepEqual(await preferencesOf(ana), { version: 1, defaultAccounts });
      assert.deepEqual(await preferencesOf(ben), { version: 0, defaultAccounts: {} });
    });
  });

  test("a lens that is not his, or an account not in the lens, is 400 and nothing is saved", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      const ben = await signIn(world, "ben");
      for (const defaultAccounts of [{ ana: "bnka-solo" }, { "ana+ben": "bnka-solo" }]) {
        const response = await send(ben, "PUT", "/api/preferences", {
          version: 0,
          defaultAccounts,
        });
        assert.equal(response.status, 400);
      }
      assert.deepEqual(await preferencesOf(ben), { version: 0, defaultAccounts: {} });
      assert.deepEqual(await preferencesOf(ana), { version: 0, defaultAccounts: {} });
    });
  });

  test("a save on an old version is 409 with the current preferences", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      await send(ana, "PUT", "/api/preferences", {
        version: 0,
        defaultAccounts: { ana: "bnka-solo" },
      });
      const response = await send(ana, "PUT", "/api/preferences", {
        version: 0,
        defaultAccounts: {},
      });
      assert.equal(response.status, 409);
      assert.deepEqual(JSON.parse(response.body), {
        error: "stale",
        current: { version: 1, defaultAccounts: { ana: "bnka-solo" } },
      });
    });
  });

  test("unreadable preferences make the person's data 503, and nobody else's", async () => {
    await withWorld(async (world) => {
      const ana = await signIn(world, "ana");
      const ben = await signIn(world, "ben");
      await mkdir(join(world.appDataDir, "preferences"));
      await writeFile(join(world.appDataDir, "preferences", "ana.json"), "{ not json");
      const data = (who: Who) =>
        world.request("GET", "/api/data", { headers: { Cookie: who.cookie } });
      assert.equal((await data(ana)).status, 503);
      assert.equal((await data(ben)).status, 200);
    });
  });
});

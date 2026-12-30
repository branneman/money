import assert from "node:assert/strict";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { describe, test } from "node:test";
import { gunzipSync } from "node:zlib";

import {
  makeServerWorld,
  PEOPLE,
  savingsConfig,
  savingsRecords,
  worldConfig,
} from "../testing/world.ts";
import type { ServerWorld } from "../testing/world.ts";
import { acceptsGzip } from "./http/compress.ts";

const withWorld = async (run: (world: ServerWorld) => Promise<void>): Promise<void> => {
  const world = await makeServerWorld();
  try {
    await run(world);
  } finally {
    await world.close();
  }
};

const loggedIn = async (world: ServerWorld, person: "ana" | "ben"): Promise<string> => {
  const { status, cookie } = await world.login(PEOPLE[person].username, PEOPLE[person].password);
  assert.equal(status, 204);
  assert.ok(cookie !== null);
  return cookie;
};

const get = (world: ServerWorld, cookie: string, path: string, extra = {}) =>
  world.request("GET", path, { headers: { Cookie: cookie, ...extra } });

type Data = {
  person: string;
  lenses: { key: string; members: string[]; accounts: string[] }[];
  transactions: { account: string }[];
  categories: unknown;
  rules: Record<string, unknown>;
  overrides: Record<string, unknown>;
  oneOffs: Record<string, unknown>;
  trips: Record<string, unknown>;
  recurring: Record<string, unknown>;
  pots: Record<string, unknown>;
  savingsMovements: Record<string, unknown[]>;
  accountNumbers: Record<string, string>;
  savingsAccounts: string[];
  closedAccounts: string[];
  otherAccounts: Record<string, { owners: string[]; number: string }>;
};

const dataOf = async (world: ServerWorld, cookie: string): Promise<Data> => {
  const response = await get(world, cookie, "/api/data");
  assert.equal(response.status, 200);
  return JSON.parse(response.body) as Data;
};

const countOf = (data: Data, account: string): number =>
  data.transactions.filter((transaction) => transaction.account === account).length;

// A rule of the ana+ben set naming bnka-solo's number: it reaches ben, so bnka-solo is seen.
const nameSoloInSharedRules = async (world: ServerWorld): Promise<void> => {
  await mkdir(join(world.appDataDir, "rules"), { recursive: true });
  await writeFile(
    join(world.appDataDir, "rules", "ana+ben.json"),
    JSON.stringify({
      version: 1,
      rules: [
        {
          id: "r-seen0001",
          category: "c-aaaaaaaa",
          match: { counterparty_accounts: ["NL00 BNKA 0000 0000 01"] },
        },
      ],
    }),
  );
};

describe("lenses", { concurrency: true }, () => {
  test("ana's data holds the sets ana and ana+ben, and both accounts' transactions", async () => {
    await withWorld(async (world) => {
      const data = await dataOf(world, await loggedIn(world, "ana"));
      assert.equal(data.person, "ana");
      assert.deepEqual(data.lenses.map((lens) => lens.key).toSorted(), ["ana", "ana+ben"]);
      assert.equal(countOf(data, "bnka-solo"), 3);
      assert.equal(countOf(data, "bnka-shared"), 2);
      assert.equal(data.transactions.length, 5);
      assert.deepEqual(Object.keys(data.rules).toSorted(), ["ana", "ana+ben"]);
      assert.deepEqual(Object.keys(data.overrides).toSorted(), ["ana", "ana+ben"]);
      assert.deepEqual(data.accountNumbers, {
        "bnka-solo": "NL00BNKA0000000001",
        "bnka-shared": "NL00BNKA0000000002",
      });
      assert.deepEqual(data.otherAccounts, {});
    });
  });

  test("ben's data holds only ana+ben, and of ana's set only her account's key, owners and number", async () => {
    await withWorld(async (world) => {
      await nameSoloInSharedRules(world);
      const response = await get(world, await loggedIn(world, "ben"), "/api/data");
      const data = JSON.parse(response.body) as Data;
      assert.deepEqual(
        data.lenses.map((lens) => lens.key),
        ["ana+ben"],
      );
      assert.equal(data.transactions.length, 2);
      assert.equal(countOf(data, "bnka-solo"), 0);
      assert.deepEqual(Object.keys(data.rules), ["ana+ben"]);
      assert.deepEqual(Object.keys(data.overrides), ["ana+ben"]);
      assert.deepEqual(data.accountNumbers, { "bnka-shared": "NL00BNKA0000000002" });
      assert.deepEqual(data.otherAccounts, {
        "bnka-solo": { owners: ["ana"], number: "NL00BNKA0000000001" },
      });
      // The rule above is in ben's own set and spells the number as it likes, so it is left out.
      const elsewhere = JSON.stringify({ ...data, otherAccounts: null, rules: null });
      assert.equal(elsewhere.includes("bnka-solo"), false);
      assert.equal(elsewhere.includes("NL00BNKA0000000001"), false);
    });
  });

  test("an account of ana's that nothing of ben's shows is not sent to ben", async () => {
    await withWorld(async (world) => {
      const data = await dataOf(world, await loggedIn(world, "ben"));
      assert.deepEqual(data.otherAccounts, {});
      assert.equal(JSON.stringify(data).includes("NL00BNKA0000000001"), false);
    });
  });

  test("the savings accounts listed are the person's own lenses' only", async () => {
    await withWorld(async (world) => {
      const config = structuredClone(await worldConfig());
      config.accounts["bnka-solo"].savings = true;
      await world.writeConfig(config);
      const ana = await dataOf(world, await loggedIn(world, "ana"));
      assert.deepEqual(ana.savingsAccounts, ["bnka-solo"]);
      const ben = await dataOf(world, await loggedIn(world, "ben"));
      assert.deepEqual(ben.savingsAccounts, []);
    });
  });

  test("with no savings account the list is empty", async () => {
    await withWorld(async (world) => {
      const data = await dataOf(world, await loggedIn(world, "ana"));
      assert.deepEqual(data.savingsAccounts, []);
    });
  });

  test("the closed accounts listed are the person's own lenses' only", async () => {
    await withWorld(async (world) => {
      const config = structuredClone(await worldConfig());
      config.accounts["bnka-solo"].closed = true;
      await world.writeConfig(config);
      const ana = await dataOf(world, await loggedIn(world, "ana"));
      assert.deepEqual(ana.closedAccounts, ["bnka-solo"]);
      const ben = await dataOf(world, await loggedIn(world, "ben"));
      assert.deepEqual(ben.closedAccounts, []);
    });
  });

  test("with no closed account the list is empty", async () => {
    await withWorld(async (world) => {
      const data = await dataOf(world, await loggedIn(world, "ana"));
      assert.deepEqual(data.closedAccounts, []);
    });
  });

  const EMPTY = { version: 0, start: null, pots: [], plans: [], moves: [], draws: [], checks: [] };
  const deposit = {
    date: "2026-10-05",
    amount: 25000,
    ref: { account: "bnka-solo", source: "api", id: "solo-save" },
    other: "bnka-solo",
  };
  const take = {
    date: "2026-10-20",
    amount: -12000,
    ref: { account: "bnka-shared", source: "api", id: "shared-take" },
    other: "bnka-shared",
  };

  test("ben sees ana's deposit into their savings from her own account, and only that of it", async () => {
    const world = await makeServerWorld({
      config: await savingsConfig(),
      records: savingsRecords(),
    });
    try {
      const ben = await dataOf(world, await loggedIn(world, "ben"));
      assert.deepEqual(ben.savingsAccounts, ["bnka-savings"]);
      assert.deepEqual(ben.savingsMovements, { "bnka-savings": [deposit, take] });
      assert.deepEqual(ben.otherAccounts, {
        "bnka-solo": { owners: ["ana"], number: "NL00BNKA0000000001" },
      });
      assert.equal(countOf(ben, "bnka-solo"), 0);
      assert.deepEqual(ben.pots, { "ana+ben": EMPTY });
      const ana = await dataOf(world, await loggedIn(world, "ana"));
      assert.deepEqual(ana.savingsMovements, { "bnka-savings": [deposit, take] });
      assert.deepEqual(ana.otherAccounts, {});
      assert.deepEqual(ana.pots, { ana: EMPTY, "ana+ben": EMPTY });
    } finally {
      await world.close();
    }
  });

  test("with no savings account there are no movements", async () => {
    await withWorld(async (world) => {
      const data = await dataOf(world, await loggedIn(world, "ana"));
      assert.deepEqual(data.savingsMovements, {});
    });
  });

  test("the answer holds no csrf token", async () => {
    await withWorld(async (world) => {
      const response = await get(world, await loggedIn(world, "ana"), "/api/data");
      assert.equal(response.body.includes("csrf"), false);
    });
  });

  test("with Accept-Encoding gzip the answer is gzipped, and the same once unzipped", async () => {
    await withWorld(async (world) => {
      const ana = await loggedIn(world, "ana");
      const plain = await get(world, ana, "/api/data");
      assert.equal(plain.headers["content-encoding"], undefined);
      assert.equal(plain.headers["vary"], "Accept-Encoding");
      const zipped = await get(world, ana, "/api/data", { "Accept-Encoding": "gzip" });
      assert.equal(zipped.headers["content-encoding"], "gzip");
      assert.equal(zipped.headers["vary"], "Accept-Encoding");
      assert.equal(zipped.headers["cache-control"], "no-store");
      assert.equal(gunzipSync(zipped.bytes).toString("utf8"), plain.body);
      const refused = await get(world, ana, "/api/data", { "Accept-Encoding": "gzip;q=0" });
      assert.equal(refused.headers["content-encoding"], undefined);
    });
  });

  test("acceptsGzip reads the header's q-values, case and lists", () => {
    assert.equal(acceptsGzip(undefined), false);
    assert.equal(acceptsGzip("gzip"), true);
    assert.equal(acceptsGzip("deflate, GZip ; q=0.5"), true);
    assert.equal(acceptsGzip("gzip;q=0"), false);
    assert.equal(acceptsGzip("gzip;q=0.0, *"), false);
    assert.equal(acceptsGzip("*"), true);
    assert.equal(acceptsGzip("*;q=0"), false);
    assert.equal(acceptsGzip("identity"), false);
    assert.equal(acceptsGzip("br"), false);
    assert.equal(acceptsGzip(["br", "gzip"]), true);
  });

  test("the placeholder routes are gone", async () => {
    await withWorld(async (world) => {
      const ana = await loggedIn(world, "ana");
      assert.equal((await get(world, ana, "/api/accounts")).status, 404);
      assert.equal((await get(world, ana, "/api/accounts/bnka-solo")).status, 404);
    });
  });

  test("an unreadable document makes that person's data 503 and no one else's", async () => {
    await withWorld(async (world) => {
      await mkdir(join(world.appDataDir, "rules"));
      await writeFile(join(world.appDataDir, "rules", "ana.json"), "{ not json");
      assert.equal((await get(world, await loggedIn(world, "ana"), "/api/data")).status, 503);
      assert.equal((await get(world, await loggedIn(world, "ben"), "/api/data")).status, 200);
    });
  });

  test("an unreadable one-offs document makes that person's data 503 and no one else's", async () => {
    await withWorld(async (world) => {
      await mkdir(join(world.appDataDir, "one-offs"));
      await writeFile(join(world.appDataDir, "one-offs", "ana.json"), "{ not json");
      assert.equal((await get(world, await loggedIn(world, "ana"), "/api/data")).status, 503);
      assert.equal((await get(world, await loggedIn(world, "ben"), "/api/data")).status, 200);
    });
  });

  test("an unreadable trips document makes that person's data 503 and no one else's", async () => {
    await withWorld(async (world) => {
      await mkdir(join(world.appDataDir, "trips"));
      await writeFile(join(world.appDataDir, "trips", "ana.json"), "{ not json");
      assert.equal((await get(world, await loggedIn(world, "ana"), "/api/data")).status, 503);
      assert.equal((await get(world, await loggedIn(world, "ben"), "/api/data")).status, 200);
    });
  });

  test("an unreadable recurring document makes that person's data 503 and no one else's", async () => {
    await withWorld(async (world) => {
      await mkdir(join(world.appDataDir, "recurring"));
      await writeFile(join(world.appDataDir, "recurring", "ana.json"), "{ not json");
      assert.equal((await get(world, await loggedIn(world, "ana"), "/api/data")).status, 503);
      assert.equal((await get(world, await loggedIn(world, "ben"), "/api/data")).status, 200);
    });
  });

  test("an unreadable pots document makes that person's data 503 and no one else's", async () => {
    await withWorld(async (world) => {
      await mkdir(join(world.appDataDir, "pots"));
      await writeFile(join(world.appDataDir, "pots", "ana.json"), "{ not json");
      assert.equal((await get(world, await loggedIn(world, "ana"), "/api/data")).status, 503);
      assert.equal((await get(world, await loggedIn(world, "ben"), "/api/data")).status, 200);
    });
  });

  test("what ana wrote in her own set is nowhere in ben's data, and bad categories are 503", async () => {
    await withWorld(async (world) => {
      const ana = await loggedIn(world, "ana");
      const { csrf } = await world.session(ana);
      const write = async (method: string, path: string, body: unknown): Promise<void> => {
        const response = await world.request(method, path, {
          headers: {
            Origin: world.url,
            "Content-Type": "application/json",
            Cookie: ana,
            "X-CSRF-Token": csrf,
          },
          body: JSON.stringify(body),
        });
        assert.equal(response.status, 200);
      };
      await write("PUT", "/api/categories", {
        version: 0,
        categories: [{ id: "c-aaaaaaaa", name: "Food", description: "", group: "day-to-day" }],
      });
      await write("PUT", "/api/rules/ana", {
        version: 0,
        rules: [
          {
            id: "r-zqleak01",
            category: "c-aaaaaaaa",
            match: { description_contains: ["zqleakphrase"] },
          },
        ],
      });
      await write("POST", "/api/overrides/ana", {
        version: 0,
        set: [
          {
            transaction: { account: "bnka-solo", source: "api", id: "solo-1" },
            category: "c-aaaaaaaa",
          },
        ],
        clear: [],
      });
      await write("POST", "/api/one-offs/ana", {
        version: 0,
        set: [
          {
            transaction: { account: "bnka-solo", source: "api", id: "solo-1" },
            note: "zqleaknote",
          },
        ],
        clear: [],
      });
      await write("POST", "/api/trips/ana", {
        version: 0,
        put: [
          {
            id: "t-zqleak01",
            name: "Zqleaktrip",
            from: "2026-01-01",
            to: "2026-01-05",
            category: "c-aaaaaaaa",
            takes_from: [],
            payments: [],
          },
        ],
        remove: [],
      });
      await write("POST", "/api/recurring/ana", {
        version: 0,
        put: [
          {
            id: "rc-zqleak01",
            name: "Zqleakcost",
            of: { hand: true },
            basis: "own",
            own: { amount: 1200, rhythm: "monthly" },
            save: false,
          },
        ],
        remove: [],
        dismiss: [],
        restore: [],
      });
      await write("POST", "/api/pots/ana", {
        version: 0,
        put: { pots: [{ id: "pt-zqleak01", name: "Zqleakpot", kind: "own" }] },
      });
      const own = (await get(world, ana, "/api/data")).body;
      assert.ok(own.includes("r-zqleak01") && own.includes("zqleakphrase"));
      assert.ok(own.includes("zqleaknote") && own.includes("Zqleaktrip"));
      assert.ok(own.includes("Zqleakcost") && own.includes("Zqleakpot"));
      const ben = await loggedIn(world, "ben");
      const body = (await get(world, ben, "/api/data")).body;
      // The account's own key is not planted: ben may name it, as `otherAccounts` shows.
      for (const planted of [
        "r-zqleak01",
        "zqleakphrase",
        "solo-1",
        "zqleaknote",
        "Zqleaktrip",
        "Zqleakcost",
        "Zqleakpot",
      ]) {
        assert.equal(body.includes(planted), false, planted);
      }
      await writeFile(join(world.appDataDir, "categories.json"), "{ not json");
      assert.equal((await get(world, ben, "/api/data")).status, 503);
    });
  });

  test("a person taken off an account loses it on the next request, without a new login", async () => {
    await withWorld(async (world) => {
      await nameSoloInSharedRules(world);
      const ben = await loggedIn(world, "ben");
      const before = await dataOf(world, ben);
      assert.equal(before.transactions.length, 2);
      assert.deepEqual(Object.keys(before.otherAccounts), ["bnka-solo"]);
      const config = structuredClone(await worldConfig());
      config.accounts["bnka-shared"].owners = ["ana"];
      await world.writeConfig(config);
      const data = await dataOf(world, ben);
      assert.deepEqual(data.transactions, []);
      assert.deepEqual(data.lenses, []);
      assert.deepEqual((await world.session(ben)).accounts, []);
      assert.deepEqual(data.otherAccounts, {});
    });
  });

  test("the session lists the accounts of each", async () => {
    await withWorld(async (world) => {
      assert.deepEqual((await world.session(await loggedIn(world, "ana"))).accounts, [
        "bnka-shared",
        "bnka-solo",
      ]);
      assert.deepEqual((await world.session(await loggedIn(world, "ben"))).accounts, [
        "bnka-shared",
      ]);
    });
  });
});

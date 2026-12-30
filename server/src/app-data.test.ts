import assert from "node:assert/strict";
import { chmod, mkdir, mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import type { CategoriesDocument, Category } from "@money/shared";

import { makeAppData } from "./app-data.ts";
import { makeLog } from "./log.ts";

type Store = ReturnType<typeof makeAppData>;

const world = async (
  body: (dir: string, lines: string[], store: Store) => Promise<void>,
): Promise<void> => {
  const dir = await mkdtemp(join(tmpdir(), "app-data-"));
  const lines: string[] = [];
  try {
    await body(
      dir,
      lines,
      makeAppData(
        dir,
        makeLog((line) => lines.push(line)),
      ),
    );
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

const category: Category = { id: "c-aaaaaaaa", name: "Food", description: "", group: "day-to-day" };
const withCategory = (current: CategoriesDocument): CategoriesDocument => ({
  ...current,
  categories: [category],
});

test("a missing file reads as the empty document at version 0", async () => {
  await world(async (_dir, _lines, store) => {
    assert.deepEqual(await store.categories(), {
      state: "ok",
      document: { version: 0, categories: [] },
    });
    assert.deepEqual(await store.rules("ann"), {
      state: "ok",
      document: { version: 0, rules: [] },
    });
    assert.deepEqual(await store.overrides("ann+bo"), {
      state: "ok",
      document: { version: 0, overrides: [] },
    });
  });
});

test("a save writes version 1 with mode 0600; a second save based on 0 is stale", async () => {
  await world(async (dir, lines, store) => {
    const saved = await store.save("categories", null, 0, withCategory);
    assert.equal(saved.outcome, "saved");
    if (saved.outcome === "saved") assert.equal(saved.document.version, 1);
    assert.equal(((await stat(join(dir, "categories.json"))).mode & 0o777).toString(8), "600");
    assert.equal(
      (JSON.parse(await readFile(join(dir, "categories.json"), "utf8")) as { version: number })
        .version,
      1,
    );
    const again = await store.save("categories", null, 0, withCategory);
    assert.equal(again.outcome, "stale");
    if (again.outcome === "stale") assert.equal(again.current.version, 1);
    assert.deepEqual(lines, [
      "document kind=categories outcome=saved version=1",
      "document kind=categories outcome=stale version=1",
    ]);
  });
});

test("a read right after a save sees it", async () => {
  await world(async (_dir, _lines, store) => {
    await store.save("categories", null, 0, withCategory);
    const read = await store.categories();
    assert.equal(read.state === "ok" && read.document.version, 1);
    assert.equal(read.state === "ok" && read.document.categories.length, 1);
  });
});

test("rules/ and overrides/ are created on the first save, never above the data dir", async () => {
  await world(async (dir, _lines, store) => {
    const saved = await store.save("rules", "ann", 0, (c) => c);
    assert.equal(saved.outcome, "saved");
    assert.equal(
      (JSON.parse(await readFile(join(dir, "rules", "ann.json"), "utf8")) as { version: number })
        .version,
      1,
    );
    await store.save("overrides", "ann", 0, (c) => c);
    assert.equal((await stat(join(dir, "overrides"))).isDirectory(), true);
  });
  const missing = makeAppData(
    join(tmpdir(), "no-such-dir-xyz", "deeper"),
    makeLog(() => {}),
  );
  await assert.rejects(missing.save("rules", "ann", 0, (c) => c));
});

test("one-offs/ is created on the first save, private, and a missing file is empty", async () => {
  await world(async (dir, lines, store) => {
    assert.deepEqual(await store.oneOffs("ana"), {
      state: "ok",
      document: { version: 0, one_offs: [] },
    });
    const saved = await store.save("one-offs", "ana", 0, (c) => c);
    assert.equal(saved.outcome, "saved");
    assert.equal(saved.outcome === "saved" && saved.document.version, 1);
    assert.equal((await stat(join(dir, "one-offs"))).mode & 0o777, 0o700);
    assert.equal((await stat(join(dir, "one-offs", "ana.json"))).mode & 0o777, 0o600);
    assert.ok(lines.includes("document kind=one-offs outcome=saved version=1"));
  });
});

test("trips/ is created on the first save, private, and a missing file is empty", async () => {
  await world(async (dir, lines, store) => {
    assert.deepEqual(await store.trips("ana"), {
      state: "ok",
      document: { version: 0, trips: [] },
    });
    const saved = await store.save("trips", "ana", 0, (c) => c);
    assert.equal(saved.outcome, "saved");
    assert.equal(saved.outcome === "saved" && saved.document.version, 1);
    assert.equal((await stat(join(dir, "trips"))).mode & 0o777, 0o700);
    assert.equal((await stat(join(dir, "trips", "ana.json"))).mode & 0o777, 0o600);
    assert.ok(lines.includes("document kind=trips outcome=saved version=1"));
  });
});

test("recurring/ is created on the first save, private, and a missing file is empty", async () => {
  await world(async (dir, lines, store) => {
    assert.deepEqual(await store.recurring("ana"), {
      state: "ok",
      document: { version: 0, costs: [], dismissed: [] },
    });
    const saved = await store.save("recurring", "ana", 0, (c) => c);
    assert.equal(saved.outcome, "saved");
    assert.equal(saved.outcome === "saved" && saved.document.version, 1);
    assert.equal((await stat(join(dir, "recurring"))).mode & 0o777, 0o700);
    assert.equal((await stat(join(dir, "recurring", "ana.json"))).mode & 0o777, 0o600);
    assert.ok(lines.includes("document kind=recurring outcome=saved version=1"));
  });
});

test("pots/ is created on the first save, private, and a missing file is empty", async () => {
  await world(async (dir, lines, store) => {
    assert.deepEqual(await store.pots("ana"), {
      state: "ok",
      document: {
        version: 0,
        start: null,
        pots: [],
        plans: [],
        moves: [],
        draws: [],
        checks: [],
      },
    });
    const saved = await store.save("pots", "ana", 0, (c) => c);
    assert.equal(saved.outcome, "saved");
    assert.equal(saved.outcome === "saved" && saved.document.version, 1);
    assert.equal((await stat(join(dir, "pots"))).mode & 0o777, 0o700);
    assert.equal((await stat(join(dir, "pots", "ana.json"))).mode & 0o777, 0o600);
    assert.ok(lines.includes("document kind=pots outcome=saved version=1"));
  });
});

test("an invalid next writes nothing and logs invalid", async () => {
  await world(async (dir, lines, store) => {
    const result = await store.save("categories", null, 0, () => ({ problems: ["bad"] }));
    assert.deepEqual(result, { outcome: "invalid", problems: ["bad"] });
    await assert.rejects(stat(join(dir, "categories.json")));
    assert.deepEqual(lines, ["document kind=categories outcome=invalid version=0"]);
  });
});

test("an unreadable file logs once per change and is never overwritten", async () => {
  await world(async (dir, lines, store) => {
    await mkdir(join(dir, "rules"));
    const path = join(dir, "rules", "ann.json");
    await writeFile(path, "{not json");
    assert.deepEqual(await store.rules("ann"), { state: "unreadable" });
    assert.deepEqual(await store.rules("ann"), { state: "unreadable" });
    assert.deepEqual(await store.save("rules", "ann", 0, (c) => c), { outcome: "unreadable" });
    assert.equal(await readFile(path, "utf8"), "{not json");
    assert.deepEqual(lines, ["document kind=rules unreadable"]);
    await writeFile(path, '{"version":1,"rules":[{"nope":1}]}');
    assert.deepEqual(await store.rules("ann"), { state: "unreadable" });
    assert.equal(lines.length, 2);
  });
});

test("saves started together apply one after the other, and no line holds the key", async () => {
  await world(async (_dir, lines, store) => {
    const results = await Promise.all([
      store.save("rules", "ann+bo", 0, (c) => c),
      store.save("rules", "ann+bo", 0, (c) => c),
      store.save("rules", "ann+bo", 1, (c) => c),
    ]);
    assert.deepEqual(
      results.map((r) => r.outcome),
      ["saved", "stale", "saved"],
    );
    for (const line of lines) assert.doesNotMatch(line, /ann|bo/);
  });
});

test("a set key that is not an owner set key, or a wrong kind of key, throws", async () => {
  await world(async (_dir, _lines, store) => {
    await assert.rejects(store.rules("../x"));
    await assert.rejects(store.save("rules", "../x", 0, (c) => c));
    await assert.rejects(store.save("rules", null, 0, (c) => c));
    await assert.rejects(store.save("categories", "ann", 0, (c) => c));
  });
});

test("a directory that may not be looked into is unreadable, not empty, and is retried", async (t) => {
  if (process.getuid?.() === 0) return t.skip("root can look into any directory");
  await world(async (dir, lines, store) => {
    await mkdir(join(dir, "rules"));
    await writeFile(join(dir, "rules", "ann.json"), '{"version":3,"rules":[]}');
    await chmod(join(dir, "rules"), 0o000);
    try {
      assert.deepEqual(await store.rules("ann"), { state: "unreadable" });
      assert.deepEqual(await store.rules("ann"), { state: "unreadable" });
      assert.deepEqual(await store.save("rules", "ann", 0, (c) => c), { outcome: "unreadable" });
      assert.deepEqual(lines, ["document kind=rules unreadable"]);
    } finally {
      await chmod(join(dir, "rules"), 0o700);
    }
    assert.deepEqual(await store.rules("ann"), {
      state: "ok",
      document: { version: 3, rules: [] },
    });
  });
});

test("a next that throws rejects its own caller, and the next save still succeeds", async () => {
  await world(async (_dir, _lines, store) => {
    await assert.rejects(
      store.save("rules", "ann", 0, () => {
        throw new Error("boom");
      }),
      /boom/,
    );
    assert.equal((await store.save("rules", "ann", 0, (c) => c)).outcome, "saved");
  });
});

test("the created directories are private", async () => {
  await world(async (dir, _lines, store) => {
    await store.save("rules", "ann", 0, (c) => c);
    assert.equal(((await stat(join(dir, "rules"))).mode & 0o777).toString(8), "700");
  });
});

test("a document the parser would refuse is not written", async () => {
  await world(async (dir, lines, store) => {
    const result = await store.save("categories", null, 0, (c) => ({
      ...c,
      categories: [{ id: "nope" } as never],
    }));
    assert.equal(result.outcome, "invalid");
    await assert.rejects(stat(join(dir, "categories.json")));
    assert.deepEqual(lines, ["document kind=categories outcome=invalid version=0"]);
  });
});

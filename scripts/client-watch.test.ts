// The development build, watching: one build into a temporary directory, then stopped.
import assert from "node:assert/strict";
import { mkdtemp, readFile, readdir, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { watchClient } from "../client/build.ts";

test("watchClient resolves once the first build is written, and stops", async () => {
  const outdir = await mkdtemp(join(tmpdir(), "money-client-watch-"));
  const built: string[][] = [];
  try {
    const watcher = await watchClient({ outdir }, (files) => built.push(files));
    await watcher.stop();

    assert.equal(built.length, 1);
    const files = built[0] ?? [];
    assert.ok(files.includes("index.html"));
    assert.ok(files.includes("Hanken-Grotesk-OFL.txt"));
    const html = await readFile(join(outdir, "index.html"), "utf8");
    const references = [...html.matchAll(/\s(?:src|href)="\/([^"]*)"/g)].map((m) => m[1] ?? "");
    assert.equal(references.length, 5);
    for (const reference of references) {
      assert.ok(files.includes(reference), reference);
      assert.ok((await stat(join(outdir, reference))).isFile(), reference);
    }
    const written = await readdir(outdir, { recursive: true, withFileTypes: true });
    const onDisk = written
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name).slice(outdir.length + 1))
      .sort();
    assert.deepEqual(onDisk, files);
  } finally {
    await rm(outdir, { recursive: true, force: true });
  }
});

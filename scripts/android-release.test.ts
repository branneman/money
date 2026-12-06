import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";

import { checkAdvances, manifestFor, parseManifest, versionFromTag } from "./android-release.ts";

const SCRIPT = join(import.meta.dirname, "android-release.ts");
const ABC_SHA256 = "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad";

test("a tag gives the version name and code", () => {
  assert.deepEqual(versionFromTag("android-v1.2.3"), { name: "1.2.3", code: 10203 });
  assert.deepEqual(versionFromTag("android-v1.0.0"), { name: "1.0.0", code: 10000 });
  assert.deepEqual(versionFromTag("android-v12.99.99"), { name: "12.99.99", code: 129999 });
});

test("a tag that almost parses is refused, naming the rule", () => {
  for (const tag of [
    "android-v0.0.0",
    "android-v0.1.0",
    "android-v01.2.3",
    "android-v1.02.3",
    "android-v1.100.0",
    "android-v1.2.100",
    "android-v1.2.3-rc1",
    "android-v1.2",
    "v1.2.3",
    "android-1.2.3",
    "",
  ]) {
    assert.throws(() => versionFromTag(tag), /android-vX\.Y\.Z/, tag);
  }
});

test("the manifest names the release asset of its own tag", () => {
  assert.deepEqual(manifestFor({ name: "1.2.3", code: 10203 }, "a".repeat(64), "branneman/money"), {
    versionCode: 10203,
    versionName: "1.2.3",
    apkUrl: "https://github.com/branneman/money/releases/download/android-v1.2.3/money-1.2.3.apk",
    sha256: "a".repeat(64),
  });
});

test("a manifest that was written reads back, and any other shape is refused", () => {
  const manifest = manifestFor({ name: "1.2.3", code: 10203 }, "a".repeat(64), "branneman/money");
  assert.deepEqual(parseManifest(JSON.stringify(manifest)), manifest);
  assert.throws(() => parseManifest(JSON.stringify({ ...manifest, x: 1 })), /x/);
  const withoutHash = Object.fromEntries(
    Object.entries(manifest).filter(([key]) => key !== "sha256"),
  );
  assert.throws(() => parseManifest(JSON.stringify(withoutHash)), /sha256/);
  assert.throws(
    () => parseManifest(JSON.stringify({ ...manifest, versionCode: "10203" })),
    /versionCode/,
  );
  assert.throws(() => parseManifest("[]"), /JSON object/);
  assert.throws(() => parseManifest("{"), /JSON object/);
});

test("a release must have a higher version code than the one before", () => {
  const previous = manifestFor({ name: "1.2.3", code: 10203 }, "a".repeat(64), "branneman/money");
  checkAdvances(null, { name: "1.0.0", code: 10000 });
  checkAdvances(previous, { name: "1.2.4", code: 10204 });
  assert.throws(() => checkAdvances(previous, { name: "1.2.3", code: 10203 }), /10203/);
  assert.throws(() => checkAdvances(previous, { name: "1.2.2", code: 10202 }), /10203/);
});

test("the command line prints the version, and the manifest with the APK's SHA-256", () => {
  const dir = mkdtempSync(join(tmpdir(), "android-release-"));
  try {
    assert.equal(
      execFileSync(process.execPath, [SCRIPT, "version", "android-v1.2.3"], { encoding: "utf8" }),
      "versionCode=10203\nversionName=1.2.3\n",
    );

    const apk = join(dir, "money.apk");
    writeFileSync(apk, "abc");
    const printed = execFileSync(
      process.execPath,
      [SCRIPT, "manifest", "android-v1.0.0", apk, "branneman/money"],
      { encoding: "utf8" },
    );
    assert.equal(printed.endsWith("}\n"), true);
    assert.equal(parseManifest(printed).sha256, ABC_SHA256);

    const previous = join(dir, "previous.json");
    writeFileSync(previous, printed);
    const stale = spawnSync(
      process.execPath,
      [SCRIPT, "manifest", "android-v1.0.0", apk, "branneman/money", previous],
      { encoding: "utf8" },
    );
    assert.equal(stale.status, 1);
    assert.match(stale.stderr, /10000/);

    const badTag = spawnSync(process.execPath, [SCRIPT, "version", "v1.0.0"], { encoding: "utf8" });
    assert.equal(badTag.status, 1);
    assert.match(badTag.stderr, /android-vX\.Y\.Z/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// The Android release's version and manifest, from its tag. The release workflow runs it:
//
//   node scripts/android-release.ts version <tag>
//   node scripts/android-release.ts manifest <tag> <apk> <owner/repo> [<previous manifest>]
//
// `version` prints versionCode= and versionName= lines for $GITHUB_OUTPUT. `manifest` prints
// android-manifest.json for the APK, after checking that the version advances past the
// previous release's. The app reads that manifest with the same rules
// (android/app/src/main/kotlin/.../update/UpdatePolicy.kt). It imports Node's modules only.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";

export interface AndroidVersion {
  readonly name: string;
  readonly code: number;
}

export interface AndroidManifest {
  readonly versionCode: number;
  readonly versionName: string;
  readonly apkUrl: string;
  readonly sha256: string;
}

const TAG = /^android-v([1-9][0-9]*)\.(0|[1-9][0-9]?)\.(0|[1-9][0-9]?)$/;
const VERSION_NAME = /^[1-9][0-9]*\.(0|[1-9][0-9]?)\.(0|[1-9][0-9]?)$/;
const SHA256 = /^[0-9a-f]{64}$/;
const FIELDS = ["versionCode", "versionName", "apkUrl", "sha256"] as const;

// X.Y.Z as X·10000 + Y·100 + Z, so a later tag always has a higher code.
export const versionFromTag = (tag: string): AndroidVersion => {
  const match = TAG.exec(tag);
  if (match === null) {
    throw new Error(
      `tag ${JSON.stringify(tag)} is not android-vX.Y.Z (no leading zeros, X at least 1, Y and Z at most 99)`,
    );
  }
  const [x, y, z] = [match[1], match[2], match[3]].map(Number) as [number, number, number];
  return { name: `${x}.${y}.${z}`, code: x * 10000 + y * 100 + z };
};

const apkUrlFor = (repository: string, name: string): string =>
  `https://github.com/${repository}/releases/download/android-v${name}/money-${name}.apk`;

export const manifestFor = (
  version: AndroidVersion,
  sha256: string,
  repository: string,
): AndroidManifest => ({
  versionCode: version.code,
  versionName: version.name,
  apkUrl: apkUrlFor(repository, version.name),
  sha256,
});

// The previous release's manifest, read as strictly as the app reads it.
export const parseManifest = (text: string): AndroidManifest => {
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    throw new Error("the manifest is not a JSON object");
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw new Error("the manifest is not a JSON object");
  }
  const record = value as Record<string, unknown>;
  for (const key of Object.keys(record)) {
    if (!(FIELDS as readonly string[]).includes(key)) {
      throw new Error(`the manifest has an unknown field ${key}`);
    }
  }
  for (const field of FIELDS) {
    if (!(field in record)) throw new Error(`the manifest has no ${field}`);
  }
  const { versionCode, versionName, apkUrl, sha256 } = record;
  if (typeof versionCode !== "number" || !Number.isInteger(versionCode) || versionCode <= 0) {
    throw new Error("versionCode is not a positive integer");
  }
  if (typeof versionName !== "string" || !VERSION_NAME.test(versionName)) {
    throw new Error("versionName is not X.Y.Z");
  }
  if (
    typeof apkUrl !== "string" ||
    !apkUrl.endsWith(`/android-v${versionName}/money-${versionName}.apk`)
  ) {
    throw new Error(`apkUrl is not the APK of version ${versionName}`);
  }
  if (typeof sha256 !== "string" || !SHA256.test(sha256)) {
    throw new Error("sha256 is not 64 lowercase hex digits");
  }
  return { versionCode, versionName, apkUrl, sha256 };
};

export const checkAdvances = (previous: AndroidManifest | null, next: AndroidVersion): void => {
  if (previous !== null && next.code <= previous.versionCode) {
    throw new Error(
      `version code ${next.code} (${next.name}) is not above the latest release's ${previous.versionCode} (${previous.versionName})`,
    );
  }
};

const sha256Of = (path: string): string =>
  createHash("sha256").update(readFileSync(path)).digest("hex");

export const main = (args: readonly string[]): string => {
  const [command, tag, apk, repository, previousPath] = args;
  if (command === "version" && tag !== undefined && args.length === 2) {
    const version = versionFromTag(tag);
    return `versionCode=${version.code}\nversionName=${version.name}\n`;
  }
  if (
    command === "manifest" &&
    tag !== undefined &&
    apk !== undefined &&
    repository !== undefined &&
    args.length <= 5
  ) {
    const version = versionFromTag(tag);
    const previous =
      previousPath === undefined ? null : parseManifest(readFileSync(previousPath, "utf8"));
    checkAdvances(previous, version);
    return `${JSON.stringify(manifestFor(version, sha256Of(apk), repository), null, 2)}\n`;
  }
  throw new Error(
    "usage: android-release.ts version <tag> | manifest <tag> <apk> <owner/repo> [<previous manifest>]",
  );
};

if (import.meta.main) {
  try {
    process.stdout.write(main(process.argv.slice(2)));
  } catch (error) {
    process.stderr.write(
      `android-release: ${error instanceof Error ? error.message : String(error)}\n`,
    );
    process.exit(1);
  }
}

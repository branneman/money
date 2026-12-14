import assert from "node:assert/strict";
import { test } from "node:test";

import { chromeArguments, devToolsPort, findChrome } from "./chrome.ts";

const only =
  (...paths: string[]) =>
  (path: string): boolean =>
    paths.includes(path);

test("findChrome takes CHROME_PATH when it is set, and fails if it names no file", () => {
  const env = { CHROME_PATH: "/opt/chrome", PATH: "/usr/bin" };
  assert.equal(findChrome("linux", env, only("/opt/chrome", "/usr/bin/chromium")), "/opt/chrome");
  assert.throws(() => findChrome("linux", env, only("/usr/bin/chromium")), /CHROME_PATH/);
});

test("findChrome prefers the Mac's app, then the commands on the PATH", () => {
  const mac = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
  const env = { PATH: "/usr/local/bin:/usr/bin" };
  assert.equal(findChrome("darwin", env, only(mac, "/usr/bin/chromium")), mac);
  assert.equal(findChrome("linux", env, only(mac, "/usr/bin/chromium")), "/usr/bin/chromium");
  assert.equal(
    findChrome("linux", env, only("/usr/bin/chromium", "/usr/local/bin/google-chrome")),
    "/usr/local/bin/google-chrome",
  );
});

test("findChrome says how to fix it when there is no Chrome", () => {
  assert.throws(() => findChrome("linux", { PATH: "/usr/bin" }, only()), /set CHROME_PATH/);
});

test("chromeArguments is headless on a profile of its own, and drops the sandbox only if asked", () => {
  const sandboxed = chromeArguments("/tmp/profile", true);
  assert.ok(sandboxed.includes("--headless"));
  assert.ok(sandboxed.includes("--user-data-dir=/tmp/profile"));
  assert.ok(sandboxed.includes("--remote-debugging-port=0"));
  assert.ok(!sandboxed.includes("--no-sandbox"));
  assert.ok(chromeArguments("/tmp/profile", false).includes("--no-sandbox"));
});

test("devToolsPort reads the port from the first line, and refuses anything else", () => {
  assert.equal(devToolsPort("51234\n/devtools/browser/abc\n"), 51234);
  assert.throws(() => devToolsPort("\n"), /not a DevTools port/);
  assert.throws(() => devToolsPort("port\n"), /not a DevTools port/);
});

// `npm run demo`: records the demo film over the synthetic fixtures, as money.mp4 and
// money.gif (docs/demo.md). It builds the client, starts the real server over a fresh copy
// of fixtures/app-data under tmp/demo/, drives a headless Chrome through the story, and
// encodes the frames with ffmpeg. An edge script, like scripts/dev.ts: its arithmetic is in
// film.ts and tested; this file is checked by running it.
//
//   node scripts/demo/record.ts [--out <dir>]     default: tmp/demo/out
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join, resolve } from "node:path";
import { parseArgs } from "node:util";

import { buildClient } from "../../client/build.ts";
import { MORNING_AFTER } from "../../fixtures/household.ts";
import { connectCdp } from "./cdp.ts";
import { findChrome, launchChrome } from "./chrome.ts";
import { concatList, gifArguments, mp4Arguments, totalMs } from "./film.ts";
import { makeStage } from "./stage.ts";
import { story } from "./story.ts";

const root = resolve(import.meta.dirname, "..", "..");
const work = join(root, "tmp", "demo");

// The page as the film shows it, in CSS pixels, drawn at twice that for sharp text. The GIF
// is the page's own size; the MP4 keeps the double.
const VIEWPORT = { width: 1024, height: 640 };
const SCALE = 2;

// The morning after the fixtures' last night: their history ends on 6 Oct 2026, and the
// screens date what they show from today, such as this year's totals.
const DEMO_NOW = MORNING_AFTER;

const PERSON = { username: "fx-mila-Qp2w9Lz7", password: "fixture password mila" };

const { values } = parseArgs({ options: { out: { type: "string" } } });
const outDir = resolve(values.out ?? join(work, "out"));

const run = (command: string, args: readonly string[]): void => {
  const done = spawnSync(command, args, { stdio: "inherit" });
  if (done.error !== undefined) throw done.error;
  if (done.status !== 0) throw new Error(`${command} failed with status ${done.status}`);
};

const freePort = (): Promise<number> =>
  new Promise((resolvePort, reject) => {
    const probe = createServer();
    probe.on("error", reject);
    probe.listen(0, "127.0.0.1", () => {
      const address = probe.address();
      if (address === null || typeof address === "string") throw new Error("no port");
      probe.close(() => resolvePort(address.port));
    });
  });

if (spawnSync("ffmpeg", ["-version"]).status !== 0) {
  throw new Error("ffmpeg is not on the PATH, and the film is encoded with it");
}
const chromePath = findChrome(process.platform, process.env, existsSync);

// A fresh start every time, so every run films the same data.
for (const part of ["client", "app-data", "frames", "chrome"]) {
  rmSync(join(work, part), { recursive: true, force: true });
}
const dirs = {
  client: join(work, "client"),
  appData: join(work, "app-data"),
  frames: join(work, "frames"),
  chrome: join(work, "chrome"),
};
for (const dir of [...Object.values(dirs), outDir]) mkdirSync(dir, { recursive: true });

await buildClient({ outdir: dirs.client, mode: "production" });
cpSync(join(root, "fixtures", "app-data"), dirs.appData, { recursive: true });

const port = await freePort();
const env = {
  PATH: process.env.PATH ?? "",
  CONFIG_PATH: join(root, "fixtures", "config.json"),
  DATA_DIR: join(root, "fixtures", "archive"),
  APP_DATA_DIR: dirs.appData,
  CLIENT_DIR: dirs.client,
  PORT: String(port),
  REVISION: "demo",
};
const cli = join(root, "server", "src", "cli.ts");
const secret = spawnSync(process.execPath, [cli, "rotate-session-secret"], {
  env,
  encoding: "utf8",
});
if (secret.status !== 0) throw new Error(`rotate-session-secret failed:\n${secret.stderr}`);

const server = spawn(process.execPath, [cli, "serve"], {
  env,
  stdio: ["ignore", "pipe", "inherit"],
});
await new Promise<void>((serving, reject) => {
  server.on("exit", (code) => reject(new Error(`the server stopped with ${code}`)));
  server.stdout.on("data", (chunk: Buffer) => {
    if (chunk.toString().includes("serving")) serving();
  });
});
const base = `http://localhost:${port}`;

const chrome = await launchChrome(chromePath, dirs.chrome, process.env.CI !== "true");
try {
  const cdp = await connectCdp(chrome.pageUrl);
  await cdp.send("Page.enable");
  await cdp.send("Runtime.enable");
  // The layer the recorder draws on is the page's own DOM, styled inline, which the app's
  // Content Security Policy would refuse.
  await cdp.send("Page.setBypassCSP", { enabled: true });
  await cdp.send("Emulation.setDeviceMetricsOverride", {
    ...VIEWPORT,
    deviceScaleFactor: SCALE,
    mobile: false,
  });
  await cdp.send("Emulation.setTimezoneOverride", { timezoneId: "Europe/Amsterdam" });
  await cdp.send("Emulation.setLocaleOverride", { locale: "en-GB" });
  await cdp.send("Emulation.setEmulatedMedia", {
    features: [
      { name: "prefers-color-scheme", value: "light" },
      { name: "prefers-reduced-motion", value: "reduce" },
    ],
  });
  const pageScript = readFileSync(join(import.meta.dirname, "page.js"), "utf8");
  await cdp.send("Page.addScriptToEvaluateOnNewDocument", {
    source: `const DEMO_NOW = ${DEMO_NOW};\n${pageScript}`,
  });

  const stage = makeStage(cdp, dirs.frames, VIEWPORT);

  // Logged in before the camera rolls: the film starts on the first screen.
  await stage.goto(base);
  await stage.click({ role: "field", name: "Username" });
  await stage.type(PERSON.username);
  await stage.click({ role: "field", name: "Password" });
  await stage.type(PERSON.password);
  await stage.click({ role: "button", name: "Log in" });
  await stage.waitFor({ role: "heading", name: "Inbox" }, 10_000);

  stage.roll();
  await story(stage);

  const frames = stage.frames();
  const list = join(dirs.frames, "film.txt");
  writeFileSync(list, concatList(frames));
  const seconds = totalMs(frames) / 1000;
  console.log(`filmed frames=${frames.length} seconds=${seconds.toFixed(1)}`);

  run("ffmpeg", mp4Arguments(list, join(outDir, "money.mp4"), seconds));
  run("ffmpeg", gifArguments(list, join(outDir, "money.gif"), VIEWPORT.width, seconds));
  console.log(`written ${join(outDir, "money.mp4")} and ${join(outDir, "money.gif")}`);
  cdp.close();
} finally {
  await chrome.stop();
  server.kill();
}

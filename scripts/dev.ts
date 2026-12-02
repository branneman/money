// `npm run dev`: the client, rebuilt on every change, and the real server over the synthetic
// fixtures, restarted by `node --watch` when its code changes. State lives under tmp/dev/.
// An edge script with no test of its own: the by-hand check is `npm run dev`, then
// `curl -si http://localhost:8080/`.
import { spawn, spawnSync } from "node:child_process";
import { cpSync, existsSync, mkdirSync } from "node:fs";
import { join, resolve } from "node:path";

import { watchClient } from "../client/build.ts";
import { SECRET_FILE } from "../server/src/secret.ts";

const root = resolve(import.meta.dirname, "..");
const appDataDir = join(root, "tmp", "dev", "app-data");
const clientDir = join(root, "tmp", "dev", "client");
mkdirSync(appDataDir, { recursive: true });

// Only what the server needs: it refuses to start beside a bank credential, and a
// developer's shell may hold one.
const env = {
  PATH: process.env.PATH ?? "",
  CONFIG_PATH: join(root, "fixtures", "config.json"),
  DATA_DIR: join(root, "fixtures", "archive"),
  APP_DATA_DIR: appDataDir,
  CLIENT_DIR: clientDir,
  PORT: "8080",
  REVISION: "dev",
};

const cli = join(root, "server", "src", "cli.ts");

if (!existsSync(join(appDataDir, SECRET_FILE))) {
  console.log("no session secret yet, making one");
  const made = spawnSync(process.execPath, [cli, "rotate-session-secret"], {
    env,
    stdio: "inherit",
  });
  if (made.status !== 0) process.exit(made.status ?? 1);
}

// A synthetic starting point for the categories and rules, copied once: never over files
// that exist, so what is edited while developing is kept.
if (!existsSync(join(appDataDir, "categories.json"))) {
  console.log("no categories yet, copying the synthetic ones");
  cpSync(join(root, "fixtures", "app-data"), appDataDir, { recursive: true, force: false });
}

let firstBuild = true;
const watcher = await watchClient({ outdir: clientDir }, (files) => {
  console.log(
    firstBuild
      ? `client built files=${files.length}`
      : `client rebuilt files=${files.length}, reload the page`,
  );
  firstBuild = false;
}).catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
});

const server = spawn(process.execPath, ["--watch", cli, "serve"], { env, stdio: "inherit" });

// Ctrl-C reaches this process and the server alike when typed in a terminal; a signal sent
// to this process alone is passed on.
for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.on(signal, () => server.kill(signal));
}

// Stopped by Ctrl-C or a plain kill is a clean stop; any other signal, a crash among them,
// is a failure.
const STOPPED = new Set<NodeJS.Signals>(["SIGINT", "SIGTERM"]);

server.on("exit", (code, signal) => {
  const status = code ?? (signal !== null && STOPPED.has(signal) ? 0 : 1);
  void watcher.stop().finally(() => process.exit(status));
});

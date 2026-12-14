// Finding Chrome, and starting it headless with its DevTools port open, for the recorder.
import { spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { delimiter, join } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";

const MAC_APPS = [
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
  "/Applications/Chromium.app/Contents/MacOS/Chromium",
];
const COMMANDS = ["google-chrome", "google-chrome-stable", "chromium", "chromium-browser"];

// CHROME_PATH when it is set, and nothing else then; otherwise the usual places on a Mac, and
// the usual commands on the PATH.
export const findChrome = (
  platform: NodeJS.Platform,
  env: Readonly<Record<string, string | undefined>>,
  exists: (path: string) => boolean,
): string => {
  const chosen = env.CHROME_PATH;
  if (chosen !== undefined && chosen !== "") {
    if (!exists(chosen)) throw new Error(`CHROME_PATH names no file: ${chosen}`);
    return chosen;
  }
  const onPath = (env.PATH ?? "")
    .split(delimiter)
    .filter((dir) => dir !== "")
    .flatMap((dir) => COMMANDS.map((command) => join(dir, command)));
  const candidates = [...(platform === "darwin" ? MAC_APPS : []), ...onPath];
  const found = candidates.find(exists);
  if (found === undefined) {
    throw new Error("no Chrome or Chromium found: install one, or set CHROME_PATH to it");
  }
  return found;
};

// Headless, with no first-run screens, no scrollbars in the picture, sRGB colours, and the
// DevTools port chosen by Chrome and written into the profile. The sandbox is left out only
// where it cannot start, as on a CI runner whose kernel refuses it the namespaces it needs.
export const chromeArguments = (userDataDir: string, sandbox: boolean): string[] => [
  "--headless",
  "--remote-debugging-port=0",
  `--user-data-dir=${userDataDir}`,
  "--no-first-run",
  "--no-default-browser-check",
  "--disable-extensions",
  "--disable-background-networking",
  "--disable-sync",
  "--mute-audio",
  "--hide-scrollbars",
  "--disable-smooth-scrolling",
  "--force-color-profile=srgb",
  "--font-render-hinting=none",
  ...(sandbox ? [] : ["--no-sandbox"]),
  "about:blank",
];

// The DevTools port, from the file Chrome writes once it listens: the port on its first line.
export const devToolsPort = (text: string): number => {
  const port = Number(text.split("\n")[0]);
  if (!Number.isInteger(port) || port <= 0) throw new Error(`not a DevTools port: ${text}`);
  return port;
};

export type Chrome = { readonly pageUrl: string; stop: () => Promise<void> };

export const launchChrome = async (
  path: string,
  userDataDir: string,
  sandbox: boolean,
): Promise<Chrome> => {
  const child = spawn(path, chromeArguments(userDataDir, sandbox), {
    stdio: ["ignore", "ignore", "pipe"],
  });
  let stderr = "";
  child.stderr.on("data", (chunk: Buffer) => (stderr += chunk.toString()));
  const exited = new Promise<void>((resolve) => child.on("exit", () => resolve()));

  const portFile = join(userDataDir, "DevToolsActivePort");
  let port: number | undefined;
  for (let waited = 0; port === undefined; waited += 100) {
    if (child.exitCode !== null) throw new Error(`Chrome stopped as it started:\n${stderr}`);
    if (waited > 20_000) {
      child.kill();
      throw new Error(`Chrome opened no DevTools port within 20 s:\n${stderr}`);
    }
    if (existsSync(portFile)) port = devToolsPort(readFileSync(portFile, "utf8"));
    else await sleep(100);
  }

  const response = await fetch(`http://127.0.0.1:${port}/json/new?about:blank`, { method: "PUT" });
  if (!response.ok) throw new Error(`Chrome refused a new page: ${response.status}`);
  const target: unknown = await response.json();
  if (
    typeof target !== "object" ||
    target === null ||
    !("webSocketDebuggerUrl" in target) ||
    typeof target.webSocketDebuggerUrl !== "string"
  ) {
    throw new Error("Chrome's new page has no webSocketDebuggerUrl");
  }

  return {
    pageUrl: target.webSocketDebuggerUrl,
    stop: async () => {
      child.kill();
      await exited;
    },
  };
};

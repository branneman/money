// The client's build: esbuild over the app, with the icon beside it, and the pre-paint theme
// script, and then an index.html that names what it wrote. Run directly, it builds in production mode:
//
//   node client/build.ts <outdir>
//
// This file runs in Node, and scripts/ imports it, so the root tsconfig checks it too: it
// uses no DOM types, and its relative imports end in .ts.
import { copyFile, mkdir, readFile, readdir, rename, rm, writeFile } from "node:fs/promises";
import { dirname, isAbsolute, join, parse, relative, resolve, sep } from "node:path";

import { build, context, formatMessages } from "esbuild";
import type { BuildOptions, BuildResult, Message, Metafile, OutputFile, Plugin } from "esbuild";

import { copy } from "./src/copy.ts";

export type Mode = "production" | "development";

// Paths relative to the output directory, each a file directly under assets/.
export type IndexAssets = {
  script: string;
  style: string;
  boot: string;
  font: string;
  icon: string;
};

const CLIENT = import.meta.dirname;
const REPO = dirname(CLIENT);
const SRC = join(CLIENT, "src");
const LICENCE = join(SRC, "fonts", "OFL.txt");
const LICENCE_NAME = "Hanken-Grotesk-OFL.txt";
const ASSETS = "assets";

// As esbuild's metafile names them: relative to CLIENT, its working directory.
const MAIN_ENTRY = "src/main.tsx";
const BOOT_ENTRY = "src/theme/boot.ts";
const FONT_SOURCE = "src/fonts/HankenGrotesk-latin.woff2";
const ICON_ENTRY = "src/icon.svg";

// --- index.html --------------------------------------------------------------------------

const ASSET_PATH = /^assets\/[A-Za-z0-9_-]+(?:\.[A-Za-z0-9]+)+$/;

// Root-relative, so a client-side route such as /a/b still loads /assets/…, and of this
// origin by construction: no scheme and no host.
const hrefOf = (name: keyof IndexAssets, path: string): string => {
  if (!ASSET_PATH.test(path)) {
    throw new Error(
      `index.html's ${name} must be a file directly under assets/, not ${JSON.stringify(path)}`,
    );
  }
  return `/${path}`;
};

// No inline script, no <style> and no style attribute: the CSP allows neither.
export const renderIndexHtml = (assets: IndexAssets): string => {
  const boot = hrefOf("boot", assets.boot);
  const font = hrefOf("font", assets.font);
  const style = hrefOf("style", assets.style);
  const script = hrefOf("script", assets.script);
  const icon = hrefOf("icon", assets.icon);
  return [
    "<!doctype html>",
    '<html lang="en-GB">',
    "  <head>",
    '    <meta charset="utf-8">',
    '    <meta name="viewport" content="width=device-width, initial-scale=1">',
    '    <meta name="color-scheme" content="light dark">',
    `    <title>${copy.name}</title>`,
    // Classic and blocking, before the stylesheet, so the theme is set before first paint.
    `    <script src="${boot}"></script>`,
    // A font is fetched anonymously, so the preload needs crossorigin to be the same fetch.
    `    <link rel="preload" href="${font}" as="font" type="font/woff2" crossorigin>`,
    `    <link rel="stylesheet" href="${style}">`,
    // Named, so the browser does not also ask for /favicon.ico.
    `    <link rel="icon" href="${icon}" type="image/svg+xml">`,
    "  </head>",
    "  <body>",
    '    <div id="root"></div>',
    `    <script type="module" src="${script}"></script>`,
    `    <noscript>${copy.noscript}</noscript>`,
    "  </body>",
    "</html>",
    "",
  ].join("\n");
};

// --- the output directory ----------------------------------------------------------------

const within = (parent: string, path: string): boolean =>
  path === parent || path.startsWith(parent + sep);

// Why emptying outdir would be a disaster, or null when it would not.
export const outdirRefusal = (outdir: string): string | null => {
  const path = resolve(outdir);
  if (parse(path).root === path) return `refusing to empty ${path}: it is a filesystem root`;
  if (within(path, REPO)) return `refusing to empty ${path}: it holds the repository`;
  if (within(path, SRC) || within(SRC, path)) {
    return `refusing to empty ${path}: it holds or is the client's sources`;
  }
  return null;
};

// What a build leaves at the top of outdir: index.html and Hanken-Grotesk-OFL.txt as files, assets/
// as a directory, and the temporary index.html if a build stopped between its two steps.
const BUILD_FILES: ReadonlySet<string> = new Set(["index.html", LICENCE_NAME, ".index.html.tmp"]);

// The entries of outdir that no build writes, sorted, a directory with a trailing slash.
// What is inside assets/ is not judged: whatever it holds, a build put it there.
export const unexpectedEntries = (
  entries: readonly { name: string; directory: boolean }[],
): string[] =>
  entries
    .filter(({ name, directory }) => (directory ? name !== ASSETS : !BUILD_FILES.has(name)))
    .map(({ name, directory }) => (directory ? `${name}/` : name))
    .sort();

// Every file under assets/ that the current build did not write.
export const staleAssets = (present: readonly string[], kept: ReadonlySet<string>): string[] =>
  present.filter((file) => file.startsWith(`${ASSETS}/`) && !kept.has(file)).sort();

// The path of a file inside root, with forward slashes; anything outside root is an error.
const insideOf = (root: string, path: string): string => {
  const inside = relative(root, path);
  if (inside === "" || inside.startsWith("..") || isAbsolute(inside)) {
    throw new Error(`the build would write ${path}, outside ${root}`);
  }
  return inside.split(sep).join("/");
};

// Empties outdir, only when it is missing, empty, or holds nothing but what a build writes,
// so a mistyped path is refused before anything in it is touched. The refusals of
// outdirRefusal are a second line behind that one.
const prepare = async (outdir: string): Promise<string> => {
  const root = resolve(outdir);
  const refusal = outdirRefusal(root);
  if (refusal !== null) throw new Error(refusal);
  await mkdir(root, { recursive: true });
  const entries = await readdir(root, { withFileTypes: true });
  const unexpected = unexpectedEntries(
    entries.map((entry) => ({ name: entry.name, directory: entry.isDirectory() })),
  );
  if (unexpected.length > 0) {
    throw new Error(
      `refusing to empty ${root}: it holds what no build writes: ${unexpected.join(", ")}`,
    );
  }
  for (const entry of entries) {
    await rm(join(root, entry.name), { recursive: true });
  }
  return root;
};

const listFiles = async (root: string): Promise<string[]> => {
  const entries = await readdir(root, { recursive: true, withFileTypes: true });
  return entries
    .filter((entry) => entry.isFile())
    .map((entry) => insideOf(root, join(entry.parentPath, entry.name)))
    .sort();
};

// The bytes of the file at path, or null when there is none.
const bytesAt = async (path: string): Promise<Uint8Array | null> => {
  try {
    return await readFile(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
};

// A file already there with the same bytes is left alone: in watch mode the server may be
// reading it, and rewriting truncates it first. A hashed name nearly always means the same
// bytes, but a source map is named after its script rather than its own content, so the
// bytes are compared instead of the name trusted.
export const writeOutputs = async (
  root: string,
  files: readonly Pick<OutputFile, "path" | "contents">[],
): Promise<void> => {
  for (const file of files) {
    insideOf(root, file.path);
    const present = await bytesAt(file.path);
    if (present !== null && Buffer.compare(present, file.contents) === 0) continue;
    await mkdir(dirname(file.path), { recursive: true });
    await writeFile(file.path, file.contents);
  }
};

// Whole or not at all: the server may be reading it. A dotfile, so it is never served.
const writeIndex = async (root: string, html: string): Promise<void> => {
  const temporary = join(root, ".index.html.tmp");
  await writeFile(temporary, html);
  await rename(temporary, join(root, "index.html"));
};

// --- esbuild -----------------------------------------------------------------------------

type Built = { outputFiles: OutputFile[]; metafile: Metafile };

// For the development build only: JavaScript that shifts the page's clock to nowMs and lets
// it run on from there, the same shift the demo recorder makes (scripts/demo/page.js). A
// `new Date()` with no arguments and Date.now() read the shifted clock; every other use of
// Date is the real one.
export const pinnedClock = (nowMs: number): string =>
  `/* pinned clock */
(() => {
  const RealDate = Date;
  const offset = ${JSON.stringify(nowMs)} - RealDate.now();
  class PinnedDate extends RealDate {
    constructor(...args) {
      if (args.length === 0) super(RealDate.now() + offset);
      else super(...args);
    }
    static now() {
      return RealDate.now() + offset;
    }
  }
  window.Date = PinnedDate;
})();
`;

const optionsOf = (
  root: string,
  mode: Mode,
  pinnedNow: number | undefined,
): { main: BuildOptions; boot: BuildOptions } => {
  const common: BuildOptions = {
    absWorkingDir: CLIENT,
    outdir: root,
    bundle: true,
    minify: mode === "production",
    sourcemap: "linked",
    entryNames: `${ASSETS}/[name]-[hash]`,
    assetNames: `${ASSETS}/[name]-[hash]`,
    loader: { ".woff2": "file", ".svg": "copy" },
    jsx: "automatic",
    define: { "process.env.NODE_ENV": JSON.stringify(mode) },
    metafile: true,
    write: false,
    logLevel: "silent",
  };
  return {
    // The icon is an entry of its own, copied under a hashed name like everything else.
    main: {
      ...common,
      entryPoints: [MAIN_ENTRY, ICON_ENTRY],
      format: "esm",
      ...(pinnedNow === undefined ? {} : { banner: { js: pinnedClock(pinnedNow) } }),
    },
    boot: { ...common, entryPoints: [BOOT_ENTRY], format: "iife" },
  };
};

const builtOf = (result: BuildResult): Built => {
  if (result.outputFiles === undefined || result.metafile === undefined) {
    throw new Error("esbuild returned no output files or no metafile");
  }
  return { outputFiles: result.outputFiles, metafile: result.metafile };
};

const formatted = async (messages: Message[], kind: "error" | "warning"): Promise<string> =>
  (await formatMessages(messages, { kind })).join("");

const assetsOf = (root: string, main: Metafile, boot: Metafile): IndexAssets => {
  const outputsOf = (metafile: Metafile) =>
    Object.entries(metafile.outputs).map(([path, output]) => ({
      path: insideOf(root, resolve(CLIENT, path)),
      output,
    }));
  const only = <T>(found: T[], what: string): T => {
    const [one] = found;
    if (found.length !== 1 || one === undefined) {
      throw new Error(`the build wrote ${found.length} ${what}, not one`);
    }
    return one;
  };

  const script = only(
    outputsOf(main).filter(
      ({ path, output }) => output.entryPoint === MAIN_ENTRY && path.endsWith(".js"),
    ),
    "app scripts",
  );
  const cssBundle = script.output.cssBundle;
  if (cssBundle === undefined) throw new Error("the build wrote no stylesheet for the app");
  const bootScript = only(
    outputsOf(boot).filter(
      ({ path, output }) => output.entryPoint === BOOT_ENTRY && path.endsWith(".js"),
    ),
    "boot scripts",
  );
  const font = only(
    outputsOf(main).filter(
      ({ path, output }) => path.endsWith(".woff2") && Object.hasOwn(output.inputs, FONT_SOURCE),
    ),
    "copies of the font",
  );
  const icon = only(
    outputsOf(main).filter(
      ({ path, output }) => output.entryPoint === ICON_ENTRY && path.endsWith(".svg"),
    ),
    "icons",
  );
  return {
    script: script.path,
    style: insideOf(root, resolve(CLIENT, cssBundle)),
    boot: bootScript.path,
    font: font.path,
    icon: icon.path,
  };
};

const buildOnce = async (options: BuildOptions): Promise<Built> => {
  const result = await build(options);
  if (result.warnings.length > 0) {
    throw new Error(`the client's build warned:\n${await formatted(result.warnings, "warning")}`);
  }
  return builtOf(result);
};

// Empties outdir, then writes assets/…, Hanken-Grotesk-OFL.txt and, last, index.html. Fails on any
// warning as well as any error.
export const buildClient = async (options: {
  outdir: string;
  mode: Mode;
}): Promise<{ files: string[] }> => {
  const root = await prepare(options.outdir);
  const { main, boot } = optionsOf(root, options.mode, undefined);
  const [app, theme] = await Promise.all([buildOnce(main), buildOnce(boot)]);
  await writeOutputs(root, [...app.outputFiles, ...theme.outputFiles]);
  await copyFile(LICENCE, join(root, LICENCE_NAME));
  await writeIndex(root, renderIndexHtml(assetsOf(root, app.metafile, theme.metafile)));
  return { files: await listFiles(root) };
};

// Development mode, rebuilding on every change. The promise resolves once the first build
// is written, and rejects if it fails; onBuilt runs after every build, the first included.
// After a rebuild the new files are written first, then index.html, and only then are the
// files under assets/ that no current output names removed, so a page loaded at any moment
// finds what it names. A later build's errors and warnings are printed, and the last good
// build stays in place. With pinnedNow, the page's clock reads that instant, in ms.
export const watchClient = async (
  options: { outdir: string; pinnedNow?: number },
  onBuilt: (files: string[]) => void,
): Promise<{ stop(): Promise<void> }> => {
  const root = await prepare(options.outdir);
  await copyFile(LICENCE, join(root, LICENCE_NAME));

  const latest: { main?: Built; boot?: Built } = {};
  const first = Promise.withResolvers<void>();
  let published = false;
  // One build's results are written at a time: the two builds share assets/.
  let queue: Promise<void> = Promise.resolve();

  const publish = async (name: "main" | "boot", result: BuildResult): Promise<void> => {
    if (result.warnings.length > 0) console.error(await formatted(result.warnings, "warning"));
    if (result.errors.length > 0) throw new Error(await formatted(result.errors, "error"));
    const built = builtOf(result);
    await writeOutputs(root, built.outputFiles);
    latest[name] = built;
    if (latest.main === undefined || latest.boot === undefined) return;

    await writeIndex(
      root,
      renderIndexHtml(assetsOf(root, latest.main.metafile, latest.boot.metafile)),
    );
    const kept = new Set(
      [...latest.main.outputFiles, ...latest.boot.outputFiles].map((file) =>
        insideOf(root, file.path),
      ),
    );
    for (const stale of staleAssets(await listFiles(root), kept)) await rm(join(root, stale));
    const files = await listFiles(root);
    published = true;
    first.resolve();
    onBuilt(files);
  };

  const publishing = (name: "main" | "boot"): Plugin => ({
    name: `publish-${name}`,
    setup: (build) => {
      build.onEnd((result) => {
        queue = queue
          .then(() => publish(name, result))
          .catch((error: unknown) => {
            if (!published) {
              first.reject(error);
              return;
            }
            const message = error instanceof Error ? error.message : String(error);
            console.error(`client build failed: ${message}`);
          });
      });
    },
  });

  const { main, boot } = optionsOf(root, "development", options.pinnedNow);
  const contexts = await Promise.all([
    context({ ...main, plugins: [publishing("main")] }),
    context({ ...boot, plugins: [publishing("boot")] }),
  ]);
  const stop = async (): Promise<void> => {
    await Promise.all(contexts.map((each) => each.dispose()));
    await queue;
  };

  // Awaited together, so a first build that fails while watch() is still starting is never
  // an unhandled rejection.
  try {
    await Promise.all([...contexts.map((each) => each.watch()), first.promise]);
  } catch (error) {
    await stop();
    throw error;
  }
  return { stop };
};

// --- the command line --------------------------------------------------------------------

if (import.meta.main) {
  const outdir = process.argv[2];
  if (outdir === undefined || process.argv.length !== 3) {
    console.error("usage: node client/build.ts <outdir>");
    process.exit(2);
  }
  const { files } = await buildClient({ outdir, mode: "production" });
  console.log(`client built files=${files.length}`);
}

import assert from "node:assert/strict";
import { mkdir, mkdtemp, readFile, readdir, rm, stat, utimes, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, parse } from "node:path";
import { describe, test } from "node:test";
import { runInNewContext } from "node:vm";

import {
  buildClient,
  outdirRefusal,
  pinnedClock,
  renderIndexHtml,
  staleAssets,
  unexpectedEntries,
  writeOutputs,
} from "./build.ts";

const ASSETS = {
  script: "assets/main-ABCD2345.js",
  style: "assets/main-EFGH6723.css",
  boot: "assets/boot-IJKL4567.js",
  font: "assets/HankenGrotesk-latin-MNOP2345.woff2",
  icon: "assets/icon-QRST6789.svg",
};

const html = renderIndexHtml(ASSETS);

describe("renderIndexHtml", () => {
  test("index.html names the five assets in order", () => {
    const at = (needle: string): number => {
      const index = html.indexOf(needle);
      assert.notEqual(index, -1, `index.html has no ${needle}`);
      return index;
    };
    const boot = at(`<script src="/${ASSETS.boot}"></script>`);
    const preload = at(
      `<link rel="preload" href="/${ASSETS.font}" as="font" type="font/woff2" crossorigin>`,
    );
    const stylesheet = at(`<link rel="stylesheet" href="/${ASSETS.style}">`);
    const icon = at(`<link rel="icon" href="/${ASSETS.icon}" type="image/svg+xml">`);
    const headEnd = at("</head>");
    const root = at(`<div id="root"></div>`);
    const script = at(`<script type="module" src="/${ASSETS.script}"></script>`);
    const noscript = at("<noscript>This app needs JavaScript.</noscript>");

    assert.ok(boot < preload, "the boot script comes before the font preload");
    assert.ok(preload < stylesheet, "the font preload comes before the stylesheet");
    assert.ok(stylesheet < icon, "the stylesheet comes before the icon");
    assert.ok(icon < headEnd, "the icon is in the head");
    assert.ok(headEnd < root && root < script && script < noscript, "the body's order");
    assert.ok(html.startsWith("<!doctype html>\n"));
    // British English, as every word in it is, and the name as the wordmark has it.
    assert.match(html, /<html lang="en-GB">/);
    assert.match(html, /<title>Money<\/title>/);
    assert.match(html, /<meta charset="utf-8">/);
    assert.match(html, /<meta name="viewport" content="width=device-width, initial-scale=1">/);
    assert.match(html, /<meta name="color-scheme" content="light dark">/);
  });

  test("index.html holds no inline script, style or style attribute", () => {
    const opened = html.match(/<script\b/g) ?? [];
    const scripts = [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)];
    assert.equal(scripts.length, opened.length, "every <script is closed");
    assert.equal(scripts.length, 2);
    for (const [whole, attributes, body] of scripts) {
      assert.match(attributes ?? "", /\ssrc="[^"]+"/, `${whole} has a src`);
      assert.equal(body, "", `${whole} has an empty body`);
    }
    assert.doesNotMatch(html, /<style/i);
    assert.doesNotMatch(html, / style=/i);
  });

  test("index.html references only relative paths", () => {
    assert.ok(!html.includes("//"), "no protocol-relative or absolute URL");
    assert.ok(!html.includes("http"), "no http: or https: URL");
  });

  test("a path that is not a file directly under assets/ is refused", () => {
    for (const bad of [
      "main.js",
      "/assets/main-ABCD2345.js",
      "assets/../index.html",
      "assets/a/b.js",
      'assets/x".js',
      "https://example.invalid/x.js",
    ]) {
      assert.throws(() => renderIndexHtml({ ...ASSETS, script: bad }), /assets\//, bad);
    }
  });
});

describe("outdirRefusal", () => {
  const client = import.meta.dirname;
  const repo = join(client, "..");

  test("refuses the filesystem root, the repository and the client's sources", () => {
    for (const outdir of [
      parse(client).root,
      repo,
      join(repo, ".."),
      client,
      join(client, "src"),
      join(client, "src", "styles"),
    ]) {
      assert.match(outdirRefusal(outdir) ?? "", /^refusing to empty /, outdir);
    }
  });

  test("accepts a build directory", () => {
    assert.equal(outdirRefusal(join(client, "dist")), null);
    assert.equal(outdirRefusal(join(repo, "tmp", "dev", "client")), null);
  });
});

describe("staleAssets", () => {
  test("is every file under assets/ that the current build did not write", () => {
    const present = [
      "assets/boot-AAAA2222.js",
      "assets/main-BBBB3333.js",
      "assets/main-BBBB3333.js.map",
      "assets/main-CCCC4444.js",
      "assets/main-CCCC4444.js.map",
    ];
    const kept = new Set([
      "assets/boot-AAAA2222.js",
      "assets/main-CCCC4444.js",
      "assets/main-CCCC4444.js.map",
    ]);
    assert.deepEqual(staleAssets(present, kept), [
      "assets/main-BBBB3333.js",
      "assets/main-BBBB3333.js.map",
    ]);
  });

  test("never names a file outside assets/", () => {
    const present = ["index.html", "Hanken-Grotesk-OFL.txt", "assets/old-DDDD5555.css"];
    assert.deepEqual(staleAssets(present, new Set()), ["assets/old-DDDD5555.css"]);
  });
});

describe("unexpectedEntries", () => {
  test("accepts nothing, or only what a build writes", () => {
    assert.deepEqual(unexpectedEntries([]), []);
    assert.deepEqual(
      unexpectedEntries([
        { name: "index.html", directory: false },
        { name: "Hanken-Grotesk-OFL.txt", directory: false },
        { name: "assets", directory: true },
        { name: ".index.html.tmp", directory: false },
      ]),
      [],
    );
  });

  test("names everything else, a directory with a trailing slash", () => {
    assert.deepEqual(
      unexpectedEntries([
        { name: "index.html", directory: false },
        { name: "src", directory: true },
        { name: "notes.md", directory: false },
        { name: "assets", directory: false },
        { name: "index.html.bak", directory: false },
      ]),
      ["assets", "index.html.bak", "notes.md", "src/"],
    );
  });
});

describe("buildClient's output directory", () => {
  test("a directory holding anything a build does not write is refused, and left as it was", async () => {
    const outdir = await mkdtemp(join(tmpdir(), "money-client-outdir-"));
    try {
      await writeFile(join(outdir, "index.html"), "an old page\n");
      await writeFile(join(outdir, "notes.md"), "work in progress\n");
      await mkdir(join(outdir, "src"));
      await writeFile(join(outdir, "src", "main.ts"), "export {};\n");
      const before = (await readdir(outdir, { recursive: true })).sort();

      await assert.rejects(buildClient({ outdir, mode: "production" }), (error: Error) => {
        assert.match(error.message, /^refusing to empty /);
        assert.match(error.message, /notes\.md, src\//);
        return true;
      });

      assert.deepEqual((await readdir(outdir, { recursive: true })).sort(), before);
      assert.equal(await readFile(join(outdir, "notes.md"), "utf8"), "work in progress\n");
      assert.equal(await readFile(join(outdir, "index.html"), "utf8"), "an old page\n");
      assert.equal(await readFile(join(outdir, "src", "main.ts"), "utf8"), "export {};\n");
    } finally {
      await rm(outdir, { recursive: true, force: true });
    }
  });
});

describe("writeOutputs", () => {
  test("a file already there with the same bytes is left alone, so a page reading it never sees it truncated", async () => {
    const root = await mkdtemp(join(tmpdir(), "money-client-outputs-"));
    try {
      const bytes = (text: string): Uint8Array => new TextEncoder().encode(text);
      const kept = join(root, "assets", "main-ABCD2345.js");
      const changed = join(root, "assets", "main-ABCD2345.js.map");
      await mkdir(join(root, "assets"));
      await writeFile(kept, "the same script\n");
      await writeFile(changed, "an older map\n");
      const past = new Date("2026-01-01T00:00:00Z");
      await utimes(kept, past, past);
      await utimes(changed, past, past);

      await writeOutputs(root, [
        { path: kept, contents: bytes("the same script\n") },
        { path: changed, contents: bytes("a newer map\n") },
        { path: join(root, "assets", "boot-EFGH6723.js"), contents: bytes("a new script\n") },
      ]);

      assert.equal(
        (await stat(kept)).mtime.getTime(),
        past.getTime(),
        "the same file is untouched",
      );
      assert.equal(await readFile(changed, "utf8"), "a newer map\n");
      assert.equal(
        await readFile(join(root, "assets", "boot-EFGH6723.js"), "utf8"),
        "a new script\n",
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });

  test("a file outside the output directory is refused", async () => {
    const root = await mkdtemp(join(tmpdir(), "money-client-outputs-"));
    try {
      await assert.rejects(
        writeOutputs(root, [
          { path: join(root, "..", "elsewhere.js"), contents: new Uint8Array() },
        ]),
        /outside/,
      );
    } finally {
      await rm(root, { recursive: true, force: true });
    }
  });
});

describe("pinnedClock", () => {
  const INSTANT = Date.UTC(2026, 9, 7, 7, 30);
  const pinned = (): { Date: DateConstructor } => {
    const window = { Date };
    runInNewContext(pinnedClock(INSTANT), { window });
    return window;
  };

  test("a new Date() and Date.now() read the pinned instant", () => {
    const window = pinned();
    assert.ok(Math.abs(new window.Date().getTime() - INSTANT) < 1000);
    assert.ok(Math.abs(window.Date.now() - INSTANT) < 1000);
  });

  test("a Date with arguments is what it says", () => {
    const window = pinned();
    assert.equal(new window.Date(2020, 0, 1).getFullYear(), 2020);
    assert.equal(new window.Date(2020, 0, 1).getMonth(), 0);
    assert.equal(new window.Date(2020, 0, 1).getDate(), 1);
  });

  test("time still runs", async () => {
    const window = pinned();
    const first = window.Date.now();
    await new Promise((done) => setTimeout(done, 5));
    assert.ok(window.Date.now() > first);
  });

  test("a production build holds no pinned clock", async () => {
    const outdir = await mkdtemp(join(tmpdir(), "money-client-pin-"));
    try {
      await buildClient({ outdir, mode: "production" });
      for (const name of await readdir(join(outdir, "assets"))) {
        if (!name.endsWith(".js")) continue;
        const script = await readFile(join(outdir, "assets", name), "utf8");
        assert.ok(!script.includes("pinned clock"), `${name} holds the pin`);
      }
    } finally {
      await rm(outdir, { recursive: true, force: true });
    }
  });
});

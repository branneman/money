// Builds the client in production mode into a real server's client directory, once, and
// checks what the server makes of it: the content types, the cache headers, the CSP, and
// that nothing the page loads names another origin.
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { after, before, describe, test } from "node:test";

import { buildClient } from "../client/build.ts";
import { makeServerWorld } from "../server/testing/world.ts";
import type { ServerWorld } from "../server/testing/world.ts";

const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; font-src 'self'; connect-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";
const IMMUTABLE = "public, max-age=31536000, immutable";
const LAYERS = "@layer reset,tokens,base,layout,components,utilities;";

const CONTENT_TYPES: Readonly<Record<string, string>> = {
  js: "text/javascript; charset=utf-8",
  css: "text/css; charset=utf-8",
  woff2: "font/woff2",
  svg: "image/svg+xml",
};

// Every src and href in index.html, as written.
const referencesOf = (html: string): string[] =>
  [...html.matchAll(/\s(?:src|href)="([^"]*)"/g)].map((match) => match[1] ?? "");

// Every url() in a stylesheet, quotes removed.
const urlsOf = (css: string): string[] =>
  [...css.matchAll(/url\(\s*(['"]?)([^'")]*)\1\s*\)/g)].map((match) => match[2] ?? "");

const OTHER_ORIGIN = /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i;

describe("the built client, as the server serves it", () => {
  let world: ServerWorld;
  let files: string[];
  let html: string;
  let stylesheets: string[];

  before(async () => {
    world = await makeServerWorld();
    ({ files } = await buildClient({ outdir: world.clientDir, mode: "production" }));
    html = await readFile(join(world.clientDir, "index.html"), "utf8");
    stylesheets = await Promise.all(
      files
        .filter((file) => file.endsWith(".css"))
        .map((file) => readFile(join(world.clientDir, file), "utf8")),
    );
  });

  after(async () => {
    await world.close();
  });

  test("the build writes index.html, Hanken-Grotesk-OFL.txt and assets/ only", async () => {
    assert.ok(files.includes("index.html"));
    assert.ok(files.includes("Hanken-Grotesk-OFL.txt"));
    for (const file of files) {
      assert.ok(
        ["index.html", "Hanken-Grotesk-OFL.txt"].includes(file) || file.startsWith("assets/"),
        file,
      );
    }
    assert.deepEqual(files, [...files].sort());
    const licence = await readFile(join(world.clientDir, "Hanken-Grotesk-OFL.txt"), "utf8");
    assert.equal(
      licence,
      await readFile(join(import.meta.dirname, "../client/src/fonts/OFL.txt"), "utf8"),
    );
  });

  test("/ is index.html, no-cache, with the CSP", async () => {
    const response = await world.request("GET", "/");
    assert.equal(response.status, 200);
    assert.equal(response.body, html);
    assert.equal(response.headers["content-type"], "text/html; charset=utf-8");
    assert.equal(response.headers["cache-control"], "no-cache");
    assert.equal(response.headers["content-security-policy"], CSP);
  });

  test("every script, stylesheet, font and icon index.html names is served with its content type and the CSP", async () => {
    const references = referencesOf(html);
    assert.equal(references.length, 5, references.join(" "));
    assert.ok(
      references.some((reference) => reference.endsWith(".svg")),
      "index.html names the icon",
    );
    const fonts = stylesheets.flatMap(urlsOf);
    for (const subset of ["latin", "latin-ext"]) {
      assert.ok(
        fonts.some((url) => /HankenGrotesk-/.test(url) && url.includes(`-${subset}-`)),
        `the stylesheet names the ${subset} font`,
      );
    }
    for (const reference of references) {
      const extension = reference.slice(reference.lastIndexOf(".") + 1);
      const response = await world.request("GET", reference);
      assert.equal(response.status, 200, reference);
      assert.equal(response.headers["content-type"], CONTENT_TYPES[extension], reference);
      assert.equal(response.headers["content-security-policy"], CSP, reference);
    }
    for (const url of fonts) {
      // Relative to the stylesheet, which sits in assets/.
      const response = await world.request("GET", new URL(url, "http://x/assets/").pathname);
      assert.equal(response.status, 200, url);
      assert.equal(response.headers["content-type"], "font/woff2", url);
    }
  });

  test("hashed files under assets/ are immutable", async () => {
    const assets = files.filter((file) => file.startsWith("assets/"));
    assert.ok(
      assets.some((file) => file.endsWith(".js.map")),
      "the script's source map ships",
    );
    assert.ok(
      assets.some((file) => file.endsWith(".css.map")),
      "the stylesheet's source map ships",
    );
    for (const file of assets) {
      const response = await world.request("GET", `/${file}`);
      assert.equal(response.headers["cache-control"], IMMUTABLE, file);
    }
  });

  test("every file the build wrote is served", async () => {
    for (const file of files) {
      const response = await world.request("GET", `/${file}`);
      assert.equal(response.status, 200, file);
    }
  });

  test("index.html and the stylesheets name no other origin", () => {
    // The scripts are not scanned: React's production build holds react.dev links in its
    // error strings, and a string is not a load. What a script loads is bounded by the CSP.
    for (const reference of [...referencesOf(html), ...stylesheets.flatMap(urlsOf)]) {
      assert.doesNotMatch(reference, OTHER_ORIGIN, reference);
    }
    assert.doesNotMatch(html, /https?:|\/\//);
    for (const css of stylesheets) assert.doesNotMatch(css, /@import/);
  });

  test("the stylesheet declares the cascade layers' order before anything else", () => {
    // Layers take their order from first mention, so this statement has to open the bundle.
    assert.equal(stylesheets.length, 1);
    const css = (stylesheets[0] ?? "").replace(/\/\*[\s\S]*?\*\//g, "").trimStart();
    assert.ok(css.startsWith(LAYERS), css.slice(0, 120));
  });
});

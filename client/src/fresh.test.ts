import assert from "node:assert/strict";
import { test } from "node:test";

import { renderIndexHtml } from "../build.ts";
import { assetsIn, isNewRelease, isStale, loadsInFull, reloadsOnReturn } from "./fresh.ts";

// Tests run with TZ=Europe/Amsterdam: these are the device's local times.
const at = (year: number, month: number, day: number, hour: number, minute = 0): number =>
  new Date(year, month - 1, day, hour, minute).getTime();

const built = {
  script: "assets/main-AAAAAAAA.js",
  style: "assets/main-BBBBBBBB.css",
  boot: "assets/boot-CCCCCCCC.js",
  font: "assets/HankenGrotesk-latin-DDDDDDDD.woff2",
  icon: "assets/icon-EEEEEEEE.svg",
};

test("assetsIn reads every asset the built index.html names, sorted, and nothing else", () => {
  assert.deepEqual(assetsIn(renderIndexHtml(built)), [
    "/assets/HankenGrotesk-latin-DDDDDDDD.woff2",
    "/assets/boot-CCCCCCCC.js",
    "/assets/icon-EEEEEEEE.svg",
    "/assets/main-AAAAAAAA.js",
    "/assets/main-BBBBBBBB.css",
  ]);
});

test("assetsIn names an asset once, however often it appears", () => {
  const html = '<script src="/assets/a-1.js"></script><link href="/assets/a-1.js">';
  assert.deepEqual(assetsIn(html), ["/assets/a-1.js"]);
});

// The running page reads its own assets from the whole document, as the server's are read
// from the whole of index.html: the main script is in <body>, not <head>.
test("the running page, as rendered, is no release against the index.html it came from", () => {
  const html = renderIndexHtml(built);
  const rendered = html.replace(
    '<div id="root"></div>',
    '<div id="root"><main><h1>Inbox</h1><p>src="/assets/x-1.js"</p></main></div>',
  );
  assert.equal(isNewRelease(assetsIn(rendered), assetsIn(html)), false);
});

test("an asset the screen shows, such as an image, is not one the page loaded", () => {
  assert.deepEqual(assetsIn('<img src="/assets/icon-EEEEEEEE.svg"><a href="/assets/x">x</a>'), []);
});

test("assetsIn finds nothing in a page that names no assets", () => {
  assert.deepEqual(assetsIn('<a href="/rules">Rules</a><img src="/x.png">'), []);
});

test("a release is new when only the stylesheet changed", () => {
  const running = assetsIn(renderIndexHtml(built));
  const served = assetsIn(renderIndexHtml({ ...built, style: "assets/main-ZZZZZZZZ.css" }));
  assert.equal(isNewRelease(running, served), true);
});

test("the same assets are not a new release", () => {
  const running = assetsIn(renderIndexHtml(built));
  assert.equal(isNewRelease(running, [...running]), false);
});

test("an ask that learnt nothing is not a new release", () => {
  const running = assetsIn(renderIndexHtml(built));
  assert.equal(isNewRelease(running, null), false);
  assert.equal(isNewRelease(running, []), false);
});

test("data loaded before today's 06:00 is stale from 06:00, not before", () => {
  const loaded = at(2026, 12, 7, 21);
  assert.equal(isStale(loaded, at(2026, 12, 8, 5, 59)), false);
  assert.equal(isStale(loaded, at(2026, 12, 8, 6)), true);
});

test("data loaded after midnight but before the sync is stale once 06:00 has passed", () => {
  assert.equal(isStale(at(2026, 12, 8, 0, 30), at(2026, 12, 8, 8)), true);
});

test("data loaded this morning after 06:00 is not stale the same day", () => {
  assert.equal(isStale(at(2026, 12, 8, 6, 1), at(2026, 12, 8, 23, 59)), false);
});

test("data loaded days ago is stale, across a month's end", () => {
  assert.equal(isStale(at(2026, 11, 29, 12), at(2026, 12, 2, 1)), true);
});

// A clock that was ahead when the data loaded, and was then put right: loading again once
// costs less than waiting up to a day.
test("data loaded later than now, by a clock that went back, is stale", () => {
  assert.equal(isStale(at(2026, 12, 8, 12), at(2026, 12, 8, 7)), true);
});

test("data not loaded yet is never stale", () => {
  assert.equal(isStale(null, at(2026, 12, 8, 12)), false);
});

test("coming back to stale data reloads, unless the page holds something", () => {
  const loaded = at(2026, 12, 7, 21);
  const now = at(2026, 12, 8, 8);
  assert.equal(reloadsOnReturn(loaded, now, false), true);
  assert.equal(reloadsOnReturn(loaded, now, true), false);
});

test("coming back to fresh data does not reload", () => {
  assert.equal(reloadsOnReturn(at(2026, 12, 8, 7), at(2026, 12, 8, 8), false), false);
});

test("a change of screen loads in full after a release, or over stale data, and not otherwise", () => {
  const fresh = at(2026, 12, 8, 7);
  const now = at(2026, 12, 8, 8);
  assert.equal(loadsInFull(false, fresh, now, false), false);
  assert.equal(loadsInFull(true, fresh, now, false), true);
  assert.equal(loadsInFull(false, at(2026, 12, 7, 21), now, false), true);
});

// A new page would cut the save off, and could load the data from before it.
test("a change of screen while a save is on its way stays in the page", () => {
  assert.equal(loadsInFull(true, at(2026, 12, 7, 21), at(2026, 12, 8, 8), true), false);
});

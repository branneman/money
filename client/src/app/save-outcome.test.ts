import assert from "node:assert/strict";
import { test } from "node:test";
import type { SaveResult } from "../api.ts";
import { saveCopy } from "../copy.ts";
import { failedNotice, needsReload, outcomeMessage, reloadLabelOf } from "./save-outcome.ts";

const ok: SaveResult<number> = { kind: "ok", document: 1 };

test("ok has no message", () => {
  assert.equal(outcomeMessage(ok), null);
});

test("every other outcome has its own words", () => {
  const results: SaveResult<number>[] = [
    { kind: "stale", current: 2 },
    { kind: "invalid", problems: ["x"] },
    { kind: "gone" },
    { kind: "signed-out" },
    { kind: "unavailable" },
  ];
  const messages = results.map((r) => outcomeMessage(r));
  for (const m of messages) assert.ok(typeof m === "string" && m.length > 0);
  assert.equal(new Set(messages).size, results.length);
});

test("the problems the server named are not shown", () => {
  const m = outcomeMessage({ kind: "invalid", problems: ["secret-detail"] });
  assert.ok(m !== null && !m.includes("secret-detail"));
});

test("only a signed-out or gone save asks for a reload", () => {
  assert.equal(needsReload({ kind: "signed-out" }), true);
  assert.equal(needsReload({ kind: "gone" }), true);
  assert.equal(needsReload({ kind: "stale", current: 1 }), false);
  assert.equal(needsReload({ kind: "unavailable" }), false);
  assert.equal(needsReload(ok), false);
});

test("the button that loads the page again: log in again, reload, or none", () => {
  assert.equal(reloadLabelOf({ kind: "signed-out" }), saveCopy.logInAgain);
  assert.equal(reloadLabelOf({ kind: "gone" }), saveCopy.reload);
  assert.equal(reloadLabelOf({ kind: "stale", current: 1 }), null);
  assert.equal(reloadLabelOf({ kind: "invalid", problems: [] }), null);
  assert.equal(reloadLabelOf({ kind: "unavailable" }), null);
  assert.equal(reloadLabelOf(ok), null);
});

test("a save that did not succeed is told as a problem, and one that did has nothing to tell", () => {
  assert.deepEqual(failedNotice({ kind: "gone" }), {
    text: saveCopy.gone,
    reloadLabel: saveCopy.reload,
    problem: true,
  });
  assert.throws(() => failedNotice(ok));
});

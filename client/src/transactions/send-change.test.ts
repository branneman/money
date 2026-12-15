import assert from "node:assert/strict";
import { test } from "node:test";
import type {
  OneOffChange,
  OneOffsDocument,
  OverrideChange,
  OverridesDocument,
  TransactionRef,
} from "@money/shared";
import type { SaveResult } from "../api.ts";
import { rebaseOneOffChange, rebaseOverrideChange } from "../data/edits.ts";
import { sendChange } from "./send-change.ts";

const ref = (id: string): TransactionRef => ({ account: "joint", source: "api", id });
const entry = (id: string, category: string, by = "tom") => ({
  transaction: ref(id),
  category,
  by,
  at: "2026-12-02T10:00:00Z",
});
const base: OverridesDocument = { version: 1, overrides: [entry("x", "c-old")] };
const change: OverrideChange = {
  version: 1,
  set: [
    { transaction: ref("a"), category: "c-new" },
    { transaction: ref("b"), category: "c-new" },
  ],
  clear: [ref("x")],
};

// A server that answers from a list, and remembers what it was sent.
const server = (answers: SaveResult<OverridesDocument>[]) => {
  const sent: OverrideChange[] = [];
  const save = (body: OverrideChange): Promise<SaveResult<OverridesDocument>> => {
    sent.push(body);
    const answer = answers.shift();
    if (answer === undefined) throw new Error("sent more than expected");
    return Promise.resolve(answer);
  };
  return { sent, save };
};

test("a save that works is sent once, with no conflicts", async () => {
  const stored: OverridesDocument = { version: 2, overrides: [] };
  const { sent, save } = server([{ kind: "ok", document: stored }]);
  assert.deepEqual(await sendChange(save, change, base, rebaseOverrideChange), {
    kind: "saved",
    document: stored,
    conflicts: 0,
  });
  assert.deepEqual(sent, [change]);
});

test("too many entries for one save are not sent, and say how many", async () => {
  const many: OverrideChange = {
    version: 1,
    set: Array.from({ length: 5000 }, (_, i) => ({
      transaction: ref(`transaction-${i}-${"x".repeat(60)}`),
      category: "c-new",
    })),
    clear: [ref("x")],
  };
  const { sent, save } = server([]);
  assert.deepEqual(await sendChange(save, many, base, rebaseOverrideChange), {
    kind: "too-many",
    count: 5001,
  });
  assert.deepEqual(sent, []);
});

test("a stale save is rebased and sent once more; what the other changed is named", async () => {
  // The other person set "b" meanwhile; "a" and the clear of "x" are untouched.
  const current: OverridesDocument = {
    version: 5,
    overrides: [entry("x", "c-old"), entry("b", "c-theirs")],
  };
  const stored: OverridesDocument = { version: 6, overrides: [] };
  const { sent, save } = server([
    { kind: "stale", current },
    { kind: "ok", document: stored },
  ]);
  assert.deepEqual(await sendChange(save, change, base, rebaseOverrideChange), {
    kind: "saved",
    document: stored,
    conflicts: 1,
  });
  assert.deepEqual(sent[1], {
    version: 5,
    set: [{ transaction: ref("a"), category: "c-new" }],
    clear: [ref("x")],
  });
});

test("when the other changed every one, nothing more is sent", async () => {
  const current: OverridesDocument = {
    version: 5,
    overrides: [entry("a", "c-1"), entry("b", "c-2")],
  };
  const { sent, save } = server([{ kind: "stale", current }]);
  assert.deepEqual(await sendChange(save, { ...change, clear: [] }, base, rebaseOverrideChange), {
    kind: "conflicted",
    current,
    conflicts: 2,
  });
  assert.equal(sent.length, 1);
});

test("stale twice is a failure, carrying the newest document", async () => {
  const first: OverridesDocument = { version: 5, overrides: base.overrides };
  const second: OverridesDocument = { version: 6, overrides: base.overrides };
  const { sent, save } = server([
    { kind: "stale", current: first },
    { kind: "stale", current: second },
  ]);
  assert.deepEqual(await sendChange(save, change, base, rebaseOverrideChange), {
    kind: "failed",
    result: { kind: "stale", current: second },
    latest: second,
  });
  assert.equal(sent.length, 2);
});

test("a failure after a stale answer still carries what the stale answer showed", async () => {
  const current: OverridesDocument = { version: 5, overrides: base.overrides };
  const { save } = server([{ kind: "stale", current }, { kind: "unavailable" }]);
  assert.deepEqual(await sendChange(save, change, base, rebaseOverrideChange), {
    kind: "failed",
    result: { kind: "unavailable" },
    latest: current,
  });
});

test("a plain failure carries nothing newer", async () => {
  const { save } = server([{ kind: "signed-out" }]);
  assert.deepEqual(await sendChange(save, change, base, rebaseOverrideChange), {
    kind: "failed",
    result: { kind: "signed-out" },
    latest: null,
  });
});

test("a one-off change too large for one save is not sent", async () => {
  const many: OneOffChange = {
    version: 1,
    set: Array.from({ length: 4000 }, (_, i) => ({
      transaction: ref(`transaction-${i}-${"x".repeat(60)}`),
      note: "n".repeat(200),
    })),
    clear: [],
  };
  const sent: OneOffChange[] = [];
  const save = (body: OneOffChange): Promise<SaveResult<OneOffsDocument>> => {
    sent.push(body);
    throw new Error("sent more than expected");
  };
  const empty: OneOffsDocument = { version: 1, one_offs: [] };
  assert.deepEqual(await sendChange(save, many, empty, rebaseOneOffChange), {
    kind: "too-many",
    count: 4000,
  });
  assert.deepEqual(sent, []);
});

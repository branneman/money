import assert from "node:assert/strict";
import { test } from "node:test";
import type { Categorised, OneOff, Transaction } from "@money/shared";
import type { Row } from "./query.ts";
import { parseOneOffChange } from "@money/shared";
import { markable, markChange, marked, noteChange, noteOf, unmarkChange } from "./one-offs.ts";
import { refOf } from "./selection.ts";

const byRule: Categorised = {
  own: false,
  category: "c-a",
  why: { kind: "rule", ruleId: "r-1", index: 0 },
};
const row = (id: string, categorised: Categorised, oneOff: OneOff | null): Row => ({
  transaction: {
    account: "joint",
    source: "api",
    id,
    date: "2025-07-01",
    amount: -100,
    currency: "EUR",
    counterparty_name: "Shop",
    description: "a description",
  } as Transaction,
  categorised,
  oneOff,
});

const plain = row("1", byRule, null);
const markedRow = row("2", byRule, {
  transaction: { account: "joint", source: "api", id: "2" },
  note: "Holiday",
  by: "mila",
  at: "2026-12-02T20:14:05Z",
});
const own = row("3", { own: true }, null);
const rows = [plain, markedRow, own];

test("a note is trimmed, and an empty one is none", () => {
  assert.equal(noteOf("  New washing machine  "), "New washing machine");
  assert.equal(noteOf("   "), null);
});

test("a control or line-separating character in a note becomes a space, so the server takes it", () => {
  const note = noteOf("New\twashing\u2028machine\n");
  assert.equal(note, "New washing machine");
  const change = noteChange(plain, 1, note);
  assert.equal(parseOneOffChange(change).ok, true);
});

test("marking a selection leaves out the marked and the transfers between own accounts, and sends no note", () => {
  assert.deepEqual(markChange(rows, 3), {
    version: 3,
    set: [{ transaction: refOf(plain.transaction) }],
    clear: [],
  });
});

test("a note is set only when there is one", () => {
  const withNote = noteChange(plain, 4, "New washing machine");
  assert.equal(withNote.set[0]?.note, "New washing machine");
  assert.deepEqual(withNote.clear, []);
  assert.equal(withNote.version, 4);
  assert.equal("note" in (noteChange(plain, 4, null).set[0] ?? {}), false);
});

test("unmarking clears only the marked rows", () => {
  assert.deepEqual(unmarkChange(rows, 5), {
    version: 5,
    set: [],
    clear: [refOf(markedRow.transaction)],
  });
});

test("the markable rows are unmarked and not between own accounts; the marked have a mark", () => {
  assert.deepEqual(markable(rows), [plain]);
  assert.deepEqual(marked(rows), [markedRow]);
});

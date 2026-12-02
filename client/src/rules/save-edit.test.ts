import assert from "node:assert/strict";
import { test } from "node:test";
import type { Rule, RulesDocument } from "@money/shared";
import type { SaveResult } from "../api.ts";
import { saveCopy } from "../copy.ts";
import { saveRuleEdit } from "./save-edit.ts";

const rule = (id: string): Rule => ({ id, category: "c-food0001", match: {} });
const a = rule("r-aaaaaaaa");
const b = rule("r-bbbbbbbb");
const lens = (rules: Rule[]) => ({
  transactions: [],
  rules,
  overrides: [],
  categories: [],
  before: new Map(),
});

const sender = (answer: SaveResult<RulesDocument>) => {
  const sent: { version: number; rules: Rule[] }[] = [];
  const send = (version: number, rules: Rule[]) => {
    sent.push({ version, rules });
    return Promise.resolve(answer);
  };
  return { sent, send };
};

test("a change is sent against the version it was based on; the store takes the answer", async () => {
  const saved: RulesDocument = { version: 4, rules: [b, a] };
  const { sent, send } = sender({ kind: "ok", document: saved });
  const result = await saveRuleEdit(send, lens([a, b]), 3, {
    kind: "move",
    id: "r-bbbbbbbb",
    by: -1,
  });
  assert.deepEqual(sent, [{ version: 3, rules: [b, a] }]);
  assert.deepEqual(result, { outcome: { kind: "saved", moved: 0 }, document: saved });
});

test("a stale save hands the store the other person's rules, and says so", async () => {
  const current: RulesDocument = { version: 5, rules: [a] };
  const { send } = sender({ kind: "stale", current });
  const result = await saveRuleEdit(send, lens([a, b]), 3, { kind: "remove", id: "r-bbbbbbbb" });
  assert.deepEqual(result, {
    outcome: { kind: "stale", notice: { text: saveCopy.stale, reloadLabel: null } },
    document: current,
  });
});

test("applied again over their rules, a change that no longer applies is not sent", async () => {
  const { sent, send } = sender({ kind: "ok", document: { version: 6, rules: [] } });
  assert.deepEqual(await saveRuleEdit(send, lens([a]), 5, { kind: "remove", id: "r-bbbbbbbb" }), {
    outcome: { kind: "gone" },
    document: null,
  });
  assert.deepEqual(await saveRuleEdit(send, lens([a]), 5, { kind: "replace", rule: { ...a } }), {
    outcome: { kind: "same" },
    document: null,
  });
  assert.deepEqual(sent, []);
});

test("any other refusal is told as it is, and leaves the store alone", async () => {
  const { send } = sender({ kind: "signed-out" });
  const result = await saveRuleEdit(send, lens([a]), 1, { kind: "append", rule: b });
  assert.deepEqual(result, {
    outcome: {
      kind: "failed",
      notice: { text: saveCopy.signedOut, reloadLabel: saveCopy.logInAgain },
    },
    document: null,
  });
});

import assert from "node:assert/strict";
import { test } from "node:test";
import type { CategoriesDocument, Category } from "@money/shared";
import type { SaveResult } from "../api.ts";
import { saveCopy } from "../copy.ts";
import { saveCategoryEdit } from "./save-edit.ts";

const cat = (id: string, name: string): Category => ({
  id,
  name,
  description: "",
  group: "day-to-day",
});
const food = cat("c-food0001", "Food");
const fun = cat("c-fun00001", "Fun");

const sender = (answer: SaveResult<CategoriesDocument>) => {
  const sent: { version: number; categories: Category[] }[] = [];
  const send = (version: number, categories: Category[]) => {
    sent.push({ version, categories });
    return Promise.resolve(answer);
  };
  return { sent, send };
};

test("an edit is sent against the version it was based on; the store takes the answer", async () => {
  const saved: CategoriesDocument = { version: 4, categories: [{ ...food, deleted: true }, fun] };
  const { sent, send } = sender({ kind: "ok", document: saved });
  const result = await saveCategoryEdit(send, [food, fun], 3, { kind: "delete", id: food.id });
  assert.deepEqual(sent, [{ version: 3, categories: saved.categories }]);
  assert.deepEqual(result, { outcome: { kind: "saved" }, document: saved });
});

test("a stale save hands the store the other person's categories, and says so", async () => {
  const current: CategoriesDocument = { version: 5, categories: [food] };
  const { send } = sender({ kind: "stale", current });
  const result = await saveCategoryEdit(send, [food, fun], 3, { kind: "delete", id: fun.id });
  assert.deepEqual(result, {
    outcome: { kind: "stale", notice: { text: saveCopy.stale, reloadLabel: null, problem: true } },
    document: current,
  });
});

test("an edit the categories refuse is not sent, and says why", async () => {
  const { sent, send } = sender({ kind: "ok", document: { version: 9, categories: [] } });
  const result = await saveCategoryEdit(send, [food], 3, { kind: "delete", id: "c-nothing1" });
  assert.deepEqual(result, { outcome: { kind: "refused", reason: "gone" }, document: null });
  assert.deepEqual(sent, []);
});

test("any other failure is told as it is, and leaves the store alone", async () => {
  const { send } = sender({ kind: "signed-out" });
  const result = await saveCategoryEdit(send, [food], 1, { kind: "delete", id: food.id });
  assert.deepEqual(result, {
    outcome: {
      kind: "failed",
      notice: { text: saveCopy.signedOut, reloadLabel: saveCopy.logInAgain, problem: true },
    },
    document: null,
  });
});

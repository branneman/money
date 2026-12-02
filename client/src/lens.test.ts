import assert from "node:assert/strict";
import { test } from "node:test";
import { copy } from "./copy.ts";
import { lensLabel, readLens, writeLens } from "./lens.ts";

const memory = () => {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
  };
};
const blocked = () => {
  throw new Error("blocked");
};

test("a written lens is read back, under money.lens", () => {
  const storage = memory();
  assert.equal(
    writeLens(() => storage, "ana"),
    true,
  );
  assert.equal(storage.items.get("money.lens"), "ana");
  assert.equal(
    readLens(() => storage),
    "ana",
  );
});

test("nothing stored reads as null", () => {
  assert.equal(
    readLens(() => memory()),
    null,
  );
});

test("blocked storage never throws", () => {
  assert.equal(readLens(blocked), null);
  assert.equal(writeLens(blocked, "ana"), false);
});

test("the lens label is Mine for the person alone, Ours otherwise", () => {
  assert.equal(lensLabel({ key: "ana", members: ["ana"], accounts: [] }, "ana"), copy.lensMine);
  assert.equal(
    lensLabel({ key: "ana+bo", members: ["ana", "bo"], accounts: [] }, "ana"),
    copy.lensOurs,
  );
  assert.equal(lensLabel({ key: "bo", members: ["bo"], accounts: [] }, "ana"), copy.lensOurs);
});

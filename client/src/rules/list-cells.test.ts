import assert from "node:assert/strict";
import { test } from "node:test";
import type { Rule } from "@money/shared";

import { cellsOf } from "./list-cells.ts";
import type { ListLook } from "./list-cells.ts";

const idle: Rule = {
  id: "r-1",
  category: "c-1",
  match: { counterparty_accounts: ["NL00BNKA0000000011"] },
};
const other: Rule = { id: "r-2", category: "c-1", match: { counterparty_contains: ["shop"] } };

const look: ListLook = {
  titleOf: (rule) => rule.id,
  wordsOf: () => "words",
  categoryOf: () => ({ kind: "live", name: "Groceries" }) as never,
  takesOf: () => 0,
  sharedOf: () => [],
  ownOnlyOf: (rule) => rule.id === "r-1",
};

test("a rule made idle carries the line in every tab, another rule does not", () => {
  for (const tab of ["between-us", "common", "date-ranges"] as const) {
    assert.equal(cellsOf(tab, idle, 0, look).ownOnly, true);
    assert.equal(cellsOf(tab, other, 1, look).ownOnly, false);
  }
});

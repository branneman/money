import assert from "node:assert/strict";
import { test } from "node:test";

import { aTransaction } from "../../testing/index.ts";
import type { Match, Rule } from "./documents.ts";
import { overlapsOf, overlapsWith } from "./overlaps.ts";
import { cleanText } from "./text.ts";

const rule = (id: string, match: Match = {}): Rule => ({ id, category: "groceries", match });
const t = aTransaction({ id: "t1", counterparty_name: "Example Shop" });

test("two rules that match one transaction overlap on it", () => {
  const rules = [
    rule("r1", { counterparty_contains: ["example"] }),
    rule("r2", { counterparty_contains: ["shop"] }),
  ];
  assert.deepEqual(overlapsOf(rules, [t]), [{ first: "r1", second: "r2", transactions: [t] }]);
});

test("rules that share no transaction do not overlap", () => {
  const rules = [
    rule("r1", { counterparty_contains: ["example"] }),
    rule("r2", { counterparty_contains: ["other"] }),
  ];
  assert.deepEqual(overlapsOf(rules, [t]), []);
});

test("the earlier rule in the list comes first", () => {
  const result = overlapsOf([rule("r2"), rule("r1")], [t]);
  assert.deepEqual(result, [{ first: "r2", second: "r1", transactions: [t] }]);
});

test("three rules that match one transaction make three pairs", () => {
  const result = overlapsOf([rule("r1"), rule("r2"), rule("r3")], [t]);
  assert.deepEqual(
    result.map((o) => `${o.first}/${o.second}`),
    ["r1/r2", "r1/r3", "r2/r3"],
  );
});

test("a condition that fails keeps the transaction out", () => {
  const rules = [rule("r1", { direction: "out" }), rule("r2")];
  assert.deepEqual(overlapsOf(rules, [aTransaction({ amount: 1000 })]), []);
});

test("takes over is not a condition here", () => {
  const rules = [
    rule("r1", { counterparty_contains: ["example"], takes_from: ["groceries"] }),
    rule("r2", { counterparty_contains: ["example"] }),
  ];
  assert.deepEqual(overlapsOf(rules, [t]), [{ first: "r1", second: "r2", transactions: [t] }]);
});

test("transactions keep the order given", () => {
  const a = aTransaction({ id: "a" });
  const b = aTransaction({ id: "b" });
  const result = overlapsOf([rule("r1"), rule("r2")], [b, a]);
  assert.deepEqual(result[0].transactions, [b, a]);
});

test("each phrase and each text is cleaned once", () => {
  let cleanups = 0;
  const counting = (text: string) => {
    cleanups++;
    return cleanText(text);
  };
  const rules = ["a", "b", "c"].map((p, i) => rule(`r${i}`, { counterparty_contains: [p] }));
  const transactions = [1, 2, 3, 4].map((i) =>
    aTransaction({ id: `t${i}`, counterparty_name: "a b c" }),
  );
  const result = overlapsWith(counting)(rules, transactions);
  assert.equal(result.length, 3);
  assert.ok(cleanups <= 3 + 4 * 2, `${cleanups} cleanups`);
});

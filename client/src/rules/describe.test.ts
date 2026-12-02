import assert from "node:assert/strict";
import { test } from "node:test";
import { copy } from "../copy.ts";
import { describeMatch } from "./describe.ts";

const names = new Map([
  ["c-1", "Groceries"],
  ["uncategorised", "Uncategorised"],
  ["joint", "Joint account"],
]);

test("describes each condition in words", () => {
  assert.equal(
    describeMatch({ counterparty_contains: ["shop", "lidl"] }, names),
    'counterparty contains "shop" or "lidl"',
  );
  assert.equal(describeMatch({ direction: "out" }, names), "money out");
  assert.equal(describeMatch({ direction: "in" }, names), "money in");
  assert.equal(
    describeMatch({ date_from: "2025-07-12", date_to: "2025-07-20" }, names),
    "from 2025-07-12 to 2025-07-20",
  );
  assert.equal(
    describeMatch({ takes_from: ["c-1", "uncategorised"] }, names),
    "takes over Groceries, Uncategorised",
  );
  assert.equal(
    describeMatch({ accounts: ["joint", "zzz"] }, names),
    "account Joint account or zzz",
  );
});

test("conditions are joined with semicolons, and an empty match is everything", () => {
  assert.equal(
    describeMatch({ direction: "out", description_contains: ["rent"], amount_min: 100 }, names),
    'money out; description contains "rent"; amount at least 100',
  );
  assert.equal(describeMatch({}, names), copy.matchesEverything);
});

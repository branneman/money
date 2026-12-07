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
    "from 12 Jul 2025 to 20 Jul 2025",
  );
  assert.equal(describeMatch({ date_to: "2025-09-01" }, names), "up to 1 Sep 2025");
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
    describeMatch({ direction: "out", description_contains: ["rent"] }, names),
    'money out; description contains "rent"',
  );
  assert.equal(describeMatch({}, names), copy.matchesEverything);
});

test("amounts are shown as money", () => {
  const text = describeMatch({ amount_min: 100, amount_max: 250000 }, names);
  assert.ok(text.includes("1.00"), text);
  assert.ok(text.includes("2,500.00"), text);
  assert.ok(!text.includes("100;") && !text.includes("at least 100"), text);
});

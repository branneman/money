import assert from "node:assert/strict";
import { test } from "node:test";
import type { Rule } from "@money/shared";

import { householdOf } from "../household.ts";
import { inBands, tabOf } from "./bands.ts";

const household = householdOf({
  lenses: [{ key: "mila", members: ["mila"], accounts: ["bnka-personal"] }],
  accountNumbers: { "bnka-personal": "NL00BNKA0000000001" },
  otherAccounts: {},
});

const rule = (id: string, match: Rule["match"] = {}): Rule => ({
  id,
  category: "c-aaaaaaaa",
  match,
});
const own = { counterparty_accounts: ["NL00BNKA0000000001"] };

test("a rule with a from or a to date is a Date range", () => {
  assert.equal(tabOf(rule("r-1", { date_from: "2026-01-01" }), household), "date-ranges");
  assert.equal(tabOf(rule("r-2", { date_to: "2026-01-31" }), household), "date-ranges");
});

test("dates win over a household account", () => {
  assert.equal(tabOf(rule("r-1", { ...own, date_from: "2026-01-01" }), household), "date-ranges");
});

test("a household counterparty account makes Between us, however the number is written", () => {
  const spaced = { counterparty_accounts: ["nl00 bnka 0000 0000 01"] };
  assert.equal(tabOf(rule("r-1", spaced), household), "between-us");
  assert.equal(tabOf(rule("r-2", own), household), "between-us");
});

test("anything else is Common", () => {
  const stranger = { counterparty_accounts: ["NL00BNKB0000000099"] };
  assert.equal(tabOf(rule("r-1", stranger), household), "common");
  assert.equal(tabOf(rule("r-2", { counterparty_contains: ["shop"] }), household), "common");
  assert.equal(tabOf(rule("r-3"), household), "common");
});

test("the bands keep the stored order within each", () => {
  const c1 = rule("c1");
  const b1 = rule("b1", own);
  const d1 = rule("d1", { date_from: "2026-01-01" });
  const c2 = rule("c2");
  const b2 = rule("b2", own);
  const ids = inBands([c1, b1, d1, c2, b2], household).map((r) => r.id);
  assert.deepEqual(ids, ["d1", "b1", "b2", "c1", "c2"]);
});

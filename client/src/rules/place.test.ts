import assert from "node:assert/strict";
import { test } from "node:test";
import type { Rule } from "@money/shared";

import { householdOf } from "../household.ts";
import { OWN_RULE_ID } from "./built-in.ts";
import {
  afterSheet,
  NOT_SEEN,
  placeOfRule,
  resolveRules,
  settledPlace,
  sheetRules,
  sheetSeen,
} from "./place.ts";

const HOUSEHOLD = householdOf({
  lenses: [{ key: "mila", members: ["mila"], accounts: ["bnka-mila"] }],
  accountNumbers: { "bnka-mila": "NL00BNKA0000000011" },
  savingsAccounts: [],
  otherAccounts: {},
});

const rule = (id: string, match: Rule["match"]): Rule => ({ id, category: "c-1", match });

const shop = rule("r-shop", { counterparty_contains: ["shop"] });
const trip = rule("r-trip", { date_from: "2025-07-01" });
const ours = rule("r-ours", { counterparty_accounts: ["NL00BNKA0000000011"] });
const theirs = rule("r-theirs", { counterparty_contains: ["garden"] });
const LENSES = [
  { key: "mila", rules: [trip, ours, shop] },
  { key: "ours", rules: [theirs] },
];

const resolve = (tab: Parameters<typeof resolveRules>[0]["tab"], id: string | null) =>
  resolveRules({ tab, rule: id }, "mila", LENSES, HOUSEHOLD);

test("a rule of the lens opens its own tab, with it named", () => {
  assert.deepEqual(resolve("date-ranges", "r-trip"), {
    kind: "here",
    tab: "date-ranges",
    rule: "r-trip",
  });
  assert.deepEqual(resolve(null, "r-ours"), { kind: "here", tab: "between-us", rule: "r-ours" });
  // A tab that is not the rule's gives way to the rule's.
  assert.deepEqual(resolve("common", "r-trip"), {
    kind: "here",
    tab: "date-ranges",
    rule: "r-trip",
  });
});

test("the built-in rule opens Between us, in the lens given, whatever tab the address names", () => {
  const builtIn = { kind: "here", tab: "between-us", rule: OWN_RULE_ID };
  assert.deepEqual(resolve("common", OWN_RULE_ID), builtIn);
  assert.deepEqual(resolve(null, OWN_RULE_ID), builtIn);
  assert.deepEqual(resolve("between-us", OWN_RULE_ID), builtIn);
  // Every lens has it, so it never shows another.
  assert.deepEqual(
    resolveRules({ tab: "common", rule: OWN_RULE_ID }, "ours", LENSES, HOUSEHOLD),
    builtIn,
  );
});

test("a rule of another of the person's lenses shows that lens", () => {
  assert.deepEqual(resolve("common", "r-theirs"), { kind: "lens", key: "ours" });
});

test("a rule in no lens gives the tab with nothing named", () => {
  assert.deepEqual(resolve("between-us", "r-gone"), {
    kind: "here",
    tab: "between-us",
    rule: null,
  });
  assert.deepEqual(resolve(null, "r-gone"), { kind: "here", tab: "common", rule: null });
});

test("with no rule named, the tab, or Common", () => {
  assert.deepEqual(resolve("date-ranges", null), { kind: "here", tab: "date-ranges", rule: null });
  assert.deepEqual(resolve(null, null), { kind: "here", tab: "common", rule: null });
});

test("a rule's place is its own tab", () => {
  assert.deepEqual(placeOfRule(trip, HOUSEHOLD), {
    screen: "rules",
    tab: "date-ranges",
    rule: "r-trip",
  });
  assert.deepEqual(placeOfRule(ours, HOUSEHOLD), {
    screen: "rules",
    tab: "between-us",
    rule: "r-ours",
  });
});

test("an address reached on a phone opens its rule's sheet", () => {
  const seen = sheetSeen(NOT_SEEN, "/rules/common/r-shop", false);
  assert.equal(seen.open, "/rules/common/r-shop");
  // The next address reached on the phone, a tap or a link, opens its own.
  assert.equal(sheetSeen(seen, "/rules/common/r-other", false).open, "/rules/common/r-other");
});

test("an address carried over from a laptop opens no sheet when the screen narrows", () => {
  const wide = sheetSeen(NOT_SEEN, "/rules/common/r-shop", true);
  assert.equal(wide.open, null);
  assert.equal(sheetSeen(wide, "/rules/common/r-shop", false).open, null);
});

test("widening closes the sheet, and narrowing again does not open it", () => {
  const phone = sheetSeen(NOT_SEEN, "/rules/common/r-shop", false);
  const laptop = sheetSeen(phone, "/rules/common/r-shop", true);
  assert.equal(laptop.open, null);
  assert.equal(sheetSeen(laptop, "/rules/common/r-shop", false).open, null);
});

test("nothing is seen before the width is known, and nothing changes when nothing does", () => {
  assert.equal(sheetSeen(NOT_SEEN, "/rules/common/r-shop", null), NOT_SEEN);
  const phone = sheetSeen(NOT_SEEN, "/rules/common/r-shop", false);
  assert.equal(sheetSeen(phone, "/rules/common/r-shop", false), phone);
  const laptop = sheetSeen(NOT_SEEN, "/rules/common", true);
  assert.equal(sheetSeen(laptop, "/rules/common", true), laptop);
});

test("on a laptop the address names the tab and the rule read", () => {
  assert.deepEqual(settledPlace("common", true, "r-shop", null), {
    screen: "rules",
    tab: "common",
    rule: "r-shop",
  });
  assert.deepEqual(settledPlace("common", true, null, null), {
    screen: "rules",
    tab: "common",
    rule: null,
  });
});

test("on a phone the address names the rule whose sheet is open, or the tab alone", () => {
  assert.deepEqual(settledPlace("date-ranges", false, "r-trip", "r-trip"), {
    screen: "rules",
    tab: "date-ranges",
    rule: "r-trip",
  });
  // Its rule gone, the sheet that says so keeps the address until it is closed.
  assert.deepEqual(settledPlace("common", false, null, "r-gone"), {
    screen: "rules",
    tab: "common",
    rule: "r-gone",
  });
  assert.deepEqual(settledPlace("common", false, null, null), {
    screen: "rules",
    tab: "common",
    rule: null,
  });
});

test("an address that names no tab is left naming none", () => {
  // A phone's `/rules` stays `/rules`; a laptop's names the rule it reads, under Common.
  assert.deepEqual(settledPlace(null, false, null, null), {
    screen: "rules",
    tab: null,
    rule: null,
  });
  assert.deepEqual(settledPlace(null, true, "r-shop", null), {
    screen: "rules",
    tab: null,
    rule: "r-shop",
  });
});

test("closing a sheet by Back rewrites the entry only when it names that sheet's rule", () => {
  // One step back, or a close of the sheet's own: the entry names the rule, and is left
  // naming the tab alone.
  assert.deepEqual(
    afterSheet({ screen: "rules", tab: "common", rule: "r-shop" }, ["r-shop"], "common"),
    { screen: "rules", tab: "common", rule: null },
  );
  // A jump back to another screen, one naming the same rule included, leaves its entry as it
  // was.
  assert.equal(afterSheet({ screen: "inbox" }, ["r-shop"], "common"), null);
  assert.equal(afterSheet({ screen: "transactions", rule: "r-shop" }, ["r-shop"], "common"), null);
  // So does a jump to an older entry of Rules, naming another rule or another tab alone.
  assert.equal(
    afterSheet({ screen: "rules", tab: "between-us", rule: "r-ours" }, ["r-shop"], "common"),
    null,
  );
  assert.equal(
    afterSheet({ screen: "rules", tab: "date-ranges", rule: null }, ["r-shop"], "common"),
    null,
  );
});

test("Back after Open <other> in a sheet closes it on the entry naming the first rule", () => {
  // The sheet opened on r-shop and then read r-other on its own entry, so the entry under it
  // still names r-shop. Back lands there, and it is left naming the tab alone.
  const shown = sheetRules(sheetRules(sheetRules([], true, "r-shop"), true, "r-other"), true, null);
  assert.deepEqual(shown, ["r-shop", "r-other"]);
  assert.deepEqual(
    afterSheet({ screen: "rules", tab: "common", rule: "r-shop" }, shown, "common"),
    {
      screen: "rules",
      tab: "common",
      rule: null,
    },
  );
  // Closed by its own means instead, it is at its own entry, which names the rule read last.
  assert.deepEqual(
    afterSheet({ screen: "rules", tab: "common", rule: "r-other" }, shown, "common"),
    { screen: "rules", tab: "common", rule: null },
  );
  // A rule it never showed is an older entry, left as it was.
  assert.equal(
    afterSheet({ screen: "rules", tab: "common", rule: "r-third" }, shown, "common"),
    null,
  );
});

test("a closed sheet has shown no rules, and an unchanged one keeps its list", () => {
  const shown = sheetRules([], true, "r-shop");
  assert.equal(sheetRules(shown, true, "r-shop"), shown);
  assert.deepEqual(sheetRules(shown, false, "r-shop"), []);
  const none = sheetRules([], false, null);
  assert.equal(sheetRules(none, false, null), none);
});

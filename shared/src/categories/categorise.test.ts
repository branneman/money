import assert from "node:assert/strict";
import { test } from "node:test";

import { aTransaction } from "../../testing/index.ts";
import type { Transaction } from "../archive/normalise.ts";
import { identityOf } from "../archive/record.ts";
import {
  categoriseAll,
  categoriseAllWith,
  categoriseOne,
  isUncategorised,
  resolveCategory,
  ruleMatches,
} from "./categorise.ts";
import type { Assigned, Categorised } from "./categorise.ts";
import type { Category, Match, Override, Rule, Trip } from "./documents.ts";
import type { OwnNumbers } from "./own.ts";
import { cleanText, phraseMatches } from "./text.ts";

const cat = (id: string, extra: Partial<Category> = {}): Category => ({
  id,
  name: id,
  description: "",
  group: "day-to-day",
  ...extra,
});
const rule = (id: string, category: string, match: Match = {}): Rule => ({ id, category, match });
const categories = [cat("groceries"), cat("salary"), cat("fun")];
const m = (match: Match, t: Partial<Transaction> = {}) =>
  ruleMatches(rule("r1", "groceries", match), aTransaction(t));
const noOverrides = new Map<string, Override>();
const overrideFor = (t: Transaction, category: string): Override => ({
  transaction: { account: t.account, source: t.source, id: t.id },
  category,
  by: "alex",
  at: "2026-02-01T10:00:00Z",
});
const noOwn: OwnNumbers = new Map();
const assigned = (c: Categorised | undefined): Assigned => {
  assert.ok(c !== undefined && !c.own, "expected a category or uncategorised");
  return c;
};
const categoryIn = (all: Map<string, Categorised>, t: Transaction): string | null =>
  assigned(all.get(identityOf(t))).category;

test("an override wins over a matching rule, and says by whom and when", () => {
  const t = aTransaction();
  const o = overrideFor(t, "fun");
  const result = categoriseOne(
    t,
    [rule("r1", "groceries")],
    new Map([[identityOf(t), o]]),
    categories,
    [],
  );
  assert.deepEqual(result, {
    own: false,
    category: "fun",
    why: { kind: "hand", by: "alex", at: o.at },
  });
});

test("the first matching rule wins, and why gives its index", () => {
  const rules = [
    rule("r1", "fun", { direction: "in" }),
    rule("r2", "groceries"),
    rule("r3", "fun"),
  ];
  assert.deepEqual(categoriseOne(aTransaction(), rules, noOverrides, categories, []), {
    own: false,
    category: "groceries",
    why: { kind: "rule", ruleId: "r2", index: 1 },
  });
});

test("nothing matching is uncategorised", () => {
  assert.deepEqual(categoriseOne(aTransaction(), [], noOverrides, categories, []), {
    own: false,
    category: null,
    why: { kind: "none" },
  });
});

test("accounts", () => {
  assert.equal(m({ accounts: ["bnka-current"] }), true);
  assert.equal(m({ accounts: ["other"] }), false);
});

test("direction", () => {
  assert.equal(m({ direction: "out" }, { amount: -5 }), true);
  assert.equal(m({ direction: "out" }, { amount: 5 }), false);
  assert.equal(m({ direction: "in" }, { amount: 5 }), true);
  assert.equal(m({ direction: "in" }, { amount: -5 }), false);
  assert.equal(m({ direction: "in" }, { amount: 0 }), false);
});

test("counterparty_name is a regex, ignoring case", () => {
  assert.equal(m({ counterparty_name: "^example" }), true);
  assert.equal(m({ counterparty_name: "^shop" }), false);
});

test("counterparty_accounts", () => {
  assert.equal(m({ counterparty_accounts: ["NL00X"] }, { counterparty_account: "NL00X" }), true);
  assert.equal(m({ counterparty_accounts: ["NL00X"] }, { counterparty_account: "NL00Y" }), false);
  assert.equal(m({ counterparty_accounts: ["NL00X"] }, { counterparty_account: null }), false);
});

test("description is a regex, ignoring case", () => {
  assert.equal(m({ description: "rent \\d+" }, { description: "RENT 12" }), true);
  assert.equal(m({ description: "rent \\d+" }, { description: "rent" }), false);
});

test("amount_min and amount_max use the absolute amount, inclusive", () => {
  assert.equal(m({ amount_min: 500 }, { amount: -500 }), true);
  assert.equal(m({ amount_min: 500 }, { amount: -499 }), false);
  assert.equal(m({ amount_max: 500 }, { amount: 500 }), true);
  assert.equal(m({ amount_max: 500 }, { amount: 501 }), false);
});

test("date_from and date_to are inclusive", () => {
  assert.equal(m({ date_from: "2026-01-01" }, { date: "2026-01-01" }), true);
  assert.equal(m({ date_from: "2026-01-02" }, { date: "2026-01-01" }), false);
  assert.equal(m({ date_to: "2026-01-01" }, { date: "2026-01-01" }), true);
  assert.equal(m({ date_to: "2025-12-31" }, { date: "2026-01-01" }), false);
});

test("counterparty_contains holds when any phrase matches", () => {
  assert.equal(m({ counterparty_contains: ["nope", "shop"] }), true);
  assert.equal(m({ counterparty_contains: ["nope"] }), false);
});

test("description_contains holds when any phrase matches", () => {
  assert.equal(
    m({ description_contains: ["nope", "rent"] }, { description: "Monthly rent 12" }),
    true,
  );
  assert.equal(m({ description_contains: ["nope"] }, { description: "Monthly rent" }), false);
});

test("all conditions must hold; an empty match matches everything", () => {
  assert.equal(m({}), true);
  assert.equal(m({ direction: "out", accounts: ["other"] }), false);
});

test("text conditions on a null counterparty name do not match and do not throw", () => {
  const t = { counterparty_name: null };
  assert.equal(m({ counterparty_contains: ["shop"] }, t), false);
  assert.equal(m({ counterparty_name: "shop" }, t), false);
  assert.equal(m({ counterparty_name: ".*" }, t), false);
});

test("resolveCategory follows a merge once, and gives null for deleted or unknown", () => {
  const cs = [
    cat("a", { merged_into: "b" }),
    cat("b"),
    cat("c", { deleted: true }),
    cat("d", { merged_into: "c" }),
  ];
  assert.equal(resolveCategory("a", cs), "b");
  assert.equal(resolveCategory("b", cs), "b");
  assert.equal(resolveCategory("c", cs), null);
  assert.equal(resolveCategory("d", cs), null);
  assert.equal(resolveCategory("zzz", cs), null);
});

test("a rule naming a merged category gives its target", () => {
  const cs = [cat("old", { merged_into: "groceries" }), cat("groceries")];
  assert.equal(
    categoriseOne(aTransaction(), [rule("r1", "old")], noOverrides, cs, []).category,
    "groceries",
  );
});

test("a rule naming a deleted category is skipped", () => {
  const cs = [cat("gone", { deleted: true }), cat("fun")];
  const rules = [rule("r1", "gone"), rule("r2", "fun")];
  assert.deepEqual(categoriseOne(aTransaction(), rules, noOverrides, cs, []), {
    own: false,
    category: "fun",
    why: { kind: "rule", ruleId: "r2", index: 1 },
  });
});

test("an override to a deleted category is ignored", () => {
  const t = aTransaction();
  const cs = [cat("gone", { deleted: true }), cat("fun")];
  const overrides = new Map([[identityOf(t), overrideFor(t, "gone")]]);
  assert.equal(categoriseOne(t, [rule("r1", "fun")], overrides, cs, []).why.kind, "rule");
});

test("takes_from takes the groceries and the uncategorised of its days, and leaves the salary", () => {
  const rules = [
    rule("r1", "fun", { date_from: "2026-03-01", takes_from: ["groceries", "uncategorised"] }),
    rule("r2", "groceries", { counterparty_contains: ["shop"] }),
    rule("r3", "salary", { direction: "in" }),
  ];
  const day = { date: "2026-03-05" };
  const shop = aTransaction({ ...day, id: "a" });
  const pay = aTransaction({ ...day, id: "b", amount: 5000, counterparty_name: "Employer" });
  const other = aTransaction({ ...day, id: "c", counterparty_name: "Mystery" });
  const early = aTransaction({ id: "d", date: "2026-02-01" });
  const all = categoriseAll([shop, pay, other, early], rules, [], categories, noOwn, []);
  assert.equal(categoryIn(all, shop), "fun");
  assert.equal(categoryIn(all, pay), "salary");
  assert.deepEqual(all.get(identityOf(other)), {
    own: false,
    category: "fun",
    why: { kind: "rule", ruleId: "r1", index: 0 },
  });
  assert.equal(categoryIn(all, early), "groceries");
});

test("a chain of takes_from rules each see what the rules after them give", () => {
  const rules = [
    rule("r1", "fun", { takes_from: ["salary"] }),
    rule("r2", "salary", { takes_from: ["groceries"] }),
    rule("r3", "groceries"),
  ];
  // r3 gives groceries; r2 takes it (salary); r1 then sees salary and takes it (fun).
  assert.deepEqual(categoriseOne(aTransaction(), rules, noOverrides, categories, []), {
    own: false,
    category: "fun",
    why: { kind: "rule", ruleId: "r1", index: 0 },
  });
  // Without r3, r2 sees uncategorised and does not hold, and r1 sees nothing it takes.
  assert.deepEqual(categoriseOne(aTransaction(), rules.slice(0, 2), noOverrides, categories, []), {
    own: false,
    category: null,
    why: { kind: "none" },
  });
});

test("takes_from sees merged categories by their target", () => {
  const cs = [cat("old", { merged_into: "groceries" }), cat("groceries"), cat("fun")];
  const rules = [rule("r1", "fun", { takes_from: ["groceries"] }), rule("r2", "old")];
  assert.equal(categoriseOne(aTransaction(), rules, noOverrides, cs, []).category, "fun");
});

test("categoriseAll is keyed by identity and applies overrides", () => {
  const t = aTransaction();
  const all = categoriseAll(
    [t],
    [rule("r1", "groceries")],
    [overrideFor(t, "fun")],
    categories,
    noOwn,
    [],
  );
  assert.deepEqual([...all.keys()], [identityOf(t)]);
  assert.equal(assigned(all.get(identityOf(t))).why.kind, "hand");
});

test("takes_from entries are read through merges", () => {
  const cs = [cat("old", { merged_into: "groceries" }), cat("groceries"), cat("fun")];
  const rules = [rule("r1", "fun", { takes_from: ["old"] }), rule("r2", "groceries")];
  assert.deepEqual(categoriseOne(aTransaction(), rules, noOverrides, cs, []), {
    own: false,
    category: "fun",
    why: { kind: "rule", ruleId: "r1", index: 0 },
  });
});

test("a takes_from entry that is deleted never holds", () => {
  const cs = [cat("gone", { deleted: true }), cat("groceries"), cat("fun")];
  const rules = [rule("r1", "fun", { takes_from: ["gone"] }), rule("r2", "groceries")];
  assert.equal(categoriseOne(aTransaction(), rules, noOverrides, cs, []).category, "groceries");
});

test("amount_max on the absolute amount of money out", () => {
  assert.equal(m({ amount_max: 500 }, { amount: -501 }), false);
  assert.equal(m({ amount_max: 500 }, { amount: -500 }), true);
});

test("a takes_from rule whose own category is deleted is skipped", () => {
  const cs = [cat("gone", { deleted: true }), cat("groceries")];
  const rules = [rule("r1", "gone", { takes_from: ["groceries"] }), rule("r2", "groceries")];
  const result = categoriseOne(aTransaction(), rules, noOverrides, cs, []);
  assert.deepEqual(result, {
    own: false,
    category: "groceries",
    why: { kind: "rule", ruleId: "r2", index: 1 },
  });
});

test("an override to a merged category gives the target", () => {
  const t = aTransaction();
  const cs = [cat("old", { merged_into: "fun" }), cat("fun")];
  const overrides = new Map([[identityOf(t), overrideFor(t, "old")]]);
  assert.equal(categoriseOne(t, [], overrides, cs, []).category, "fun");
});

test("restoring a category brings its rules and overrides back", () => {
  const t = aTransaction();
  const rules = [rule("r1", "gone"), rule("r2", "fun")];
  const overrides = new Map([[identityOf(t), overrideFor(t, "gone")]]);
  const deleted = [cat("gone", { deleted: true }), cat("fun")];
  const restored = [cat("gone"), cat("fun")];
  assert.deepEqual(categoriseOne(t, rules, new Map(), deleted, []).why, {
    kind: "rule",
    ruleId: "r2",
    index: 1,
  });
  assert.equal(categoriseOne(t, rules, new Map(), restored, []).category, "gone");
  assert.equal(categoriseOne(t, rules, overrides, deleted, []).why.kind, "rule");
  assert.deepEqual(categoriseOne(t, rules, overrides, restored, []), {
    own: false,
    category: "gone",
    why: { kind: "hand", by: "alex", at: "2026-02-01T10:00:00Z" },
  });
});

test("categoriseAll cleans each phrase once and each transaction's texts at most once", () => {
  let cleanups = 0;
  const counting = (text: string): string => {
    cleanups++;
    return cleanText(text);
  };
  const transactions = Array.from({ length: 300 }, (_, i) =>
    aTransaction({ id: `t${i}`, counterparty_name: `Shop ${i} Utrecht`, description: `Card ${i}` }),
  );
  // None match, so every transaction is tried against every rule: the worst case.
  const rules = Array.from({ length: 200 }, (_, i) =>
    rule(`r${i}`, "groceries", {
      counterparty_contains: [`bakery x${i}`, `garage y${i}`],
      description_contains: [`fuel z${i}`],
    }),
  );
  const result = categoriseAllWith(counting)(transactions, rules, [], categories, noOwn, []);
  assert.equal(result.size, 300);
  assert.ok([...result.values()].every((c) => isUncategorised(c)));
  // 600 phrases, and two texts for each of 300 transactions.
  assert.ok(cleanups <= 600 + 2 * 300, `${cleanups} cleanups`);
});

test("categoriseAll matches phrases exactly as phraseMatches does", () => {
  const names = ["Coffee Shop Central", "CAFÉ DE HOEK", "Shop-8563, Utrecht", "x"];
  const phrases = ["shop", "hop", "café", "coffee central", "shop central", "123", "de hoek"];
  const transactions = names.map((name, i) =>
    aTransaction({ id: `t${i}`, counterparty_name: name, description: name }),
  );
  for (const phrase of phrases) {
    for (const field of ["counterparty_contains", "description_contains"] as const) {
      const rules = [rule("r1", "groceries", { [field]: [phrase] })];
      const result = categoriseAll(transactions, rules, [], categories, noOwn, []);
      for (const t of transactions) {
        const expected = phraseMatches(phrase, t.description) ? "groceries" : null;
        assert.equal(categoryIn(result, t), expected, `${phrase} ${t.description}`);
      }
    }
  }
});

const savings = "NL00BNKA0000000002";
const own: OwnNumbers = new Map([[savings, "savings"]]);
const toSavings = aTransaction({ id: "s", counterparty_account: savings });

test("a transfer between own accounts has no category, though an override is stored on it", () => {
  const all = categoriseAll(
    [toSavings],
    [rule("r1", "groceries")],
    [overrideFor(toSavings, "fun")],
    categories,
    own,
    [],
  );
  assert.deepEqual(all.get(identityOf(toSavings)), { own: true });
});

test("no rule sees a transfer between own accounts, not even one taking over uncategorised", () => {
  const matching = [rule("r1", "groceries", { counterparty_accounts: [savings] })];
  const takesOver = [rule("r1", "fun", { takes_from: ["uncategorised"] })];
  for (const rules of [matching, takesOver]) {
    const all = categoriseAll([toSavings], rules, [], categories, own, []);
    assert.deepEqual(all.get(identityOf(toSavings)), { own: true });
  }
});

test("a booking against its own account is categorised by the rules, and reaches the inbox without one", () => {
  const ownAccount = aTransaction({ id: "o", account: "main", counterparty_account: savings });
  const both = new Map([[savings, "main"]]);
  const matched = categoriseAll([ownAccount], [rule("r1", "groceries")], [], categories, both, []);
  assert.equal(categoryIn(matched, ownAccount), "groceries");
  const unmatched = categoriseAll([ownAccount], [], [], categories, both, []);
  assert.ok(isUncategorised(unmatched.get(identityOf(ownAccount))!));
});

test("a transfer to an account outside the set is categorised as before", () => {
  const elsewhere = aTransaction({ id: "e", counterparty_account: "NL00BNKA0000000009" });
  const all = categoriseAll([elsewhere], [rule("r1", "groceries")], [], categories, own, []);
  assert.deepEqual(all.get(identityOf(elsewhere)), {
    own: false,
    category: "groceries",
    why: { kind: "rule", ruleId: "r1", index: 0 },
  });
});

test("only an assigned result without a category is uncategorised", () => {
  assert.equal(isUncategorised({ own: true }), false);
  assert.equal(isUncategorised({ own: false, category: null, why: { kind: "none" } }), true);
  assert.equal(
    isUncategorised({ own: false, category: "fun", why: { kind: "rule", ruleId: "r1", index: 0 } }),
    false,
  );
});

// Trips: Holidays is the trip's category in these, and Spain the trip.
const withHolidays = [...categories, cat("holidays", { group: "irregular" })];
const refOf = (t: Transaction) => ({ account: t.account, source: t.source, id: t.id });
const spain = (extra: Partial<Trip> = {}): Trip => ({
  id: "t-spain2026",
  name: "Spain",
  from: "2026-03-01",
  to: "2026-03-10",
  category: "holidays",
  takes_from: ["groceries", "uncategorised"],
  payments: [],
  ...extra,
});
const shopRule = rule("r-shop", "groceries", { counterparty_contains: ["shop"] });
const salaryRule = rule("r-pay", "salary", { direction: "in" });
const inTrip = { date: "2026-03-05" };
const shopIn = aTransaction({ ...inTrip, id: "shop" });
const payIn = aTransaction({ ...inTrip, id: "pay", amount: 5000, counterparty_name: "Employer" });
const mysteryIn = aTransaction({ ...inTrip, id: "mystery", counterparty_name: "Mystery" });

test("a payment added to a trip takes the trip's category over a Common rule", () => {
  const booking = aTransaction({ id: "booking", date: "2026-01-15" });
  const trips = [spain({ payments: [refOf(booking)] })];
  assert.deepEqual(categoriseOne(booking, [shopRule], noOverrides, withHolidays, trips), {
    own: false,
    category: "holidays",
    why: { kind: "trip", tripId: "t-spain2026", added: true, below: null },
  });
  // Without the trip, the rule takes it.
  assert.equal(
    categoriseOne(booking, [shopRule], noOverrides, withHolidays, []).category,
    "groceries",
  );
});

test("a payment added to a trip takes the trip's category over a stored date range", () => {
  const booking = aTransaction({ id: "booking", date: "2026-01-15" });
  const january = rule("r-jan", "fun", { date_from: "2026-01-01", date_to: "2026-01-31" });
  const trips = [spain({ payments: [refOf(booking)] })];
  const all = categoriseAll([booking], [january, shopRule], [], withHolidays, noOwn, trips);
  assert.deepEqual(all.get(identityOf(booking)), {
    own: false,
    category: "holidays",
    why: { kind: "trip", tripId: "t-spain2026", added: true, below: null },
  });
});

test("an override beats a payment added to a trip", () => {
  const booking = aTransaction({ id: "booking", date: "2026-01-15" });
  const trips = [spain({ payments: [refOf(booking)] })];
  const overrides = new Map([[identityOf(booking), overrideFor(booking, "fun")]]);
  assert.deepEqual(categoriseOne(booking, [shopRule], overrides, withHolidays, trips), {
    own: false,
    category: "fun",
    why: { kind: "hand", by: "alex", at: "2026-02-01T10:00:00Z" },
  });
});

test("a trip's days take what the rules give one of its takes_from, and leave the rest", () => {
  const before = aTransaction({ id: "before", date: "2026-02-28" });
  const all = categoriseAll(
    [shopIn, payIn, mysteryIn, before],
    [shopRule, salaryRule],
    [],
    withHolidays,
    noOwn,
    [spain()],
  );
  // `below` is what the rules would have given: Groceries, or uncategorised.
  assert.deepEqual(all.get(identityOf(shopIn)), {
    own: false,
    category: "holidays",
    why: { kind: "trip", tripId: "t-spain2026", added: false, below: "groceries" },
  });
  assert.deepEqual(all.get(identityOf(mysteryIn)), {
    own: false,
    category: "holidays",
    why: { kind: "trip", tripId: "t-spain2026", added: false, below: null },
  });
  assert.deepEqual(all.get(identityOf(payIn)), {
    own: false,
    category: "salary",
    why: { kind: "rule", ruleId: "r-pay", index: 1 },
  });
  assert.equal(categoryIn(all, before), "groceries");
});

test("a trip over the days of a stored date range takes what it takes alone, and the date range the rest", () => {
  // The date range would give Holidays to everything on those days, so a trip reading it would
  // see no Groceries there to take.
  const summer = rule("r-summer", "holidays", { date_from: "2026-03-01", date_to: "2026-03-10" });
  const rules = [summer, shopRule, salaryRule];
  const trip = spain({ takes_from: ["groceries"] });
  const all = categoriseAll([shopIn, payIn, mysteryIn], rules, [], withHolidays, noOwn, [trip]);
  assert.deepEqual(all.get(identityOf(shopIn)), {
    own: false,
    category: "holidays",
    why: { kind: "trip", tripId: "t-spain2026", added: false, below: "groceries" },
  });
  for (const t of [payIn, mysteryIn]) {
    assert.deepEqual(all.get(identityOf(t)), {
      own: false,
      category: "holidays",
      why: { kind: "rule", ruleId: "r-summer", index: 0 },
    });
  }
});

test("a trip whose category is deleted gives the rules' answer, for added payments and days alike", () => {
  const cs = [...categories, cat("holidays", { deleted: true })];
  const booking = aTransaction({ id: "booking", date: "2026-01-15" });
  const trips = [spain({ payments: [refOf(booking)] })];
  const all = categoriseAll([booking, shopIn, mysteryIn], [shopRule], [], cs, noOwn, trips);
  assert.deepEqual(all.get(identityOf(booking)), {
    own: false,
    category: "groceries",
    why: { kind: "rule", ruleId: "r-shop", index: 0 },
  });
  assert.equal(categoryIn(all, shopIn), "groceries");
  assert.deepEqual(all.get(identityOf(mysteryIn)), {
    own: false,
    category: null,
    why: { kind: "none" },
  });
});

test("a trip whose category is merged gives the category it was merged into", () => {
  const cs = [...withHolidays, cat("trips", { merged_into: "holidays" })];
  const booking = aTransaction({ id: "booking", date: "2026-01-15" });
  const trips = [spain({ category: "trips", payments: [refOf(booking)] })];
  const all = categoriseAll([booking, shopIn], [shopRule], [], cs, noOwn, trips);
  assert.equal(categoryIn(all, booking), "holidays");
  assert.equal(categoryIn(all, shopIn), "holidays");
});

test("a trip's takes_from entries are read through merges", () => {
  const cs = [...withHolidays, cat("food", { merged_into: "groceries" })];
  const trips = [spain({ takes_from: ["food"] })];
  assert.equal(categoriseOne(shopIn, [shopRule], noOverrides, cs, trips).category, "holidays");
});

test("a trip that takes over nothing takes only the payments added to it", () => {
  const trips = [spain({ takes_from: [], payments: [refOf(payIn)] })];
  const all = categoriseAll(
    [shopIn, payIn, mysteryIn],
    [shopRule, salaryRule],
    [],
    withHolidays,
    noOwn,
    trips,
  );
  assert.equal(categoryIn(all, shopIn), "groceries");
  assert.equal(categoryIn(all, payIn), "holidays");
  assert.equal(categoryIn(all, mysteryIn), null);
});

test("a transfer between own accounts is never in a trip, added or on its days", () => {
  const onItsDays = aTransaction({ ...inTrip, id: "s1", counterparty_account: savings });
  const added = aTransaction({ id: "s2", date: "2026-01-15", counterparty_account: savings });
  const trips = [spain({ payments: [refOf(added)] })];
  const all = categoriseAll([onItsDays, added], [], [], withHolidays, own, trips);
  assert.deepEqual(all.get(identityOf(onItsDays)), { own: true });
  assert.deepEqual(all.get(identityOf(added)), { own: true });
});

// Two trips side by side: Spain, and Italy over the days after it.
const italy = (extra: Partial<Trip> = {}): Trip =>
  spain({
    id: "t-italy2026",
    name: "Italy",
    from: "2026-03-11",
    to: "2026-03-20",
    category: "fun",
    takes_from: ["groceries", "uncategorised"],
    ...extra,
  });

test("a payment added to one trip wins over another trip's days it falls on", () => {
  const onItalysDays = aTransaction({ id: "booking", date: "2026-03-15" });
  const trips = [spain({ payments: [refOf(onItalysDays)] }), italy()];
  assert.deepEqual(categoriseOne(onItalysDays, [shopRule], noOverrides, withHolidays, trips), {
    own: false,
    category: "holidays",
    why: { kind: "trip", tripId: "t-spain2026", added: true, below: null },
  });
});

test("a payment added to a trip whose category is deleted falls through to the days it falls on", () => {
  const cs = [
    ...withHolidays.filter((c) => c.id !== "holidays"),
    cat("holidays", { deleted: true }),
  ];
  const onItalysDays = aTransaction({ id: "booking", date: "2026-03-15" });
  const trips = [spain({ payments: [refOf(onItalysDays)] }), italy()];
  assert.deepEqual(categoriseOne(onItalysDays, [shopRule], noOverrides, cs, trips), {
    own: false,
    category: "fun",
    why: { kind: "trip", tripId: "t-italy2026", added: false, below: "groceries" },
  });
});

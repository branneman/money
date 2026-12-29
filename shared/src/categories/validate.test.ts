import assert from "node:assert/strict";
import { test } from "node:test";

import type { CategoriesDocument, RulesDocument } from "./documents.ts";
import {
  categoriesChangeProblems,
  oneOffChangeProblems,
  recurringChangeProblems,
  overrideChangeProblems,
  parseCategories,
  parseOneOffChange,
  parseOneOffs,
  parseOverrideChange,
  parseOverrides,
  parseRecurring,
  parseRecurringChange,
  parseRules,
  parseTripChange,
  parseTrips,
  rulesChangeProblems,
  tripChangeProblems,
} from "./validate.ts";

const cat = (id: string, extra: object = {}) => ({
  id,
  name: `Name ${id}`,
  description: "",
  group: "day-to-day",
  ...extra,
});
const categories = (...list: object[]) => ({ version: 1, categories: list });
const rule = (id: string, match: object = {}, extra: object = {}) => ({
  id,
  category: "c-aaaaaaaa",
  match,
  ...extra,
});
const rules = (...list: object[]) => ({ version: 1, rules: list });
const ref = { account: "main", source: "api", id: "t1" };
const override = (extra: object = {}) => ({
  transaction: ref,
  category: "c-aaaaaaaa",
  by: "mila",
  at: "2026-12-01T10:00:00Z",
  ...extra,
});
const overrides = (...list: object[]) => ({ version: 1, overrides: list });

type Result = { ok: boolean; problems?: string[] };
const problemsOf = (result: Result): string[] => (result.ok ? [] : (result.problems ?? []));

const refuses = (result: Result, expected: string, secret?: string) => {
  const problems = problemsOf(result);
  assert.ok(problems.length > 0, "expected a refusal");
  assert.ok(
    problems.some((p) => p.startsWith(expected)),
    `no problem starts with ${expected}: ${JSON.stringify(problems)}`,
  );
  if (secret !== undefined) {
    assert.ok(!problems.join("\n").includes(secret), "a value leaked into a problem");
  }
};

test("a valid categories document passes", () => {
  const doc = categories(
    cat("c-aaaaaaaa"),
    cat("c-bbbbbbbb", { deleted: true }),
    cat("c-cccccccc", { merged_into: "c-aaaaaaaa" }),
  );
  assert.deepEqual(parseCategories(doc), { ok: true, value: doc });
});

test("a category of the group between-us passes", () => {
  const doc = categories(cat("c-aaaaaaaa", { group: "between-us" }));
  assert.deepEqual(parseCategories(doc), { ok: true, value: doc });
});

test("categories: shape refusals name the position and not the value", () => {
  refuses(parseCategories(null), "categories:");
  refuses(parseCategories({ version: -1, categories: [] }), "categories:");
  refuses(parseCategories({ version: 1.5, categories: [] }), "categories:");
  refuses(parseCategories({ version: 1, categories: [], extra: 1 }), "categories:");
  refuses(
    parseCategories(categories(cat("c-aaaaaaaa"), cat("BAD-ID-SECRET"))),
    "categories, entry 2:",
    "BAD-ID-SECRET",
  );
  refuses(parseCategories(categories(cat("c-aaaaaaaa", { name: "   " }))), "categories, entry 1:");
  refuses(
    parseCategories(categories(cat("c-aaaaaaaa", { name: "x".repeat(101) }))),
    "categories, entry 1:",
  );
  refuses(
    parseCategories(categories(cat("c-aaaaaaaa", { description: "x".repeat(1001) }))),
    "categories, entry 1:",
  );
  refuses(
    parseCategories(categories(cat("c-aaaaaaaa", { description: 3 }))),
    "categories, entry 1:",
  );
  refuses(
    parseCategories(categories(cat("c-aaaaaaaa", { group: "nope" }))),
    "categories, entry 1:",
  );
  refuses(
    parseCategories(categories(cat("c-aaaaaaaa", { deleted: false }))),
    "categories, entry 1:",
  );
  refuses(parseCategories(categories(cat("c-aaaaaaaa", { color: "red" }))), "categories, entry 1:");
});

test("categories: duplicate ids and in-use names are refused, ignoring case and spaces", () => {
  refuses(
    parseCategories(categories(cat("c-aaaaaaaa"), cat("c-aaaaaaaa"))),
    "categories, entry 2:",
  );
  refuses(
    parseCategories(
      categories(cat("c-aaaaaaaa", { name: "Food" }), cat("c-bbbbbbbb", { name: "  fOOd " })),
    ),
    "categories, entry 2:",
    "fOOd",
  );
});

test("categories: a deleted category's name may be reused", () => {
  const doc = categories(
    cat("c-aaaaaaaa", { name: "Food", deleted: true }),
    cat("c-bbbbbbbb", { name: "food" }),
  );
  assert.equal(parseCategories(doc).ok, true);
});

test("categories: merged_into names a category in use, and not itself", () => {
  refuses(
    parseCategories(categories(cat("c-aaaaaaaa", { merged_into: "c-aaaaaaaa" }))),
    "categories, entry 1:",
  );
  refuses(
    parseCategories(categories(cat("c-aaaaaaaa", { merged_into: "c-cccccccc" }))),
    "categories, entry 1:",
    "c-cccccccc",
  );
  refuses(
    parseCategories(
      categories(
        cat("c-aaaaaaaa", { deleted: true }),
        cat("c-bbbbbbbb", { merged_into: "c-aaaaaaaa" }),
      ),
    ),
    "categories, entry 2:",
  );
  refuses(
    parseCategories(
      categories(
        cat("c-aaaaaaaa", { merged_into: "c-bbbbbbbb" }),
        cat("c-bbbbbbbb", { merged_into: "c-cccccccc" }),
        cat("c-cccccccc"),
      ),
    ),
    "categories, entry 1:",
  );
  refuses(
    parseCategories(categories(cat("c-aaaaaaaa"), cat("c-bbbbbbbb", { merged_into: 4 }))),
    "categories, entry 2:",
  );
});

test("categories: a category is deleted or merged, never both", () => {
  refuses(
    parseCategories(
      categories(
        cat("c-aaaaaaaa"),
        cat("c-bbbbbbbb", { deleted: true, merged_into: "c-aaaaaaaa" }),
      ),
    ),
    "categories, entry 2:",
  );
});

test("a valid rules document passes, every condition once", () => {
  const doc = rules(
    rule(
      "r-aaaaaaaa",
      {
        accounts: ["main"],
        direction: "out",
        counterparty_name: "^shop",
        counterparty_accounts: ["NL00X"],
        description: "rent|huur",
        amount_min: 0,
        amount_max: 500,
        date_from: "2026-01-01",
        date_to: "2026-12-31",
        counterparty_contains: ["Shop"],
        description_contains: ["rent"],
        takes_from: ["c-bbbbbbbb", "uncategorised"],
      },
      { name: "Rent" },
    ),
    rule("r-bbbbbbbb"),
  );
  assert.deepEqual(parseRules(doc), { ok: true, value: doc });
});

const badMatch = (match: object, secret?: string) =>
  refuses(
    parseRules(rules(rule("r-aaaaaaaa"), rule("r-bbbbbbbb", match))),
    "rules, entry 2, match:",
    secret,
  );

test("rules: top-level and entry shape refusals", () => {
  refuses(parseRules([]), "rules:");
  refuses(parseRules({ version: 1, rules: {} }), "rules:");
  refuses(parseRules({ version: 1, rules: [], x: 1 }), "rules:");
  refuses(parseRules(rules(rule("r-aaaaaaaa"), rule("SECRETID"))), "rules, entry 2:", "SECRETID");
  refuses(parseRules(rules(rule("r-aaaaaaaa"), rule("r-aaaaaaaa"))), "rules, entry 2:");
  refuses(parseRules(rules(rule("r-aaaaaaaa", {}, { name: "x".repeat(101) }))), "rules, entry 1:");
  refuses(parseRules(rules(rule("r-aaaaaaaa", {}, { name: 3 }))), "rules, entry 1:");
  refuses(
    parseRules(rules(rule("r-aaaaaaaa", {}, { category: "uncategorised" }))),
    "rules, entry 1:",
  );
  refuses(parseRules(rules(rule("r-aaaaaaaa", {}, { extra: 1 }))), "rules, entry 1:");
  refuses(
    parseRules(rules({ id: "r-aaaaaaaa", category: "c-aaaaaaaa", match: [] })),
    "rules, entry 1:",
  );
  refuses(
    parseRules({
      version: 1,
      rules: Array.from({ length: 2001 }, (_, i) => rule(`r-${String(i).padStart(8, "0")}`)),
    }),
    "rules:",
  );
});

test("rules: condition refusals name the position, not the value", () => {
  badMatch({ colour: "red" });
  badMatch({ accounts: [] });
  badMatch({ accounts: ["Bad Key SECRET"] }, "SECRET");
  badMatch({ direction: "sideways" });
  badMatch({ counterparty_name: "" });
  badMatch({ counterparty_name: "(SECRET" }, "SECRET");
  badMatch({ counterparty_name: "x".repeat(501) });
  badMatch({ description: "[SECRET" }, "SECRET");
  badMatch({ description: 4 });
  badMatch({ counterparty_accounts: [] });
  badMatch({ counterparty_accounts: [""] });
  badMatch({ counterparty_accounts: ["x".repeat(65)] });
  badMatch({ amount_min: -1 });
  badMatch({ amount_min: 1.5 });
  badMatch({ amount_max: "5" });
  badMatch({ amount_min: 10, amount_max: 5 });
  badMatch({ date_from: "2026-02-30" });
  badMatch({ date_to: "tomorrow" });
  badMatch({ date_from: "2026-05-02", date_to: "2026-05-01" });
  badMatch({ counterparty_contains: [] });
  badMatch({ counterparty_contains: ["123 456"] });
  badMatch({ description_contains: ["x".repeat(501)] });
  badMatch({ description_contains: "rent" });
  badMatch({ takes_from: [] });
  badMatch({ takes_from: ["food"] });
});

test("rules: equal bounds are allowed", () => {
  const match = { amount_min: 5, amount_max: 5, date_from: "2026-01-01", date_to: "2026-01-01" };
  assert.equal(parseRules(rules(rule("r-aaaaaaaa", match))).ok, true);
});

test("rules: every problem is reported", () => {
  const result = parseRules(rules(rule("bad"), rule("r-bbbbbbbb", { direction: "x" })));
  assert.equal(problemsOf(result).length >= 2, true);
});

test("a valid overrides document passes", () => {
  const doc = overrides(override(), override({ transaction: { ...ref, id: "t2" } }));
  assert.deepEqual(parseOverrides(doc), { ok: true, value: doc });
});

test("overrides: refusals", () => {
  const withRef = (extra: object) => overrides(override({ transaction: { ...ref, ...extra } }));
  refuses(parseOverrides(null), "overrides:");
  refuses(parseOverrides({ version: 1, overrides: [], x: 1 }), "overrides:");
  refuses(parseOverrides(overrides(override({ extra: 1 }))), "overrides, entry 1:");
  refuses(parseOverrides(withRef({ extra: 1 })), "overrides, entry 1:");
  refuses(parseOverrides(withRef({ account: "A B" })), "overrides, entry 1:");
  refuses(parseOverrides(withRef({ source: "csv" })), "overrides, entry 1:");
  refuses(parseOverrides(withRef({ id: "" })), "overrides, entry 1:");
  refuses(parseOverrides(withRef({ id: "x".repeat(201) })), "overrides, entry 1:");
  refuses(
    parseOverrides(overrides(override({ category: "uncategorised" }))),
    "overrides, entry 1:",
  );
  refuses(parseOverrides(overrides(override({ by: "Mila" }))), "overrides, entry 1:");
  refuses(parseOverrides(overrides(override({ at: "2026-12-01" }))), "overrides, entry 1:");
  refuses(
    parseOverrides(overrides(override(), override({ category: "c-bbbbbbbb" }))),
    "overrides, entry 2:",
  );
});

test("override change: valid, and refusals", () => {
  const good = {
    version: 3,
    set: [{ transaction: ref, category: "c-aaaaaaaa" }],
    clear: [{ ...ref, id: "t2" }],
  };
  assert.deepEqual(parseOverrideChange(good), { ok: true, value: good });
  assert.equal(parseOverrideChange({ version: 0, set: [], clear: [{ ...ref }] }).ok, true);
  refuses(parseOverrideChange({ version: 0, set: [], clear: [] }), "change:");
  refuses(parseOverrideChange({ version: 0, set: [] }), "change:");
  refuses(parseOverrideChange({ ...good, extra: 1 }), "change:");
  refuses(parseOverrideChange({ ...good, version: -2 }), "change:");
  refuses(
    parseOverrideChange({ ...good, set: [{ transaction: ref, category: "c-aaaaaaaa", by: "x" }] }),
    "change, set entry 1:",
  );
  refuses(
    parseOverrideChange({ ...good, set: [{ transaction: ref, category: "nope" }] }),
    "change, set entry 1:",
  );
  refuses(
    parseOverrideChange({ ...good, clear: [{ ...ref, source: "x" }] }),
    "change, clear entry 1:",
  );
  refuses(
    parseOverrideChange({
      version: 1,
      set: [
        { transaction: ref, category: "c-aaaaaaaa" },
        { transaction: ref, category: "c-bbbbbbbb" },
      ],
      clear: [],
    }),
    "change, set entry 2:",
  );
  refuses(parseOverrideChange({ ...good, clear: [ref] }), "change, clear entry 1:");
});

const stored: CategoriesDocument = {
  version: 2,
  categories: [
    { id: "c-aaaaaaaa", name: "A", description: "", group: "income" },
    { id: "c-bbbbbbbb", name: "B", description: "", group: "income", deleted: true },
  ],
};

test("categories change: every stored id must remain", () => {
  assert.deepEqual(categoriesChangeProblems(stored, stored), []);
  const next = { version: 2, categories: [stored.categories[0]] };
  const problems = categoriesChangeProblems(next, stored);
  assert.equal(problems.length, 1);
  assert.ok(!problems[0].includes("c-bbbbbbbb"));
});

const storedRules: RulesDocument = {
  version: 1,
  rules: [{ id: "r-aaaaaaaa", category: "c-aaaaaaaa", match: { accounts: ["gone"] } }],
};

test("rules change: unchanged rule may keep an account outside the set; a changed one may not", () => {
  assert.deepEqual(rulesChangeProblems(storedRules, storedRules, ["main"], stored), []);
  const changed: RulesDocument = {
    version: 1,
    rules: [{ id: "r-aaaaaaaa", category: "c-bbbbbbbb", match: { accounts: ["gone"] } }],
  };
  const problems = rulesChangeProblems(changed, storedRules, ["main"], stored);
  assert.equal(problems.length, 1);
  assert.ok(problems[0].startsWith("rules, entry 1:"));
  const added: RulesDocument = {
    version: 1,
    rules: [
      ...storedRules.rules,
      { id: "r-bbbbbbbb", category: "c-aaaaaaaa", match: { accounts: ["gone"] } },
    ],
  };
  assert.ok(
    rulesChangeProblems(added, storedRules, ["main"], stored)[0].startsWith("rules, entry 2:"),
  );
  assert.deepEqual(rulesChangeProblems(added, storedRules, ["main", "gone"], stored), []);
});

test("rules change: categories and takes_from must exist (deleted counts), uncategorised allowed", () => {
  const next: RulesDocument = {
    version: 1,
    rules: [
      {
        id: "r-aaaaaaaa",
        category: "c-bbbbbbbb",
        match: { takes_from: ["uncategorised", "c-aaaaaaaa"] },
      },
      { id: "r-bbbbbbbb", category: "c-zzzzzzzz", match: {} },
      { id: "r-cccccccc", category: "c-aaaaaaaa", match: { takes_from: ["c-yyyyyyyy"] } },
    ],
  };
  const problems = rulesChangeProblems(next, { version: 0, rules: [] }, [], stored);
  assert.equal(problems.length, 2);
  assert.ok(problems[0].startsWith("rules, entry 2:"));
  assert.ok(problems[1].startsWith("rules, entry 3:"));
  assert.ok(!problems.join().includes("c-zzzzzzzz"));
});

test("override change problems: accounts in the set, categories present", () => {
  const change = {
    version: 1,
    set: [
      { transaction: ref, category: "c-aaaaaaaa" },
      { transaction: { ...ref, account: "other", id: "t2" }, category: "c-bbbbbbbb" },
      { transaction: { ...ref, id: "t3" }, category: "c-zzzzzzzz" },
    ],
    clear: [],
  } as const;
  const problems = overrideChangeProblems(
    {
      version: 1,
      set: change.set.map((s) => ({
        ...s,
        transaction: { ...s.transaction, source: "api" as const },
      })),
      clear: [],
    },
    ["main"],
    stored,
  );
  assert.equal(problems.length, 2);
  assert.ok(problems[0].startsWith("change, set entry 2:"));
  assert.ok(problems[1].startsWith("change, set entry 3:"));
});

// ---- One-offs

const oneOff = (extra: object = {}) => ({
  transaction: ref,
  by: "mila",
  at: "2026-12-01T10:00:00Z",
  ...extra,
});
const oneOffs = (...list: object[]) => ({ version: 1, one_offs: list });
const noteProblem = (n: number) =>
  `one_offs, entry ${n}: note is not text of 1 to 200 characters on one line`;

test("a one-offs document parses, with a note and without", () => {
  const doc = oneOffs(
    oneOff({ transaction: { account: "bnka-joint", source: "api", id: "t1" } }),
    oneOff({
      transaction: { account: "bnka-joint", source: "api", id: "t2" },
      note: "New washing machine",
    }),
  );
  assert.deepEqual(parseOneOffs(doc), { ok: true, value: doc });
});

test("a note is 1 to 200 characters on one line", () => {
  assert.equal(parseOneOffs(oneOffs(oneOff({ note: "x".repeat(200) }))).ok, true);
  for (const note of ["", "   ", "x".repeat(201), "a\nb", "a\tb", 42]) {
    assert.deepEqual(problemsOf(parseOneOffs(oneOffs(oneOff({ note })))), [noteProblem(1)]);
  }
});

test("a transaction marked twice is refused", () => {
  assert.deepEqual(problemsOf(parseOneOffs(oneOffs(oneOff(), oneOff()))), [
    "one_offs, entry 2: the transaction is already marked",
  ]);
});

test("a one-off with a category, or without by, is refused, and no problem holds a value", () => {
  const secret = "Zqplanted note";
  refuses(
    parseOneOffs(oneOffs(oneOff({ category: "c-aaaaaaaa", note: secret }))),
    "one_offs, entry 1:",
    secret,
  );
  const withoutBy: Record<string, unknown> = oneOff({ note: secret });
  delete withoutBy.by;
  refuses(parseOneOffs(oneOffs(withoutBy)), "one_offs, entry 1: by", secret);
});

test("a one-off change: an empty one, a transaction twice, and a key not known are refused", () => {
  refuses(parseOneOffChange({ version: 1, set: [], clear: [] }), "change: the change is empty");
  assert.deepEqual(
    problemsOf(parseOneOffChange({ version: 1, set: [{ transaction: ref }], clear: [ref] })),
    ["change, clear entry 1: the transaction is already in this change"],
  );
  assert.deepEqual(
    problemsOf(
      parseOneOffChange({ version: 1, set: [{ transaction: ref, by: "mila" }], clear: [] }),
    ),
    ["change, set entry 1: has a key that is not known"],
  );
  const good = { version: 1, set: [{ transaction: ref }], clear: [] };
  assert.deepEqual(parseOneOffChange(good), { ok: true, value: good });
  refuses(
    parseOneOffChange({ version: 1, set: [{ transaction: ref, note: "" }], clear: [] }),
    "change, set entry 1: note is not text",
  );
});

test("only what a one-off change sets is checked against the set's accounts", () => {
  const other = { ...ref, source: "api" as const, account: "bnka-solo" };
  assert.deepEqual(
    oneOffChangeProblems({ version: 1, set: [{ transaction: other }], clear: [] }, ["bnka-joint"]),
    ["change, set entry 1: the account is outside this set"],
  );
  assert.deepEqual(
    oneOffChangeProblems({ version: 1, set: [], clear: [other] }, ["bnka-joint"]),
    [],
  );
});

// ---- Trips

const tripRef = (id: string, account = "main") => ({ account, source: "api", id });
const trip = (id: string, from: string, to: string, extra: object = {}) => ({
  id,
  name: "Spain, summer 2019",
  from,
  to,
  category: "c-aaaaaaaa",
  takes_from: ["c-aaaaaaaa", "uncategorised"],
  payments: [],
  ...extra,
});
const trips = (...list: object[]) => ({ version: 4, trips: list });
const tripA = () => trip("t-aaaaaaaa", "2019-07-20", "2019-08-02", { payments: [tripRef("p1")] });

test("parseTrips accepts the example, an empty document and an empty takes_from", () => {
  assert.equal(parseTrips(trips(tripA())).ok, true);
  assert.equal(parseTrips(trips()).ok, true);
  assert.equal(
    parseTrips(trips(trip("t-aaaaaaaa", "2019-01-01", "2019-01-01", { takes_from: [] }))).ok,
    true,
  );
});

const refusedTrip = (change: object, position: string) => {
  const parsed = parseTrips(
    trips(
      trip("t-bbbbbbbb", "2018-01-01", "2018-01-02"),
      trip("t-cccccccc", "2018-02-01", "2018-02-02"),
      { ...trip("t-dddddddd", "2018-03-01", "2018-03-02"), ...change },
    ),
  );
  assert.equal(parsed.ok, false, JSON.stringify(change));
  if (!parsed.ok) {
    assert.ok(
      parsed.problems.some((problem) => problem.startsWith(position)),
      parsed.problems.join(),
    );
  }
};

test("parseTrips refuses a wrong trip, naming its position and never its value", () => {
  refusedTrip({ id: "t-SECRET" }, "trips[2].id");
  refusedTrip({ name: "  " }, "trips[2].name");
  refusedTrip({ name: "x".repeat(101) }, "trips[2].name");
  refusedTrip({ name: "two\nlines" }, "trips[2].name");
  refusedTrip({ to: undefined }, "trips[2].to");
  refusedTrip({ from: "2018-03-03" }, "trips[2].from");
  refusedTrip({ takes_from: undefined }, "trips[2].takes_from");
  refusedTrip({ extra: 1 }, "trips[2]");
  refusedTrip({ payments: [{ account: "main", source: "api" }] }, "trips[2].payments[0]");
  const parsed = parseTrips(
    trips(trip("t-SECRET", "2019-01-01", "2019-01-02", { name: "Hidden" })),
  );
  assert.ok(!JSON.stringify(parsed).includes("SECRET"));
  assert.ok(!JSON.stringify(parsed).includes("Hidden"));
});

test("parseTrips refuses overlaps, a payment in two trips, a payment twice, and the limits", () => {
  const overlap = parseTrips(
    trips(
      trip("t-aaaaaaaa", "2019-07-20", "2019-08-02"),
      trip("t-bbbbbbbb", "2019-08-02", "2019-08-05"),
    ),
  );
  assert.deepEqual(overlap, { ok: false, problems: ["trips[1]: overlaps trips[0]"] });
  const two = parseTrips(
    trips(
      trip("t-aaaaaaaa", "2019-01-01", "2019-01-02", { payments: [tripRef("p1")] }),
      trip("t-bbbbbbbb", "2019-02-01", "2019-02-02", { payments: [tripRef("p1")] }),
    ),
  );
  assert.deepEqual(two, { ok: false, problems: ["trips[1].payments[0]: is in trips[0] as well"] });
  const twice = parseTrips(
    trips(
      trip("t-aaaaaaaa", "2019-01-01", "2019-01-02", { payments: [tripRef("p1"), tripRef("p1")] }),
    ),
  );
  assert.deepEqual(twice, { ok: false, problems: ["trips[0].payments[1]: is in this trip twice"] });
  const many = Array.from({ length: 1001 }, (_, i) => {
    const day = new Date(Date.UTC(2000, 0, 1 + i * 2)).toISOString().slice(0, 10);
    return trip(`t-${String(i).padStart(8, "0")}`, day, day);
  });
  const tooMany = parseTrips(trips(...many));
  assert.ok(!tooMany.ok && tooMany.problems.includes("trips: there are more than 1000 trips"));
  const payments = Array.from({ length: 501 }, (_, i) => tripRef(`p${i}`));
  const tooManyPayments = parseTrips(
    trips(trip("t-aaaaaaaa", "2019-01-01", "2019-01-02", { payments })),
  );
  assert.deepEqual(tooManyPayments, {
    ok: false,
    problems: ["trips[0].payments: there are more than 500 payments"],
  });
});

test("parseTripChange refuses an empty change and an unknown key", () => {
  assert.equal(parseTripChange({ version: 1, put: [tripA()], remove: [] }).ok, true);
  assert.equal(parseTripChange({ version: 1, put: [], remove: ["t-aaaaaaaa"] }).ok, true);
  assert.equal(parseTripChange({ version: 1, put: [], remove: [] }).ok, false);
  assert.equal(parseTripChange({ version: 1, put: [], remove: ["t-aaaaaaaa"], more: 1 }).ok, false);
  assert.equal(parseTripChange({ version: 1, put: [], remove: ["nope"] }).ok, false);
  assert.equal(parseTripChange({ version: 1, put: [tripA()], remove: ["t-aaaaaaaa"] }).ok, false);
  assert.equal(
    parseTripChange({ version: 1, put: [{ ...tripA(), name: "" }], remove: [] }).ok,
    false,
  );
});

const storedTrips = (...list: object[]) => trips(...list) as never;
const change = (put: object[], remove: string[] = []) => ({ version: 4, put, remove }) as never;

test("trip change: a remove must be stored", () => {
  const problems = tripChangeProblems(change([], ["t-zzzzzzzz"]), storedTrips(tripA()), stored, [
    "main",
  ]);
  assert.deepEqual(problems, ["change.remove[0]: the trip is not stored"]);
  assert.deepEqual(
    tripChangeProblems(change([], ["t-aaaaaaaa"]), storedTrips(tripA()), stored, ["main"]),
    [],
  );
});

test("trip change: categories must exist, deleted and merged ones included", () => {
  const known = categories(
    cat("c-aaaaaaaa"),
    cat("c-bbbbbbbb", { deleted: true }),
    cat("c-cccccccc", { merged_into: "c-aaaaaaaa" }),
  );
  const ok = trip("t-aaaaaaaa", "2019-01-01", "2019-01-02", {
    category: "c-bbbbbbbb",
    takes_from: ["c-cccccccc", "uncategorised"],
  });
  assert.deepEqual(tripChangeProblems(change([ok]), storedTrips(), known as never, []), []);
  const bad = { ...ok, category: "c-zzzzzzzz", takes_from: ["c-yyyyyyyy"] };
  assert.deepEqual(tripChangeProblems(change([bad]), storedTrips(), known as never, []), [
    "change.put[0].category: is not in the categories",
    "change.put[0].takes_from[0]: is not in the categories",
  ]);
});

test("trip change: an added payment must be in the set; a stored one may have left it", () => {
  const withGone = trip("t-aaaaaaaa", "2019-07-20", "2019-08-02", {
    payments: [tripRef("p1", "gone")],
  });
  assert.deepEqual(
    tripChangeProblems(change([withGone]), storedTrips(withGone), stored, ["main"]),
    [],
  );
  const added = { ...withGone, payments: [tripRef("p1", "gone"), tripRef("p2", "gone")] };
  assert.deepEqual(tripChangeProblems(change([added]), storedTrips(withGone), stored, ["main"]), [
    "change.put[0].payments[1]: the account is outside this set",
  ]);
});

test("trip change: the document after it must have no overlap and no payment in two trips", () => {
  const b = trip("t-bbbbbbbb", "2019-09-01", "2019-09-05", { payments: [tripRef("p2")] });
  const stores = storedTrips(tripA(), b);
  const overlapping = { ...b, from: "2019-08-02" };
  assert.deepEqual(tripChangeProblems(change([overlapping]), stores, stored, ["main"]), [
    "trips[1]: overlaps trips[0]",
  ]);
  const stealing = { ...b, payments: [tripRef("p1")] };
  const problems = tripChangeProblems(change([stealing]), stores, stored, ["main"]);
  assert.equal(problems.length, 1);
  assert.ok(
    problems[0].endsWith("is in trips[1] as well") ||
      problems[0].endsWith("is in trips[0] as well"),
  );
});

test("rules change: a date range is a trip now", () => {
  const dated = {
    version: 1,
    rules: [{ id: "r-aaaaaaaa", category: "c-aaaaaaaa", match: { date_from: "2026-01-01" } }],
  } as RulesDocument;
  const empty = { version: 1, rules: [] } as RulesDocument;
  const undated = {
    version: 1,
    rules: [{ id: "r-aaaaaaaa", category: "c-aaaaaaaa", match: {} }],
  } as RulesDocument;
  assert.deepEqual(rulesChangeProblems(dated, empty, [], stored), [
    "rules, entry 1: a date range is a trip now",
  ]);
  assert.deepEqual(rulesChangeProblems(dated, undated, [], stored), [
    "rules, entry 1: a date range is a trip now",
  ]);
  assert.deepEqual(rulesChangeProblems(dated, dated, [], stored), []);
  const moved = {
    version: 1,
    rules: [{ id: "r-aaaaaaaa", category: "c-aaaaaaaa", match: { date_to: "2026-02-02" } }],
  } as RulesDocument;
  assert.deepEqual(rulesChangeProblems(moved, dated, [], stored), []);
  assert.deepEqual(rulesChangeProblems(empty, dated, [], stored), []);
});

// ---- Recurring costs

const rcAnchor = (id: string, account = "main") => ({ account, source: "api", id });
const rcCost = (id: string, extra: object = {}) => ({
  id,
  name: "Car insurance",
  of: { series: [rcAnchor(`a-${id}`)] },
  basis: "latest",
  save: true,
  ...extra,
});
const rcOwn = { amount: 48000, rhythm: "yearly", from: "2027-01" };
const rcDismissal = (id: string, of: object = { series: [rcAnchor(`a-${id}`)] }) => ({ id, of });
const recurring = (costs: object[] = [], dismissed: object[] = []) => ({
  version: 3,
  costs,
  dismissed,
});

test("parseRecurring accepts the spec's example, and an empty document", () => {
  const example = recurring(
    [
      rcCost("rc-8k2m4q7w"),
      rcCost("rc-3p9x1d5t", { of: { category: "c-4h6t0p8s" }, basis: "average" }),
      rcCost("rc-6w2e8r4y", { basis: "own", own: rcOwn }),
      rcCost("rc-7h1j2k3l", {
        of: { hand: true },
        basis: "own",
        own: { amount: 1, rhythm: "monthly" },
      }),
    ],
    [rcDismissal("rd-5n7b3v1c")],
  );
  assert.equal(parseRecurring(example).ok, true);
  assert.equal(parseRecurring(recurring()).ok, true);
});

const refusedRecurring = (document: object, position: string, secret?: string) =>
  refuses(parseRecurring(document), position, secret);
const refusedCost = (extra: object, position: string, secret?: string) =>
  refusedRecurring(
    recurring([rcCost("rc-aaaaaaaa"), rcCost("rc-bbbbbbbb", extra)]),
    position,
    secret,
  );

test("parseRecurring refuses a wrong id, naming the position", () => {
  refusedCost({ id: "rc-SHORT" }, "costs[1].id:", "rc-SHORT");
  refusedRecurring(recurring([], [rcDismissal("rd-bad")]), "dismissed[0].id:", "rd-bad");
  refusedRecurring(
    recurring([rcCost("rc-aaaaaaaa"), rcCost("rc-aaaaaaaa")]),
    "costs[1].id: is used twice",
  );
  refusedRecurring(
    recurring([], [rcDismissal("rd-aaaaaaaa"), rcDismissal("rd-aaaaaaaa")]),
    "dismissed[1].id: is used twice",
  );
});

test("parseRecurring refuses a wrong name", () => {
  refusedCost({ name: "" }, "costs[1].name:");
  refusedCost({ name: "   " }, "costs[1].name:");
  refusedCost({ name: "x".repeat(101) }, "costs[1].name:");
  refusedCost({ name: "two\nlines" }, "costs[1].name:", "two");
  assert.equal(
    parseRecurring(recurring([rcCost("rc-aaaaaaaa", { name: "x".repeat(100) })])).ok,
    true,
  );
});

test("parseRecurring refuses a key that is not known, anywhere", () => {
  refusedRecurring({ ...recurring(), extra: 1 }, "recurring:");
  refusedCost({ by: "tom" }, "costs[1]: has a key");
  refusedCost({ of: { series: [rcAnchor("x")], extra: 1 } }, "costs[1].of:");
  refusedCost({ of: { series: [{ ...rcAnchor("x"), extra: 1 }] } }, "costs[1].of.series[0]:");
  refusedCost({ basis: "own", own: { ...rcOwn, extra: 1 } }, "costs[1].own:");
  refusedRecurring(recurring([], [{ ...rcDismissal("rd-aaaaaaaa"), by: "tom" }]), "dismissed[0]:");
});

test("parseRecurring refuses an of with two kinds or none, or a hand that is not true", () => {
  refusedCost({ of: { series: [rcAnchor("x")], category: "c-aaaaaaaa" } }, "costs[1].of:");
  refusedCost({ of: {} }, "costs[1].of:");
  refusedCost({ of: { hand: false }, basis: "own", own: rcOwn }, "costs[1].of.hand:");
  refusedCost({ of: { category: "nope" }, basis: "average" }, "costs[1].of.category:", "nope");
  refusedRecurring(recurring([], [rcDismissal("rd-aaaaaaaa", { hand: true })]), "dismissed[0].of:");
});

test("parseRecurring takes 1 to 12 anchors", () => {
  const anchors = (n: number) => Array.from({ length: n }, (_, i) => rcAnchor(`m${i}`));
  refusedCost({ of: { series: [] } }, "costs[1].of.series:");
  refusedCost({ of: { series: anchors(13) } }, "costs[1].of.series:");
  assert.equal(
    parseRecurring(recurring([rcCost("rc-aaaaaaaa", { of: { series: anchors(12) } })])).ok,
    true,
  );
});

test("parseRecurring refuses a transaction answered twice, in the document or an entry", () => {
  const shared = { series: [rcAnchor("same")] };
  refusedRecurring(
    recurring([rcCost("rc-aaaaaaaa", { of: shared }), rcCost("rc-bbbbbbbb", { of: shared })]),
    "costs[1].of.series[0]: is answered in costs[0] as well",
    "same",
  );
  refusedRecurring(
    recurring([rcCost("rc-aaaaaaaa", { of: shared })], [rcDismissal("rd-aaaaaaaa", shared)]),
    "dismissed[0].of.series[0]: is answered in costs[0] as well",
  );
  refusedCost(
    { of: { series: [rcAnchor("x"), rcAnchor("x")] } },
    "costs[1].of.series[1]: is in this entry twice",
  );
});

test("parseRecurring refuses a category answered twice", () => {
  const of = { category: "c-aaaaaaaa" };
  refusedRecurring(
    recurring([rcCost("rc-aaaaaaaa", { of, basis: "average" })], [rcDismissal("rd-aaaaaaaa", of)]),
    "dismissed[0].of.category: is answered in costs[0] as well",
  );
});

test("parseRecurring refuses a basis the kind does not allow", () => {
  refusedCost({ basis: "average" }, "costs[1].basis:");
  refusedCost({ of: { category: "c-aaaaaaaa" }, basis: "latest" }, "costs[1].basis:");
  refusedCost({ of: { hand: true }, basis: "latest" }, "costs[1].basis:");
  refusedCost({ of: { hand: true }, basis: "last-12" }, "costs[1].basis:");
  refusedCost({ basis: "weekly" }, "costs[1].basis:", "weekly");
  refusedCost({ basis: undefined }, "costs[1].basis:");
});

test("parseRecurring has own exactly when the basis is own", () => {
  refusedCost({ basis: "own" }, "costs[1].own: is missing");
  refusedCost({ own: rcOwn }, "costs[1].own: is present");
});

test("parseRecurring refuses a wrong own amount, rhythm or month", () => {
  const own = (extra: object) => ({ basis: "own", own: { ...rcOwn, ...extra } });
  refusedCost(own({ amount: 0 }), "costs[1].own.amount:");
  refusedCost(own({ amount: 100_000_001 }), "costs[1].own.amount:");
  refusedCost(own({ amount: 1.5 }), "costs[1].own.amount:");
  refusedCost(own({ amount: "480" }), "costs[1].own.amount:", "480");
  refusedCost(own({ rhythm: "weekly" }), "costs[1].own.rhythm:", "weekly");
  refusedCost(own({ from: "2027-13" }), "costs[1].own.from:", "2027-13");
  refusedCost(own({ from: "2027-1" }), "costs[1].own.from:");
  assert.equal(
    parseRecurring(
      recurring([rcCost("rc-aaaaaaaa", own({ amount: 100_000_000, from: undefined }))]),
    ).ok,
    true,
  );
});

test("parseRecurring refuses a save that is missing or not a boolean", () => {
  refusedCost({ save: undefined }, "costs[1].save:");
  refusedCost({ save: "yes" }, "costs[1].save:", "yes");
});

test("parseRecurring caps the costs at 500 and the dismissals at 1,000", () => {
  const costs = (n: number) =>
    Array.from({ length: n }, (_, i) => rcCost(`rc-${String(i).padStart(8, "0")}`));
  const dismissals = (n: number) =>
    Array.from({ length: n }, (_, i) => rcDismissal(`rd-${String(i).padStart(8, "0")}`));
  assert.equal(parseRecurring(recurring(costs(500), dismissals(1000))).ok, true);
  refusedRecurring(recurring(costs(501)), "costs:");
  refusedRecurring(recurring([], dismissals(1001)), "dismissed:");
});

test("parseRecurringChange refuses an empty change, an unknown key and a repeated id", () => {
  const empty = { version: 3, put: [], remove: [], dismiss: [], restore: [] };
  assert.equal(parseRecurringChange({ ...empty, remove: ["rc-aaaaaaaa"] }).ok, true);
  refuses(parseRecurringChange(empty), "change: the change is empty");
  refuses(
    parseRecurringChange({ ...empty, remove: ["rc-aaaaaaaa"], by: "x" }),
    "change: has a key",
  );
  refuses(parseRecurringChange({ version: 3, put: [] }), "change: remove is not a list");
  refuses(parseRecurringChange({ ...empty, remove: ["rd-aaaaaaaa"] }), "change.remove[0]:");
  refuses(parseRecurringChange({ ...empty, restore: ["rc-aaaaaaaa"] }), "change.restore[0]:");
  refuses(parseRecurringChange({ ...empty, put: [rcCost("rc-bad")] }), "change.put[0].id:");
  refuses(
    parseRecurringChange({ ...empty, put: [rcCost("rc-aaaaaaaa")], remove: ["rc-aaaaaaaa"] }),
    "change.remove[0]: the entry is already in this change",
  );
});

const rcStored = parseRecurring(
  recurring(
    [rcCost("rc-aaaaaaaa", { of: { series: [rcAnchor("s1")] } })],
    [rcDismissal("rd-aaaaaaaa")],
  ),
);
const rcDoc = rcStored.ok ? rcStored.value : (undefined as never);
const rcCategories = categories(
  cat("c-aaaaaaaa"),
  cat("c-bbbbbbbb", { deleted: true }),
  cat("c-cccccccc", { merged_into: "c-aaaaaaaa" }),
) as CategoriesDocument;
const rcNone = { version: 3, put: [], remove: [], dismiss: [], restore: [] };
const rcProblems = (change: object) =>
  recurringChangeProblems({ ...rcNone, ...change }, rcDoc, rcCategories, ["main"]);

test("recurring change: a remove or restore of an unknown id is refused", () => {
  assert.deepEqual(rcProblems({ remove: ["rc-aaaaaaaa"] }), []);
  assert.deepEqual(rcProblems({ restore: ["rd-aaaaaaaa"] }), []);
  assert.deepEqual(rcProblems({ remove: ["rc-zzzzzzzz"] }), [
    "change.remove[0]: the cost is not stored",
  ]);
  assert.deepEqual(rcProblems({ restore: ["rd-zzzzzzzz"] }), [
    "change.restore[0]: the dismissal is not stored",
  ]);
});

test("recurring change: an anchor added must be of the set's accounts", () => {
  const outside = rcCost("rc-bbbbbbbb", { of: { series: [rcAnchor("n1", "other")] } });
  assert.deepEqual(rcProblems({ put: [outside] }), [
    "change.put[0].of.series[0]: the account is outside this set",
  ]);
  const dismissed = rcDismissal("rd-bbbbbbbb", { series: [rcAnchor("n2", "other")] });
  assert.deepEqual(rcProblems({ dismiss: [dismissed] }), [
    "change.dismiss[0].of.series[0]: the account is outside this set",
  ]);
  // An anchor the entry already held stays valid, whatever the account.
  const kept = rcCost("rc-aaaaaaaa", { name: "Renamed" });
  assert.deepEqual(rcProblems({ put: [kept] }), []);
});

test("recurring change: a category must be in the categories, deleted and merged ones too", () => {
  const of = (category: string) => ({ of: { category }, basis: "average" });
  assert.deepEqual(rcProblems({ put: [rcCost("rc-bbbbbbbb", of("c-bbbbbbbb"))] }), []);
  assert.deepEqual(rcProblems({ put: [rcCost("rc-bbbbbbbb", of("c-cccccccc"))] }), []);
  assert.deepEqual(rcProblems({ put: [rcCost("rc-bbbbbbbb", of("c-zzzzzzzz"))] }), [
    "change.put[0].of.category: is not in the categories",
  ]);
  assert.deepEqual(
    rcProblems({ dismiss: [rcDismissal("rd-bbbbbbbb", { category: "c-zzzzzzzz" })] }),
    ["change.dismiss[0].of.category: is not in the categories"],
  );
});

test("recurring change: the document after it is checked whole", () => {
  const twice = rcCost("rc-bbbbbbbb", { of: { series: [rcAnchor("s1")] } });
  assert.deepEqual(rcProblems({ put: [twice] }), [
    "costs[1].of.series[0]: is answered in costs[0] as well",
  ]);
  // A remove in the same change frees the anchor.
  assert.deepEqual(rcProblems({ put: [twice], remove: ["rc-aaaaaaaa"] }), []);
});

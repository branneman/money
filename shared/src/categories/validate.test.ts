import assert from "node:assert/strict";
import { test } from "node:test";

import type { CategoriesDocument, RulesDocument } from "./documents.ts";
import {
  categoriesChangeProblems,
  oneOffChangeProblems,
  overrideChangeProblems,
  parseCategories,
  parseOneOffChange,
  parseOneOffs,
  parseOverrideChange,
  parseOverrides,
  parseRules,
  rulesChangeProblems,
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

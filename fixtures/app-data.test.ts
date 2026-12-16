import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import {
  categoriseAll,
  EMPTY_RULES,
  identityOf,
  ownerSetsOf,
  ownNumbers,
  oneOffChangeProblems,
  parseCategories,
  parseOneOffs,
  parsePreferences,
  parseRules,
  preferencesChangeProblems,
  rulesChangeProblems,
  setsOfPerson,
  validateConfig,
  view,
} from "@money/shared";
import type { CategoriesDocument, Group, Transaction } from "@money/shared";
import { readArchive } from "@money/shared/node";

import { iso, MS_PER_DAY, utcDay } from "./dates.ts";
import { ARCHIVE_DIR, CONFIG_PATH } from "./generate.ts";
import { MORNING_AFTER, simulate } from "./household.ts";
import type { Posting } from "./household.ts";

const APP_DATA_DIR = join(import.meta.dirname, "app-data");

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

const configResult = validateConfig(readJson(CONFIG_PATH));
assert.ok(configResult.ok, "fixtures/config.json is not valid");
const config = configResult.config;

const categoriesResult = parseCategories(readJson(join(APP_DATA_DIR, "categories.json")));
assert.ok(categoriesResult.ok, "categories.json does not parse");
const categories: CategoriesDocument = categoriesResult.value;

test("the categories parse, cover the six groups, and each has a description", () => {
  assert.ok(categories.categories.length >= 12);
  assert.deepEqual(
    new Set(categories.categories.map((category) => category.group)),
    new Set(["fixed-costs", "day-to-day", "irregular", "between-us", "not-spending", "income"]),
  );
  assert.ok(categories.categories.every((category) => category.description.length > 0));
});

const records = await readArchive(ARCHIVE_DIR);

// Each account's IBAN, as the server hands them to the browser.
const accountNumbers = Object.fromEntries(
  Object.entries(config.accounts).flatMap(([key, account]) =>
    account.iban === undefined ? [] : [[key, account.iban]],
  ),
);

for (const set of ownerSetsOf(config)) {
  const path = join(APP_DATA_DIR, "rules", `${set.key}.json`);
  if (!existsSync(path)) continue;

  test(`the rules of ${set.key} parse and agree with the categories and the set's accounts`, () => {
    const parsed = parseRules(readJson(path));
    assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("; "));
    assert.ok(parsed.value.rules.length >= 10);
    assert.deepEqual(rulesChangeProblems(parsed.value, EMPTY_RULES, set.accounts, categories), []);
    const matches = parsed.value.rules.map((rule) => rule.match);
    assert.ok(matches.some((match) => match.counterparty_contains !== undefined));
    assert.ok(matches.some((match) => match.description_contains !== undefined));
    assert.ok(matches.some((match) => match.counterparty_name !== undefined));
  });

  test(`the rules of ${set.key} categorise over half of the archive and leave a good deal to do`, () => {
    const parsed = parseRules(readJson(path));
    assert.ok(parsed.ok);
    const transactions = view(
      records.filter((record) => set.accounts.includes(record.account)),
      config,
    );
    const own = ownNumbers(set.accounts, accountNumbers);
    const result = categoriseAll(transactions, parsed.value.rules, [], categories.categories, own);
    const categorised = [...result.values()].filter(
      (item) => !item.own && item.category !== null,
    ).length;
    const uncategorised = transactions.length - categorised;
    assert.ok(uncategorised >= 20, `only ${uncategorised} left uncategorised`);
    assert.ok(categorised * 2 >= transactions.length, `only ${categorised} categorised`);
  });
}

for (const set of ownerSetsOf(config)) {
  const path = join(APP_DATA_DIR, "one-offs", `${set.key}.json`);
  if (!existsSync(path)) continue;

  test(`the one-offs of ${set.key} parse, name accounts of the set, and mark transactions of the archive`, () => {
    const parsed = parseOneOffs(readJson(path));
    assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("; "));
    const entries = parsed.value.one_offs;
    assert.deepEqual(
      oneOffChangeProblems(
        {
          version: 0,
          set: entries.map(({ transaction, note }) =>
            note === undefined ? { transaction } : { transaction, note },
          ),
          clear: [],
        },
        set.accounts,
      ),
      [],
    );
    const identities = new Set(
      view(
        records.filter((record) => set.accounts.includes(record.account)),
        config,
      ).map(({ account, source, id }) => JSON.stringify([account, source, id])),
    );
    for (const { transaction } of entries) {
      const { account, source, id } = transaction;
      assert.ok(
        identities.has(JSON.stringify([account, source, id])),
        `${id} is not in the archive`,
      );
    }
    assert.ok(entries.some((entry) => entry.note !== undefined));
  });
}

test("the shared rules show all three tabs: dates, an account of the household, and the rest", () => {
  const parsed = parseRules(readJson(join(APP_DATA_DIR, "rules", "mila+tom.json")));
  assert.ok(parsed.ok);
  const matches = parsed.value.rules.map((rule) => rule.match);
  const dated = (match: (typeof matches)[number]): boolean =>
    match.date_from !== undefined || match.date_to !== undefined;
  assert.ok(matches.some((match) => dated(match) && match.takes_from !== undefined));
  assert.ok(matches.some((match) => !dated(match) && match.counterparty_accounts !== undefined));
  assert.ok(matches.some((match) => !dated(match) && match.counterparty_accounts === undefined));
});

test("every owner set of the fixtures has a rules file and a one-offs file", () => {
  const sets = ownerSetsOf(config).map((set) => set.key);
  assert.deepEqual(sets.toSorted(), ["mila", "mila+tom", "tom"]);
  for (const key of sets) {
    assert.ok(existsSync(join(APP_DATA_DIR, "rules", `${key}.json`)), `rules of ${key}`);
    assert.ok(existsSync(join(APP_DATA_DIR, "one-offs", `${key}.json`)), `one-offs of ${key}`);
  }
});

// What a set sees, and the documents it has.
const setOf = (key: string) => {
  const set = ownerSetsOf(config).find((candidate) => candidate.key === key);
  if (set === undefined) throw new Error(`no owner set ${key}`);
  return set;
};
const transactionsOf = (key: string) =>
  view(
    records.filter((record) => setOf(key).accounts.includes(record.account)),
    config,
  );
const oneOffsOf = (key: string) => {
  const parsed = parseOneOffs(readJson(join(APP_DATA_DIR, "one-offs", `${key}.json`)));
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("; "));
  return parsed.value.one_offs;
};
const rulesOf = (key: string) => {
  const parsed = parseRules(readJson(join(APP_DATA_DIR, "rules", `${key}.json`)));
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("; "));
  return parsed.value.rules;
};

const generated = simulate().filter((posting) => posting.event.oneOff === true);
const sameMoney = (posting: Posting, transaction: Transaction): boolean =>
  posting.account === transaction.account &&
  iso(posting.day) === transaction.date &&
  posting.event.cents === transaction.amount;

test("the marks are the household's one-offs", () => {
  const all = ownerSetsOf(config).flatMap((set) => oneOffsOf(set.key));
  for (const set of ownerSetsOf(config)) {
    const transactions = transactionsOf(set.key);
    const byIdentity = new Map(transactions.map((item) => [identityOf(item), item]));
    const marked = oneOffsOf(set.key).map(({ transaction }) => {
      const found = byIdentity.get(identityOf(transaction));
      assert.ok(found !== undefined, `${set.key}: ${transaction.id} is not in the set's view`);
      return found;
    });
    for (const transaction of marked) {
      assert.ok(
        generated.some((posting) => sameMoney(posting, transaction)),
        `${set.key}: ${transaction.id} on ${transaction.date} is not one of the one-offs`,
      );
    }
    // Every one-off of the set is marked, unless its account's view does not show it.
    for (const posting of generated.filter((candidate) =>
      set.accounts.includes(candidate.account),
    )) {
      if (!transactions.some((item) => sameMoney(posting, item))) continue;
      assert.ok(
        marked.some((item) => sameMoney(posting, item)),
        `${set.key}: the one-off of ${iso(posting.day)} on ${posting.account} is not marked`,
      );
    }
    const people = setOf(set.key).members;
    assert.ok(
      oneOffsOf(set.key).every((entry) => people.includes(entry.by)),
      `${set.key}: a mark by someone outside the set`,
    );
  }
  const mila = transactionsOf("mila");
  assert.ok(
    oneOffsOf("mila").some(({ transaction }) =>
      mila.some((item) => identityOf(item) === identityOf(transaction) && item.amount > 0),
    ),
    "no mark in mila is a credit",
  );
  assert.ok(all.some((entry) => entry.note !== undefined));
  assert.ok(all.some((entry) => entry.note === undefined));
  // Marked in the week before the morning the screens treat as now.
  const weekBefore = MORNING_AFTER - 7 * MS_PER_DAY;
  for (const entry of all) {
    const at = Date.parse(entry.at);
    assert.ok(at >= weekBefore && at < MORNING_AFTER, `marked at ${entry.at}`);
  }
});

for (const person of Object.keys(config.people ?? {})) {
  test(`${person}'s preferences parse, and name only their lenses and accounts`, () => {
    const parsed = parsePreferences(readJson(join(APP_DATA_DIR, "preferences", `${person}.json`)));
    assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("; "));
    assert.deepEqual(preferencesChangeProblems(parsed.value, setsOfPerson(config, person)), []);
  });
}

// The month `n` months after `month`, both as "YYYY-MM".
const addMonths = (month: string, n: number): string => {
  const [y, m] = month.split("-").map(Number);
  return iso(utcDay(y, m + n, 1)).slice(0, 7);
};

// Each month from `first` to `last`.
const monthsFrom = (first: string, last: string): string[] => {
  const months: string[] = [];
  for (let month = first; month <= last; month = addMonths(month, 1)) months.push(month);
  return months;
};

// The last complete month on the morning the screens treat as now, and the twelve up to and
// including it, which decide whether income is steady.
const LAST_COMPLETE = addMonths(new Date(MORNING_AFTER).toISOString().slice(0, 7), -1);
const TWELVE_MONTHS = monthsFrom(addMonths(LAST_COMPLETE, -11), LAST_COMPLETE);

// What the screens count, approximating client/src/totals/counting.ts's monthlySums, which
// Totals, the wall chart and income share: over the set's categorised transactions, with
// transfers between own accounts, not-spending and uncategorised rows left out, each month's
// income group, its spending groups, and what came in from and went out to the other lenses.
type MonthSums = { income: number; spending: number; moneyIn: number; moneyOut: number };
const SPENDING: readonly Group[] = ["fixed-costs", "day-to-day", "irregular"];

const monthlySums = (key: string, leaveOutOneOffs: boolean) => {
  const transactions = transactionsOf(key);
  const own = ownNumbers(setOf(key).accounts, accountNumbers);
  const categorised = categoriseAll(transactions, rulesOf(key), [], categories.categories, own);
  const marked = new Set(oneOffsOf(key).map(({ transaction }) => identityOf(transaction)));
  const byId = new Map(categories.categories.map((category) => [category.id, category]));
  // From the set's first month to the last complete one, as the screens show them.
  const first = transactions
    .map((item) => item.date)
    .toSorted()[0]
    .slice(0, 7);
  const months = monthsFrom(first, LAST_COMPLETE);
  const sums = new Map<string, MonthSums>(
    months.map((month) => [month, { income: 0, spending: 0, moneyIn: 0, moneyOut: 0 }]),
  );
  for (const transaction of transactions) {
    const month = transaction.date.slice(0, 7);
    if (month > LAST_COMPLETE) continue;
    const result = categorised.get(identityOf(transaction));
    if (result === undefined) throw new Error("a transaction was not categorised");
    if (result.own || result.category === null) continue;
    if (transaction.currency !== "EUR") continue;
    if (leaveOutOneOffs && marked.has(identityOf(transaction))) continue;
    const sum = sums.get(month);
    const group = byId.get(result.category)?.group;
    if (sum === undefined || group === undefined) throw new Error("a row with nowhere to go");
    const { amount } = transaction;
    if (group === "between-us" && amount > 0) sum.moneyIn += amount;
    else if (group === "between-us") sum.moneyOut -= amount;
    else if (group === "income") sum.income += amount;
    else if (SPENDING.includes(group)) sum.spending -= amount;
  }
  return { months, sums: [...sums.values()] };
};

// Mirrors the steady rule of client/src/income/income.ts: steady when at least three quarters
// of the months are within 5% of their median.
const nearMedian = (cents: readonly number[]): number => {
  const sorted = cents.toSorted((a, b) => a - b);
  const middle = sorted.length >> 1;
  const median =
    sorted.length % 2 === 1 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
  return cents.filter((c) => 20 * Math.abs(c - median) <= Math.abs(median)).length;
};
const steady = (cents: readonly number[]): boolean => nearMedian(cents) * 4 >= cents.length * 3;

const incomeOver = (key: string, months: readonly string[]): number[] => {
  const { months: all, sums } = monthlySums(key, false);
  return months.map((month) => sums[all.indexOf(month)].income);
};

test("the screens show Mila's income as steady", () => {
  const months = incomeOver("mila", TWELVE_MONTHS);
  assert.equal(months.length, 12);
  assert.ok(steady(months), months.join(", "));
  // With a margin: one more month off the median would not tip it.
  assert.ok(nearMedian(months) >= 10, `no margin: ${months.join(", ")}`);
});

test("the screens show Tom's income as flexible, and all of it freelance", () => {
  const months = incomeOver("tom", TWELVE_MONTHS);
  assert.ok(
    months.some((cents) => cents > 0),
    "no income in the twelve months",
  );
  assert.equal(steady(months), false, months.join(", "));
  const transactions = transactionsOf("tom");
  const own = ownNumbers(setOf("tom").accounts, accountNumbers);
  const categorised = categoriseAll(transactions, rulesOf("tom"), [], categories.categories, own);
  const incomeIds = new Set(
    categories.categories.filter((category) => category.group === "income").map((c) => c.id),
  );
  const used = new Set(
    [...categorised.values()].flatMap((result) =>
      !result.own && result.category !== null && incomeIds.has(result.category)
        ? [result.category]
        : [],
    ),
  );
  const freelance = categories.categories.find((category) => category.name === "Freelance income");
  assert.deepEqual([...used], [freelance?.id]);
});

// The wall chart's two lines, each the average of the twelve months up to it, compared as
// their sums are: what came in (income, and money in from the other lenses) less what went
// out (spending, and money out to them), from the twelfth month on.
const wallMargins = (key: string, leaveOutOneOffs: boolean) => {
  const { months, sums } = monthlySums(key, leaveOutOneOffs);
  const net = sums.map((sum) => sum.income + sum.moneyIn - sum.spending - sum.moneyOut);
  return net.slice(11).map((_, i) => ({
    month: months[i + 11],
    margin: net.slice(i, i + 12).reduce((total, cents) => total + cents, 0),
  }));
};

test("the screens show Ours' lines crossing with the one-offs, and not without them", () => {
  const withOneOffs = wallMargins("mila+tom", false);
  assert.ok(
    withOneOffs.some(({ margin }) => margin < 0),
    "what went out is never higher",
  );
  assert.ok(
    withOneOffs.some(({ margin }) => margin >= 0),
    "what came in is never higher",
  );
  const without = wallMargins("mila+tom", true).filter(({ margin }) => margin < 0);
  assert.deepEqual(
    without.map(({ month }) => month),
    [],
    "without the one-offs, what went out is higher",
  );
});

test("the screens show Tom's lines crossing", () => {
  const margins = wallMargins("tom", false);
  assert.ok(
    margins.some(({ margin }) => margin < 0),
    "what went out is never higher",
  );
  assert.ok(
    margins.some(({ margin }) => margin >= 0),
    "what came in is never higher",
  );
});

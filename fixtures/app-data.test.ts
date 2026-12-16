import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import {
  categoriseAll,
  EMPTY_RULES,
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
import type { CategoriesDocument } from "@money/shared";
import { readArchive } from "@money/shared/node";

import { ARCHIVE_DIR, CONFIG_PATH } from "./generate.ts";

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

test("every owner set of the fixtures has a rules file", () => {
  const sets = ownerSetsOf(config).map((set) => set.key);
  assert.deepEqual(sets.toSorted(), ["mila", "mila+tom", "tom"]);
  for (const key of sets) assert.ok(existsSync(join(APP_DATA_DIR, "rules", `${key}.json`)), key);
});

for (const person of Object.keys(config.people ?? {})) {
  test(`${person}'s preferences parse, and name only their lenses and accounts`, () => {
    const parsed = parsePreferences(readJson(join(APP_DATA_DIR, "preferences", `${person}.json`)));
    assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("; "));
    assert.deepEqual(preferencesChangeProblems(parsed.value, setsOfPerson(config, person)), []);
  });
}

// A lens of the fixtures as the client's screens read it: the archive's transactions seen
// through the config, categorised with the fixture documents, and marked with its one-offs.
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

import {
  categoriseAll,
  identityOf,
  ownerSetsOf,
  ownNumbers,
  parseCategories,
  parseOneOffs,
  parseRules,
  parseTrips,
  validateConfig,
  view,
} from "@money/shared";
import type { OneOff, Trip } from "@money/shared";
import { readArchive } from "@money/shared/node";

import type { Row } from "../client/src/transactions/query.ts";
import { ARCHIVE_DIR, CONFIG_PATH } from "./generate.ts";

const APP_DATA_DIR = join(import.meta.dirname, "app-data");

const readJson = (path: string): unknown => JSON.parse(readFileSync(path, "utf8"));

const configResult = validateConfig(readJson(CONFIG_PATH));
assert.ok(configResult.ok, "fixtures/config.json is not valid");
const config = configResult.config;
const categoriesResult = parseCategories(readJson(join(APP_DATA_DIR, "categories.json")));
assert.ok(categoriesResult.ok, "categories.json does not parse");
export const categories = categoriesResult.value.categories;
const records = await readArchive(ARCHIVE_DIR);

const accountNumbers = Object.fromEntries(
  Object.entries(config.accounts).flatMap(([key, account]) =>
    account.iban === undefined ? [] : [[key, account.iban]],
  ),
);

const tripsOf = (key: string): Trip[] => {
  const path = join(APP_DATA_DIR, "trips", `${key}.json`);
  if (!existsSync(path)) return [];
  const parsed = parseTrips(readJson(path));
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("; "));
  return parsed.value.trips;
};

// A set's rows as the client builds them: categorised with the fixture documents, and marked
// with the set's one-offs.
export const rowsOf = (key: string): Row[] => {
  const set = ownerSetsOf(config).find((candidate) => candidate.key === key);
  if (set === undefined) throw new Error(`no owner set ${key}`);
  const transactions = view(
    records.filter((record) => set.accounts.includes(record.account)),
    config,
  );
  const rules = parseRules(readJson(join(APP_DATA_DIR, "rules", `${key}.json`)));
  assert.ok(rules.ok);
  const marks = parseOneOffs(readJson(join(APP_DATA_DIR, "one-offs", `${key}.json`)));
  assert.ok(marks.ok);
  const marked = new Map<string, OneOff>(
    marks.value.one_offs.map((mark) => [identityOf(mark.transaction), mark]),
  );
  const categorised = categoriseAll(
    transactions,
    rules.value.rules,
    [],
    categories,
    ownNumbers(set.accounts, accountNumbers),
    tripsOf(key),
  );
  return transactions.map((transaction) => {
    const result = categorised.get(identityOf(transaction));
    if (result === undefined) throw new Error("a transaction was not categorised");
    return {
      transaction,
      categorised: result,
      oneOff: result.own ? null : (marked.get(identityOf(transaction)) ?? null),
    };
  });
};

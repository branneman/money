import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import {
  categoriseAll,
  EMPTY_RULES,
  isDated,
  identityOf,
  ownerSetsOf,
  ownNumbers,
  oneOffChangeProblems,
  overlappingTrips,
  parseCategories,
  parseOneOffs,
  parsePots,
  parsePreferences,
  parseRecurring,
  parseRules,
  parseTrips,
  potsChangeProblems,
  preferencesChangeProblems,
  recurringChangeProblems,
  savingsMovements,
  rulesChangeProblems,
  setsOfPerson,
  tripChangeProblems,
  validateConfig,
  view,
} from "@money/shared";
import type { CategoriesDocument, Group, PotsDocument, Transaction, Trip } from "@money/shared";
import { readArchive } from "@money/shared/node";

import { lensSavingsOf, accountBalance, corrections } from "../client/src/pots/balance.ts";
import { potsState } from "../client/src/pots/holds.ts";
import { recurList } from "../client/src/recurs/list.ts";
import { iso, monthsFrom, MS_PER_DAY, twelveMonthsBefore } from "./dates.ts";
import { ARCHIVE_DIR, CONFIG_PATH } from "./generate.ts";
import { MORNING_AFTER, simulate, simulation } from "./household.ts";
import type { Posting } from "./household.ts";
import { rowsOf } from "./rows.ts";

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

// A set's trips; a set with no file has none.
const tripsOf = (key: string): Trip[] => {
  const path = join(APP_DATA_DIR, "trips", `${key}.json`);
  if (!existsSync(path)) return [];
  const parsed = parseTrips(readJson(path));
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("; "));
  return parsed.value.trips;
};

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
    // The fixture's date ranges count as already stored, since a save may no longer add one.
    const storedDated = { ...EMPTY_RULES, rules: parsed.value.rules.filter(isDated) };
    assert.deepEqual(rulesChangeProblems(parsed.value, storedDated, set.accounts, categories), []);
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
    const result = categoriseAll(
      transactions,
      parsed.value.rules,
      [],
      categories.categories,
      own,
      tripsOf(set.key),
    );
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

const dated = (rule: { match: { date_from?: string; date_to?: string } }): boolean =>
  rule.match.date_from !== undefined || rule.match.date_to !== undefined;

test("the shared rules show the two tabs left: an account of the household, and the rest", () => {
  const matches = rulesOf("mila+tom").map((rule) => rule.match);
  assert.ok(matches.some((match) => match.counterparty_accounts !== undefined));
  assert.ok(matches.some((match) => match.counterparty_accounts === undefined));
});

test("date ranges are trips now: Ours keeps none, and Mila keeps one to move", () => {
  assert.equal(rulesOf("mila+tom").filter(dated).length, 0);
  const mila = rulesOf("mila").filter(dated);
  assert.equal(mila.length, 1);
  assert.equal(mila[0].match.counterparty_contains, undefined);
  assert.equal(mila[0].match.counterparty_name, undefined);
  assert.equal(mila[0].match.counterparty_accounts, undefined);
  assert.equal(mila[0].match.description_contains, undefined);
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
    // Every one-off of the set is in its view and marked.
    for (const posting of generated.filter((candidate) =>
      set.accounts.includes(candidate.account),
    )) {
      assert.ok(
        transactions.some((item) => sameMoney(posting, item)),
        `${set.key}: the one-off of ${iso(posting.day)} on ${posting.account} is not in its view`,
      );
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

// The twelve complete months before the morning the screens treat as now, which decide
// whether income is steady.
const TWELVE_MONTHS = twelveMonthsBefore(MORNING_AFTER);

// What the screens count, approximating client/src/totals/counting.ts's monthlySums, which
// Totals, the wall chart and income share: over the set's categorised transactions, with
// transfers between own accounts, not-spending and uncategorised rows left out, each month's
// income group, its spending groups, and what came in from and went out to the other lenses.
type MonthSums = { income: number; spending: number; moneyIn: number; moneyOut: number };
const SPENDING: readonly Group[] = ["fixed-costs", "day-to-day", "irregular"];

const monthlySums = (key: string, leaveOutOneOffs: boolean) => {
  const transactions = transactionsOf(key);
  const own = ownNumbers(setOf(key).accounts, accountNumbers);
  const categorised = categoriseAll(
    transactions,
    rulesOf(key),
    [],
    categories.categories,
    own,
    tripsOf(key),
  );
  const marked = new Set(oneOffsOf(key).map(({ transaction }) => identityOf(transaction)));
  const byId = new Map(categories.categories.map((category) => [category.id, category]));
  // From the set's first month to the last complete one, as the screens show them.
  const first = transactions
    .map((item) => item.date)
    .toSorted()[0]
    .slice(0, 7);
  const months = monthsFrom(first, TWELVE_MONTHS[11]);
  const sums = new Map<string, MonthSums>(
    months.map((month) => [month, { income: 0, spending: 0, moneyIn: 0, moneyOut: 0 }]),
  );
  for (const transaction of transactions) {
    const month = transaction.date.slice(0, 7);
    if (month > TWELVE_MONTHS[11]) continue;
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
  const categorised = categoriseAll(
    transactions,
    rulesOf("tom"),
    [],
    categories.categories,
    own,
    tripsOf("tom"),
  );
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

// The trips of Ours, as Trips and Totals show them.
const holidays = categories.categories.find((category) => category.name === "Holidays");
const shortBreaks = categories.categories.find((category) => category.name === "Short breaks");
const ours = tripsOf("mila+tom");
const oursCategorised = () =>
  categoriseAll(
    transactionsOf("mila+tom"),
    rulesOf("mila+tom"),
    [],
    categories.categories,
    ownNumbers(setOf("mila+tom").accounts, accountNumbers),
    ours,
  );
const summerTrips = ours.filter((trip) => trip.category === holidays?.id);

test("Short breaks is a category of the irregular group, with a description", () => {
  assert.ok(shortBreaks !== undefined);
  assert.equal(shortBreaks.group, "irregular");
  assert.ok(shortBreaks.description.length > 0);
  assert.ok(holidays !== undefined);
});

test("the trips of Ours are eight summer holidays and two short breaks, and valid as a whole", () => {
  assert.equal(summerTrips.length, 8);
  assert.equal(ours.filter((trip) => trip.category === shortBreaks?.id).length, 2);
  assert.equal(ours.length, 10);
  assert.deepEqual(overlappingTrips(ours), []);
  // Names say nothing of a bank.
  assert.ok(ours.every((trip) => !/bnk/i.test(trip.name)));
  const change = { version: 0, put: ours, remove: [] };
  assert.deepEqual(
    tripChangeProblems(change, { version: 0, trips: [] }, categories, setOf("mila+tom").accounts),
    [],
  );
});

test("every trip payment is a transaction of the set, in no other trip", () => {
  const identities = new Set(transactionsOf("mila+tom").map(identityOf));
  const payments = ours.flatMap((trip) => trip.payments.map(identityOf));
  assert.equal(new Set(payments).size, payments.length);
  for (const payment of payments) assert.ok(identities.has(payment), "a payment is not in the set");
});

test("each summer trip costs more than its booking, which it holds", () => {
  const categorised = oursCategorised();
  const transactions = transactionsOf("mila+tom");
  for (const trip of summerTrips) {
    const held = new Set(trip.payments.map(identityOf));
    const total = transactions
      .filter((item) => {
        const result = categorised.get(identityOf(item));
        return (
          result !== undefined &&
          !result.own &&
          result.category === trip.category &&
          item.amount < 0
        );
      })
      .filter(
        (item) => held.has(identityOf(item)) || (trip.from <= item.date && item.date <= trip.to),
      )
      .reduce((sum, item) => sum - item.amount, 0);
    const booking = transactions
      .filter((item) => held.has(identityOf(item)))
      .reduce((sum, item) => sum - item.amount, 0);
    assert.ok(total > booking, `${trip.name}: ${total} is not more than ${booking}`);
  }
  assert.ok(summerTrips.every((trip) => trip.payments.length <= 1));
  // One summer's booking is left out, on purpose, for the line outside any trip.
  assert.equal(summerTrips.filter((trip) => trip.payments.length === 0).length, 1);
});

test("the line outside any trip is not empty in the year of the booking left out", () => {
  const categorised = oursCategorised();
  const left = summerTrips.find((trip) => trip.payments.length === 0);
  assert.ok(left !== undefined);
  const outside = transactionsOf("mila+tom").filter((item) => {
    const result = categorised.get(identityOf(item));
    return (
      result !== undefined &&
      !result.own &&
      result.category === holidays?.id &&
      item.date.slice(0, 4) === left.from.slice(0, 4) &&
      !ours.some(
        (trip) =>
          (trip.from <= item.date && item.date <= trip.to) ||
          trip.payments.some((payment) => identityOf(payment) === identityOf(item)),
      )
    );
  });
  assert.ok(outside.length > 0);
});

// What moved to savings counts, as client/src/totals/savings.ts's savingsByMonth does, since
// fixtures do not import the client: a transfer between the lens's own accounts, counted from
// the side that is not a savings account, into or out of a savings account, as
// savingsDirection does. `numberedFrom` says whose savings numbers are looked for: the lens's
// own, as Totals does, or every savings account of the household.
const allSavingsAccounts = Object.entries(config.accounts)
  .filter(([, info]) => info.savings === true)
  .map(([account]) => account);
const savingsMonths = (key: string, numberedFrom: readonly string[] | null = null) => {
  const savingsAccounts = Object.entries(config.accounts)
    .filter(([account, info]) => info.savings === true && setOf(key).accounts.includes(account))
    .map(([account]) => account);
  const numbers = new Set(
    (numberedFrom ?? savingsAccounts).map((account) => accountNumbers[account]),
  );
  const categorised = categoriseAll(
    transactionsOf(key),
    rulesOf(key),
    [],
    categories.categories,
    ownNumbers(setOf(key).accounts, accountNumbers),
    tripsOf(key),
  );
  const into = new Set<string>();
  const out = new Set<string>();
  const counted = new Set<string>();
  for (const item of transactionsOf(key)) {
    if (!categorised.get(identityOf(item))?.own) continue;
    if (savingsAccounts.includes(item.account)) continue;
    if (item.counterparty_account === null || !numbers.has(item.counterparty_account)) continue;
    (item.amount < 0 ? into : out).add(item.date.slice(0, 7));
    counted.add(identityOf(item));
  }
  return { into, out, counted, savingsAccounts };
};

test("Mila's lens has months with money into and out of savings", () => {
  const { into, out, savingsAccounts } = savingsMonths("mila");
  assert.deepEqual(savingsAccounts.toSorted(), ["bnka-personal-savings", "bnkb-personal-savings"]);
  assert.ok(into.size > 0, "no month into savings");
  assert.ok(out.size > 0, "no month out of savings");
});

test("Ours has a month with money out of its savings", () => {
  const { out, savingsAccounts } = savingsMonths("mila+tom");
  assert.deepEqual(savingsAccounts.toSorted(), ["bnka-joint-savings", "bnkb-joint-savings"]);
  assert.ok(out.size > 0, "no month out of savings");
});

test("what Mila pays into the joint savings is between lenses, not moved to her savings", () => {
  const mila = transactionsOf("mila");
  const jointSavingsNumbers = new Set(
    ["bnka-joint-savings", "bnkb-joint-savings"].map((account) => accountNumbers[account]),
  );
  const toJoint = mila.filter(
    (item) =>
      item.amount < 0 &&
      item.counterparty_account !== null &&
      jointSavingsNumbers.has(item.counterparty_account),
  );
  assert.ok(toJoint.length > 0, "Mila pays nothing into the joint savings");
  const categorised = categoriseAll(
    mila,
    rulesOf("mila"),
    [],
    categories.categories,
    ownNumbers(setOf("mila").accounts, accountNumbers),
    tripsOf("mila"),
  );
  // The joint savings are not an account of her lens, so categorising leaves them not own,
  // and the rule's first test excludes them even when every savings account is looked for.
  for (const item of toJoint) {
    assert.equal(categorised.get(identityOf(item))?.own, false, "a joint payment is own");
  }
  const { counted, into } = savingsMonths("mila", allSavingsAccounts);
  for (const item of toJoint) assert.equal(counted.has(identityOf(item)), false);
  // Her sweeps from her current accounts into her own savings are own, and still counted. A
  // move between her two savings accounts is neither into nor out of savings.
  const sweeps = mila.filter(
    (item) =>
      item.amount < 0 &&
      !allSavingsAccounts.includes(item.account) &&
      categorised.get(identityOf(item))?.own === true &&
      ["bnka-personal-savings", "bnkb-personal-savings"].some(
        (account) => item.counterparty_account === accountNumbers[account],
      ),
  );
  assert.ok(sweeps.length > 0, "no sweep into her savings");
  for (const item of sweeps) assert.ok(counted.has(identityOf(item)));
  assert.ok(into.size > 0);
});

// What recurs: each set's list, as its screen shows it.
const recurringOf = (key: string) => {
  const parsed = parseRecurring(readJson(join(APP_DATA_DIR, "recurring", `${key}.json`)));
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("; "));
  return parsed.value;
};

for (const set of ownerSetsOf(config)) {
  test(`what recurs in ${set.key} parses, and is valid as a change to an empty list`, () => {
    const doc = recurringOf(set.key);
    assert.ok(doc.costs.length >= 2);
    assert.deepEqual(
      recurringChangeProblems(
        { version: 0, put: doc.costs, remove: [], dismiss: doc.dismissed, restore: [] },
        { version: 0, costs: [], dismissed: [] },
        categories,
        set.accounts,
      ),
      [],
    );
  });

  test(`every anchor of what recurs in ${set.key} is a transaction of the set`, () => {
    const identities = new Set(transactionsOf(set.key).map(identityOf));
    const anchors = [...recurringOf(set.key).costs, ...recurringOf(set.key).dismissed].flatMap(
      (entry) => ("series" in entry.of ? entry.of.series : []),
    );
    assert.ok(anchors.length > 0);
    for (const anchor of anchors) assert.ok(identities.has(identityOf(anchor)), anchor.id);
  });

  test(`the list of ${set.key} puts every cost on a series or category it finds`, () => {
    const list = recurList({
      rows: rowsOf(set.key),
      categories: categories.categories,
      doc: recurringOf(set.key),
      now: new Date(MORNING_AFTER),
    });
    assert.equal(list.counting, list.total, "a cost counts nothing");
    assert.ok(list.savedMonth > 0);
  });
}

test("Ours has three found left to answer, one cost on its own amount, and one dismissal", () => {
  const doc = recurringOf("mila+tom");
  const list = recurList({
    rows: rowsOf("mila+tom"),
    categories: categories.categories,
    doc,
    now: new Date(MORNING_AFTER),
  });
  assert.equal(list.found.length, 3);
  assert.equal(doc.dismissed.length, 1);
  assert.equal(doc.costs.filter((cost) => cost.basis === "own").length, 1);
  assert.ok(list.notSaved.length > 0);
});

// Pots: each set's document, as its screen shows it, over the real archive and the clock.
const TODAY = iso(Math.floor(MORNING_AFTER / MS_PER_DAY));
const potsPath = (key: string) => join(APP_DATA_DIR, "pots", `${key}.json`);
const potsOf = (key: string): PotsDocument => {
  const parsed = parsePots(readJson(potsPath(key)));
  assert.ok(parsed.ok, parsed.ok ? "" : parsed.problems.join("; "));
  return parsed.value;
};
const potsWorld = (key: string) => {
  const savings = lensSavingsOf(
    setOf(key).accounts,
    allSavingsAccounts,
    new Set(
      Object.entries(config.accounts)
        .filter(([, info]) => info.closed === true)
        .map(([account]) => account),
    ),
  );
  const movements = savingsMovements(view(records, config), config, savings.all);
  return { savings, movements };
};
const potsStateOf = (key: string, doc: PotsDocument = potsOf(key)) => {
  const { savings, movements } = potsWorld(key);
  return potsState({ doc, movements, savings, today: TODAY });
};

for (const key of ["mila", "mila+tom"]) {
  test(`the pots of ${key} parse, and are valid as a change to an empty document`, () => {
    const doc = potsOf(key);
    assert.ok(doc.start !== null);
    const { savings, movements } = potsWorld(key);
    assert.deepEqual(
      potsChangeProblems(
        {
          version: 0,
          start: doc.start,
          plan: doc.plans[0],
          put: { pots: doc.pots, moves: doc.moves, draws: doc.draws, checks: doc.checks },
        },
        { version: 0, start: null, pots: [], plans: [], moves: [], draws: [], checks: [] },
        { savings: savings.all, movements, month: doc.plans[0].from },
      ),
      [],
    );
  });
}

test("Tom has no savings account, so no pots", () => {
  assert.deepEqual(potsWorld("tom").savings.all, []);
  assert.equal(existsSync(potsPath("tom")), false);
});

test("Ours started pots on 1 July with Irregular costs and two of their own, a plan and a move", () => {
  const doc = potsOf("mila+tom");
  assert.equal(doc.start?.date, "2026-07-01");
  assert.equal(doc.pots.filter((pot) => pot.kind === "irregular").length, 1);
  assert.equal(doc.pots.filter((pot) => pot.kind === "own").length, 2);
  assert.ok(doc.plans.length >= 1);
  assert.ok(doc.moves.length >= 1 && doc.moves.every((move) => move.note !== undefined));
});

test("Ours: the start's holds, with what is in no pot, are the balance at the start", () => {
  const doc = potsOf("mila+tom");
  const { movements } = potsWorld("mila+tom");
  const held = doc.start?.holds.reduce((sum, hold) => sum + hold.amount, 0) ?? 0;
  const before = Object.values(movements)
    .flat()
    .filter((movement) => movement.date < "2026-07-01")
    .reduce((sum, movement) => sum + movement.amount, 0);
  assert.ok(held > 0 && held < before, "the holds leave something in no pot");
});

test("Ours has Irregular costs filled with what What recurs sets aside a month", () => {
  const doc = potsOf("mila+tom");
  const irregular = doc.pots.find((pot) => pot.kind === "irregular");
  const list = recurList({
    rows: rowsOf("mila+tom"),
    categories: categories.categories,
    doc: recurringOf("mila+tom"),
    now: new Date(MORNING_AFTER),
  });
  const filled = doc.plans[0].fill.find((entry) => entry.pot === irregular?.id);
  assert.equal(filled?.month, Math.round(list.savedMonth));
  assert.ok(doc.plans[0].fill.some((entry) => entry.upTo !== undefined));
});

test("Ours has one movement out waiting, the last, and September's fill shown", () => {
  const state = potsStateOf("mila+tom");
  assert.equal(state.out.length, 3);
  assert.equal(state.waiting.length, 1);
  assert.equal(state.waiting[0].date, "2026-09-14");
  const september = state.months.find((fill) => fill.month === "2026-09");
  assert.ok(september !== undefined && september.cameIn > 0);
  // July is filled whole; September is short, so the plan's last pot goes without.
  const filled = (month: string) => {
    const fill = state.months.find((candidate) => candidate.month === month);
    assert.ok(fill !== undefined);
    return fill.given.every((share) => share.amount === share.asked);
  };
  assert.equal(filled("2026-07"), true);
  assert.equal(filled("2026-09"), false);
  assert.ok(state.lines.some((line) => line.events.some((event) => event.kind === "draw")));
  assert.ok(state.lines.some((line) => line.events.some((event) => event.kind === "move-in")));
});

test("Ours: the check at the end of September corrects the interest, so the balance is the generator's", () => {
  const doc = potsOf("mila+tom");
  const { movements } = potsWorld("mila+tom");
  const { balances, interest } = simulation();
  const account = "bnkb-joint-savings";
  assert.deepEqual(
    doc.checks.map((check) => [check.account, check.date]),
    [[account, "2026-09-30"]],
  );
  const found = corrections(movements[account], doc.checks, account);
  assert.equal(found.length, 1);
  // The interest of the two quarters, neither of them in the archive.
  assert.equal(found[0].amount, interest[account]);
  assert.equal(accountBalance(movements[account], found, TODAY), balances[account]);
  assert.equal(potsStateOf("mila+tom").balance, balances[account]);
  const unchecked = potsStateOf("mila+tom", { ...doc, checks: [] });
  assert.equal(unchecked.balance, balances[account] - interest[account]);
});

test("Mila's pots started on 1 July with Irregular costs only, and nothing waits", () => {
  const doc = potsOf("mila");
  assert.equal(doc.start?.date, "2026-07-01");
  assert.deepEqual(
    doc.pots.map((pot) => pot.kind),
    ["irregular"],
  );
  assert.ok(doc.plans.length >= 1);
  const state = potsStateOf("mila");
  assert.deepEqual(state.waiting, []);
  // The transfer between her two savings accounts is internal: it is neither in nor out.
  assert.deepEqual(state.out, []);
  const { balances } = simulation();
  assert.equal(
    state.balance,
    balances["bnka-personal-savings"] + balances["bnkb-personal-savings"],
  );
  assert.ok(state.months.some((fill) => fill.month === "2026-09"));
});

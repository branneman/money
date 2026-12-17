import assert from "node:assert/strict";
import { test } from "node:test";
import { categoriseAll } from "@money/shared";
import type { Category, OwnNumbers, Rule, Transaction } from "@money/shared";
import { householdOf } from "../household.ts";
import { datedRule, datedRulePreview, defaultTakesFrom } from "./dated-rule.ts";

const household = householdOf({ lenses: [], accountNumbers: {}, otherAccounts: {} });
const noOwn: OwnNumbers = new Map();

test("datedRule puts the dates and takes_from in match", () => {
  assert.deepEqual(
    datedRule({
      id: "r-aaaaaaaa",
      name: "Holiday",
      from: "2025-07-12",
      to: "2025-07-20",
      category: "c-holiday1",
      takesFrom: ["c-a", "uncategorised"],
    }),
    {
      id: "r-aaaaaaaa",
      name: "Holiday",
      category: "c-holiday1",
      match: {
        date_from: "2025-07-12",
        date_to: "2025-07-20",
        takes_from: ["c-a", "uncategorised"],
      },
    },
  );
});

test("defaultTakesFrom: day-to-day categories in use, then uncategorised", () => {
  const c = (id: string, group: Category["group"], extra: Partial<Category> = {}): Category => ({
    id,
    name: id,
    description: "",
    group,
    ...extra,
  });
  assert.deepEqual(
    defaultTakesFrom([
      c("c-1", "day-to-day"),
      c("c-2", "fixed-costs"),
      c("c-3", "day-to-day", { deleted: true }),
      c("c-4", "day-to-day", { merged_into: "c-1" }),
      c("c-5", "day-to-day"),
    ]),
    ["c-1", "c-5", "uncategorised"],
  );
});

test("the preview of a dated rule moves what it takes over and leaves a salary alone", () => {
  const c = (id: string, group: Category["group"]): Category => ({
    id,
    name: id,
    description: "",
    group,
  });
  const categories = [
    c("c-groceries", "day-to-day"),
    c("c-salary", "income"),
    c("c-holidays", "irregular"),
  ];
  const t = (id: string, date: string, counterparty: string, amount: number) =>
    ({
      account: "joint",
      source: "api",
      id,
      date,
      amount,
      currency: "EUR",
      counterparty_name: counterparty,
      counterparty_account: null,
      description: "",
    }) as Transaction;
  const transactions = [
    t("shop-in", "2025-07-14", "Corner Shop", -1200),
    t("shop-before", "2025-07-01", "Corner Shop", -800),
    t("salary-in", "2025-07-15", "Employer", 300000),
    t("cafe-in", "2025-07-16", "Seaside Cafe", -900),
    t("hand-in", "2025-07-17", "Corner Shop", -500),
  ];
  const rules: Rule[] = [
    { id: "r-shop", category: "c-groceries", match: { counterparty_contains: ["shop"] } },
    { id: "r-salary", category: "c-salary", match: { counterparty_contains: ["employer"] } },
  ];
  const overrides = [
    {
      transaction: { account: "joint", source: "api" as const, id: "hand-in" },
      category: "c-groceries",
      by: "mila",
      at: "2026-12-02T20:14:05Z",
    },
  ];
  const rule = datedRule({
    id: "r-summer25",
    name: "Summer 2025",
    from: "2025-07-12",
    to: "2025-07-20",
    category: "c-holidays",
    takesFrom: defaultTakesFrom(categories),
  });
  // "Before" is what the store already holds; the preview works out only "after".
  const before = categoriseAll(transactions, rules, overrides, categories, noOwn, []);
  const moves = datedRulePreview(
    { transactions, rules, overrides, categories, household, own: noOwn, trips: [], before },
    rule,
  );
  assert.deepEqual(
    moves?.map((m) => ({ from: m.from, to: m.to, ids: m.transactions.map((x) => x.id) })),
    [
      { from: null, to: "c-holidays", ids: ["cafe-in"] },
      { from: "c-groceries", to: "c-holidays", ids: ["shop-in"] },
    ],
  );
});

test("the preview of a rule whose id is already there is null", () => {
  const rule: Rule = { id: "r-1", category: "c-a", match: {} };
  assert.equal(
    datedRulePreview(
      {
        transactions: [],
        rules: [rule],
        overrides: [],
        categories: [],
        household,
        own: noOwn,
        trips: [],
        before: new Map(),
      },
      rule,
    ),
    null,
  );
});

test("a first dated rule on an older list shows the moves of putting it in order", () => {
  const c = (id: string): Category => ({ id, name: id, description: "", group: "day-to-day" });
  const categories = [c("c-groceries"), c("c-holidays")];
  const t = (id: string, date: string) =>
    ({
      account: "joint",
      source: "api",
      id,
      date,
      amount: -100,
      currency: "EUR",
      counterparty_name: "Corner Shop",
      counterparty_account: null,
      description: "",
    }) as Transaction;
  const transactions = [t("july", "2025-07-14"), t("august", "2025-08-14")];
  // The Date range sits below the Common rule, as lists written before the bands do.
  const older: Rule[] = [
    { id: "r-shop", category: "c-groceries", match: { counterparty_contains: ["shop"] } },
    {
      id: "r-july",
      category: "c-holidays",
      match: { date_from: "2025-07-01", date_to: "2025-07-31", takes_from: ["c-groceries"] },
    },
  ];
  const moves = datedRulePreview(
    {
      transactions,
      rules: older,
      overrides: [],
      categories,
      household,
      own: noOwn,
      trips: [],
      before: categoriseAll(transactions, older, [], categories, noOwn, []),
    },
    datedRule({
      id: "r-nothing",
      name: "Empty",
      from: "2024-01-01",
      to: "2024-01-02",
      category: "c-holidays",
      takesFrom: ["c-groceries"],
    }),
  );
  assert.deepEqual(
    moves?.map((m) => ({ from: m.from, to: m.to, ids: m.transactions.map((x) => x.id) })),
    [{ from: "c-groceries", to: "c-holidays", ids: ["july"] }],
  );
});

test("the preview of a dated rule moves nothing between own accounts", () => {
  const categories: Category[] = [
    { id: "c-holidays", name: "c-holidays", description: "", group: "irregular" },
  ];
  const savings = "NL00BNKA0000000002";
  const own: OwnNumbers = new Map([[savings, "savings"]]);
  const t = (id: string, counterpartyAccount: string | null) =>
    ({
      account: "joint",
      source: "api",
      id,
      date: "2025-07-14",
      amount: -100,
      currency: "EUR",
      counterparty_name: "Corner Shop",
      counterparty_account: counterpartyAccount,
      description: "",
    }) as Transaction;
  const transactions = [t("shop", null), t("transfer", savings)];
  const moves = datedRulePreview(
    {
      transactions,
      rules: [],
      overrides: [],
      categories,
      household,
      own,
      trips: [],
      before: categoriseAll(transactions, [], [], categories, own, []),
    },
    datedRule({
      id: "r-summer25",
      name: "Summer 2025",
      from: "2025-07-12",
      to: "2025-07-20",
      category: "c-holidays",
      takesFrom: ["uncategorised"],
    }),
  );
  assert.deepEqual(
    moves?.map((m) => ({ from: m.from, to: m.to, ids: m.transactions.map((x) => x.id) })),
    [{ from: null, to: "c-holidays", ids: ["shop"] }],
  );
});

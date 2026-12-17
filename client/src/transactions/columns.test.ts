import assert from "node:assert/strict";
import { test } from "node:test";
import { isUncategorised } from "@money/shared";
import type { Categorised, Transaction } from "@money/shared";

import { oneOffCopy, tableCopy } from "../copy.ts";
import { formatColumnAmount, formatShortDate } from "../format.ts";
import { samplesOf, widthsOf } from "./columns.ts";
import { OWN_ACCOUNTS } from "./query.ts";
import type { Row } from "./query.ts";

const none: Categorised = { own: false, category: null, why: { kind: "none" } };
const byRule = (category: string): Categorised => ({
  own: false,
  category,
  why: { kind: "rule", ruleId: "r1", index: 0 },
});
const byHand = (category: string): Categorised => ({
  own: false,
  category,
  why: { kind: "hand", by: "mila", at: "2026-01-01T00:00:00Z" },
});
const row = (
  date: string,
  amount: number,
  categorised: Categorised = none,
  currency = "EUR",
): Row => ({
  oneOff: null,
  transaction: {
    account: "joint",
    source: "api",
    id: `${date}${amount}`,
    date,
    amount,
    currency,
    counterparty_name: null,
    description: "",
  } as Transaction,
  categorised,
});
const names: Record<string, string> = {
  food: "Food",
  home: "Home and garden",
  [OWN_ACCOUNTS]: tableCopy.ownAccounts,
};
const nameOf = (category: string | null): string =>
  category === null ? tableCopy.uncategorised : (names[category] ?? category);

const tripNameOf = (id: string): string => (id === "t-spain2019" ? "Spain, summer 2019" : id);
const byTrip = (category: string, tripId = "t-spain2019", added = false): Categorised => ({
  own: false,
  category,
  why: { kind: "trip", tripId, added, below: null },
});

// A face like Hanken Grotesk: every digit as wide as any other, other characters not.
const advance = (char: string): number =>
  /\d/.test(char) ? 0.6 : 0.3 + ((char.codePointAt(0) ?? 0) % 7) / 10;
const measure = (text: string): number => [...text].reduce((sum, c) => sum + advance(c), 0);

test("one date stands for every other of its shape", () => {
  const samples = samplesOf(
    [
      row("2026-03-12", -1),
      row("2026-03-28", -1),
      row("2026-03-02", -1),
      row("2025-03-12", -1),
      row("2026-04-12", -1),
    ],
    [],
    2026,
    nameOf,
    tripNameOf,
  );
  assert.deepEqual(samples.date, [
    tableCopy.columns.date,
    "2 Mar",
    "12 Mar",
    "12 Mar 2025",
    "12 Apr",
  ]);
});

test("the largest amount stands for its sign and currency", () => {
  const samples = samplesOf(
    [
      row("2026-01-01", -500),
      row("2026-01-01", -123456),
      row("2026-01-01", 9900),
      row("2026-01-01", 10, none, "USD"),
    ],
    [],
    2026,
    nameOf,
    tripNameOf,
  );
  assert.deepEqual(samples.amount, [
    tableCopy.columns.amount,
    formatColumnAmount(-123456, "EUR"),
    formatColumnAmount(9900, "EUR"),
    formatColumnAmount(10, "USD"),
  ]);
});

test("each category comes once with each mark it carries, and what is uncategorised has the dot", () => {
  const samples = samplesOf(
    [
      row("2026-01-01", -1, byRule("food")),
      row("2026-01-02", -1, byRule("food")),
      row("2026-01-03", -1, byHand("food")),
      row("2026-01-04", -1, byHand("home")),
      row("2026-01-05", -1, none),
    ],
    [],
    2026,
    nameOf,
    tripNameOf,
  );
  assert.deepEqual(samples.category, [
    { text: tableCopy.columns.category, dot: false },
    { text: `Food${tableCopy.dot}${tableCopy.markRule}`, dot: false },
    { text: `Food${tableCopy.dot}${tableCopy.markHand}`, dot: false },
    { text: `Home and garden${tableCopy.dot}${tableCopy.markHand}`, dot: false },
    { text: tableCopy.uncategorised, dot: true },
  ]);
});

test("a one-off's mark is measured after the category's own", () => {
  const marked = (r: Row): Row => ({
    ...r,
    oneOff: { transaction: { account: "joint", source: "api", id: "x" }, by: "mila", at: "x" },
  });
  const samples = samplesOf(
    [
      row("2026-01-01", -1, byRule("food")),
      marked(row("2026-01-02", -1, byRule("food"))),
      marked(row("2026-01-03", -1, none)),
    ],
    [],
    2026,
    nameOf,
    tripNameOf,
  );
  assert.deepEqual(samples.category, [
    { text: tableCopy.columns.category, dot: false },
    { text: `Food${tableCopy.dot}${tableCopy.markRule}`, dot: false },
    {
      text: `Food${tableCopy.dot}${tableCopy.markRule}${tableCopy.dot}${oneOffCopy.rowMark}`,
      dot: false,
    },
    { text: `${tableCopy.uncategorised}${tableCopy.dot}${oneOffCopy.rowMark}`, dot: true },
  ]);
});

test("the accounts are those shown, after the column's head", () => {
  const samples = samplesOf(
    [row("2026-01-01", -1)],
    ["joint", "joint-savings"],
    2026,
    nameOf,
    tripNameOf,
  );
  assert.deepEqual(samples.account, [tableCopy.columns.account, "joint", "joint-savings"]);
});

test("a column is as wide as its widest text, the dot included, and a little over", () => {
  const widths = widthsOf(
    {
      date: ["ab", "abcd"],
      account: ["abc"],
      amount: ["a"],
      category: [
        { text: "abcde", dot: false },
        { text: "abcd", dot: true },
      ],
    },
    (text) => text.length,
  );
  assert.deepEqual(widths, { date: 4.05, account: 3.05, amount: 1.05, category: 5.05 });
});

test("the samples are as wide as every row measured one by one", () => {
  // A year of days, amounts of every size and sign, and every way of being categorised.
  const rows: Row[] = [];
  const own: Categorised = { own: true };
  const whys = [
    none,
    byRule("food"),
    byHand("food"),
    byRule("home"),
    byHand("home"),
    byTrip("food"),
    byTrip("home", "t-other000", true),
    own,
  ];
  for (let i = 0; i < 800; i++) {
    const day = new Date(Date.UTC(2025, 6, 1) + i * 86_400_000).toISOString().slice(0, 10);
    const amount = ((i * 7919) % 2_000_003) * (i % 3 === 0 ? 1 : -1);
    const plain = row(day, amount, whys[i % whys.length], i % 50 === 0 ? "USD" : "EUR");
    // A one-off now and then, never between own accounts, as the rows are made.
    const oneOff =
      i % 11 === 0 && !plain.categorised.own
        ? { transaction: { account: "joint", source: "api" as const, id: day }, by: "tom", at: "x" }
        : null;
    rows.push({ ...plain, oneOff });
  }
  const accounts = ["joint", "personal-savings"];
  const got = widthsOf(samplesOf(rows, accounts, 2026, nameOf, tripNameOf), measure);

  const slack = 0.05;
  const widest = (texts: string[]): number => Math.max(...texts.map(measure)) + slack;
  const categoryText = ({ categorised: c, oneOff }: Row): string => {
    if (c.own) return nameOf(OWN_ACCOUNTS);
    const mark =
      c.why.kind === "hand"
        ? tableCopy.markHand
        : c.why.kind === "rule"
          ? tableCopy.markRule
          : c.why.kind === "trip"
            ? tripNameOf(c.why.tripId)
            : null;
    return (
      nameOf(c.category) +
      (mark === null ? "" : tableCopy.dot + mark) +
      (oneOff === null ? "" : tableCopy.dot + oneOffCopy.rowMark)
    );
  };
  assert.deepEqual(got, {
    date: widest([
      tableCopy.columns.date,
      ...rows.map((r) => formatShortDate(r.transaction.date, 2026)),
    ]),
    account: widest([tableCopy.columns.account, ...accounts]),
    amount: widest([
      tableCopy.columns.amount,
      ...rows.map((r) => formatColumnAmount(r.transaction.amount, r.transaction.currency)),
    ]),
    category: Math.max(
      measure(tableCopy.columns.category) + slack,
      ...rows.map(
        (r) => measure(categoryText(r)) + (isUncategorised(r.categorised) ? 1 : 0) + slack,
      ),
    ),
  });
});

test("a transfer between own accounts reads Own accounts, without the dot or a mark", () => {
  const samples = samplesOf([row("2026-03-12", -1, { own: true })], [], 2026, nameOf, tripNameOf);
  assert.deepEqual(samples.category, [
    { text: tableCopy.columns.category, dot: false },
    { text: "Own accounts", dot: false },
  ]);
});

test("a trip's row is measured as its category and the trip's name, once for each trip", () => {
  const samples = samplesOf(
    [
      row("2026-01-01", -1, byTrip("food")),
      row("2026-01-02", -1, byTrip("food", "t-spain2019", true)),
      row("2026-01-03", -1, byTrip("food", "t-other000")),
      row("2026-01-04", -1, byRule("food")),
    ],
    [],
    2026,
    nameOf,
    tripNameOf,
  );
  assert.deepEqual(samples.category, [
    { text: tableCopy.columns.category, dot: false },
    { text: `Food${tableCopy.dot}${tableCopy.markRule}`, dot: false },
    { text: `Food${tableCopy.dot}Spain, summer 2019`, dot: false },
    { text: `Food${tableCopy.dot}t-other000`, dot: false },
  ]);
});

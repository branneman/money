import assert from "node:assert/strict";
import { test } from "node:test";
import { recursCopy } from "../copy.ts";
import type { CostLine, Found } from "./list.ts";
import type { Series } from "./series.ts";
import {
  basisWords,
  foundRhythm,
  foundSaves,
  nextWords,
  nothingCounted,
  whyWords,
} from "./words.ts";

const row = (date: string, amount = -1000) =>
  ({ transaction: { date, amount }, categorised: {}, oneOff: null }) as never;

const seriesOf = (rhythm: Series["rhythm"], dates: string[], next: string): Series => {
  const payments = dates.map((d) => row(d));
  return {
    key: "k",
    name: "Shop",
    rhythm,
    payments,
    latest: payments[payments.length - 1],
    change: null,
    next,
    ended: false,
    anchors: [],
  };
};

const oneOffRow = (note: string | undefined, counterparty: string, amount: number) =>
  ({
    transaction: { counterparty_name: counterparty, description: "", amount },
    categorised: {},
    oneOff: { note },
  }) as never;

const found = (series: Series): Found => ({ kind: "series", series });

test("a found series says its rhythm as the design does", () => {
  const yearly = seriesOf("yearly", ["2021-01-10", "2022-01-10", "2023-01-10"], "2024-01");
  assert.equal(foundRhythm(found(yearly)), "Yearly, Jan · 3 times");
  const quarterly = seriesOf("quarterly", ["2022-01-10", "2022-04-10", "2022-07-10"], "2022-10");
  assert.equal(foundRhythm(found(quarterly)), "Quarterly · since 2022");
  const monthly = seriesOf("monthly", ["2023-01-10"], "2023-02");
  assert.equal(foundRhythm(found(monthly)), "Monthly · since 2023");
  assert.equal(foundSaves(found(monthly)), false);
  assert.equal(foundSaves(found(quarterly)), true);
});

const line = (partial: Partial<CostLine> & { cost: CostLine["cost"] }): CostLine => ({
  series: null,
  years: null,
  shown: [],
  under: null,
  state: "counts",
  year: 1,
  month: 1,
  next: null,
  ...partial,
});

test("a cost says what it is based on", () => {
  const series = seriesOf("yearly", ["2021-01-10", "2022-01-10"], "2023-01");
  const base = { id: "rc-aaaaaaaa", name: "X", save: true };
  assert.equal(
    basisWords(line({ cost: { ...base, of: { series: [] }, basis: "latest" }, series })),
    "Series, yearly",
  );
  assert.equal(
    basisWords(line({ cost: { ...base, of: { category: "c" }, basis: "average" } })),
    "Category, average year",
  );
  assert.equal(
    basisWords(
      line({
        cost: {
          ...base,
          of: { series: [] },
          basis: "own",
          own: { amount: 1, rhythm: "yearly", from: "2027-01" },
        },
        series,
      }),
    ),
    "Series, to yearly in Jan",
  );
  assert.equal(
    basisWords(
      line({
        cost: { ...base, of: { hand: true }, basis: "own", own: { amount: 1, rhythm: "monthly" } },
      }),
    ),
    "Our own amount",
  );
});

test("when a cost is next due", () => {
  const cost = {
    id: "rc-aaaaaaaa",
    name: "X",
    save: true,
    of: { hand: true },
    basis: "own",
  } as never;
  assert.equal(nextWords(line({ cost, next: { month: "2027-02" } })), "Feb 2027");
  assert.equal(nextWords(line({ cost, next: { months: ["02", "07"] } })), "Feb and Jul");
  assert.equal(nextWords(line({ cost, next: "through-the-year" })), "Through the year");
  assert.equal(nextWords(line({ cost, next: null })), "");
});

test("a cost that counts nothing says why", () => {
  const cost = {
    id: "rc-aaaaaaaa",
    name: "X",
    save: true,
    of: { series: [] },
    basis: "latest",
  } as never;
  assert.equal(nothingCounted(line({ cost })), null);
  assert.equal(
    nothingCounted(line({ cost, state: "not-found" })),
    "Not found in your history any more",
  );
  const series = seriesOf("monthly", ["2026-05-10", "2026-06-10"], "2026-07");
  assert.equal(
    nothingCounted(line({ cost, state: "ended", series })),
    "Ended: last paid in June 2026",
  );
});

test("the lead and its other sentences", () => {
  assert.equal(
    recursCopy.lead("€676", 8, 22, "€8,114"),
    "Save €676 a month for 8 of the 22 costs that recur: €8,114 a year.",
  );
  assert.equal(recursCopy.moreNotSaved(11, "€539"), "11 more, €539 a month");
  assert.equal(
    recursCopy.leadNothingYet,
    "Nothing is on the list yet. Below is what recurs in your history, to look at.",
  );
  assert.equal(recursCopy.leadNothingFound, "Nothing recurs in your history yet.");
});

test("a cost says its amount and why", () => {
  const years = {
    years: [],
    soFar: null,
    basisYears: [2025, 2024, 2023],
    fallback: false,
    leftOutOneOffs: [oneOffRow("New washing machine", "Shop", -89000)],
    leftOutSeries: 0,
    kept: [],
    average: 150000,
    months: [],
  };
  const cost = {
    id: "rc-aaaaaaaa",
    name: "X",
    save: true,
    of: { category: "c" },
    basis: "average",
  } as never;
  assert.equal(
    whyWords(line({ cost, years, year: 150000, month: 12500 })),
    "€1,500 a year, so €125 a month. The average of 2023, 2024 and 2025, leaving out New washing machine (one-off, €890).",
  );
  const two = [...years.leftOutOneOffs, oneOffRow(undefined, "Boiler Co", -30000)];
  assert.match(
    whyWords(line({ cost, years: { ...years, leftOutOneOffs: two }, year: 150000, month: 12500 })),
    /leaving out New washing machine \(one-off, €890\) and Boiler Co \(one-off, €300\)\.$/,
  );
  const three = [...two, oneOffRow("Roof", "Builder", -500000)];
  assert.match(
    whyWords(
      line({ cost, years: { ...years, leftOutOneOffs: three }, year: 150000, month: 12500 }),
    ),
    /leaving out 3 one-offs\.$/,
  );
  assert.equal(
    whyWords(line({ cost, years: { ...years, fallback: true }, year: 150000, month: 12500 })),
    "€1,500 a year, so €125 a month. The last 12 months, as no complete year is held yet.",
  );
});

test("a merged cost says where it is counted", () => {
  const cost = {
    id: "rc-aaaaaaaa",
    name: "Old",
    save: true,
    of: { category: "old" },
    basis: "average",
  } as never;
  assert.equal(
    nothingCounted(line({ cost, state: "merged", under: "Home", year: null, month: null })),
    "Counted under Home",
  );
});

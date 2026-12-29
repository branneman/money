import assert from "node:assert/strict";
import { test } from "node:test";

import { findSeries } from "../client/src/recurs/series.ts";
import { MORNING_AFTER } from "./household.ts";
import { categories, rowsOf } from "./rows.ts";

const NOW = new Date(MORNING_AFTER);

const foundIn = (key: string): string[] =>
  findSeries({ rows: rowsOf(key), categories, now: NOW })
    .map((s) => `${s.name} | ${s.rhythm} | ${s.ended ? "ended" : "going"}`)
    .toSorted();

// What the detection finds in each set, written out by hand from fixtures/household.ts:
// every steady payment of the household, and, after them, the runs that random shopping
// happens to make (two payments a year apart, four a month apart), which the rules for a
// series cannot tell from a real one. A change to the generator that adds or removes a
// recurring payment updates a list on purpose.
const EXPECTED: Record<string, string[]> = {
  "mila+tom": [
    // Monthly, every month of the history
    "Zilveren Kruis Zorgverzekeringen N.V. | monthly | going",
    "Thuishaven Hypotheken B.V. | monthly | going",
    "Vattenfall Sales Nederland N.V. | monthly | going",
    "Belastingdienst | monthly | going",
    "Odido Netherlands B.V. | monthly | going",
    "NETFLIX.COM | monthly | going",
    // Every quarter
    "Vitens N.V. | quarterly | going",
    // Yearly: the municipal tax (March, on the Monday when the 25th is a weekend), the water
    // board (October) from the same office at another amount, the roadside membership (January)
    "BghU | yearly | going",
    "BghU | yearly | going",
    "ANWB B.V. | yearly | going",
    // The insurance: monthly until December 2024, yearly from January 2025
    "Centraal Beheer | monthly | ended",
    "Centraal Beheer | yearly | going",
    // The newspaper, cancelled after June 2025
    "DPG Media B.V. | monthly | ended",
    // By chance
    "Sushi Lombok | yearly | going",
    "Groenteman Vredenburg | monthly | ended",
    "CCV*Cafe Olivier | yearly | ended",
    "Zettle_*Foodhal Vaartsche | quarterly | ended",
    "SPOTIFY P52B47524 | yearly | ended",
    "SPOTIFY P3E17FB75 | yearly | ended",
    "Autobedrijf Van Dijk | yearly | ended",
    "Apotheek Wittevrouwen | monthly | ended",
    "Praxis 132 | quarterly | ended",
    "Tango Utrecht | quarterly | ended",
  ],
  mila: [
    "NS Groep iz NS Reizigers | monthly | going",
    "Stichting Artsen zonder Grenzen | monthly | going",
    // Her donation was 7,50 until 2022, and 10,00 from 2023
    "Stichting Artsen zonder Grenzen | monthly | ended",
    "Basic-Fit Nederland B.V. | monthly | going",
    "Simyo | monthly | going",
    "Vereniging Natuurmonumenten | yearly | going",
    // By chance
    "CCV*Cafe Olivier | monthly | ended",
    "UNIQLO Utrecht | yearly | going",
    "UNIQLO Utrecht | yearly | ended",
    "bol.com b.v. | yearly | going",
    "Geldmaat Vredenburg | yearly | ended",
    "Broodje Ben | quarterly | ended",
    "Decathlon Utrecht | yearly | ended",
  ],
  tom: [
    "Adobe Systems Software Ireland Ltd | monthly | going",
    "Vodafone Libertel B.V. | monthly | going",
    // The tax office's advances, split wherever the amount moves by more than a quarter
    "Belastingdienst | quarterly | going",
    "Belastingdienst | quarterly | ended",
    "Belastingdienst | quarterly | ended",
    "Belastingdienst | quarterly | ended",
  ],
};

for (const [key, expected] of Object.entries(EXPECTED)) {
  test(`${key}: the detection finds the planted series, and nothing else`, () => {
    assert.deepEqual(foundIn(key), expected.toSorted());
  });
}

test("the decoys are not found: weekly groceries, and shops with no steady rhythm", () => {
  const names = findSeries({ rows: rowsOf("mila+tom"), categories, now: NOW }).map((s) => s.name);
  for (const decoy of ["Albert Heijn", "Jumbo", "Lidl", "Kaasboer", "Bakkerij Blom", "IKEA"]) {
    assert.ok(!names.some((name) => name.includes(decoy)), `${decoy} is found`);
  }
});

test("the municipal tax is one series although some years it was paid on a Monday after a weekend", () => {
  const series = findSeries({ rows: rowsOf("mila+tom"), categories, now: NOW }).find(
    (s) => s.name === "BghU" && s.payments[0].transaction.date.startsWith("2019-03"),
  );
  assert.ok(series !== undefined);
  assert.equal(series.payments.length, 8);
  const moved = series.payments.filter((p) => {
    const date = new Date(`${p.transaction.date}T00:00:00Z`);
    return date.getUTCDay() === 1 && date.getUTCDate() > 25;
  });
  assert.ok(moved.length > 0, "no payment was moved to a Monday");
});

test("the insurance's monthly series has ended and its yearly one has not", () => {
  const series = findSeries({ rows: rowsOf("mila+tom"), categories, now: NOW }).filter(
    (s) => s.name === "Centraal Beheer",
  );
  assert.deepEqual(series.map((s) => [s.rhythm, s.ended]).toSorted(), [
    ["monthly", true],
    ["yearly", false],
  ]);
});

test("the one-off at the roadside club is no part of its yearly series", () => {
  const series = findSeries({ rows: rowsOf("mila+tom"), categories, now: NOW }).find(
    (s) => s.name === "ANWB B.V.",
  );
  assert.ok(series !== undefined);
  assert.ok(series.payments.every((p) => p.transaction.amount !== -3_950));
});

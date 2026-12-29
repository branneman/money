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

// The series planted in each set, written out by hand from fixtures/household.ts: every
// steady payment of the household. Random shopping may make other runs that the rules for a
// series cannot tell from a real one; the test only holds that each of those has ended, so
// none can reach what is found. A change to the generator that adds or removes a recurring
// payment updates a list on purpose.
const PLANTED: Record<string, string[]> = {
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
  ],
  mila: [
    "NS Groep iz NS Reizigers | monthly | going",
    "Stichting Artsen zonder Grenzen | monthly | going",
    // Her donation was 7,50 until 2022, and 10,00 from 2023
    "Stichting Artsen zonder Grenzen | monthly | ended",
    "Basic-Fit Nederland B.V. | monthly | going",
    "Simyo | monthly | going",
    "Vereniging Natuurmonumenten | yearly | going",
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

for (const [key, planted] of Object.entries(PLANTED)) {
  test(`${key}: every planted series is found, and any other has ended`, () => {
    const rest = foundIn(key);
    for (const series of planted) {
      const at = rest.indexOf(series);
      assert.ok(at >= 0, `${series} is not found`);
      rest.splice(at, 1);
    }
    assert.deepEqual(
      rest.filter((series) => !series.endsWith("| ended")),
      [],
      "a series nobody planted is still going",
    );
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

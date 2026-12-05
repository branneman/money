import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

import { main, monthRanges, monthsBetween, summarise } from "./archive-coverage.ts";
import type { Entry } from "./archive-coverage.ts";

const ARCHIVE = join(import.meta.dirname, "..", "fixtures", "archive");
const SCRIPT = join(import.meta.dirname, "archive-coverage.ts");

const api = (date: string): Entry => ({ account: "bnka-current", source: "api", date });
const imported = (date: string): Entry => ({ account: "bnka-current", source: "import", date });

test("months between two months include both, across a year", () => {
  assert.deepEqual(monthsBetween("2025-11", "2026-02"), [
    "2025-11",
    "2025-12",
    "2026-01",
    "2026-02",
  ]);
  assert.deepEqual(monthsBetween("2026-03", "2026-03"), ["2026-03"]);
});

test("consecutive months fold into a range, a single month stays alone", () => {
  assert.deepEqual(
    monthRanges(["2023-01", "2023-02", "2023-03", "2024-06", "2024-12", "2025-01"]),
    ["2023-01 … 2023-03 (3)", "2024-06", "2024-12 … 2025-01 (2)"],
  );
});

test("a missing year and a missing month are empty months; the edges are not", () => {
  const entries = [
    imported("2022-12-30"),
    imported("2024-01-02"),
    imported("2024-02-10"),
    imported("2024-04-01"),
  ];
  const summary = summarise("bnka-current", entries, 0);
  assert.deepEqual(monthRanges(summary.emptyMonths), ["2023-01 … 2023-12 (12)", "2024-03"]);
  assert.equal(summary.first, "2022-12-30");
  assert.equal(summary.last, "2024-04-01");
});

test("the longest quiet stretch counts the days without a booking", () => {
  const entries = [api("2026-01-01"), api("2026-01-01"), api("2026-01-05"), api("2026-01-06")];
  assert.deepEqual(summarise("bnka-current", entries, 0).quietest, {
    from: "2026-01-01",
    to: "2026-01-05",
    days: 3,
  });
  assert.equal(summarise("bnka-current", [api("2026-01-01"), api("2026-01-02")], 0).quietest, null);
});

test("import records on or after the API start are counted as hidden", () => {
  const entries = [
    imported("2024-12-31"),
    imported("2025-01-01"),
    imported("2025-01-02"),
    api("2025-01-01"),
    api("2025-02-01"),
  ];
  const summary = summarise("bnka-current", entries, 0);
  assert.equal(summary.hiddenImports, 2);
  assert.deepEqual(
    summary.sources.map(({ source, records, first, last }) => [source, records, first, last]),
    [
      ["api", 2, "2025-01-01", "2025-02-01"],
      ["import", 3, "2024-12-31", "2025-01-02"],
    ],
  );
  assert.deepEqual([...summary.months.get("2025-01")!].sort(), ["api", "import"]);
});

test("an account without records is an error", () => {
  assert.throws(() => summarise("bnka-current", [], 0), /no records/);
});

test("over the fixtures, every account and every record is accounted for", () => {
  const output = main(ARCHIVE);
  const accounts = readdirSync(ARCHIVE).filter((name) => !name.startsWith("."));
  let records = 0;
  for (const account of accounts) {
    assert.match(output, new RegExp(`^${account}: `, "m"));
    for (const source of readdirSync(join(ARCHIVE, account))) {
      for (const file of readdirSync(join(ARCHIVE, account, source))) {
        records += (JSON.parse(readFileSync(join(ARCHIVE, account, source, file), "utf8")) as [])
          .length;
      }
    }
  }
  assert.match(
    output,
    new RegExp(`^${accounts.length} accounts, ${records.toLocaleString("en-US")} records$`, "m"),
  );
});

test("piped into node on stdin, it runs on its own", () => {
  const output = execFileSync(process.execPath, ["--input-type=module-typescript", "-", ARCHIVE], {
    input: readFileSync(SCRIPT),
  }).toString();
  assert.equal(output, main(ARCHIVE));
});

test("without a data directory it fails", () => {
  assert.throws(() => main(undefined), /usage/);
});

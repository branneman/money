import assert from "node:assert/strict";
import { test } from "node:test";

import type { Transaction } from "../archive/normalise.ts";
import type { Config } from "../config/config.ts";
import { balanceOn, savingsMovements } from "./movements.ts";

const config: Config = {
  banks: {},
  imports: {},
  accounts: {
    "bnka-joint": { bank: "bnka", iban: "NL00 BNKA 0000 0000 01" },
    "bnka-save": { bank: "bnka", iban: "NL00BNKA0000000002", savings: true },
    "bnka-save2": { bank: "bnka", iban: "NL00BNKA0000000003", savings: true },
    "bnka-old": { bank: "bnka", iban: "NL00BNKA0000000004", savings: true, closed: true },
  },
};

const J = "NL00BNKA0000000001";
const S = "NL00 BNKA 0000 0000 02";
const S2 = "NL00BNKA0000000003";

const row = (
  account: string,
  id: string,
  date: string,
  amount: number,
  counterparty: string | null,
  extra: Partial<Transaction> = {},
): Transaction => ({
  account,
  source: "api",
  id,
  date,
  value_date: null,
  amount,
  currency: "EUR",
  counterparty_name: null,
  counterparty_account: counterparty,
  description: "",
  code: null,
  original_amount: null,
  original_currency: null,
  first_seen: "2026-01-01T00:00:00Z",
  revised: false,
  ...extra,
});

const ref = (account: string, id: string) => ({ account, source: "api", id });

test("a savings account's own rows are its movements", () => {
  const result = savingsMovements(
    [
      row("bnka-save", "s1", "2026-01-05", 5000, J),
      row("bnka-save", "s2", "2026-01-09", -2000, null),
    ],
    config,
    ["bnka-save"],
  );
  assert.deepEqual(result["bnka-save"], [
    { date: "2026-01-05", amount: 5000, ref: ref("bnka-save", "s1"), other: "bnka-joint" },
    { date: "2026-01-09", amount: -2000, ref: ref("bnka-save", "s2"), other: null },
  ]);
});

test("the other side's rows are movements when the account has none of its own", () => {
  const result = savingsMovements([row("bnka-joint", "j1", "2026-01-05", -5000, S)], config, [
    "bnka-save",
  ]);
  assert.deepEqual(result["bnka-save"], [
    { date: "2026-01-05", amount: 5000, ref: ref("bnka-joint", "j1"), other: "bnka-joint" },
  ]);
});

test("both sides are one movement, known by the other side's row", () => {
  const result = savingsMovements(
    [
      row("bnka-save", "s1", "2026-01-06", 5000, J),
      row("bnka-joint", "j1", "2026-01-05", -5000, S),
    ],
    config,
    ["bnka-save"],
  );
  assert.deepEqual(result["bnka-save"], [
    { date: "2026-01-05", amount: 5000, ref: ref("bnka-joint", "j1"), other: "bnka-joint" },
  ]);
});

test("rows 4 days apart pair, 5 days apart do not", () => {
  const four = savingsMovements(
    [
      row("bnka-save", "s1", "2026-01-09", 5000, J),
      row("bnka-joint", "j1", "2026-01-05", -5000, S),
    ],
    config,
    ["bnka-save"],
  );
  assert.equal(four["bnka-save"].length, 1);
  const five = savingsMovements(
    [
      row("bnka-save", "s1", "2026-01-10", 5000, J),
      row("bnka-joint", "j1", "2026-01-05", -5000, S),
    ],
    config,
    ["bnka-save"],
  );
  assert.equal(five["bnka-save"].length, 2);
});

test("the nearer date wins: a farther row is not taken when a later row needs it", () => {
  const result = savingsMovements(
    [
      row("bnka-joint", "a", "2026-01-02", -5000, S),
      row("bnka-joint", "b", "2026-01-06", -5000, S),
      row("bnka-save", "y", "2026-01-01", 5000, J),
      row("bnka-save", "x", "2026-01-05", 5000, J),
    ],
    config,
    ["bnka-save"],
  );
  assert.deepEqual(
    result["bnka-save"].map((movement) => [movement.date, movement.ref.id]),
    [
      ["2026-01-02", "a"],
      ["2026-01-06", "b"],
    ],
  );
});

test("an export row with no counterparty pairs with a matching side row, known by the side row", () => {
  const result = savingsMovements(
    [
      row("bnka-save", "s1", "2026-01-06", 5000, null),
      row("bnka-joint", "j1", "2026-01-05", -5000, S),
    ],
    config,
    ["bnka-save"],
  );
  assert.deepEqual(result["bnka-save"], [
    { date: "2026-01-05", amount: 5000, ref: ref("bnka-joint", "j1"), other: "bnka-joint" },
  ]);
});

test("an own row naming another configured account does not pair with this side row", () => {
  const result = savingsMovements(
    [
      row("bnka-save", "s1", "2026-01-06", 5000, S2),
      row("bnka-joint", "j1", "2026-01-05", -5000, S),
    ],
    config,
    ["bnka-save"],
  );
  assert.equal(result["bnka-save"].length, 2);
});

test("equal distances pair in the archive's order, and each row pairs once", () => {
  const result = savingsMovements(
    [
      row("bnka-save", "s1", "2026-01-05", 5000, J),
      row("bnka-save", "s2", "2026-01-05", 5000, J),
      row("bnka-joint", "j1", "2026-01-05", -5000, S),
    ],
    config,
    ["bnka-save"],
  );
  assert.deepEqual(
    result["bnka-save"].map((movement) => movement.ref.id),
    ["j1", "s2"],
  );
});

test("a transfer between two savings accounts counts on both, from the rows the archive holds", () => {
  const result = savingsMovements([row("bnka-save", "s1", "2026-01-05", -5000, S2)], config, [
    "bnka-save",
    "bnka-save2",
  ]);
  assert.deepEqual(result["bnka-save"], [
    { date: "2026-01-05", amount: -5000, ref: ref("bnka-save", "s1"), other: "bnka-save2" },
  ]);
  assert.deepEqual(result["bnka-save2"], [
    { date: "2026-01-05", amount: 5000, ref: ref("bnka-save", "s1"), other: "bnka-save" },
  ]);
});

test("a transfer between two savings accounts is known by the other account's row when it exists", () => {
  const result = savingsMovements(
    [
      row("bnka-save", "s1", "2026-01-05", -5000, S2),
      row("bnka-save2", "t1", "2026-01-06", 5000, S),
    ],
    config,
    ["bnka-save", "bnka-save2"],
  );
  assert.deepEqual(result["bnka-save"], [
    { date: "2026-01-06", amount: -5000, ref: ref("bnka-save2", "t1"), other: "bnka-save2" },
  ]);
  assert.deepEqual(result["bnka-save2"], [
    { date: "2026-01-05", amount: 5000, ref: ref("bnka-save", "s1"), other: "bnka-save" },
  ]);
});

test("a transfer with rows on neither side is seen by neither", () => {
  const result = savingsMovements([row("bnka-joint", "j1", "2026-01-05", -5000, null)], config, [
    "bnka-save",
    "bnka-save2",
  ]);
  assert.deepEqual(result, { "bnka-save": [], "bnka-save2": [] });
});

test("interest has no other side, and a booking against the account's own number is no transfer", () => {
  const result = savingsMovements(
    [
      row("bnka-save", "s1", "2026-01-31", 120, null),
      row("bnka-save", "s2", "2026-02-01", 80, "NL00BNKA0000000002"),
    ],
    config,
    ["bnka-save"],
  );
  assert.deepEqual(
    result["bnka-save"].map((movement) => movement.other),
    [null, null],
  );
});

test("a row of another currency is skipped", () => {
  const result = savingsMovements(
    [
      row("bnka-save", "s1", "2026-01-05", 5000, J, { currency: "USD" }),
      row("bnka-joint", "j1", "2026-01-05", -5000, S, { currency: "GBP" }),
    ],
    config,
    ["bnka-save"],
  );
  assert.deepEqual(result["bnka-save"], []);
});

test("a closed account's movements are still listed", () => {
  const result = savingsMovements([row("bnka-old", "o1", "2025-03-01", 700, J)], config, [
    "bnka-old",
  ]);
  assert.equal(result["bnka-old"].length, 1);
});

test("movements are sorted by date, then by identity", () => {
  const result = savingsMovements(
    [
      row("bnka-save", "b", "2026-01-05", 1, null),
      row("bnka-save", "a", "2026-01-05", 1, null),
      row("bnka-save", "c", "2026-01-01", 1, null),
    ],
    config,
    ["bnka-save"],
  );
  assert.deepEqual(
    result["bnka-save"].map((movement) => movement.ref.id),
    ["c", "a", "b"],
  );
});

test("the balance sums the movements to and including the day", () => {
  const movements = savingsMovements(
    [
      row("bnka-save", "s1", "2026-01-05", 5000, null),
      row("bnka-save", "s2", "2026-01-09", -2000, null),
    ],
    config,
    ["bnka-save"],
  )["bnka-save"];
  assert.equal(balanceOn(movements, "2026-01-04"), 0);
  assert.equal(balanceOn(movements, "2026-01-05"), 5000);
  assert.equal(balanceOn(movements, "2026-01-09"), 3000);
});

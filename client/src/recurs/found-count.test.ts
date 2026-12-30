import assert from "node:assert/strict";
import { test } from "node:test";
import { EMPTY_RECURRING } from "@money/shared";
import type { Transaction } from "@money/shared";
import type { Data } from "../api.ts";
import { rowsOf } from "../data/rows.ts";
import { storeOf } from "../data/store.ts";
import { foundCount } from "./found-count.ts";
import { recurList } from "./list.ts";

const payment = (id: string, date: string): Transaction => ({
  account: "NL00A",
  source: "api",
  id,
  date,
  value_date: null,
  amount: -1500,
  currency: "EUR",
  counterparty_name: "Gym",
  counterparty_account: null,
  description: "",
  code: null,
  original_amount: null,
  original_currency: null,
  first_seen: date,
  revised: false,
});

const data: Data = {
  person: "ana",
  lenses: [{ key: "ana", members: ["ana"], accounts: ["NL00A"] }],
  transactions: ["2026-04", "2026-05", "2026-06", "2026-07", "2026-08", "2026-09"].map((m, i) =>
    payment(String(i), `${m}-05`),
  ),
  categories: { version: 0, categories: [] },
  rules: {},
  overrides: {},
  oneOffs: {},
  trips: {},
  recurring: {},
  pots: {},
  savingsMovements: {},
  accountNumbers: {},
  savingsAccounts: [],
  closedAccounts: [],
  otherAccounts: {},
  preferences: { version: 0, defaultAccounts: {} },
};

test("the menu's count is the length of the list's found, for the same inputs", () => {
  const store = storeOf(data);
  const lens = data.lenses[0];
  const now = new Date("2026-10-07T08:00:00Z");
  const list = recurList({
    rows: rowsOf(store, lens),
    categories: store.data.categories.categories,
    doc: EMPTY_RECURRING,
    now,
  });
  assert.ok(list.found.length > 0, "the sample holds something to find");
  assert.equal(foundCount(store, lens, now), list.found.length);
});

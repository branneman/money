import assert from "node:assert/strict";
import { test } from "node:test";

import { EMPTY_POTS } from "@money/shared";
import type { OwnerSet, SavingsMovement } from "@money/shared";
import type { Data } from "../api.ts";
import { storeOf } from "../data/store.ts";
import { potsInputOf, potsWaiting } from "./input.ts";

const out = (date: string, id: string): SavingsMovement => ({
  date,
  amount: -10000,
  ref: { account: "NL00J", source: "api", id },
  other: "NL00J",
});

const joint: OwnerSet = { key: "ana+bo", members: ["ana", "bo"], accounts: ["NL00J", "NL00S"] };
const own: OwnerSet = { key: "ana", members: ["ana"], accounts: ["NL00A"] };

const data: Data = {
  person: "ana",
  lenses: [own, joint],
  transactions: [],
  categories: { version: 0, categories: [] },
  rules: {},
  overrides: {},
  oneOffs: {},
  trips: {},
  recurring: {},
  pots: {
    "ana+bo": {
      ...EMPTY_POTS,
      version: 2,
      start: { date: "2026-09-01", holds: [] },
    },
  },
  savingsMovements: {
    NL00S: [
      {
        date: "2026-08-01",
        amount: 50000,
        ref: { account: "NL00J", source: "api", id: "in" },
        other: "NL00J",
      },
      out("2026-08-20", "before"),
      out("2026-09-10", "o1"),
      out("2026-10-06", "o2"),
      // After today: not yet.
      out("2026-10-09", "o3"),
    ],
  },
  accountNumbers: {},
  savingsAccounts: ["NL00S"],
  closedAccounts: [],
  otherAccounts: {},
  preferences: { version: 0, defaultAccounts: {} },
};

const now = new Date(2026, 9, 7, 9, 0);

test("a lens's pots are read from the store: its document, savings and movements, to today", () => {
  const store = storeOf(data);
  const input = potsInputOf(store, joint, "2026-10-07");
  assert.ok(input !== null);
  assert.equal(input.doc.version, 2);
  assert.deepEqual(input.savings, { all: ["NL00S"], open: ["NL00S"] });
  assert.equal(input.today, "2026-10-07");
  assert.equal(potsInputOf(store, own, "2026-10-07"), null);
});

test("the menu counts the movements out waiting on a pot, by the page's clock", () => {
  const store = storeOf(data);
  assert.equal(potsWaiting(store, joint, now), 2);
  assert.equal(potsWaiting(store, own, now), 0);
  // A lens whose pots have not started has nothing waiting.
  const unstarted = storeOf({ ...data, pots: {} });
  assert.equal(potsWaiting(unstarted, joint, now), 0);
});

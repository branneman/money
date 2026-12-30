import assert from "node:assert/strict";
import { test } from "node:test";

import { balanceOn, identityOf, savingsMovements, view } from "@money/shared";
import type { SavingsMovement } from "@money/shared";
import { readArchive } from "@money/shared/node";

import { iso } from "./dates.ts";
import { ARCHIVE_DIR } from "./generate.ts";
import { END, simulation } from "./household.ts";
import { CONFIG, SWITCH } from "./world.ts";

// The savings as the server counts them, over the committed archive, against what the
// generator itself holds.
const records = await readArchive(ARCHIVE_DIR);
const transactions = view(records, CONFIG);
const SAVINGS = ["bnkb-joint-savings", "bnka-personal-savings", "bnkb-personal-savings"] as const;
const movements = savingsMovements(transactions, CONFIG, SAVINGS);
const { balances, interest } = simulation();
const LAST_DAY = iso(END);
const AFTER_SWITCH = iso(SWITCH);

const between = (list: readonly SavingsMovement[], from: string, to: string) =>
  list.filter((movement) => movement.date >= from && movement.date <= to);

test("the joint savings are reached by no route, so they have no row of their own", () => {
  assert.equal(CONFIG.accounts["bnkb-joint-savings"].savings, true);
  assert.equal(CONFIG.accounts["bnkb-joint-savings"].fetch, false);
  assert.equal(records.filter((record) => record.account === "bnkb-joint-savings").length, 0);
  assert.ok(movements["bnkb-joint-savings"].length > 0);
  assert.ok(movements["bnkb-joint-savings"].every((m) => m.ref.account !== "bnkb-joint-savings"));
});

test("the joint savings' balance, counted from the other sides, is the generator's less its interest", () => {
  assert.ok(interest["bnkb-joint-savings"] > 0, "no interest on the joint savings");
  assert.ok(balances["bnkb-joint-savings"] > 0);
  assert.equal(
    balanceOn(movements["bnkb-joint-savings"], LAST_DAY),
    balances["bnkb-joint-savings"] - interest["bnkb-joint-savings"],
  );
});

test("Mila's personal savings' balances are the generator's", () => {
  for (const key of ["bnka-personal-savings", "bnkb-personal-savings"] as const) {
    assert.ok(balances[key] > 0, key);
    assert.equal(balanceOn(movements[key], LAST_DAY), balances[key], key);
  }
});

test("from the switch on, Mila and Tom each pay into the joint savings from their own account", () => {
  const deposits = between(movements["bnkb-joint-savings"], AFTER_SWITCH, LAST_DAY).filter(
    (movement) => movement.amount > 0,
  );
  for (const from of ["bnka-tom", "bnka-personal"]) {
    assert.ok(
      deposits.some((movement) => movement.other === from),
      `no deposit from ${from}`,
    );
  }
});

test("the joint savings pay for things by transfers out to the joint account", () => {
  const out = between(movements["bnkb-joint-savings"], "2026-07-01", "2026-10-06").filter(
    (movement) => movement.amount < 0 && movement.other === "bnkb-joint",
  );
  assert.ok(out.length >= 2, `only ${out.length} transfers out`);
});

test("the old joint savings reach the new one through the joint account", () => {
  const closing = movements["bnkb-joint-savings"].find((m) => m.date === AFTER_SWITCH);
  assert.ok(closing !== undefined);
  assert.equal(closing.other, "bnka-joint");
  assert.ok(closing.amount > 0);
});

test("one transfer between Mila's two personal savings accounts, paired on both", () => {
  const a = movements["bnka-personal-savings"].filter((m) => m.other === "bnkb-personal-savings");
  const b = movements["bnkb-personal-savings"].filter((m) => m.other === "bnka-personal-savings");
  assert.equal(a.length, 1);
  assert.equal(b.length, 1);
  assert.equal(a[0].amount, -b[0].amount);
  // Each side is known by the other's row: the two rows paired into one movement each.
  assert.equal(a[0].ref.account, "bnkb-personal-savings");
  assert.equal(b[0].ref.account, "bnka-personal-savings");
  assert.notEqual(identityOf(a[0].ref), identityOf(b[0].ref));
});

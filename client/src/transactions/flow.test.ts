import assert from "node:assert/strict";
import { test } from "node:test";
import type { OwnerSet, Transaction } from "@money/shared";
import { householdOf } from "../household.ts";
import { counterpartyAccountOf, flowOf, formatAccountNumber } from "./flow.ts";

const lenses: OwnerSet[] = [
  { key: "mila", members: ["mila"], accounts: ["bnka-personal"] },
  { key: "mila+tom", members: ["mila", "tom"], accounts: ["bnka-joint"] },
];
const household = householdOf({
  lenses,
  accountNumbers: { "bnka-personal": "NL00BNKA0000000001", "bnka-joint": "NL00BNKA0000000002" },
  savingsAccounts: [],
  otherAccounts: { "bnka-tom": { owners: ["tom"], number: "NL00BNKA0000000003" } },
});
const tx = (extra: Partial<Transaction>): Transaction =>
  ({
    account: "bnka-personal",
    source: "api",
    id: "1",
    date: "2026-11-23",
    amount: -12.75,
    currency: "EUR",
    counterparty_name: "Groenteman Vredenburg",
    counterparty_account: null,
    description: "",
    ...extra,
  }) as Transaction;

test("money out goes from the household's account to the counterparty", () => {
  assert.deepEqual(flowOf(tx({}), lenses, household), {
    direction: "out",
    from: { kind: "household", account: "bnka-personal", owners: ["mila"] },
    to: { kind: "counterparty", name: "Groenteman Vredenburg", account: null },
  });
});

test("money in comes from the counterparty, with its account number, to the household's", () => {
  const flow = flowOf(
    tx({
      account: "bnka-joint",
      amount: 2840,
      counterparty_name: "Atelier Lindeboom B.V.",
      counterparty_account: "NL00BNKC0000000007",
    }),
    lenses,
    household,
  );
  assert.equal(flow.direction, "in");
  assert.deepEqual(flow.from, {
    kind: "counterparty",
    name: "Atelier Lindeboom B.V.",
    account: "NL00BNKC0000000007",
  });
  assert.deepEqual(flow.to, { kind: "household", account: "bnka-joint", owners: ["mila", "tom"] });
});

test("nothing moved is not money in, as in the table", () => {
  assert.equal(flowOf(tx({ amount: 0 }), lenses, household).direction, "out");
});

test("a counterparty without a name has none, for the screen to word", () => {
  assert.deepEqual(flowOf(tx({ counterparty_name: null }), lenses, household).to, {
    kind: "counterparty",
    name: null,
    account: null,
  });
});

test("an IBAN is shown in groups of four; anything else as it is", () => {
  assert.equal(formatAccountNumber("NL00BNKC0000000007"), "NL00 BNKC 0000 0000 07");
  assert.equal(formatAccountNumber("nl00 bnkc 0000 0000 07"), "NL00 BNKC 0000 0000 07");
  assert.equal(formatAccountNumber("12345678"), "12345678");
});

test("a counterparty account that is one of the person's own is named as theirs", () => {
  const flow = flowOf(
    tx({ counterparty_name: "M. Visser", counterparty_account: "nl00 bnka 0000 0000 02" }),
    lenses,
    household,
  );
  assert.deepEqual(flow.to, { kind: "household", account: "bnka-joint", owners: ["mila", "tom"] });
});

test("an account number the person has no account by stays the counterparty's", () => {
  const flow = flowOf(tx({ counterparty_account: "NL00BNKA0000000009" }), lenses, household);
  assert.equal(flow.to.kind, "counterparty");
});

test("the household account a counterparty account is, or none", () => {
  assert.equal(
    counterpartyAccountOf(tx({ counterparty_account: "nl00 bnka 0000 0000 02" }), household)?.key,
    "bnka-joint",
  );
  assert.equal(
    counterpartyAccountOf(tx({ counterparty_account: "NL00BNKB0000000099" }), household),
    null,
  );
  assert.equal(counterpartyAccountOf(tx({ counterparty_account: null }), household), null);
});

test("money from the other person's account comes from it, named by its key with its owner", () => {
  const flow = flowOf(
    tx({ account: "bnka-joint", amount: 1450, counterparty_account: "NL00BNKA0000000003" }),
    lenses,
    household,
  );
  assert.deepEqual(flow.from, { kind: "household", account: "bnka-tom", owners: ["tom"] });
});

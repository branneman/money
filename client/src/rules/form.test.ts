import assert from "node:assert/strict";
import { test } from "node:test";
import type { Rule } from "@money/shared";
import { rulesCopy } from "../copy.ts";
import { parseAmountText } from "../transactions/filters.ts";
import { amountText, emptyForm, formOf, heldAsIs, phrasesOf, phraseText, ruleOf } from "./form.ts";
import type { RuleForm } from "./form.ts";

const ACCOUNTS = ["bnka-joint", "bnka-savings"];
const ID = "r-aaaaaaaa";

const form = (changes: Partial<RuleForm>): RuleForm => ({
  ...emptyForm(),
  category: "c-groceries1",
  ...changes,
});

const made = (f: RuleForm, accounts: readonly string[] = ACCOUNTS): Rule => {
  const result = ruleOf(f, ID, accounts);
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result.problems)}`);
  return result.rule;
};

const problems = (f: RuleForm, accounts: readonly string[] = ACCOUNTS) => {
  const result = ruleOf(f, ID, accounts);
  if (result.ok) throw new Error("accepted");
  return result.problems;
};

test("phrasesOf splits on |, trims, and drops the empty ones", () => {
  assert.deepEqual(phrasesOf(" Supermarket A |supermarket b|| |"), [
    "Supermarket A",
    "supermarket b",
  ]);
  assert.deepEqual(phrasesOf("   "), []);
});

test("phraseText joins phrases so phrasesOf reads them back", () => {
  const text = phraseText(["supermarket a", "supermarket b"]);
  assert.equal(text, "supermarket a | supermarket b");
  assert.deepEqual(phrasesOf(text), ["supermarket a", "supermarket b"]);
});

test("amountText writes minor units as typed euros, which the amount parser reads back", () => {
  assert.equal(amountText(1250), "12.50");
  assert.equal(amountText(124050), "1,240.50");
  assert.equal(amountText(1200), "12");
  assert.equal(amountText(5), "0.05");
  assert.equal(amountText(0), "0");
  for (const x of [0, 5, 1200, 1250, 124050, 100000000])
    assert.equal(parseAmountText(amountText(x)), x);
});

test("an empty form, with a category, is a rule that matches everything", () => {
  assert.deepEqual(made(form({})), { id: ID, category: "c-groceries1", match: {} });
});

test("contains fields write phrases; the switch writes the expression as typed", () => {
  assert.deepEqual(
    made(
      form({
        counterparty: { text: "shop a | shop b", regex: false },
        description: { text: " ^rent\\b", regex: true },
      }),
    ).match,
    { counterparty_contains: ["shop a", "shop b"], description: " ^rent\\b" },
  );
  assert.deepEqual(
    made(
      form({
        counterparty: { text: "a|b", regex: true },
        description: { text: "rent", regex: false },
      }),
    ).match,
    { counterparty_name: "a|b", description_contains: ["rent"] },
  );
});

test("direction, accounts, amounts, dates, counterparty accounts and a name", () => {
  assert.deepEqual(
    made(
      form({
        direction: "out",
        accounts: ["bnka-joint"],
        amountFrom: "10",
        amountTo: "99,95",
        dateFrom: "2025-07-12",
        dateTo: "2025-07-20",
        counterpartyAccounts: " NL00BNKA0000000001, ,NL00BNKA0000000002 ",
        name: "  Summer  ",
      }),
    ),
    {
      id: ID,
      name: "Summer",
      category: "c-groceries1",
      match: {
        accounts: ["bnka-joint"],
        direction: "out",
        counterparty_accounts: ["NL00BNKA0000000001", "NL00BNKA0000000002"],
        amount_min: 1000,
        amount_max: 9995,
        date_from: "2025-07-12",
        date_to: "2025-07-20",
      },
    },
  );
});

test("takes_from is written whenever categories are ticked, dated or not, so none is lost", () => {
  const takesFrom = ["c-groceries1", "uncategorised"];
  assert.deepEqual(made(form({ takesFrom, dateTo: "2025-07-20" })).match.takes_from, takesFrom);
  // A rule that held takes_from without dates, or whose dates were cleared, keeps it.
  assert.deepEqual(made(form({ takesFrom })).match.takes_from, takesFrom);
  assert.equal(made(form({ takesFrom: [], dateFrom: "2025-07-12" })).match.takes_from, undefined);
});

test("formOf reads a rule back into the form it came from", () => {
  const f = form({
    counterparty: { text: "shop a | shop b", regex: false },
    description: { text: "^rent", regex: true },
    direction: "in",
    accounts: ["bnka-savings"],
    amountFrom: "12.50",
    amountTo: "20",
    dateFrom: "2025-01-01",
    dateTo: "2025-12-31",
    counterpartyAccounts: "NL00BNKA0000000001, NL00BNKA0000000002",
    name: "Year",
    takesFrom: ["uncategorised"],
  });
  assert.deepEqual(formOf(made(f)), f);
  assert.deepEqual(formOf({ id: ID, category: "c-groceries1", match: {} }), form({}));
});

test("formOf is null for a rule with both a phrase and an expression on one text", () => {
  const both = (match: Rule["match"]): Rule => ({ id: ID, category: "c-groceries1", match });
  assert.equal(formOf(both({ counterparty_contains: ["a"], counterparty_name: "b" })), null);
  assert.equal(formOf(both({ description_contains: ["a"], description: "b" })), null);
});

test("problems are said per field, in plain words", () => {
  assert.deepEqual(problems(form({ category: "" })), { category: rulesCopy.problems.category });
  assert.deepEqual(problems(form({ counterparty: { text: "1411 | shop", regex: false } })), {
    counterparty: rulesCopy.problems.phrases,
  });
  assert.deepEqual(problems(form({ description: { text: "(unclosed", regex: true } })), {
    description: rulesCopy.problems.pattern,
  });
  assert.deepEqual(problems(form({ amountFrom: "ten", amountTo: "1.2.3" })), {
    amountFrom: rulesCopy.problems.amount,
    amountTo: rulesCopy.problems.amount,
  });
  assert.deepEqual(problems(form({ amountFrom: "20", amountTo: "10" })), {
    amountTo: rulesCopy.problems.amountOrder,
  });
  assert.deepEqual(problems(form({ dateFrom: "2025-07-20", dateTo: "2025-07-12" })), {
    dateTo: rulesCopy.problems.dateOrder,
  });
  assert.deepEqual(problems(form({ dateFrom: "2025-02-30" })), {
    dateFrom: rulesCopy.problems.date,
  });
  assert.deepEqual(problems(form({ counterpartyAccounts: "x".repeat(65) })), {
    counterpartyAccounts: rulesCopy.problems.counterpartyAccounts,
  });
  assert.deepEqual(problems(form({ name: "n".repeat(101) })), { name: rulesCopy.problems.name });
});

test("an account outside the view is a problem, not dropped", () => {
  assert.deepEqual(problems(form({ accounts: ["bnka-joint", "bnkb-other"] })), {
    accounts: rulesCopy.problems.accounts,
  });
});

test("a phrase or pattern longer than 500 characters is refused", () => {
  assert.deepEqual(problems(form({ counterparty: { text: "a".repeat(501), regex: false } })), {
    counterparty: rulesCopy.problems.phrases,
  });
  assert.deepEqual(problems(form({ counterparty: { text: "a".repeat(501), regex: true } })), {
    counterparty: rulesCopy.problems.pattern,
  });
});

test("a stored phrase holding | or an account holding a comma is kept as it is", () => {
  const base: Rule = {
    id: ID,
    category: "c-groceries1",
    match: {
      counterparty_contains: ["a|b", "c"],
      description_contains: ["rent"],
      counterparty_accounts: ["acct, one", "NL00BNKA0000000001"],
    },
  };
  const f = formOf(base);
  if (f === null) throw new Error("not editable");
  assert.deepEqual(heldAsIs(base), {
    counterparty: true,
    description: false,
    counterpartyAccounts: true,
  });
  const unchanged = ruleOf({ ...f, direction: "out" }, ID, ACCOUNTS, base);
  assert.ok(unchanged.ok);
  assert.deepEqual(unchanged.rule.match, { ...base.match, direction: "out" });
  // Once the field is changed, it is read as typed.
  const edited = ruleOf(
    { ...f, counterparty: { text: "a|b | c | d", regex: false }, counterpartyAccounts: "x, y" },
    ID,
    ACCOUNTS,
    base,
  );
  assert.ok(edited.ok);
  assert.deepEqual(edited.rule.match.counterparty_contains, ["a", "b", "c", "d"]);
  assert.deepEqual(edited.rule.match.counterparty_accounts, ["x", "y"]);
});

test("heldAsIs is all false for a rule without separators in its values", () => {
  assert.deepEqual(
    heldAsIs({ id: ID, category: "c-groceries1", match: { counterparty_contains: ["shop"] } }),
    { counterparty: false, description: false, counterpartyAccounts: false },
  );
});

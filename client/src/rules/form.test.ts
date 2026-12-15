import assert from "node:assert/strict";
import { test } from "node:test";
import { ownNumbers } from "@money/shared";
import type { OwnNumbers, Rule } from "@money/shared";
import { rulesCopy } from "../copy.ts";
import { householdOf } from "../household.ts";
import { parseAmountText } from "../transactions/filters.ts";
import {
  amountText,
  conditionsShown,
  emptyForm,
  formOf,
  formTab,
  heldAsIs,
  othersTicked,
  ownerGroups,
  phrasesOf,
  phraseText,
  ruleOf,
  shapedFor,
  tickDisabled,
} from "./form.ts";
import type { RuleForm } from "./form.ts";

const ACCOUNTS = ["bnka-joint", "bnka-savings"];
// The person's own accounts, and Tom's, which the person does not own.
const HOUSEHOLD = householdOf({
  lenses: [
    { key: "mila+tom", members: ["mila", "tom"], accounts: ["bnka-joint", "bnka-joint-savings"] },
  ],
  accountNumbers: {
    "bnka-joint": "NL00BNKA0000000011",
    "bnka-joint-savings": "NL00BNKA0000000019",
  },
  otherAccounts: { "bnka-tom": { owners: ["tom"], number: "NL00BNKA0000000013" } },
});
const ID = "r-aaaaaaaa";
// The lens's own accounts: none, where a test is not about them, or the joint ones, whose
// transfers between each other are built in.
const NO_OWN: OwnNumbers = new Map();
const OWN = ownNumbers(["bnka-joint", "bnka-joint-savings"], {
  "bnka-joint": "NL00BNKA0000000011",
  "bnka-joint-savings": "NL00BNKA0000000019",
});

const form = (changes: Partial<RuleForm>): RuleForm => ({
  ...emptyForm(),
  category: "c-groceries1",
  ...changes,
});

const made = (f: RuleForm, accounts: readonly string[] = ACCOUNTS): Rule => {
  const result = ruleOf(f, ID, accounts, HOUSEHOLD, NO_OWN);
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result.problems)}`);
  return result.rule;
};

const problems = (f: RuleForm, accounts: readonly string[] = ACCOUNTS) => {
  const result = ruleOf(f, ID, accounts, HOUSEHOLD, NO_OWN);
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
        counterpartyOthers: " NL00BNKA0000000001, ,NL00BNKA0000000002 ",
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
    counterpartyOthers: "NL00BNKA0000000001, NL00BNKA0000000002",
    name: "Year",
    takesFrom: ["uncategorised"],
  });
  assert.deepEqual(formOf(made(f), HOUSEHOLD), f);
  assert.deepEqual(formOf({ id: ID, category: "c-groceries1", match: {} }, HOUSEHOLD), form({}));
});

test("formOf is null for a rule with both a phrase and an expression on one text", () => {
  const both = (match: Rule["match"]): Rule => ({ id: ID, category: "c-groceries1", match });
  assert.equal(
    formOf(both({ counterparty_contains: ["a"], counterparty_name: "b" }), HOUSEHOLD),
    null,
  );
  assert.equal(formOf(both({ description_contains: ["a"], description: "b" }), HOUSEHOLD), null);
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
  assert.deepEqual(problems(form({ counterpartyOthers: "x".repeat(65) })), {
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
  const f = formOf(base, HOUSEHOLD);
  if (f === null) throw new Error("not editable");
  assert.deepEqual(heldAsIs(base), {
    counterparty: true,
    description: false,
    counterpartyAccounts: true,
  });
  const unchanged = ruleOf({ ...f, direction: "out" }, ID, ACCOUNTS, HOUSEHOLD, NO_OWN, base);
  assert.ok(unchanged.ok);
  assert.deepEqual(unchanged.rule.match, { ...base.match, direction: "out" });
  // Once the field is changed, it is read as typed.
  const edited = ruleOf(
    { ...f, counterparty: { text: "a|b | c | d", regex: false }, counterpartyOthers: "x, y" },
    ID,
    ACCOUNTS,
    HOUSEHOLD,
    NO_OWN,
    base,
  );
  assert.ok(edited.ok);
  assert.deepEqual(edited.rule.match.counterparty_contains, ["a", "b", "c", "d"]);
  assert.deepEqual(edited.rule.match.counterparty_accounts, ["x", "y"]);
});

test("one of the person's own accounts given by its key is saved as its number, as a tick", () => {
  const rule = made(
    form({ counterpartyOthers: "bnka-joint-savings, NL00BNKB0000000002, BNKA-JOINT" }),
  );
  // Ticks first, in the groups' order, then the others.
  assert.deepEqual(rule.match.counterparty_accounts, [
    "NL00BNKA0000000011",
    "NL00BNKA0000000019",
    "NL00BNKB0000000002",
  ]);
  // A key that is none of the person's accounts is kept as typed, as any account number is.
  assert.deepEqual(made(form({ counterpartyOthers: "bnka-other" })).match.counterparty_accounts, [
    "bnka-other",
  ]);
});

test("formOf shows one of the person's own accounts by its key, and keeps its number as stored", () => {
  const base: Rule = {
    id: ID,
    category: "c-groceries1",
    match: { counterparty_accounts: ["nl00 bnka 0000 0000 19", "NL00BNKB0000000002"] },
  };
  const f = formOf(base, HOUSEHOLD);
  if (f === null) throw new Error("not editable");
  assert.deepEqual(f.counterpartyTicks, ["NL00BNKA0000000019"]);
  assert.equal(f.counterpartyOthers, "NL00BNKB0000000002");
  // Left as it was, the field keeps the numbers exactly as they were stored.
  const unchanged = ruleOf({ ...f, direction: "out" }, ID, ACCOUNTS, HOUSEHOLD, NO_OWN, base);
  assert.ok(unchanged.ok);
  assert.deepEqual(unchanged.rule.match.counterparty_accounts, base.match.counterparty_accounts);
  // Without the person's accounts, the numbers are shown as they are.
  assert.equal(
    formOf(base, householdOf({ lenses: [], accountNumbers: {}, otherAccounts: {} }))
      ?.counterpartyOthers,
    "nl00 bnka 0000 0000 19, NL00BNKB0000000002",
  );
});

test("heldAsIs is all false for a rule without separators in its values", () => {
  assert.deepEqual(
    heldAsIs({ id: ID, category: "c-groceries1", match: { counterparty_contains: ["shop"] } }),
    { counterparty: false, description: false, counterpartyAccounts: false },
  );
});

test("the other person's account is given by its key and shown ticked", () => {
  const result = ruleOf(
    form({ counterpartyOthers: "BNKA-TOM, NL00BNKC0000000007" }),
    ID,
    ACCOUNTS,
    HOUSEHOLD,
    NO_OWN,
  );
  if (!result.ok) throw new Error("refused");
  assert.deepEqual(result.rule.match.counterparty_accounts, [
    "NL00BNKA0000000013",
    "NL00BNKC0000000007",
  ]);
  const reopened = formOf(result.rule, HOUSEHOLD);
  assert.deepEqual(reopened?.counterpartyTicks, ["NL00BNKA0000000013"]);
  assert.equal(reopened?.counterpartyOthers, "NL00BNKC0000000007");
});

const rule = (counterpartyAccounts: string[]): Rule => ({
  id: ID,
  category: "c-groceries1",
  match: { counterparty_accounts: counterpartyAccounts },
});

const reopenedWith = (base: Rule, change: Partial<RuleForm> = {}): Rule => {
  const f = formOf(base, HOUSEHOLD);
  if (f === null) throw new Error("not editable");
  const result = ruleOf({ ...f, ...change }, ID, ACCOUNTS, HOUSEHOLD, NO_OWN, base);
  if (!result.ok) throw new Error(`refused: ${JSON.stringify(result.problems)}`);
  return result.rule;
};

test("a household number is ticked and a stranger's is kept as other", () => {
  const f = formOf(rule(["NL00BNKC0000000007", "NL00BNKA0000000011"]), HOUSEHOLD);
  assert.deepEqual(f?.counterpartyTicks, ["NL00BNKA0000000011"]);
  assert.equal(f?.counterpartyOthers, "NL00BNKC0000000007");
});

test("ticking the other person's account writes its number", () => {
  const result = ruleOf(
    form({ counterpartyTicks: ["NL00BNKA0000000013"] }),
    ID,
    ACCOUNTS,
    HOUSEHOLD,
    NO_OWN,
  );
  assert.ok(result.ok);
  assert.deepEqual(result.rule.match.counterparty_accounts, ["NL00BNKA0000000013"]);
});

test("numbers left as they were stay exactly as stored", () => {
  const stored = [
    "nl00 bnka 0000 0000 19",
    "NL00BNKC0000000007",
    " NL00 BNKA 0000 0000 13",
    "acct, one",
    "NL00BNKA0000000011",
  ];
  assert.deepEqual(reopenedWith(rule(stored)).match.counterparty_accounts, stored);
  assert.deepEqual(reopenedWith(rule([stored[0] ?? ""])).match.counterparty_accounts, [stored[0]]);
});

test("unticking and ticking keep the stored order, then the new, then the others", () => {
  const stored = ["NL00BNKC0000000007", "nl00 bnka 0000 0000 19", "NL00BNKA0000000011"];
  assert.deepEqual(
    reopenedWith(rule(stored), {
      counterpartyTicks: ["NL00BNKA0000000019", "NL00BNKA0000000013"],
    }).match.counterparty_accounts,
    ["nl00 bnka 0000 0000 19", "NL00BNKA0000000013", "NL00BNKC0000000007"],
  );
});

test("a household key typed among the others is written as its tick would be", () => {
  const changed = reopenedWith(rule(["NL00BNKC0000000007"]), {
    counterpartyOthers: "NL00BNKC0000000007, BNKA-TOM",
  });
  assert.deepEqual(changed.match.counterparty_accounts, [
    "NL00BNKA0000000013",
    "NL00BNKC0000000007",
  ]);
});

test("a household account typed among the others as well as ticked is written once", () => {
  assert.deepEqual(
    made(
      form({
        counterpartyTicks: ["NL00BNKA0000000013"],
        counterpartyOthers: "nl00 bnka 0000 0000 13, bnka-tom",
      }),
    ).match.counterparty_accounts,
    ["NL00BNKA0000000013"],
  );
  // A ticked one already stored keeps its stored spelling.
  const stored = rule([" NL00 BNKA 0000 0000 13"]);
  assert.deepEqual(
    reopenedWith(stored, { counterpartyOthers: "BNKA-TOM, NL00BNKC0000000007" }).match
      .counterparty_accounts,
    [" NL00 BNKA 0000 0000 13", "NL00BNKC0000000007"],
  );
});

test("leaving the others field ticks the household accounts typed there", () => {
  const typed = form({
    counterpartyTicks: ["NL00BNKA0000000011"],
    counterpartyOthers: "BNKA-TOM, NL00BNKC0000000007, nl00 bnka 0000 0000 11",
  });
  assert.deepEqual(othersTicked(typed, HOUSEHOLD, NO_OWN, null), {
    ...typed,
    counterpartyTicks: ["NL00BNKA0000000011", "NL00BNKA0000000013"],
    counterpartyOthers: "NL00BNKC0000000007",
  });
  // With none of the household's typed there, the field is left exactly as it is.
  const strangers = form({ counterpartyOthers: "acct, one ,NL00BNKC0000000007" });
  assert.equal(othersTicked(strangers, HOUSEHOLD, NO_OWN, null), strangers);
});

test("the tab a form makes follows its fields: dates, then a household account, else Common", () => {
  const tabOfForm = (changes: Partial<RuleForm>) => formTab(form(changes), HOUSEHOLD, null);
  assert.equal(tabOfForm({}), "common");
  assert.equal(tabOfForm({ counterpartyOthers: "NL00BNKC0000000007" }), "common");
  assert.equal(tabOfForm({ counterpartyTicks: ["NL00BNKA0000000013"] }), "between-us");
  assert.equal(tabOfForm({ counterpartyOthers: "bnka-tom" }), "between-us");
  assert.equal(tabOfForm({ dateTo: "2025-07-20" }), "date-ranges");
  assert.equal(
    tabOfForm({ dateFrom: "2025-07-12", counterpartyTicks: ["NL00BNKA0000000013"] }),
    "date-ranges",
  );
  // Unticking every household account of a stored rule takes it out of Between us.
  const ours = rule(["NL00BNKA0000000013"]);
  const opened = formOf(ours, HOUSEHOLD);
  if (opened === null) throw new Error("not editable");
  assert.equal(formTab(opened, HOUSEHOLD, ours), "between-us");
  assert.equal(formTab({ ...opened, counterpartyTicks: [] }, HOUSEHOLD, ours), "common");
});

test("the conditions shown are those with a value, in the editor's order", () => {
  assert.deepEqual(conditionsShown(form({})), []);
  assert.deepEqual(
    conditionsShown(
      form({
        takesFrom: ["uncategorised"],
        dateTo: "2025-07-20",
        amountFrom: "1",
        accounts: ["bnka-joint"],
        counterpartyTicks: ["NL00BNKA0000000011"],
        direction: "in",
        description: { text: "rent", regex: false },
        counterparty: { text: "shop", regex: false },
      }),
    ),
    [
      "counterparty",
      "description",
      "direction",
      "counterpartyAccounts",
      "accounts",
      "amount",
      "dates",
      "takesFrom",
    ],
  );
  assert.deepEqual(conditionsShown(form({ counterpartyOthers: "x" })), ["counterpartyAccounts"]);
});

test("each tab shapes a new rule", () => {
  const categories = [
    { id: "c-groceries1", name: "Groceries", group: "day-to-day" },
    { id: "c-rent00001", name: "Rent", group: "fixed" },
  ] as unknown as Parameters<typeof shapedFor>[1];
  assert.deepEqual(shapedFor("between-us", categories), {
    form: emptyForm(),
    shown: ["counterpartyAccounts"],
  });
  assert.deepEqual(shapedFor("common", categories), { form: emptyForm(), shown: ["counterparty"] });
  assert.deepEqual(shapedFor("date-ranges", categories), {
    form: { ...emptyForm(), takesFrom: ["c-groceries1", "uncategorised"] },
    shown: ["dates", "takesFrom"],
  });
});

test("owner groups put one owner before several", () => {
  const groups = ownerGroups(HOUSEHOLD);
  assert.deepEqual(
    groups.map((g) => [g.owners, g.accounts.map((a) => a.key)]),
    [
      [["tom"], ["bnka-tom"]],
      [
        ["mila", "tom"],
        ["bnka-joint", "bnka-joint-savings"],
      ],
    ],
  );
});

test("a rule that already names one of the lens's own accounts is saved unchanged when left as it was", () => {
  const base = rule([" nl00 bnka 0000 0000 11", "NL00BNKA0000000013", "NL00BNKC0000000007"]);
  const f = formOf(base, HOUSEHOLD);
  if (f === null) throw new Error("not editable");
  assert.deepEqual(f.counterpartyTicks, ["NL00BNKA0000000011", "NL00BNKA0000000013"]);
  const unchanged = ruleOf({ ...f, direction: "out" }, ID, ACCOUNTS, HOUSEHOLD, OWN, base);
  assert.ok(unchanged.ok);
  assert.deepEqual(unchanged.rule.match.counterparty_accounts, base.match.counterparty_accounts);
  // Unticked, it is left out, and the rest stay as stored.
  const unticked = ruleOf(
    { ...f, counterpartyTicks: ["NL00BNKA0000000013"] },
    ID,
    ACCOUNTS,
    HOUSEHOLD,
    OWN,
    base,
  );
  assert.ok(unticked.ok);
  assert.deepEqual(unticked.rule.match.counterparty_accounts, [
    "NL00BNKA0000000013",
    "NL00BNKC0000000007",
  ]);
});

test("leaving the others field leaves one of the lens's own accounts typed there in the field", () => {
  const typed = form({ counterpartyOthers: "bnka-joint, BNKA-TOM, NL00BNKC0000000007" });
  assert.deepEqual(othersTicked(typed, HOUSEHOLD, OWN, null), {
    ...typed,
    counterpartyTicks: ["NL00BNKA0000000013"],
    counterpartyOthers: "bnka-joint, NL00BNKC0000000007",
  });
  // With only the lens's own typed there, the field is left exactly as it is.
  const own = form({ counterpartyOthers: "nl00 bnka 0000 0000 19" });
  assert.equal(othersTicked(own, HOUSEHOLD, OWN, null), own);
});

test("an own account the stored rule held, typed back among the others, is ticked again", () => {
  const base = rule(["NL00BNKA0000000011", "NL00BNKA0000000013"]);
  const typed = form({ counterpartyOthers: "bnka-joint, NL00BNKA0000000019" });
  const left = othersTicked(typed, HOUSEHOLD, OWN, base);
  assert.deepEqual(left.counterpartyTicks, ["NL00BNKA0000000011"]);
  assert.equal(left.counterpartyOthers, "NL00BNKA0000000019");
  assert.equal(tickDisabled("NL00BNKA0000000011", left.counterpartyTicks, OWN), false);
});

test("one of the lens's own accounts typed among the others is a problem, unless the rule held it", () => {
  for (const typed of ["NL00 BNKA 0000 0000 11", "BNKA-JOINT-SAVINGS"]) {
    const result = ruleOf(form({ counterpartyOthers: typed }), ID, ACCOUNTS, HOUSEHOLD, OWN);
    assert.ok(!result.ok);
    assert.equal(result.problems.counterpartyAccounts, rulesCopy.problems.ownAccounts);
  }
  // Another lens's accounts are anyone's to name.
  const theirs = ruleOf(form({ counterpartyOthers: "bnka-tom" }), ID, ACCOUNTS, HOUSEHOLD, OWN);
  assert.ok(theirs.ok);
  // One the rule held, unticked and typed again, is written as it was before.
  const base = rule(["NL00BNKA0000000011"]);
  const f = formOf(base, HOUSEHOLD);
  if (f === null) throw new Error("not editable");
  const again = ruleOf(
    { ...f, counterpartyTicks: [], counterpartyOthers: "bnka-joint" },
    ID,
    ACCOUNTS,
    HOUSEHOLD,
    OWN,
    base,
  );
  assert.ok(again.ok);
  assert.deepEqual(again.rule.match.counterparty_accounts, ["NL00BNKA0000000011"]);
});

test("a tick for one of the lens's own accounts can be unticked, but not ticked", () => {
  // Unticked, it is out of reach.
  assert.equal(tickDisabled("NL00BNKA0000000011", [], OWN), true);
  // Ticked, as a stored rule may have it, it can be unticked, whatever its spelling.
  assert.equal(tickDisabled("NL00BNKA0000000011", ["nl00 bnka 0000 0000 11"], OWN), false);
  // Anyone else's account is ticked as ever.
  assert.equal(tickDisabled("NL00BNKA0000000013", [], OWN), false);
});

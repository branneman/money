// The rule editor's fields, as typed, and the rule they make: phrases separated by |, amounts in
// euros, accounts separated by commas. Whatever the shared validation refuses comes back as
// plain words per field, so an invalid rule is never sent.
import { parseRules } from "@money/shared";
import type { Match, Rule } from "@money/shared";
import { rulesCopy } from "../copy.ts";
import { formatAmount } from "../format.ts";
import { parseAmountText } from "../transactions/filters.ts";
import { householdAccountByKey, householdAccountOf } from "../household.ts";
import type { Household } from "../household.ts";

export type TextField = { text: string; regex: boolean };
export type Direction = "both" | "in" | "out";

export type RuleForm = {
  counterparty: TextField;
  description: TextField;
  direction: Direction;
  category: string;
  accounts: string[];
  amountFrom: string;
  amountTo: string;
  dateFrom: string;
  dateTo: string;
  counterpartyAccounts: string;
  name: string;
  takesFrom: string[];
};

export type Field =
  | "counterparty"
  | "description"
  | "category"
  | "accounts"
  | "amountFrom"
  | "amountTo"
  | "dateFrom"
  | "dateTo"
  | "counterpartyAccounts"
  | "name"
  | "takesFrom"
  | "rule";

export type Problems = Partial<Record<Field, string>>;

export const emptyForm = (): RuleForm => ({
  counterparty: { text: "", regex: false },
  description: { text: "", regex: false },
  direction: "both",
  category: "",
  accounts: [],
  amountFrom: "",
  amountTo: "",
  dateFrom: "",
  dateTo: "",
  counterpartyAccounts: "",
  name: "",
  takesFrom: [],
});

export const phrasesOf = (text: string): string[] =>
  text
    .split("|")
    .map((phrase) => phrase.trim())
    .filter((phrase) => phrase !== "");

export const phraseText = (phrases: readonly string[]): string => phrases.join(" | ");

// Euros as the amount filter reads them: "12.50", or "12" for whole euros.
export const amountText = (minor: number): string => {
  const text = formatAmount(minor, "EUR", { symbol: false });
  return text.endsWith(".00") ? text.slice(0, -3) : text;
};

// Which fields hold a stored value the field's own separator would split: a phrase with a |,
// a counterparty account with a comma. Such a field keeps the stored value while it is left
// as it was, and says so.
export type HeldAsIs = {
  counterparty: boolean;
  description: boolean;
  counterpartyAccounts: boolean;
};

export const heldAsIs = (rule: Rule): HeldAsIs => ({
  counterparty: (rule.match.counterparty_contains ?? []).some((p) => p.includes("|")),
  description: (rule.match.description_contains ?? []).some((p) => p.includes("|")),
  counterpartyAccounts: (rule.match.counterparty_accounts ?? []).some((a) => a.includes(",")),
});

const accountsOf = (text: string): string[] =>
  text
    .split(",")
    .map((account) => account.trim())
    .filter((account) => account !== "");

// Any household account the browser knows, the other person's too once its number has reached
// the person, is given by key and shown by key; any other key is kept as typed and matches
// nothing. A rule holds account numbers, which is what it matches, so both people see it take
// the same transactions. A number of anyone else's is shown as stored.
const accountsText = (stored: readonly string[], household: Household): string =>
  stored.map((account) => householdAccountOf(account, household)?.key ?? account).join(", ");

// Keys are matched in any case, so a key typed in capitals is still read as one.
const numberOf = (entry: string, household: Household): string =>
  householdAccountByKey(entry, household)?.number ?? entry;

const textOf = (phrases: string[] | undefined, pattern: string | undefined): TextField | null => {
  if (phrases !== undefined && pattern !== undefined) return null;
  if (pattern !== undefined) return { text: pattern, regex: true };
  return { text: phraseText(phrases ?? []), regex: false };
};

// Null for a rule this form cannot hold: phrases and an expression on the same text.
export const formOf = (rule: Rule, household: Household): RuleForm | null => {
  const m = rule.match;
  const counterparty = textOf(m.counterparty_contains, m.counterparty_name);
  const description = textOf(m.description_contains, m.description);
  if (counterparty === null || description === null) return null;
  return {
    counterparty,
    description,
    direction: m.direction ?? "both",
    category: rule.category,
    accounts: m.accounts ?? [],
    amountFrom: m.amount_min === undefined ? "" : amountText(m.amount_min),
    amountTo: m.amount_max === undefined ? "" : amountText(m.amount_max),
    dateFrom: m.date_from ?? "",
    dateTo: m.date_to ?? "",
    counterpartyAccounts: accountsText(m.counterparty_accounts ?? [], household),
    name: rule.name ?? "",
    takesFrom: m.takes_from ?? [],
  };
};

// The shared validation's problems, which name conditions, as fields and words.
const CONDITION_FIELDS: Record<keyof Match, [Field, string]> = {
  accounts: ["accounts", rulesCopy.problems.accounts],
  direction: ["rule", rulesCopy.problems.rule],
  counterparty_name: ["counterparty", rulesCopy.problems.pattern],
  counterparty_contains: ["counterparty", rulesCopy.problems.phrases],
  counterparty_accounts: ["counterpartyAccounts", rulesCopy.problems.counterpartyAccounts],
  description: ["description", rulesCopy.problems.pattern],
  description_contains: ["description", rulesCopy.problems.phrases],
  amount_min: ["amountFrom", rulesCopy.problems.amount],
  amount_max: ["amountTo", rulesCopy.problems.amount],
  date_from: ["dateFrom", rulesCopy.problems.date],
  date_to: ["dateTo", rulesCopy.problems.date],
  takes_from: ["takesFrom", rulesCopy.problems.takesFrom],
};

const fieldOf = (problem: string): [Field, string] => {
  const condition = /match: (\w+) is not valid$/.exec(problem)?.[1];
  if (condition !== undefined && condition in CONDITION_FIELDS)
    return CONDITION_FIELDS[condition as keyof Match];
  if (problem.endsWith("amount_min is above amount_max"))
    return ["amountTo", rulesCopy.problems.amountOrder];
  if (problem.endsWith("date_from is after date_to"))
    return ["dateTo", rulesCopy.problems.dateOrder];
  if (problem.endsWith(": category is not a category id"))
    return ["category", rulesCopy.problems.category];
  if (/: name is not text/.test(problem)) return ["name", rulesCopy.problems.name];
  return ["rule", rulesCopy.problems.rule];
};

const textCondition = (
  field: TextField,
  phrasesKey: "counterparty_contains" | "description_contains",
  patternKey: "counterparty_name" | "description",
  // The phrases the rule held, kept exactly while the field reads as they were shown.
  stored: string[] | undefined,
): Match => {
  if (field.regex) return field.text.trim() === "" ? {} : { [patternKey]: field.text };
  if (stored !== undefined && field.text === phraseText(stored)) return { [phrasesKey]: stored };
  const phrases = phrasesOf(field.text);
  return phrases.length === 0 ? {} : { [phrasesKey]: phrases };
};

export type Made = { ok: true; rule: Rule } | { ok: false; problems: Problems };

// The rule the form makes, checked as the server will check it. `accounts` are the view's;
// `base` is the rule the form was opened on, whose values a field left as it was keeps exactly.
export const ruleOf = (
  form: RuleForm,
  id: string,
  accounts: readonly string[],
  household: Household,
  base: Rule | null = null,
): Made => {
  const problems: Problems = {};
  const min = parseAmountText(form.amountFrom);
  const max = parseAmountText(form.amountTo);
  if (min === "invalid") problems.amountFrom = rulesCopy.problems.amount;
  if (max === "invalid") problems.amountTo = rulesCopy.problems.amount;
  if (form.accounts.some((account) => !accounts.includes(account)))
    problems.accounts = rulesCopy.problems.accounts;

  const storedAccounts = base?.match.counterparty_accounts;
  const counterpartyAccounts =
    storedAccounts !== undefined &&
    form.counterpartyAccounts === accountsText(storedAccounts, household)
      ? storedAccounts
      : accountsOf(form.counterpartyAccounts).map((entry) => numberOf(entry, household));
  const match: Match = {
    ...(form.accounts.length === 0 ? {} : { accounts: form.accounts }),
    ...(form.direction === "both" ? {} : { direction: form.direction }),
    ...textCondition(
      form.counterparty,
      "counterparty_contains",
      "counterparty_name",
      base?.match.counterparty_contains,
    ),
    ...textCondition(
      form.description,
      "description_contains",
      "description",
      base?.match.description_contains,
    ),
    ...(counterpartyAccounts.length === 0 ? {} : { counterparty_accounts: counterpartyAccounts }),
    ...(typeof min === "number" ? { amount_min: min } : {}),
    ...(typeof max === "number" ? { amount_max: max } : {}),
    ...(form.dateFrom === "" ? {} : { date_from: form.dateFrom }),
    ...(form.dateTo === "" ? {} : { date_to: form.dateTo }),
    // Ticked boxes are offered only for a rule that is or was dated, or already had them, and
    // stay written when its dates are cleared, so nothing it held is dropped unseen.
    ...(form.takesFrom.length > 0 ? { takes_from: form.takesFrom } : {}),
  };
  const name = form.name.trim();
  const rule: Rule = { id, ...(name === "" ? {} : { name }), category: form.category, match };

  const parsed = parseRules({ version: 0, rules: [rule] });
  if (!parsed.ok)
    for (const problem of parsed.problems) {
      const [field, words] = fieldOf(problem);
      problems[field] ??= words;
    }
  return Object.keys(problems).length === 0 ? { ok: true, rule } : { ok: false, problems };
};

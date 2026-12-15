// The rule editor's fields, as typed, and the rule they make: phrases separated by |, amounts in
// euros, the household's counterparty accounts as ticks and anyone else's numbers separated by
// commas. A household account typed among those others counts as its tick, so it is written
// once, where a tick goes. The lens's own accounts are the exception: money between them is
// built in, so a rule cannot newly name one, though one it already names is kept. Whatever the
// shared validation refuses comes back as plain words per field, so an invalid rule is never
// sent.
import { parseRules, plainIban } from "@money/shared";
import type { Category, Match, OwnNumbers, Rule } from "@money/shared";
import { rulesCopy } from "../copy.ts";
import { formatAmount } from "../format.ts";
import { parseAmountText } from "../transactions/filters.ts";
import { tabOf } from "../data/bands.ts";
import type { Tab } from "../data/bands.ts";
import { householdAccountByKey, householdAccountOf } from "../household.ts";
import type { Household, HouseholdAccount } from "../household.ts";
import { defaultTakesFrom } from "../transactions/dated-rule.ts";
import { CONDITION_ORDER } from "./conditions.ts";
import type { Condition } from "./conditions.ts";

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
  // The compact numbers of the household accounts ticked, and anyone else's numbers separated
  // by commas: as stored until the field is changed, then as typed.
  counterpartyTicks: string[];
  counterpartyOthers: string;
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
  counterpartyTicks: [],
  counterpartyOthers: "",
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

// What a rule stores, as the form holds it: a household account's number is ticked, with its
// stored spelling kept alongside, and anything else stays among the others, as stored. A
// rule holds account numbers, which is what it matches, so both people see it take the same
// transactions.
type Opened = { ticked: { stored: string; number: string }[]; others: string[] };

const openedOf = (stored: readonly string[], household: Household): Opened => ({
  ticked: stored.flatMap((entry) => {
    const account = householdAccountOf(entry, household);
    return account === null ? [] : [{ stored: entry, number: account.number }];
  }),
  others: stored.filter((entry) => householdAccountOf(entry, household) === null),
});

const othersText = (others: readonly string[]): string => others.join(", ");

// The household account an entry typed among the others names, by its number written any way
// or by its key in any case, or null for anyone else's.
const householdEntry = (entry: string, household: Household): HouseholdAccount | null =>
  householdAccountOf(entry, household) ?? householdAccountByKey(entry, household);

// The numbers of the household accounts among typed entries, each once.
const typedTicks = (entries: readonly string[], household: Household): string[] => [
  ...new Set(entries.flatMap((entry) => householdEntry(entry, household)?.number ?? [])),
];

// The plain number of one of the lens's own accounts an entry typed among the others names, by
// its number or its key, or null.
const ownEntry = (entry: string, household: Household, own: OwnNumbers): string | null => {
  const number = householdEntry(entry, household)?.number ?? plainIban(entry);
  return own.has(number) ? number : null;
};

// The plain numbers a stored rule names among its counterparty accounts.
const storedNumbers = (base: Rule | null): Set<string> =>
  new Set((base?.match.counterparty_accounts ?? []).map(plainIban));

// Leaving the others field: a household account typed there is ticked instead, so the field
// shows what a save writes. One of the lens's own accounts is not, since its tick cannot be
// ticked, unless the stored rule held it; it stays in the field, which says why. With none to
// tick, the form is left exactly as it is, so the others as stored still stand.
export const othersTicked = (
  form: RuleForm,
  household: Household,
  own: OwnNumbers,
  base: Rule | null,
): RuleForm => {
  const entries = accountsOf(form.counterpartyOthers);
  const stored = storedNumbers(base);
  const ticking = (entry: string): boolean => {
    const number = ownEntry(entry, household, own);
    return householdEntry(entry, household) !== null && (number === null || stored.has(number));
  };
  const numbers = typedTicks(entries.filter(ticking), household);
  if (numbers.length === 0) return form;
  const ticked = new Set(form.counterpartyTicks.map(plainIban));
  return {
    ...form,
    counterpartyTicks: [...form.counterpartyTicks, ...numbers.filter((n) => !ticked.has(n))],
    counterpartyOthers: othersText(entries.filter((entry) => !ticking(entry))),
  };
};

// Whether the tick for a household account is out of reach: one of the lens's own accounts,
// not ticked. One a stored rule names is shown ticked and can be unticked, but once unticked
// it cannot be ticked again, so a save changes nothing the household did not touch.
export const tickDisabled = (number: string, ticks: readonly string[], own: OwnNumbers): boolean =>
  own.has(number) && !ticks.some((tick) => plainIban(tick) === number);

// Whether the others name one of the lens's own accounts the rule did not already name.
const ownTyped = (
  form: RuleForm,
  household: Household,
  own: OwnNumbers,
  base: Rule | null,
): boolean => {
  const stored = storedNumbers(base);
  return accountsOf(form.counterpartyOthers).some((entry) => {
    const number = ownEntry(entry, household, own);
    return number !== null && !stored.has(number);
  });
};

// The numbers the ticks and the others make. Left as opened, they are the stored ones exactly,
// so saving a rule untouched never rewrites its file. Otherwise the ticked ones stay as
// stored and in their order, the newly ticked follow in the groups' order, then the others.
// Others typed again are read as typed, and a household account among them is one more tick.
const counterpartyAccountsOf = (
  form: RuleForm,
  base: Rule | null,
  household: Household,
): string[] => {
  const stored = base?.match.counterparty_accounts ?? [];
  const opened = openedOf(stored, household);
  const othersAsOpened = form.counterpartyOthers === othersText(opened.others);
  const typed = othersAsOpened ? [] : accountsOf(form.counterpartyOthers);
  const wanted = new Set([
    ...form.counterpartyTicks.map(plainIban),
    ...typedTicks(typed, household),
  ]);
  const ticksAsOpened =
    wanted.size === opened.ticked.length &&
    opened.ticked.every((t) => wanted.has(plainIban(t.number)));
  if (ticksAsOpened && othersAsOpened) return [...stored];
  const kept = opened.ticked.filter((t) => wanted.has(plainIban(t.number)));
  const keptNumbers = new Set(kept.map((t) => plainIban(t.number)));
  const inGroups = ownerGroups(household)
    .flatMap((group) => group.accounts)
    .map((account) => account.number)
    .filter((number) => wanted.has(number) && !keptNumbers.has(number));
  const strangers = form.counterpartyTicks.filter(
    (tick) => householdAccountOf(tick, household) === null && !keptNumbers.has(plainIban(tick)),
  );
  const others = othersAsOpened
    ? opened.others
    : typed.filter((entry) => householdEntry(entry, household) === null);
  return [...kept.map((t) => t.stored), ...inGroups, ...strangers, ...others];
};

// The tab the form's rule goes in, as tabOf works it out, whether or not the rest of the form
// is complete yet, so the editor's header follows the fields as they change.
export const formTab = (form: RuleForm, household: Household, base: Rule | null): Tab => {
  const accounts = counterpartyAccountsOf(form, base, household);
  const match: Match = {
    ...(form.dateFrom === "" ? {} : { date_from: form.dateFrom }),
    ...(form.dateTo === "" ? {} : { date_to: form.dateTo }),
    ...(accounts.length === 0 ? {} : { counterparty_accounts: accounts }),
  };
  return tabOf({ id: "", category: "", match }, household);
};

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
  const opened = openedOf(m.counterparty_accounts ?? [], household);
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
    counterpartyTicks: opened.ticked.map((t) => t.number),
    counterpartyOthers: othersText(opened.others),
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

// The rule the form makes, checked as the server will check it. `accounts` are the view's and
// `own` the numbers of the lens's own accounts; `base` is the rule the form was opened on, whose
// values a field left as it was keeps exactly.
export const ruleOf = (
  form: RuleForm,
  id: string,
  accounts: readonly string[],
  household: Household,
  own: OwnNumbers,
  base: Rule | null = null,
): Made => {
  const problems: Problems = {};
  if (ownTyped(form, household, own, base))
    problems.counterpartyAccounts = rulesCopy.problems.ownAccounts;
  const min = parseAmountText(form.amountFrom);
  const max = parseAmountText(form.amountTo);
  if (min === "invalid") problems.amountFrom = rulesCopy.problems.amount;
  if (max === "invalid") problems.amountTo = rulesCopy.problems.amount;
  if (form.accounts.some((account) => !accounts.includes(account)))
    problems.accounts = rulesCopy.problems.accounts;

  const counterpartyAccounts = counterpartyAccountsOf(form, base, household);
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

// The conditions a form holds a value for, in the order the editor lays them out.
export const conditionsShown = (form: RuleForm): Condition[] => {
  const holds: Record<Condition, boolean> = {
    counterparty: form.counterparty.text.trim() !== "",
    description: form.description.text.trim() !== "",
    direction: form.direction !== "both",
    counterpartyAccounts:
      form.counterpartyTicks.length > 0 || form.counterpartyOthers.trim() !== "",
    accounts: form.accounts.length > 0,
    amount: form.amountFrom !== "" || form.amountTo !== "",
    dates: form.dateFrom !== "" || form.dateTo !== "",
    takesFrom: form.takesFrom.length > 0,
  };
  return CONDITION_ORDER.filter((condition) => holds[condition]);
};

// A new rule on a tab starts with the one condition that tab is about, and a Date range with
// the categories it takes from by default.
export const shapedFor = (
  tab: Tab,
  categories: readonly Category[],
): { form: RuleForm; shown: Condition[] } => {
  switch (tab) {
    case "between-us":
      return { form: emptyForm(), shown: ["counterpartyAccounts"] };
    case "common":
      return { form: emptyForm(), shown: ["counterparty"] };
    case "date-ranges":
      return {
        form: { ...emptyForm(), takesFrom: defaultTakesFrom(categories) },
        shown: ["dates", "takesFrom"],
      };
  }
};

export type OwnerGroup = { owners: string[]; accounts: HouseholdAccount[] };

// The household's accounts by who owns them: one owner before several, then by the owners
// joined, and the accounts of a group by key.
export const ownerGroups = (household: Household): OwnerGroup[] => {
  const groups = new Map<string, OwnerGroup>();
  for (const account of household.byNumber.values()) {
    const name = account.owners.join(" ");
    const group = groups.get(name) ?? { owners: account.owners, accounts: [] };
    group.accounts.push(account);
    groups.set(name, group);
  }
  return [...groups.entries()]
    .sort(
      ([a, x], [b, y]) =>
        Number(x.owners.length > 1) - Number(y.owners.length > 1) || a.localeCompare(b),
    )
    .map(([, group]) => ({
      owners: group.owners,
      accounts: group.accounts.toSorted((x, y) => x.key.localeCompare(y.key)),
    }));
};

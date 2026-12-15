// One edit of a rule, where the rule is read: beside the list on a laptop, in its sheet on a
// phone. The screen holds it as one value, begun when Edit or "Add a rule" is pressed and
// dropped when the edit ends, so nothing of one edit is left for the next. What it began from,
// the fields as they stand, which conditions have a field, the place chosen in Between us, and
// how far a save has got.
import type { Category, OwnNumbers, Rule } from "@money/shared";

import { rulesCopy } from "../copy.ts";
import { tabOf } from "../data/bands.ts";
import type { Tab } from "../data/bands.ts";
import type { RuleEdit } from "../data/edits.ts";
import type { Household } from "../household.ts";
import { defaultTakesFrom } from "../transactions/dated-rule.ts";
import type { Notice } from "../transactions/use-override-save.ts";
import { CONDITION_ORDER } from "./conditions.ts";
import type { Condition } from "./conditions.ts";
import { conditionsShown, formOf, formTab, othersTicked, shapedFor } from "./form.ts";
import type { Made, Problems, RuleForm } from "./form.ts";
import { rulesOfTab } from "./lists.ts";

export type EditState = {
  // The rule's id: the one edited, or the new one's.
  id: string;
  // The rule as it was when the edit began, or null for a new one.
  base: Rule | null;
  // Null for a rule the fields cannot hold, which is shown in words and can still be deleted.
  form: RuleForm | null;
  // The conditions with a field, in the editor's order. A field emptied stays until the edit
  // ends: an empty field is simply no condition.
  shown: readonly Condition[];
  // Editing the fields, or asked to delete the rule and shown what that changes.
  mode: "edit" | "delete";
  // Once Save has been tried, each field says its own problem as it is typed.
  tried: boolean;
  // Once the others field has been left, it says when it names one of the lens's own accounts,
  // which it keeps rather than ticking, without waiting for Save.
  othersLeft: boolean;
  // A place chosen with Checked, from 0 among Between us, or null for the one it has.
  checked: number | null;
  // How the last save went, when it did not end the edit.
  notice: Notice | null;
  // The other person saved first: Save applies the edit again, on top of theirs.
  again: boolean;
  // For a new rule, the tab it was shaped for, the one open when "Add a rule" was pressed;
  // null for a rule that was there.
  shapedFor: Tab | null;
};

const begun = {
  mode: "edit",
  tried: false,
  othersLeft: false,
  checked: null,
  notice: null,
  again: false,
} as const;

export const editingOf = (rule: Rule, household: Household): EditState => {
  const form = formOf(rule, household);
  return {
    ...begun,
    id: rule.id,
    base: rule,
    form,
    shown: form === null ? [] : conditionsShown(form),
    shapedFor: null,
  };
};

// The rule asked to be deleted, at the preview of what that changes.
export const deletingOf = (rule: Rule, household: Household): EditState => ({
  ...editingOf(rule, household),
  mode: "delete",
});

// A new rule, shaped for the tab that was open when "Add a rule" was pressed.
export const newEditing = (tab: Tab, categories: readonly Category[], id: string): EditState => {
  const { form, shown } = shapedFor(tab, categories);
  return { ...begun, id, base: null, form, shown, shapedFor: tab };
};

// Leaving the others field: a household account typed there is ticked (othersTicked), and the
// field says its problem from then on, should it name one of the lens's own accounts.
export const leftOthers = (editing: EditState, household: Household, own: OwnNumbers): EditState =>
  editing.form === null
    ? editing
    : {
        ...editing,
        form: othersTicked(editing.form, household, own, editing.base),
        othersLeft: true,
      };

// The problems the fields say: every one once Save has been tried; before that, only the
// others field's word on one of the lens's own accounts, once that field has been left.
export const shownProblems = (editing: EditState, made: Made | null): Problems => {
  if (made === null || made.ok) return {};
  if (editing.tried) return made.problems;
  const own = made.problems.counterpartyAccounts === rulesCopy.problems.ownAccounts;
  return editing.othersLeft && own ? { counterpartyAccounts: rulesCopy.problems.ownAccounts } : {};
};

const dated = (form: RuleForm): boolean => form.dateFrom !== "" || form.dateTo !== "";

// What "Add a condition" offers: every condition without a field, and the categories it takes
// over only once the rule is dated, since only a dated rule takes over.
export const addable = (editing: EditState): Condition[] => {
  const { form, shown } = editing;
  if (form === null) return [];
  return CONDITION_ORDER.filter(
    (condition) => !shown.includes(condition) && (condition !== "takesFrom" || dated(form)),
  );
};

// A condition given its field, in its place in the editor's order. What a rule takes over
// starts as the dated rule from Transactions does, with the day-to-day categories and
// uncategorised ticked, unless some are ticked already.
export const withCondition = (
  editing: EditState,
  condition: Condition,
  categories: readonly Category[],
): EditState => {
  const { form, shown } = editing;
  if (form === null || shown.includes(condition)) return editing;
  const takesFrom =
    condition === "takesFrom" && form.takesFrom.length === 0
      ? defaultTakesFrom(categories)
      : form.takesFrom;
  return {
    ...editing,
    form: { ...form, takesFrom },
    shown: CONDITION_ORDER.filter((c) => c === condition || shown.includes(c)),
  };
};

// The places Checked offers in Between us, and the rule's own, from 0. A rule new to Between
// us is offered one more place, and is last unless another is chosen.
export type Places = { count: number; current: number };

export const checkedPlaces = (
  rules: readonly Rule[],
  ruleId: string,
  household: Household,
): Places => {
  const band = rulesOfTab(rules, "between-us", household);
  const index = band.findIndex((rule) => rule.id === ruleId);
  return index === -1
    ? { count: band.length + 1, current: band.length }
    : { count: band.length, current: index };
};

// The place the edit sends: only for a rule that goes in Between us, and only once one was
// chosen, so an edit that leaves Checked alone keeps the rule where it is. A place the other
// person's rules have since taken away is the last.
export const sentChecked = (
  checked: number | null,
  tab: Tab,
  places: Places,
): number | undefined =>
  checked === null || tab !== "between-us" ? undefined : Math.min(checked, places.count - 1);

// The change a save sends for the rule the fields make.
export const ruleEditOf = (
  editing: EditState,
  rule: Rule,
  rules: readonly Rule[],
  household: Household,
): RuleEdit => {
  const checked = sentChecked(
    editing.checked,
    tabOf(rule, household),
    checkedPlaces(rules, editing.id, household),
  );
  const placed = checked === undefined ? {} : { checked };
  return editing.base === null
    ? { kind: "add", rule, ...placed }
    : { kind: "replace", rule, ...placed };
};

// The tab the edit's rule goes in, following the fields as they change; a rule the fields
// cannot hold stays in its own.
export const editTab = (editing: EditState, household: Household): Tab => {
  if (editing.form !== null) return formTab(editing.form, household, editing.base);
  if (editing.base === null) throw new Error("a new rule has no fields");
  return tabOf(editing.base, household);
};

// The line above the edit's title: the rule's tab while the fields keep it there, the tab it
// moves to once they do not, and for a new rule the tab it goes in. A new rule shaped for
// Between us or Date ranges goes in Common until it has a household account ticked or a date,
// and says why, so the header is true from the first moment and the tab it was added from
// does not seem to have been ignored. Named apart from the router's `placeOf`, which reads an
// address.
export const placeLine = (editing: EditState, tab: Tab, household: Household): string => {
  const { base, shapedFor } = editing;
  const words = rulesCopy.tabs[tab];
  if (base === null) {
    if (tab === "common" && shapedFor === "between-us") return rulesCopy.goesInUntilTicked(words);
    if (tab === "common" && shapedFor === "date-ranges") return rulesCopy.goesInUntilDated(words);
    return rulesCopy.goesIn(words);
  }
  return tabOf(base, household) === tab ? rulesCopy.editingIn(words) : rulesCopy.movesTo(words);
};

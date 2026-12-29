// What the transactions screen remembers of itself between visits while the page lasts: the search,
// the filters, the amounts as typed, the sort and the grouping, for each lens. Not the
// selection, which belongs to one look at the table, nor what is open.
import { isBuiltIn } from "../rules/built-in.ts";
import { dateFilter, SORTS } from "./filters.ts";
import type { SortKey } from "./filters.ts";
import type { AmountText } from "./FilterPanel.tsx";
import { EMPTY_FILTERS, GROUP_BYS } from "./query.ts";
import type { Filters, GroupBy } from "./query.ts";

export type View = {
  // The amounts in force come from the text, so these are always null.
  filters: Filters;
  amountText: AmountText;
  sort: SortKey;
  groupBy: GroupBy;
};

// Kept with the accounts the screen opened on, so a new default account in the settings
// still opens the screen on it.
type Kept = View & { opening: string[] };

export const viewKey = (lensKey: string): string => `money.transactions.${lensKey}`;

export const keptView = (view: View, opening: readonly string[]): Kept => ({
  ...view,
  opening: [...opening],
});

const HOWS = ["hand", "rule", "trip", "none"] as const;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const strings = (value: unknown): string[] | null =>
  Array.isArray(value) && value.every((v) => typeof v === "string") ? value : null;

const date = (value: unknown): string | null | undefined =>
  value === null
    ? null
    : typeof value === "string" && dateFilter(value) !== null
      ? value
      : undefined;

const sameAccounts = (a: readonly string[], b: readonly string[]): boolean =>
  a.length === b.length && a.every((account, i) => b[i] === account);

const isRecurs = (value: unknown): value is { cost: string; year?: number } =>
  isRecord(value) &&
  typeof value.cost === "string" &&
  (value.year === undefined || (Number.isInteger(value.year) && Number(value.year) > 0));

const filtersOf = (value: unknown, lensAccounts: readonly string[]): Filters | null => {
  if (!isRecord(value)) return null;
  const {
    search,
    accounts,
    categories,
    how,
    direction,
    from,
    to,
    rule,
    trip,
    savings,
    recurs,
    oneOffs,
  } = value;
  const accountList = strings(accounts);
  const fromDate = date(from);
  const toDate = date(to);
  if (
    typeof search !== "string" ||
    accountList === null ||
    !accountList.every((a) => lensAccounts.includes(a)) ||
    !Array.isArray(categories) ||
    !categories.every((c) => c === null || typeof c === "string") ||
    !Array.isArray(how) ||
    !how.every((h) => HOWS.includes(h as never)) ||
    (direction !== null && direction !== "in" && direction !== "out") ||
    fromDate === undefined ||
    toDate === undefined ||
    (rule !== null && typeof rule !== "string") ||
    (trip !== null && typeof trip !== "string") ||
    (savings !== null && savings !== "into" && savings !== "out" && savings !== "both") ||
    (recurs !== null && !isRecurs(recurs)) ||
    (oneOffs !== null && oneOffs !== "only" && oneOffs !== "without")
  )
    return null;
  return {
    ...EMPTY_FILTERS,
    search,
    accounts: accountList,
    categories: categories as (string | null)[],
    how: how as Filters["how"],
    direction,
    from: fromDate,
    to: toDate,
    rule,
    trip,
    savings,
    recurs,
    oneOffs,
  };
};

// The view to open on: the one kept for this lens, when it is whole, names only the lens's
// accounts, and was kept under the same opening accounts; otherwise null, and the screen
// opens afresh.
export const viewOf = (
  kept: unknown,
  lensAccounts: readonly string[],
  opening: readonly string[],
): View | null => {
  if (!isRecord(kept)) return null;
  const { filters, amountText, sort, groupBy } = kept;
  const keptOpening = strings(kept.opening);
  if (keptOpening === null || !sameAccounts(keptOpening, opening)) return null;
  const parsed = filtersOf(filters, lensAccounts);
  if (
    parsed === null ||
    !isRecord(amountText) ||
    typeof amountText.min !== "string" ||
    typeof amountText.max !== "string" ||
    typeof sort !== "string" ||
    !Object.hasOwn(SORTS, sort) ||
    !GROUP_BYS.includes(groupBy as never)
  )
    return null;
  return {
    filters: parsed,
    amountText: { min: amountText.min, max: amountText.max },
    sort: sort as SortKey,
    groupBy: groupBy as GroupBy,
  };
};

// The view with its rule filter dropped when that rule is not among the lens's rules any more,
// deleted or moved out of the lens. Dropped quietly: the rest of the view stays.
export const ruleKept = (view: View, ruleIds: readonly string[]): View =>
  view.filters.rule === null || isBuiltIn(view.filters.rule) || ruleIds.includes(view.filters.rule)
    ? view
    : { ...view, filters: { ...view.filters, rule: null } };

// The view with its trip filter dropped when that trip is not among the lens's trips any more,
// deleted or moved out of the lens. Dropped quietly: the rest of the view stays.
export const tripKept = (view: View, tripIds: readonly string[]): View =>
  view.filters.trip === null || tripIds.includes(view.filters.trip)
    ? view
    : { ...view, filters: { ...view.filters, trip: null } };

// The view with its What recurs filter dropped when that cost is not among the lens's costs any
// more, removed or moved out of the lens. Dropped quietly: the rest of the view stays.
export const recursKept = (view: View, costIds: readonly string[]): View =>
  view.filters.recurs === null || costIds.includes(view.filters.recurs.cost)
    ? view
    : { ...view, filters: { ...view.filters, recurs: null } };

// What arriving from a rule opens on, in place of whatever was kept: every account of the lens,
// no other filter, and the rule's own, so the count is the one the rule's panel gave.
export const viewForRule = (rule: string): View => ({
  ...freshView([]),
  filters: { ...EMPTY_FILTERS, rule },
});

// What arriving from a trip opens on: every account of the lens, no other filter, and the
// trip's own, so the count is the one the trip's panel gave.
export const viewForTrip = (trip: string): View => ({
  ...freshView([]),
  filters: { ...EMPTY_FILTERS, trip },
});

// What arriving from a cost of What recurs opens on: every account of the lens, no other filter,
// and the cost's own, whole or one year of it, so the count is the one its panel gave.
export const viewForRecurs = (recurs: { cost: string; year?: number }): View => ({
  ...freshView([]),
  filters: { ...EMPTY_FILTERS, recurs },
});

export const freshView = (opening: readonly string[]): View => ({
  filters: { ...EMPTY_FILTERS, accounts: [...opening] },
  amountText: { min: "", max: "" },
  sort: "date-desc",
  groupBy: "none",
});

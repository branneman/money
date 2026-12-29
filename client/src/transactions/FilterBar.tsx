// Search, then one button that folds away the filters, the sort and the grouping, so little
// stands above the table. Whichever filters are on show as chips beside it, each cleared in
// one tap. The accounts the screen opened on are not a filter that is on: they have no chip,
// and clearing the accounts' chip goes back to them.
import type { Category } from "@money/shared";
import { Fragment, useId, useState } from "react";
import type { ReactNode } from "react";

import { oneOffCopy, recursCopy, rulesCopy, tableCopy, tripsCopy } from "../copy.ts";
import { formatAmount, formatDate, formatMonth } from "../format.ts";
import controls from "../ui/controls.module.css";
import { activeFilters, periodOf } from "./filters.ts";
import type { FilterKey, SortKey } from "./filters.ts";
import { FilterPanel, HOWS } from "./FilterPanel.tsx";
import type { AmountText } from "./FilterPanel.tsx";
import { OWN_ACCOUNTS } from "./query.ts";
import type { Filters, GroupBy } from "./query.ts";
import styles from "./Transactions.module.css";

export function FilterBar({
  filters,
  amountText,
  amountInvalid,
  sort,
  groupBy,
  accountGroup,
  opening,
  accounts,
  categories,
  months,
  years,
  nameOf,
  ruleTitle,
  tripName,
  recursName,
  onFilters,
  onAmountText,
  onClear,
  onSort,
  onGroupBy,
}: {
  // As in force: the amounts are those read from the fields.
  filters: Filters;
  amountText: AmountText;
  amountInvalid: { min: boolean; max: boolean };
  sort: SortKey;
  groupBy: GroupBy;
  // Whether grouping by account is offered: not with one account shown.
  accountGroup: boolean;
  // The accounts the screen opened on.
  opening: readonly string[];
  accounts: readonly string[];
  categories: readonly Category[];
  months: readonly string[];
  years: readonly string[];
  nameOf: (category: string | null) => string;
  // The title of the rule the rows are filtered on, when they are.
  ruleTitle: string | null;
  // The name of the trip the rows are filtered on, when they are.
  tripName: string | null;
  // The name of the cost of What recurs the rows are filtered on, when they are.
  recursName: string | null;
  onFilters: (filters: Filters) => void;
  onAmountText: (text: AmountText) => void;
  onClear: (key: FilterKey) => void;
  onSort: (sort: SortKey) => void;
  onGroupBy: (groupBy: GroupBy) => void;
}) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  // Amount filters are in the smallest unit, whatever the currency; shown as euros, as a
  // rule's amounts are.
  const money = (cents: number | null): string | null =>
    cents === null ? null : formatAmount(cents, "EUR");
  const day = (iso: string | null): string | null => (iso === null ? null : formatDate(iso));

  const chipLabel = (key: FilterKey): string => {
    switch (key) {
      case "rule":
        return tableCopy.chipRule(ruleTitle ?? rulesCopy.untitled);
      case "trip":
        return tableCopy.chipTrip(tripName ?? tripsCopy.untitled);
      case "recurs":
        return tableCopy.chipRecurs(
          recursName ?? recursCopy.untitled,
          filters.recurs?.year ?? null,
        );
      case "savings":
        return filters.savings === "into"
          ? tableCopy.chipIntoSavings
          : filters.savings === "out"
            ? tableCopy.chipOutOfSavings
            : tableCopy.chipSavings;
      case "accounts":
        return filters.accounts.length === 0
          ? tableCopy.anyAccount
          : tableCopy.chipAccount(filters.accounts.join(tableCopy.list));
      case "categories":
        return tableCopy.chipCategory(filters.categories.map(nameOf).join(tableCopy.list));
      case "how":
        return tableCopy.chipHow(filters.how.map((h) => HOWS[h]).join(tableCopy.list));
      case "oneOffs":
        return filters.oneOffs === "only" ? oneOffCopy.chipOnly : oneOffCopy.chipLeftOut;
      case "direction":
        return filters.direction === "in" ? tableCopy.moneyIn : tableCopy.moneyOut;
      case "dates": {
        const period = periodOf(filters.from, filters.to);
        return period?.kind === "month"
          ? tableCopy.chipMonth(formatMonth(period.month))
          : period?.kind === "year"
            ? tableCopy.chipYear(period.year)
            : tableCopy.chipRange(day(filters.from), day(filters.to));
      }
      case "amount":
        return tableCopy.chipAmount(money(filters.amountMin), money(filters.amountMax));
    }
  };

  // What a chip shows: its label, except that Own accounts among the categories is in the
  // quiet weight, as it is in the table.
  const chipContent = (key: FilterKey, label: string): ReactNode =>
    key === "categories" && filters.categories.includes(OWN_ACCOUNTS) ? (
      <>
        {tableCopy.chipCategory("")}
        {filters.categories.map((category, index) => (
          <Fragment key={category ?? ""}>
            {index === 0 ? null : tableCopy.list}
            {category === OWN_ACCOUNTS ? (
              <span className={styles.ownAccounts}>{nameOf(category)}</span>
            ) : (
              nameOf(category)
            )}
          </Fragment>
        ))}
      </>
    ) : (
      label
    );

  const active = activeFilters(filters, opening);

  return (
    <div className={styles.bar}>
      <label className={styles.label}>
        {tableCopy.search}
        <input
          type="search"
          className={controls.field}
          value={filters.search}
          onChange={(event) => onFilters({ ...filters, search: event.target.value })}
        />
      </label>

      <div className={styles.inline}>
        <button
          type="button"
          className={`${controls.button} ${controls.disclosure}`}
          aria-expanded={open}
          aria-controls={panelId}
          onClick={() => setOpen(!open)}
        >
          {tableCopy.filters}
        </button>
        {active.length === 0 ? null : (
          <ul className={styles.chips} aria-label={tableCopy.activeFilters}>
            {active.map((key) => {
              const label = chipLabel(key);
              return (
                <li key={key}>
                  <button
                    type="button"
                    className={`${controls.button} ${styles.chip}`}
                    aria-label={tableCopy.clearFilter(label)}
                    onClick={() => onClear(key)}
                  >
                    {chipContent(key, label)}
                    <span className={styles.clear} aria-hidden="true">
                      {tableCopy.clearMark}
                    </span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <FilterPanel
        id={panelId}
        open={open}
        filters={filters}
        amountText={amountText}
        amountInvalid={amountInvalid}
        sort={sort}
        groupBy={groupBy}
        accountGroup={accountGroup}
        accounts={accounts}
        categories={categories}
        months={months}
        years={years}
        onFilters={onFilters}
        onAmountText={onAmountText}
        onSort={onSort}
        onGroupBy={onGroupBy}
      />
    </div>
  );
}

// Search, the filters, the sort and the grouping. The filters fold away behind one button;
// whichever are on show as chips beside it, each cleared in one tap.
import type { Category } from "@money/shared";
import { useId, useState } from "react";

import { tableCopy } from "../copy.ts";
import { formatAmount, formatDate, formatMonth } from "../format.ts";
import controls from "../ui/controls.module.css";
import { activeFilters, periodOf, SORTS } from "./filters.ts";
import type { FilterKey, SortKey } from "./filters.ts";
import { FilterPanel, HOWS } from "./FilterPanel.tsx";
import type { AmountText } from "./FilterPanel.tsx";
import type { Filters, GroupBy } from "./query.ts";
import styles from "./Transactions.module.css";

const GROUPS: readonly GroupBy[] = ["none", "month", "year", "category", "counterparty", "account"];
const SORT_KEYS = Object.keys(SORTS) as SortKey[];

export function FilterBar({
  filters,
  amountText,
  amountInvalid,
  sort,
  groupBy,
  accounts,
  categories,
  months,
  years,
  nameOf,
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
  accounts: readonly string[];
  categories: readonly Category[];
  months: readonly string[];
  years: readonly string[];
  nameOf: (category: string | null) => string;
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
      case "accounts":
        return tableCopy.chipAccount(filters.accounts.join(tableCopy.list));
      case "categories":
        return tableCopy.chipCategory(filters.categories.map(nameOf).join(tableCopy.list));
      case "how":
        return tableCopy.chipHow(filters.how.map((h) => HOWS[h]).join(tableCopy.list));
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

  const active = activeFilters(filters);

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
                    {label}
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
        accounts={accounts}
        categories={categories}
        months={months}
        years={years}
        onFilters={onFilters}
        onAmountText={onAmountText}
      />

      <div className={styles.inline}>
        <label className={styles.label}>
          {tableCopy.sort}
          <select
            className={controls.select}
            value={sort}
            onChange={(event) => {
              const key = SORT_KEYS.find((k) => k === event.target.value);
              if (key === undefined) throw new Error("the sort control offered an unknown sort");
              onSort(key);
            }}
          >
            {SORT_KEYS.map((key) => (
              <option key={key} value={key}>
                {tableCopy.sorts[key]}
              </option>
            ))}
          </select>
        </label>
        <label className={styles.label}>
          {tableCopy.group}
          <select
            className={controls.select}
            value={groupBy}
            onChange={(event) => {
              const group = GROUPS.find((g) => g === event.target.value);
              if (group === undefined)
                throw new Error("the group control offered an unknown group");
              onGroupBy(group);
            }}
          >
            {GROUPS.map((g) => (
              <option key={g} value={g}>
                {tableCopy.groups[g]}
              </option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

// What folds away under the bar's button: the accounts, the sort and the grouping, then
// category, how it was set, one-offs, money in or out, a month, a year or from and to, and an
// amount range. Each is a native control, so it works by touch and by keyboard. The accounts
// are a list of ticks, Any account first.
import { UNCATEGORISED } from "@money/shared";
import type { Category } from "@money/shared";
import { useId } from "react";

import { CategoryOptions } from "../categories/CategoryOptions.tsx";
import { oneOffCopy, tableCopy } from "../copy.ts";
import { formatMonth } from "../format.ts";
import controls from "../ui/controls.module.css";
import { dateFilter, monthRange, periodOf, SORTS, tickedAccounts, yearRange } from "./filters.ts";
import type { SortKey } from "./filters.ts";
import { GROUP_BYS, OWN_ACCOUNTS } from "./query.ts";
import type { Filters, GroupBy } from "./query.ts";
import styles from "./Transactions.module.css";

// What the amount fields hold, as typed.
export type AmountText = { min: string; max: string };

const SORT_KEYS = Object.keys(SORTS) as SortKey[];

export const HOWS = {
  hand: tableCopy.howHand,
  rule: tableCopy.howRule,
  trip: tableCopy.howTrip,
  none: tableCopy.howNone,
} as const;

export function FilterPanel({
  id,
  open,
  filters,
  amountText,
  amountInvalid,
  sort,
  groupBy,
  accountGroup,
  accounts,
  categories,
  months,
  years,
  onFilters,
  onAmountText,
  onSort,
  onGroupBy,
}: {
  id: string;
  open: boolean;
  filters: Filters;
  amountText: AmountText;
  amountInvalid: { min: boolean; max: boolean };
  sort: SortKey;
  groupBy: GroupBy;
  accountGroup: boolean;
  accounts: readonly string[];
  categories: readonly Category[];
  months: readonly string[];
  years: readonly string[];
  onFilters: (filters: Filters) => void;
  onAmountText: (text: AmountText) => void;
  onSort: (sort: SortKey) => void;
  onGroupBy: (groupBy: GroupBy) => void;
}) {
  const fieldId = useId();
  const period = periodOf(filters.from, filters.to);
  const set = (change: Partial<Filters>): void => onFilters({ ...filters, ...change });
  const category = filters.categories[0];

  return (
    <div id={id} className={open ? styles.panel : styles.folded}>
      <fieldset className={styles.ticks}>
        <legend>{tableCopy.accounts}</legend>
        <label className={styles.tick}>
          <input
            type="checkbox"
            checked={filters.accounts.length === 0}
            onChange={() => set({ accounts: [] })}
          />
          {tableCopy.anyAccount}
        </label>
        {accounts.map((account) => (
          <label key={account} className={styles.tick}>
            <input
              type="checkbox"
              checked={filters.accounts.includes(account)}
              onChange={() =>
                set({ accounts: tickedAccounts(filters.accounts, account, accounts) })
              }
            />
            {account}
          </label>
        ))}
      </fieldset>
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
            const group = GROUP_BYS.find((g) => g === event.target.value);
            if (group === undefined) throw new Error("the group control offered an unknown group");
            onGroupBy(group);
          }}
        >
          {GROUP_BYS.filter((g) => g !== "account" || accountGroup).map((g) => (
            <option key={g} value={g}>
              {tableCopy.groups[g]}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.label}>
        {tableCopy.category}
        <select
          className={controls.select}
          value={category === undefined ? "" : (category ?? UNCATEGORISED)}
          onChange={(event) => {
            const value = event.target.value;
            set({ categories: value === "" ? [] : [value === UNCATEGORISED ? null : value] });
          }}
        >
          <option value="">{tableCopy.anyCategory}</option>
          <option value={UNCATEGORISED}>{tableCopy.uncategorised}</option>
          <option value={OWN_ACCOUNTS}>{tableCopy.ownAccounts}</option>
          <CategoryOptions categories={categories} />
        </select>
      </label>
      <label className={styles.label}>
        {tableCopy.how}
        <select
          className={controls.select}
          value={filters.how[0] ?? ""}
          onChange={(event) => {
            const value = event.target.value;
            set({ how: Object.hasOwn(HOWS, value) ? [value as keyof typeof HOWS] : [] });
          }}
        >
          <option value="">{tableCopy.anyHow}</option>
          {(Object.keys(HOWS) as (keyof typeof HOWS)[]).map((h) => (
            <option key={h} value={h}>
              {HOWS[h]}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.label}>
        {oneOffCopy.filter}
        <select
          className={controls.select}
          value={filters.oneOffs ?? ""}
          onChange={(event) => {
            const value = event.target.value;
            set({ oneOffs: value === "only" || value === "without" ? value : null });
          }}
        >
          <option value="">{oneOffCopy.any}</option>
          <option value="only">{oneOffCopy.only}</option>
          <option value="without">{oneOffCopy.leaveOut}</option>
        </select>
      </label>
      <label className={styles.label}>
        {tableCopy.direction}
        <select
          className={controls.select}
          value={filters.direction ?? ""}
          onChange={(event) => {
            const value = event.target.value;
            set({ direction: value === "in" || value === "out" ? value : null });
          }}
        >
          <option value="">{tableCopy.both}</option>
          <option value="in">{tableCopy.moneyIn}</option>
          <option value="out">{tableCopy.moneyOut}</option>
        </select>
      </label>
      <label className={styles.label}>
        {tableCopy.month}
        <select
          className={controls.select}
          value={period?.kind === "month" ? period.month : ""}
          onChange={(event) => {
            const value = event.target.value;
            set(value === "" ? { from: null, to: null } : monthRange(value));
          }}
        >
          <option value="">{tableCopy.chooseMonth}</option>
          {months.map((m) => (
            <option key={m} value={m}>
              {formatMonth(m)}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.label}>
        {tableCopy.year}
        <select
          className={controls.select}
          value={period?.kind === "year" ? period.year : ""}
          onChange={(event) => {
            const value = event.target.value;
            set(value === "" ? { from: null, to: null } : yearRange(value));
          }}
        >
          <option value="">{tableCopy.chooseYear}</option>
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.label}>
        {tableCopy.from}
        <input
          type="date"
          min="0001-01-01"
          max="9999-12-31"
          className={controls.field}
          value={filters.from ?? ""}
          onChange={(event) => set({ from: dateFilter(event.target.value) })}
        />
      </label>
      <label className={styles.label}>
        {tableCopy.to}
        <input
          type="date"
          min="0001-01-01"
          max="9999-12-31"
          className={controls.field}
          value={filters.to ?? ""}
          onChange={(event) => set({ to: dateFilter(event.target.value) })}
        />
      </label>
      {(["min", "max"] as const).map((end) => (
        <div key={end} className={styles.label}>
          <label htmlFor={`${fieldId}-${end}`}>
            {end === "min" ? tableCopy.amountFrom : tableCopy.amountTo}
          </label>
          <input
            id={`${fieldId}-${end}`}
            type="text"
            inputMode="decimal"
            className={controls.field}
            value={amountText[end]}
            aria-invalid={amountInvalid[end]}
            aria-describedby={amountInvalid[end] ? `${fieldId}-${end}-problem` : undefined}
            onChange={(event) => onAmountText({ ...amountText, [end]: event.target.value })}
          />
          {amountInvalid[end] ? (
            <p id={`${fieldId}-${end}-problem`} className={styles.problem}>
              {tableCopy.notAnAmount}
            </p>
          ) : null}
        </div>
      ))}
    </div>
  );
}

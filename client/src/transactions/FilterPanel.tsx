// The filters themselves, folded away under the bar's button: account, category, how it was
// set, money in or out, a month, a year or from and to, and an amount range. Each is a native
// control, so it works by touch and by keyboard.
import { UNCATEGORISED } from "@money/shared";
import type { Category } from "@money/shared";
import { useId } from "react";

import { tableCopy } from "../copy.ts";
import { formatMonth } from "../format.ts";
import controls from "../ui/controls.module.css";
import { dateFilter, monthRange, periodOf, yearRange } from "./filters.ts";
import type { Filters } from "./query.ts";
import styles from "./Transactions.module.css";

// What the amount fields hold, as typed.
export type AmountText = { min: string; max: string };

export const HOWS = {
  hand: tableCopy.howHand,
  rule: tableCopy.howRule,
  none: tableCopy.howNone,
} as const;

export function FilterPanel({
  id,
  open,
  filters,
  amountText,
  amountInvalid,
  accounts,
  categories,
  months,
  years,
  onFilters,
  onAmountText,
}: {
  id: string;
  open: boolean;
  filters: Filters;
  amountText: AmountText;
  amountInvalid: { min: boolean; max: boolean };
  accounts: readonly string[];
  categories: readonly Category[];
  months: readonly string[];
  years: readonly string[];
  onFilters: (filters: Filters) => void;
  onAmountText: (text: AmountText) => void;
}) {
  const fieldId = useId();
  const period = periodOf(filters.from, filters.to);
  const set = (change: Partial<Filters>): void => onFilters({ ...filters, ...change });
  const category = filters.categories[0];

  return (
    <div id={id} className={open ? styles.panel : styles.folded}>
      <label className={styles.label}>
        {tableCopy.account}
        <select
          className={controls.select}
          value={filters.accounts[0] ?? ""}
          onChange={(event) =>
            set({ accounts: event.target.value === "" ? [] : [event.target.value] })
          }
        >
          <option value="">{tableCopy.anyAccount}</option>
          {accounts.map((a) => (
            <option key={a} value={a}>
              {a}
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
          {categories.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
      </label>
      <label className={styles.label}>
        {tableCopy.how}
        <select
          className={controls.select}
          value={filters.how[0] ?? ""}
          onChange={(event) => {
            const value = event.target.value;
            set({ how: value === "hand" || value === "rule" || value === "none" ? [value] : [] });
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

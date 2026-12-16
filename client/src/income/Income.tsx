// Income over time: the lens's income group per month as bars, over its whole history, with
// the average as a dashed line and, when the income is flexible, the lowest month as a
// second. The lead gives the average; the readout under the chart the chosen month's income
// and its payments, which it opens in Transactions; the table under it each month per year.
// Whether one-offs are left out and the month chosen are kept for the next visit while the
// page lasts.
import { defaultAccountOf } from "@money/shared";
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import type { ScreenProps } from "../app/screen.ts";
import { Chart } from "../charts/Chart.tsx";
import { chartKeptOf } from "../charts/chosen.ts";
import { Legend } from "../charts/Legend.tsx";
import type { LegendMark } from "../charts/Legend.tsx";
import { Bars, References, Rings } from "../charts/Marks.tsx";
import { chartCopy, incomeCopy, oneOffCopy, totalsCopy } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import {
  formatMonth,
  formatMonthLong,
  formatMonthName,
  formatMonthShort,
  formatWholeEuros,
} from "../format.ts";
import { householdOf } from "../household.ts";
import { monthlySums } from "../totals/counting.ts";
import { leavesOutOneOffs } from "../totals/kept.ts";
import {
  addMonths,
  earliestMonth,
  lastComplete,
  monthsBetween,
  todayOf,
} from "../totals/months.ts";
import type { Month } from "../totals/months.ts";
import { keptForCell } from "../totals/opening.ts";
import { openingAccounts } from "../transactions/filters.ts";
import { viewKey } from "../transactions/remembered.ts";
import controls from "../ui/controls.module.css";
import { OneOffSwitch } from "../ui/OneOffSwitch.tsx";
import { useWide } from "../ui/wide.ts";
import {
  averageOf,
  calendarAverages,
  incomeCategories,
  incomeKey,
  incomeKind,
  incomeMonths,
  incomeOneOffs,
  incomeYears,
  lowestMonth,
  paymentsPerMonth,
  paymentsView,
} from "./income.ts";
import type { IncomeMonth } from "./income.ts";
import styles from "./Income.module.css";

// The width, in the screen's em, from which the table has its twelve months and the chart its
// laptop height, as Totals switches.
const WIDE_EM = 52;

// The chart's height in px, on a laptop and on a phone.
const HEIGHT = { wide: 320, narrow: 240 } as const;

const euros = (cents: number): string => formatWholeEuros(cents, { symbol: true });

// The small ring by an amount that holds a one-off, as the bar's.
const ring = (
  <svg className={styles.ring} aria-hidden="true" viewBox="0 0 12 12">
    <circle cx={6} cy={6} r={4.5} />
  </svg>
);

export function Income(props: ScreenProps) {
  const { store, lens, navigate, headingRef, memory } = props;
  // Today is read once, when the screen opens, as Totals reads it.
  const [today] = useState(() => todayOf(new Date()));
  const latest = lastComplete(today);
  const current = addMonths(latest, 1);

  const rows = useMemo(() => rowsOf(store, lens), [store, lens]);
  const earliest = useMemo(() => earliestMonth(rows.map((r) => r.transaction.date)), [rows]);
  const categories = store.data.categories.categories;
  const household = useMemo(() => householdOf(store.data), [store.data]);
  const opening = useMemo(
    () => openingAccounts(defaultAccountOf(store.data.preferences, lens)),
    [store.data.preferences, lens],
  );
  // From the lens's first month to the last complete one: the current month is in none.
  const shown = useMemo(
    () => (earliest === null ? [] : monthsBetween(earliest, latest)),
    [earliest, latest],
  );

  const screenRef = useRef<HTMLDivElement>(null);
  // Null until measured, before the first paint: nothing is drawn in the wrong view.
  const wide = useWide(screenRef, WIDE_EM);

  // Read once, as the screen opens: the switch and the month kept for the lens, or afresh.
  const [remembered] = useState(() => chartKeptOf(memory.recall(incomeKey(lens.key)), shown));
  // Off whenever the screen opens afresh.
  const [leaveOut, setLeaveOut] = useState(remembered?.leaveOut ?? false);
  // The month chosen; null is the latest, which is where the screen opens afresh.
  const [chosenMonth, setChosenMonth] = useState<Month | null>(remembered?.month ?? null);
  const chosenIndex = chosenMonth === null ? -1 : shown.indexOf(chosenMonth);
  const chosen = chosenIndex < 0 ? shown.length - 1 : chosenIndex;
  // Kept for the next visit, once there is a month to keep.
  const keptMonth = shown.length === 0 ? null : shown[chosen];
  useEffect(() => {
    if (keptMonth === null) return;
    memory.keep(incomeKey(lens.key), { leaveOut, month: keptMonth });
  }, [memory, lens.key, leaveOut, keptMonth]);

  // Offered only when the lens has a one-off, and in force only then.
  const hasOneOffs = useMemo(() => rows.some((r) => r.oneOff !== null), [rows]);
  const inForce = leavesOutOneOffs(leaveOut, rows);

  const monthly = useMemo(
    () => monthlySums({ rows, categories, months: shown, leaveOutOneOffs: inForce }),
    [rows, categories, shown, inForce],
  );
  const months = useMemo(() => incomeMonths(monthly), [monthly]);
  const cents = useMemo(() => months.map((m) => m.cents), [months]);

  // What the chart draws besides the bars: whether the income is steady, its average, its
  // lowest month, the dashed lines, and every value a mark draws, so the scale holds them all.
  // Worked out when the months change, not at each hover. Null with no month to chart.
  const drawn = useMemo(() => {
    if (months.length === 0) return null;
    const kind = incomeKind(cents);
    const flexible = kind === "flexible";
    const average = averageOf(months);
    const lowest = lowestMonth(months);
    const references = [
      { value: average, label: incomeCopy.average(euros(average)) },
      ...(flexible ? [{ value: lowest.cents, label: incomeCopy.lowest(euros(lowest.cents)) }] : []),
    ];
    const values = [...cents, ...references.map((r) => r.value)];
    return { kind, flexible, average, lowest, references, values };
  }, [months, cents]);

  // What a month's payments open in Transactions, and how many the filters there will show,
  // per month, so the readout and the table never disagree with it.
  const incomeIds = useMemo(() => incomeCategories(categories), [categories]);
  const viewOf = (month: Month) => paymentsView(incomeIds, month, inForce);
  const payments = useMemo(
    () =>
      shown.length === 0
        ? new Map<Month, number>()
        : paymentsPerMonth(rows, incomeIds, shown, inForce, household),
    [shown, rows, incomeIds, inForce, household],
  );
  const paymentsOf = (month: Month): number => {
    const n = payments.get(month);
    if (n === undefined) throw new Error("a month shown has no count of payments");
    return n;
  };

  const head = (
    <h1 ref={headingRef} tabIndex={-1}>
      {incomeCopy.title}
    </h1>
  );

  // The month's payments in Transactions, as a cell of Totals opens its own.
  const openPayments = (month: Month): void => {
    memory.keep(viewKey(lens.key), keptForCell(viewOf(month), opening));
    navigate({ screen: "transactions", rule: null }, { inPage: true });
  };

  // A month's amount in the table: `–` outside the history, a plain 0 for a month with no
  // payments, or a key that opens its payments, with a small ring while its one-off counts.
  const monthCell = (key: string, month: IncomeMonth | null, className?: string): ReactNode => {
    const classes = [styles.amount, className].filter((c) => c !== undefined).join(" ");
    if (month === null) {
      return (
        <td key={key} className={classes}>
          –
        </td>
      );
    }
    if (paymentsOf(month.month) === 0) {
      return (
        <td key={key} className={classes}>
          {formatWholeEuros(month.cents)}
        </td>
      );
    }
    const ringed = month.oneOff && !inForce;
    return (
      <td key={key} className={classes}>
        <button
          type="button"
          className={styles.open}
          aria-label={incomeCopy.cell(formatMonthLong(month.month), euros(month.cents))}
          onClick={() => {
            openPayments(month.month);
          }}
        >
          {ringed ? ring : null}
          {formatWholeEuros(month.cents)}
          {ringed ? <span className="visually-hidden">{incomeCopy.oneOffIncluded}</span> : null}
        </button>
      </td>
    );
  };

  // The chosen month in words: its name, its income and how many payments make it, and the
  // key that opens them.
  const readout = (): ReactNode => {
    const month = months[chosen];
    const n = paymentsOf(month.month);
    // Only the month and its figures are read out as they change; the key is after them.
    return (
      <div className={styles.readout}>
        <div className={styles.figures} aria-live="polite">
          <p className={styles.readoutMonth}>{formatMonthLong(month.month)}</p>
          <p className={styles.payments}>
            {n === 0 ? incomeCopy.noPayments : incomeCopy.payments(euros(month.cents), n)}
          </p>
        </div>
        {n > 0 ? (
          <button
            type="button"
            className={`${controls.button} ${styles.show}`}
            onClick={() => {
              openPayments(month.month);
            }}
          >
            {incomeCopy.show(n)}
          </button>
        ) : null}
      </div>
    );
  };

  const yearName = (year: string, soFar: boolean): ReactNode =>
    soFar ? (
      <>
        {year} <span className={styles.under}>{totalsCopy.soFar}</span>
      </>
    ) : (
      year
    );

  // On a laptop each year's twelve months and its average, with each calendar month's average
  // at the foot; on a phone each year's lowest month, average and highest.
  const yearsTable = (isWide: boolean): ReactNode => {
    const years = incomeYears(months, current);
    if (!isWide) {
      return (
        <div className={styles.panel}>
          <table className={styles.table}>
            <thead>
              <tr>
                <th scope="col" className={styles.name}>
                  {incomeCopy.year}
                </th>
                <th scope="col" className={styles.amount}>
                  {incomeCopy.lowestHead}
                </th>
                <th scope="col" className={styles.amount}>
                  {incomeCopy.averageHead}
                </th>
                <th scope="col" className={styles.amount}>
                  {incomeCopy.highestHead}
                </th>
              </tr>
            </thead>
            <tbody>
              {years.map((year) => (
                <tr key={year.year}>
                  <th scope="row" className={styles.name}>
                    {yearName(year.year, year.soFar)}
                  </th>
                  {monthCell("lowest", year.lowest)}
                  <td className={styles.amount}>{formatWholeEuros(year.average)}</td>
                  <td className={styles.amount}>{formatWholeEuros(year.highest.cents)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      );
    }
    const first = years[0].year;
    const calendar = calendarAverages(months);
    return (
      <div className={styles.panel}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col" className={styles.name}>
                {incomeCopy.year}
              </th>
              {calendar.map((_, i) => (
                <th key={i} scope="col" className={styles.amount}>
                  {formatMonthShort(`${first}-${String(i + 1).padStart(2, "0")}`)}
                </th>
              ))}
              <th scope="col" className={`${styles.amount} ${styles.first}`}>
                {incomeCopy.averageHead}
              </th>
            </tr>
          </thead>
          <tbody>
            {years.map((year) => (
              <tr key={year.year}>
                <th scope="row" className={styles.name}>
                  {yearName(year.year, year.soFar)}
                </th>
                {year.cells.map((cell, i) => monthCell(String(i), cell))}
                <td className={`${styles.amount} ${styles.first}`}>
                  {formatWholeEuros(year.average)}
                </td>
              </tr>
            ))}
          </tbody>
          <tfoot className={styles.foot}>
            <tr>
              <th scope="row" className={styles.name}>
                {incomeCopy.averageHead}
              </th>
              {calendar.map((average, i) => (
                <td key={i} className={styles.amount}>
                  {average === null ? "–" : formatWholeEuros(average)}
                </td>
              ))}
              <td className={`${styles.amount} ${styles.first}`}>
                {formatWholeEuros(averageOf(months))}
              </td>
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  const body = (): ReactNode => {
    if (wide === null) return null;
    if (rows.length === 0) return <p className={styles.line}>{totalsCopy.empty}</p>;
    if (shown.length === 0) {
      return <p className={styles.line}>{chartCopy.nothingYet(formatMonthName(current))}</p>;
    }
    if (drawn === null) throw new Error("months shown have nothing drawn");
    const { kind, flexible, average, lowest, references, values } = drawn;
    const title = incomeCopy.lead(euros(average), months.length);
    const explain = incomeCopy.explain(
      chartCopy.lensName(lens.members),
      formatMonth(shown[0]),
      formatMonth(shown[shown.length - 1]),
    );

    // Rings only while one-offs are counted, at the top of each month's bar that holds one.
    const rings = inForce
      ? []
      : months.flatMap((m, index) => (m.oneOff ? [{ index, value: m.cents }] : []));

    const legend: { mark: LegendMark; label: string }[] = [
      { mark: "bar-in", label: incomeCopy.income },
      { mark: "dashed", label: incomeCopy.averageMark },
      ...(flexible ? [{ mark: "dashed" as const, label: incomeCopy.lowestMark }] : []),
      ...(rings.length > 0 ? [{ mark: "ring" as const, label: chartCopy.oneOff }] : []),
    ];
    const oneOffs = incomeOneOffs(monthly);

    return (
      <>
        <div className={styles.intro}>
          <p className={styles.lead}>{title}</p>
          {flexible ? (
            <p className={styles.line}>
              {incomeCopy.lowestLine(euros(lowest.cents), formatMonthLong(lowest.month))}
            </p>
          ) : null}
          <p className={styles.hint}>
            {kind === "steady" ? `${explain} ${incomeCopy.steady}` : explain}
          </p>
        </div>

        {hasOneOffs ? <OneOffSwitch on={leaveOut} onChange={setLeaveOut} /> : null}

        <div className={styles.chartPanel}>
          <Legend items={legend} />
          <Chart
            title={title}
            months={shown}
            values={values}
            height={wide ? HEIGHT.wide : HEIGHT.narrow}
            narrow={!wide}
            chosen={chosen}
            onChoose={(index) => {
              setChosenMonth(shown[index]);
            }}
          >
            {(scales) => (
              <>
                <Bars scales={scales} values={cents} tone="in" />
                <References scales={scales} lines={references} />
                <Rings scales={scales} points={rings} tone="in" />
              </>
            )}
          </Chart>
          {readout()}
        </div>

        {monthly.hasUncategorised ? (
          <p className={styles.hint}>{totalsCopy.uncategorisedNote}</p>
        ) : null}
        {monthly.otherCurrencies > 0 ? (
          <p className={styles.hint}>{totalsCopy.otherCurrencies(monthly.otherCurrencies)}</p>
        ) : null}

        {yearsTable(wide)}

        <p className={styles.hint}>{chartCopy.currentLeftOut(formatMonthName(current))}</p>
        {oneOffs > 0 ? (
          <p className={styles.hint}>
            {inForce ? oneOffCopy.leavingOut(oneOffs) : oneOffCopy.holds(oneOffs)}
          </p>
        ) : null}
      </>
    );
  };

  return (
    <div ref={screenRef} className={styles.screen}>
      {head}
      {body()}
    </div>
  );
}

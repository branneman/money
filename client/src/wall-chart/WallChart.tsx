// The wall chart: what came in and what went out each month, over the lens's whole history,
// each as the average of the twelve months up to it over the faint line of each month on its
// own. The finding leads; the readout under the chart gives the chosen month's numbers, and
// the table under it each calendar year's. A year's name opens Totals on it. Whether one-offs
// are left out and the month chosen are kept for the next visit while the page lasts.
import { useEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import type { ScreenProps } from "../app/screen.ts";
import { Chart } from "../charts/Chart.tsx";
import { chartKeptOf } from "../charts/chosen.ts";
import { Legend } from "../charts/Legend.tsx";
import type { LegendMark } from "../charts/Legend.tsx";
import { DirectLabels, Line, Rings } from "../charts/Marks.tsx";
import { chartCopy, oneOffCopy, totalsCopy, wallCopy } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import {
  formatCount,
  formatMonth,
  formatMonthLong,
  formatMonthName,
  formatMonthShort,
  formatWholeEuros,
} from "../format.ts";
import { monthlySums } from "../totals/counting.ts";
import { leavesOutOneOffs, totalsKey } from "../totals/kept.ts";
import {
  addMonths,
  earliestMonth,
  lastComplete,
  monthsBetween,
  todayOf,
} from "../totals/months.ts";
import type { Month } from "../totals/months.ts";
import { OneOffSwitch } from "../ui/OneOffSwitch.tsx";
import { useWide } from "../ui/wide.ts";
import {
  readoutOneOffs,
  totalsForYear,
  wallAll,
  wallAverages,
  wallFinding,
  wallKey,
  wallMonths,
  wallOneOffs,
  wallYears,
} from "./wall.ts";
import type { WallYear } from "./wall.ts";
import styles from "./WallChart.module.css";

// The width, in the screen's em, from which the table has all its columns and the chart its
// laptop height, as Totals switches.
const WIDE_EM = 52;

// The chart's height in px, on a laptop and on a phone.
const HEIGHT = { wide: 320, narrow: 240 } as const;

// The lines' names at their right ends, which the chart leaves room for.
const DIRECT_LABELS = [wallCopy.cameIn, wallCopy.wentOut] as const;

// An amount in the tables and the readout: whole euros, `–` for none.
const euros = (cents: number | null): string => (cents === null ? "–" : formatWholeEuros(cents));

// The points of a line that hold a one-off: each month once, at its own value.
const ringsOn = (indices: readonly number[], values: readonly number[]) =>
  [...new Set(indices)].map((index) => ({ index, value: values[index] }));

export function WallChart(props: ScreenProps) {
  const { store, lens, navigate, headingRef, memory } = props;
  // Today is read once, when the screen opens, as Totals reads it.
  const [today] = useState(() => todayOf(new Date()));
  const latest = lastComplete(today);
  const current = addMonths(latest, 1);

  const rows = useMemo(() => rowsOf(store, lens), [store, lens]);
  const earliest = useMemo(() => earliestMonth(rows.map((r) => r.transaction.date)), [rows]);
  const categories = store.data.categories.categories;
  // From the lens's first month to the last complete one: the current month is in none.
  const months = useMemo(
    () => (earliest === null ? [] : monthsBetween(earliest, latest)),
    [earliest, latest],
  );

  const screenRef = useRef<HTMLDivElement>(null);
  // Null until measured, before the first paint: nothing is drawn in the wrong view.
  const wide = useWide(screenRef, WIDE_EM);

  // Read once, as the screen opens: the switch and the month kept for the lens, or afresh.
  const [remembered] = useState(() => chartKeptOf(memory.recall(wallKey(lens.key)), months));
  // Off whenever the screen opens afresh.
  const [leaveOut, setLeaveOut] = useState(remembered?.leaveOut ?? false);
  // The month chosen; null is the latest, which is where the screen opens afresh.
  const [chosenMonth, setChosenMonth] = useState<Month | null>(remembered?.month ?? null);
  const chosenIndex = chosenMonth === null ? -1 : months.indexOf(chosenMonth);
  const chosen = chosenIndex < 0 ? months.length - 1 : chosenIndex;
  // Kept for the next visit, once there is a month to keep.
  const keptMonth = months.length === 0 ? null : months[chosen];
  useEffect(() => {
    if (keptMonth === null) return;
    memory.keep(wallKey(lens.key), { leaveOut, month: keptMonth });
  }, [memory, lens.key, leaveOut, keptMonth]);

  // Offered only when the lens has a one-off, and in force only then.
  const hasOneOffs = useMemo(() => rows.some((r) => r.oneOff !== null), [rows]);
  const inForce = leavesOutOneOffs(leaveOut, rows);

  const monthly = useMemo(
    () => monthlySums({ rows, categories, months, leaveOutOneOffs: inForce }),
    [rows, categories, months, inForce],
  );
  const wall = useMemo(() => wallMonths(monthly), [monthly]);
  const averages = useMemo(() => wallAverages(wall), [wall]);
  const oneOffs = useMemo(() => wallOneOffs(monthly.oneOffs, months), [monthly, months]);

  const cameIn = useMemo(() => wall.map((m) => m.cameIn), [wall]);
  const wentOut = useMemo(() => wall.map((m) => m.wentOut), [wall]);
  // Every value a mark draws, so the scale holds them all.
  const values = useMemo(
    () => [
      ...cameIn,
      ...wentOut,
      ...(averages === null ? [] : [...averages.cameIn, ...averages.wentOut]),
    ],
    [cameIn, wentOut, averages],
  );

  const head = (
    <h1 ref={headingRef} tabIndex={-1}>
      {wallCopy.title}
    </h1>
  );

  // The chosen month in words: its name, its numbers over twelve months and on its own, and,
  // while they are counted, its one-offs.
  const readout = (): ReactNode => {
    const month = wall[chosen];
    const averagedIn = averages === null ? null : averages.cameIn[chosen];
    const averagedOut = averages === null ? null : averages.wentOut[chosen];
    const averagedKept =
      averagedIn === null || averagedOut === null ? null : averagedIn - averagedOut;
    const { shown, more } = readoutOneOffs(oneOffs, chosen);
    const row = (name: string, twelve: number | null, alone: number): ReactNode => (
      <tr>
        <th scope="row" className={styles.readoutName}>
          {name}
        </th>
        <td className={styles.readoutAmount}>{euros(twelve)}</td>
        <td className={styles.readoutAmount}>{euros(alone)}</td>
      </tr>
    );
    return (
      <div className={styles.readout} aria-live="polite">
        <p className={styles.readoutMonth}>{formatMonthLong(month.month)}</p>
        <table className={styles.readoutTable}>
          <thead>
            <tr>
              <td />
              <th scope="col" className={styles.readoutAmount}>
                {wallCopy.twelveMonths}
              </th>
              <th scope="col" className={styles.readoutAmount}>
                {wallCopy.thisMonth}
              </th>
            </tr>
          </thead>
          <tbody>
            {row(wallCopy.cameIn, averagedIn, month.cameIn)}
            {row(wallCopy.wentOut, averagedOut, month.wentOut)}
            {row(wallCopy.kept, averagedKept, month.cameIn - month.wentOut)}
          </tbody>
        </table>
        {inForce || shown.length === 0 ? null : (
          <ul className={styles.oneOffs}>
            {shown.map((o, i) => (
              <li key={i}>
                {wallCopy.oneOff(o.name, formatWholeEuros(o.cents, { symbol: true }))}
              </li>
            ))}
            {more > 0 ? <li>{wallCopy.more(more)}</li> : null}
          </ul>
        )}
      </div>
    );
  };

  // A year's months: all twelve, the one, or the first to the last; the current year so far.
  const monthsOf = (year: WallYear): ReactNode => {
    const words =
      year.count === 12
        ? wallCopy.wholeYear
        : year.count === 1
          ? formatMonthShort(year.first)
          : totalsCopy.span(formatMonthShort(year.first), formatMonthShort(year.last));
    return year.soFar ? (
      <>
        {words} <span className={styles.under}>{totalsCopy.soFar}</span>
      </>
    ) : (
      words
    );
  };

  const openYear = (year: string, isWide: boolean): void => {
    memory.keep(totalsKey(lens.key), totalsForYear(year, latest, isWide, inForce));
    navigate({ screen: "totals" }, { inPage: true });
  };

  const yearsTable = (isWide: boolean): ReactNode => {
    const years = wallYears(wall, current);
    const all = wallAll(wall);
    return (
      <div className={styles.panel}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col" className={styles.name}>
                {wallCopy.year}
              </th>
              {isWide ? (
                <th scope="col" className={styles.amount}>
                  {wallCopy.months}
                </th>
              ) : null}
              <th scope="col" className={styles.amount}>
                {wallCopy.cameIn}
              </th>
              <th scope="col" className={styles.amount}>
                {wallCopy.wentOut}
              </th>
              <th scope="col" className={styles.amount}>
                {wallCopy.kept}
              </th>
              {isWide ? (
                <th scope="col" className={styles.amount}>
                  {wallCopy.keptPerMonth}
                </th>
              ) : null}
            </tr>
          </thead>
          <tbody>
            {years.map((year) => (
              <tr key={year.year}>
                <th scope="row" className={styles.name}>
                  <button
                    type="button"
                    className={styles.yearKey}
                    onClick={() => {
                      openYear(year.year, isWide);
                    }}
                  >
                    {year.year}
                    <span className="visually-hidden">{wallCopy.inTotals}</span>
                  </button>
                </th>
                {isWide ? <td className={styles.amount}>{monthsOf(year)}</td> : null}
                <td className={styles.amount}>{euros(year.cameIn)}</td>
                <td className={styles.amount}>{euros(year.wentOut)}</td>
                <td className={styles.amount}>{euros(year.kept)}</td>
                {isWide ? <td className={styles.amount}>{euros(year.keptPerMonth)}</td> : null}
              </tr>
            ))}
          </tbody>
          <tfoot className={styles.foot}>
            <tr>
              <th scope="row" className={styles.name}>
                {wallCopy.all}
              </th>
              {isWide ? <td className={styles.amount}>{formatCount(all.count)}</td> : null}
              <td className={styles.amount}>{euros(all.cameIn)}</td>
              <td className={styles.amount}>{euros(all.wentOut)}</td>
              <td className={styles.amount}>{euros(all.kept)}</td>
              {isWide ? <td className={styles.amount}>{euros(all.keptPerMonth)}</td> : null}
            </tr>
          </tfoot>
        </table>
      </div>
    );
  };

  const body = (): ReactNode => {
    if (wide === null) return null;
    if (rows.length === 0) return <p className={styles.line}>{totalsCopy.empty}</p>;
    if (months.length === 0) {
      return <p className={styles.line}>{chartCopy.nothingYet(formatMonthName(current))}</p>;
    }
    const finding = wallFinding(wall, averages);
    const title = wallCopy.finding(
      finding.averaged,
      finding.more,
      finding.since === null ? null : formatMonthLong(finding.since),
    );
    const lensName = chartCopy.lensName(lens.members);
    const first = formatMonth(months[0]);
    const last = formatMonth(months[months.length - 1]);
    const explain =
      averages === null
        ? wallCopy.explainShort(lensName, first, last, months.length)
        : wallCopy.explain(lensName, first, last);

    // Rings only while one-offs are counted, on the monthly point of the line each is on.
    const ringsIn = inForce
      ? []
      : ringsOn(
          oneOffs.filter((o) => o.line === "in").map((o) => o.index),
          cameIn,
        );
    const ringsOut = inForce
      ? []
      : ringsOn(
          oneOffs.filter((o) => o.line === "out").map((o) => o.index),
          wentOut,
        );
    const ringed = ringsIn.length + ringsOut.length > 0;

    // The lines at full weight: the averages, or the months themselves without them.
    const fullIn = averages === null ? cameIn : averages.cameIn;
    const fullOut = averages === null ? wentOut : averages.wentOut;
    const lastIn = fullIn[fullIn.length - 1];
    const lastOut = fullOut[fullOut.length - 1];
    if (lastIn === null || lastOut === null) throw new Error("the latest month has no average");

    const legend: { mark: LegendMark; label: string }[] = [
      { mark: "line-in", label: wallCopy.cameIn },
      { mark: "line-out", label: wallCopy.wentOut },
      ...(averages === null ? [] : [{ mark: "faint" as const, label: chartCopy.eachMonth }]),
      ...(ringed ? [{ mark: "ring" as const, label: chartCopy.oneOff }] : []),
    ];

    return (
      <>
        <div className={styles.intro}>
          <p className={styles.lead}>{title}</p>
          <p className={styles.hint}>{explain}</p>
        </div>

        {hasOneOffs ? <OneOffSwitch on={leaveOut} onChange={setLeaveOut} /> : null}

        <div className={styles.chartPanel}>
          <Legend items={legend} />
          <Chart
            title={title}
            months={months}
            values={values}
            height={wide ? HEIGHT.wide : HEIGHT.narrow}
            narrow={!wide}
            chosen={chosen}
            onChoose={(index) => {
              setChosenMonth(months[index]);
            }}
            directLabels={DIRECT_LABELS}
          >
            {(scales) => (
              <>
                {averages === null ? (
                  <>
                    <Line scales={scales} values={cameIn} tone="in" />
                    <Line scales={scales} values={wentOut} tone="out" />
                  </>
                ) : (
                  <>
                    <Line scales={scales} values={cameIn} tone="in" faint />
                    <Line scales={scales} values={wentOut} tone="out" faint />
                    <Line scales={scales} values={averages.cameIn} tone="in" />
                    <Line scales={scales} values={averages.wentOut} tone="out" />
                  </>
                )}
                <Rings scales={scales} points={ringsIn} tone="in" />
                <Rings scales={scales} points={ringsOut} tone="out" />
                <DirectLabels
                  scales={scales}
                  labels={[
                    { text: DIRECT_LABELS[0], value: lastIn, tone: "in" },
                    { text: DIRECT_LABELS[1], value: lastOut, tone: "out" },
                  ]}
                />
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
        {monthly.oneOffs.length > 0 ? (
          <p className={styles.hint}>
            {inForce
              ? oneOffCopy.leavingOut(monthly.oneOffs.length)
              : oneOffCopy.holds(monthly.oneOffs.length)}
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

// A cost on the list read, in the panel beside the list on a laptop and in the sheet on a phone:
// what it comes to and why, its years or its payments, what it is based on and the tick. Reading
// only for now: what changes it is drawn and does not act yet.
import { identityOf } from "@money/shared";
import type { RecurringCost } from "@money/shared";

import { recursCopy } from "../copy.ts";
import { formatAmount, formatDate, formatMonthLong } from "../format.ts";
import type { Side } from "../rules/RulePanel.tsx";
import controls from "../ui/controls.module.css";
import type { CostLine } from "./list.ts";
import { perYear } from "./series.ts";
import { euros, whyWords } from "./words.ts";
import styles from "./WhatRecurs.module.css";

// More than a page of payments is cut.
const SHOWN = 50;

type Choice = { basis: RecurringCost["basis"]; label: string };

// The bases a cost offers, as radios.
const choicesOf = (line: CostLine): Choice[] => {
  const own = { basis: "own" as const, label: recursCopy.basisOwnChoice };
  if ("hand" in line.cost.of) return [own];
  if ("series" in line.cost.of) {
    const perYearNow = line.series === null ? 0 : perYear(line.series.rhythm);
    return [
      { basis: "latest", label: recursCopy.basisLatest(perYearNow) },
      { basis: "last-12", label: recursCopy.basisLast12 },
      own,
    ];
  }
  return [
    { basis: "average", label: recursCopy.basisAverage },
    { basis: "last-12", label: recursCopy.basisLast12 },
    own,
  ];
};

const placeOf = (line: CostLine): string =>
  "hand" in line.cost.of
    ? recursCopy.placeHand
    : "series" in line.cost.of
      ? recursCopy.placeSeries
      : recursCopy.placeCategory;

function CostBody({ line, now }: { line: CostLine; now: Date }) {
  const { cost, series, years } = line;
  const change = series?.change ?? null;
  return (
    <>
      <p className={styles.line}>{whyWords(line)}</p>
      {years === null || years.years.length === 0 ? null : (
        <table className={styles.years}>
          <thead>
            <tr>
              <th>{recursCopy.yearCol}</th>
              <th className={styles.number}>{recursCopy.costCol}</th>
              <th className={styles.number}>{recursCopy.paymentsCol}</th>
            </tr>
          </thead>
          <tbody>
            {[...years.years]
              .sort((a, b) => a.year - b.year)
              .map((year) => (
                <tr key={year.year} className={year.year === now.getFullYear() ? styles.muted : ""}>
                  <th scope="row">
                    {year.year === now.getFullYear() ? recursCopy.soFar(year.year) : year.year}
                  </th>
                  <td className={styles.number}>{euros(year.cents)}</td>
                  <td className={styles.number}>{year.count}</td>
                </tr>
              ))}
          </tbody>
        </table>
      )}
      {years === null || years.leftOutSeries === 0 ? null : (
        <p className={styles.hint}>{recursCopy.leavesOut(years.leftOutSeries)}</p>
      )}
      {series === null ? null : (
        <div className={styles.part}>
          <h3 className={styles.subheading}>{recursCopy.paymentsTitle}</h3>
          {change === null ? null : (
            <p className={styles.line}>
              {recursCopy.change(
                formatAmount(-series.latest.transaction.amount, "EUR"),
                formatMonthLong(change.at.transaction.date.slice(0, 7)),
                formatAmount(change.before, "EUR"),
              )}
            </p>
          )}
          <ul className={styles.payments}>
            {[...series.payments]
              .reverse()
              .slice(0, SHOWN)
              .map(({ transaction }) => (
                <li key={identityOf(transaction)} className={styles.payment}>
                  <span>{formatDate(transaction.date)}</span>
                  <span className={styles.number}>
                    {formatAmount(-transaction.amount, transaction.currency)}
                  </span>
                </li>
              ))}
          </ul>
        </div>
      )}
      <fieldset className={styles.basis}>
        <legend className={styles.subheading}>{recursCopy.basedOn}</legend>
        {choicesOf(line).map((choice) => (
          <label key={choice.basis} className={styles.choice}>
            <input
              type="radio"
              name={`basis-${cost.id}`}
              checked={cost.basis === choice.basis}
              disabled
              readOnly
            />
            {choice.label}
          </label>
        ))}
      </fieldset>
      <label className={styles.choice}>
        <input type="checkbox" checked={cost.save} disabled readOnly />
        {recursCopy.saveForIt}
      </label>
      <div className={styles.actions}>
        <button type="button" className={controls.button} disabled>
          {recursCopy.rename}
        </button>
        <button type="button" className={controls.button} disabled>
          {recursCopy.remove}
        </button>
      </div>
    </>
  );
}

// A cost read: where it belongs, its name and what the panel or the sheet holds.
export const costSide = (line: CostLine, now: Date): Side => ({
  place: placeOf(line),
  title: line.cost.name,
  actions: null,
  body: <CostBody key={line.cost.id} line={line} now={now} />,
  shows: line.cost.id,
  cancel: null,
});

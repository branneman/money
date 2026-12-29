// A cost on the list read, in the panel beside the list on a laptop and in the sheet on a phone:
// what it comes to and why, its years or its payments, what it is based on and the tick, and
// what changes it: the basis, an amount of its own, Rename and Remove from What recurs. Each
// saves through the screen, which says how it went.
import { identityOf } from "@money/shared";
import type { RecurringCost, Rhythm } from "@money/shared";
import { RHYTHMS } from "@money/shared";
import { useId, useState } from "react";

import { recursCopy } from "../copy.ts";
import { formatAmount, formatDate, formatMonthLong } from "../format.ts";
import type { Side } from "../rules/RulePanel.tsx";
import { FieldProblem } from "../rules/FieldProblem.tsx";
import controls from "../ui/controls.module.css";
import sheet from "../ui/Sheet.module.css";
import { formOfOwn, nameProblem, ownProblems } from "./editing.ts";
import type { OwnForm } from "./editing.ts";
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

// What the panel can do to a cost: each saves through the screen and says whether it did.
export type CostActions = {
  busy: boolean;
  // Whether the last save of this cost was held back by the other person's newer version.
  again: boolean;
  onTick: (line: CostLine) => void;
  onBasis: (line: CostLine, basis: "latest" | "last-12" | "average") => void;
  onOwn: (line: CostLine, form: OwnForm) => Promise<boolean>;
  onRename: (line: CostLine, name: string) => Promise<boolean>;
  onRemove: (line: CostLine) => void;
  // Opens Transactions on the cost's payments, or on one year of a category.
  onShowPayments: (line: CostLine, year?: number) => void;
};

const initialOwn = (line: CostLine): OwnForm => {
  if (line.cost.own !== undefined) return formOfOwn(line.cost.own);
  const latest = line.series?.latest.transaction.amount;
  return {
    amount: latest === undefined ? "" : (-latest / 100).toFixed(2),
    rhythm: line.series?.rhythm ?? "yearly",
    from: "",
  };
};

// The amount of their own, its fields and the key that saves it.
function OwnFields({ line, actions }: { line: CostLine; actions: CostActions }) {
  const id = useId();
  const [form, setForm] = useState(() => initialOwn(line));
  const [tried, setTried] = useState(false);
  const found = ownProblems(form);
  const problems = tried ? found : {};
  const set = (changes: Partial<OwnForm>): void => setForm({ ...form, ...changes });
  return (
    <div className={styles.ownFields}>
      <div className={sheet.label}>
        <label htmlFor={`${id}-amount`}>{recursCopy.amount}</label>
        <input
          id={`${id}-amount`}
          type="text"
          inputMode="decimal"
          className={controls.field}
          value={form.amount}
          placeholder={recursCopy.amountHint}
          aria-invalid={problems.amount !== undefined}
          aria-describedby={problems.amount === undefined ? undefined : `${id}-amount-problem`}
          onChange={(event) => set({ amount: event.target.value })}
        />
        <FieldProblem id={`${id}-amount-problem`} text={problems.amount} />
      </div>
      <div className={sheet.label}>
        <label htmlFor={`${id}-rhythm`}>{recursCopy.paidLabel}</label>
        <select
          id={`${id}-rhythm`}
          className={controls.select}
          value={form.rhythm}
          onChange={(event) => {
            const rhythm = RHYTHMS.find((r) => r === event.target.value);
            if (rhythm === undefined) throw new Error("the select offered an unknown rhythm");
            set({ rhythm });
          }}
        >
          {RHYTHMS.map((rhythm: Rhythm) => (
            <option key={rhythm} value={rhythm}>
              {recursCopy.rhythmLead[rhythm]}
            </option>
          ))}
        </select>
      </div>
      <div className={sheet.label}>
        <label htmlFor={`${id}-from`}>{recursCopy.from}</label>
        <input
          id={`${id}-from`}
          type="text"
          className={controls.field}
          value={form.from}
          placeholder={recursCopy.fromHint}
          aria-invalid={problems.from !== undefined}
          aria-describedby={problems.from === undefined ? undefined : `${id}-from-problem`}
          onChange={(event) => set({ from: event.target.value })}
        />
        <FieldProblem id={`${id}-from-problem`} text={problems.from} />
      </div>
      <div className={styles.actions}>
        <button
          type="button"
          className={`${controls.button} ${controls.primary}`}
          disabled={actions.busy}
          onClick={() => {
            setTried(true);
            if (Object.keys(found).length === 0) void actions.onOwn(line, form);
          }}
        >
          {actions.again ? recursCopy.applyAgain : recursCopy.save}
        </button>
      </div>
      {actions.again ? <p className={styles.hint}>{recursCopy.theirsEdit}</p> : null}
    </div>
  );
}

// Based on, as radios; an amount of their own opens its fields.
function BasisChoice({ line, actions }: { line: CostLine; actions: CostActions }) {
  const { cost } = line;
  const [ownOpen, setOwnOpen] = useState(cost.basis === "own");
  const chosen = ownOpen ? "own" : cost.basis;
  return (
    <>
      <fieldset className={styles.basis}>
        <legend className={styles.subheading}>{recursCopy.basedOn}</legend>
        {choicesOf(line).map((choice) => (
          <label key={choice.basis} className={styles.choice}>
            <input
              type="radio"
              name={`basis-${cost.id}`}
              checked={chosen === choice.basis}
              disabled={actions.busy}
              onChange={() => {
                if (choice.basis === "own") {
                  setOwnOpen(true);
                  return;
                }
                setOwnOpen(false);
                if (choice.basis !== cost.basis) actions.onBasis(line, choice.basis);
              }}
            />
            {choice.label}
          </label>
        ))}
      </fieldset>
      {ownOpen ? <OwnFields key={cost.id} line={line} actions={actions} /> : null}
    </>
  );
}

// Rename, and Remove from What recurs.
function Changes({ line, actions }: { line: CostLine; actions: CostActions }) {
  const id = useId();
  const [name, setName] = useState<string | null>(null);
  const problem = name === null ? null : nameProblem(name);
  const [tried, setTried] = useState(false);
  const close = (): void => {
    setName(null);
    setTried(false);
  };
  if (name !== null) {
    return (
      <div className={styles.renameBlock}>
        <div className={sheet.label}>
          <label htmlFor={`${id}-name`}>{recursCopy.name}</label>
          <input
            id={`${id}-name`}
            type="text"
            className={controls.field}
            value={name}
            maxLength={200}
            autoFocus
            aria-invalid={tried && problem !== null}
            aria-describedby={tried && problem !== null ? `${id}-name-problem` : undefined}
            onChange={(event) => setName(event.target.value)}
            onKeyDown={(event) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              event.stopPropagation();
              close();
            }}
          />
          <FieldProblem
            id={`${id}-name-problem`}
            text={tried ? (problem ?? undefined) : undefined}
          />
        </div>
        <div className={styles.actions}>
          <button
            type="button"
            className={`${controls.button} ${controls.primary}`}
            disabled={actions.busy}
            onClick={() => {
              setTried(true);
              if (problem !== null) return;
              void actions.onRename(line, name).then((saved) => {
                if (saved) close();
              });
            }}
          >
            {actions.again ? recursCopy.applyAgain : recursCopy.save}
          </button>
          <button type="button" className={controls.button} onClick={close}>
            {recursCopy.cancel}
          </button>
        </div>
      </div>
    );
  }
  return (
    <div className={styles.actions}>
      <button
        type="button"
        className={controls.button}
        disabled={actions.busy}
        onClick={() => setName(line.cost.name)}
      >
        {recursCopy.rename}
      </button>
      <button
        type="button"
        className={controls.button}
        disabled={actions.busy}
        onClick={() => actions.onRemove(line)}
      >
        {recursCopy.remove}
      </button>
    </div>
  );
}

function CostBody({ line, actions }: { line: CostLine; actions: CostActions }) {
  const { cost, series, years } = line;
  const change = series?.change ?? null;
  return (
    <>
      <p className={styles.line}>{whyWords(line)}</p>
      {years === null || (years.years.length === 0 && years.soFar === null) ? null : (
        <table className={styles.years}>
          <thead>
            <tr>
              <th>{recursCopy.yearCol}</th>
              <th className={styles.number}>{recursCopy.costCol}</th>
              <th className={styles.number}>{recursCopy.paymentsCol}</th>
              <td />
            </tr>
          </thead>
          <tbody>
            {[
              ...[...years.years]
                .sort((a, b) => a.year - b.year)
                .map((year) => ({ ...year, so: false })),
              ...(years.soFar === null ? [] : [{ ...years.soFar, so: true }]),
            ].map((year) => (
              <tr key={year.year} className={year.so ? styles.muted : ""}>
                <th scope="row">{year.so ? recursCopy.soFar(year.year) : year.year}</th>
                <td className={styles.number}>{euros(year.cents)}</td>
                <td className={styles.number}>{year.count}</td>
                <td>
                  {year.count === 0 ? null : (
                    <button
                      type="button"
                      className={controls.button}
                      aria-label={recursCopy.showYear(year.year)}
                      onClick={() => actions.onShowPayments(line, year.year)}
                    >
                      {recursCopy.showKey}
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {years === null || line.shown.length === 0 ? null : (
        <div className={styles.actions}>
          <button
            type="button"
            className={controls.button}
            onClick={() => actions.onShowPayments(line)}
          >
            {recursCopy.showAllOfCategory(line.shown.length)}
          </button>
        </div>
      )}
      {years === null || years.leftOutSeries === 0 ? null : (
        <p className={styles.hint}>{recursCopy.leavesOut(years.leftOutSeries)}</p>
      )}
      {series === null ? null : (
        <div className={styles.part}>
          <h3 className={styles.subheading}>{recursCopy.paymentsTitle}</h3>
          {series.payments.length === 0 ? null : (
            <div className={styles.actions}>
              <button
                type="button"
                className={controls.button}
                onClick={() => actions.onShowPayments(line)}
              >
                {recursCopy.showPayments(series.payments.length)}
              </button>
            </div>
          )}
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
      <BasisChoice line={line} actions={actions} />
      <label className={styles.choice}>
        <input
          type="checkbox"
          checked={cost.save}
          disabled={actions.busy}
          onChange={() => actions.onTick(line)}
        />
        {recursCopy.saveForIt}
      </label>
      <Changes line={line} actions={actions} />
    </>
  );
}

// A cost read: where it belongs, its name and what the panel or the sheet holds.
export const costSide = (line: CostLine, now: Date, actions: CostActions): Side => ({
  place: placeOf(line),
  title: line.cost.name,
  actions: null,
  body: <CostBody key={line.cost.id} line={line} actions={actions} />,
  shows: line.cost.id,
  cancel: null,
});

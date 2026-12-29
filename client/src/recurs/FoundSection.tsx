// Found in your history: what is found and not yet answered, as a table on a laptop and one
// item at a time on a phone, each with its question, Yes and No, which save at once.
import { transactionKey } from "@money/shared";

import { recursCopy } from "../copy.ts";
import { formatAmount, formatCount } from "../format.ts";
import controls from "../ui/controls.module.css";
import type { Found } from "./list.ts";
import { perYear } from "./series.ts";
import { euros, foundRhythm, foundSaves } from "./words.ts";
import styles from "./WhatRecurs.module.css";

export const foundName = (found: Found): string =>
  found.kind === "series" ? found.series.name : found.category.name;

// A found cost's key in a list: a series by its first anchor, which Series.key is not unique for.
const foundKey = (found: Found): string =>
  found.kind === "series"
    ? `series ${transactionKey(found.series.anchors[0])}`
    : `category ${found.category.id}`;

const foundYear = (found: Found): number =>
  found.kind === "series"
    ? -found.series.latest.transaction.amount * perYear(found.series.rhythm)
    : found.years.average;

const foundLatest = (found: Found): string =>
  found.kind === "series"
    ? formatAmount(-found.series.latest.transaction.amount, "EUR")
    : recursCopy.noLatest;

// The newest change first: a series by its latest payment; categories after them, by name.
const newestFirst = (found: readonly Found[]): Found[] =>
  [...found].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "series" ? -1 : 1;
    if (a.kind === "series" && b.kind === "series")
      return b.series.latest.transaction.date.localeCompare(a.series.latest.transaction.date);
    return foundName(a).localeCompare(foundName(b));
  });

export type Answer = { onYes: (found: Found) => void; onNo: (found: Found) => void; busy: boolean };

// The Yes and No keys.
function Question({ found, answer }: { found: Found; answer: Answer }) {
  const name = foundName(found);
  return (
    <span className={styles.answer}>
      <button
        type="button"
        className={controls.button}
        disabled={answer.busy}
        aria-label={`${recursCopy.yes}, ${name}`}
        onClick={() => answer.onYes(found)}
      >
        {recursCopy.yes}
      </button>
      <button
        type="button"
        className={controls.button}
        disabled={answer.busy}
        aria-label={`${recursCopy.no}, ${name}`}
        onClick={() => answer.onNo(found)}
      >
        {recursCopy.no}
      </button>
    </span>
  );
}

function FoundTable({ found, answer }: { found: readonly Found[]; answer: Answer }) {
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{recursCopy.counterpartyHead}</th>
            <th scope="col">{recursCopy.rhythmHead}</th>
            <th scope="col" className={styles.number}>
              {recursCopy.latestHead}
            </th>
            <th scope="col" className={styles.number}>
              {recursCopy.yearHead}
            </th>
            <th scope="col">{recursCopy.ifYesHead}</th>
            <th scope="col">{recursCopy.questionHead}</th>
          </tr>
        </thead>
        <tbody>
          {found.map((item) => (
            <tr key={foundKey(item)}>
              <th scope="row">{foundName(item)}</th>
              <td>{foundRhythm(item)}</td>
              <td className={styles.number}>{foundLatest(item)}</td>
              <td className={styles.number}>{euros(foundYear(item))}</td>
              <td>{foundSaves(item) ? recursCopy.savedFor : recursCopy.notSaved}</td>
              <td>
                <Question found={item} answer={answer} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// On a phone: one found item at a time with its question, the rest named under it.
function FoundOnPhone({ found, answer }: { found: readonly Found[]; answer: Answer }) {
  const [first, ...rest] = found;
  return (
    <div className={styles.foundCard}>
      <p className={styles.foundHead}>
        <span className={styles.name}>{foundName(first)}</span>
        <span className={styles.number}>{recursCopy.aYear(euros(foundYear(first)))}</span>
      </p>
      <p className={styles.hint}>
        {first.kind === "series"
          ? recursCopy.foundOnPhone(foundRhythm(first), foundLatest(first), foundSaves(first))
          : recursCopy.foundCategoryOnPhone(foundSaves(first))}
      </p>
      <p className={styles.ask}>
        <span>{recursCopy.question}</span>
        <Question found={first} answer={answer} />
      </p>
      {rest.length === 0 ? null : (
        <p className={styles.hint}>{recursCopy.moreFound(rest.map(foundName))}</p>
      )}
    </div>
  );
}

export function FoundSection({
  found,
  from,
  compact,
  answer,
}: {
  found: readonly Found[];
  from: number | null;
  compact: boolean;
  answer: Answer;
}) {
  const shown = newestFirst(found);
  return (
    <section className={styles.section} aria-labelledby="found-title">
      <h2 id="found-title" className={styles.sectionTitle}>
        {recursCopy.foundTitle}
        {found.length === 0 ? null : (
          <>
            <span className={styles.count} aria-hidden="true">
              {formatCount(found.length)}
            </span>
            <span className={styles.sub}>{recursCopy.foundSub(from)}</span>
          </>
        )}
      </h2>
      {found.length === 0 ? (
        <p className={styles.line}>{recursCopy.nothingFound}</p>
      ) : compact ? (
        <FoundOnPhone found={shown} answer={answer} />
      ) : (
        <>
          <FoundTable found={shown} answer={answer} />
          <p className={styles.hint}>{recursCopy.foundHelp}</p>
        </>
      )}
    </section>
  );
}

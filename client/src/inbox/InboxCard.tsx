// One uncategorised transaction, a select of the categories, and how far a choice reaches. The
// select starts at the suggestion, when there is one, so taking it is one tap.
// The screen keys it by the transaction, so each card starts fresh.
import { cleanText, counterpartyKey } from "@money/shared";
import type { Category, Suggestion } from "@money/shared";
import { useState } from "react";

import { CategoryOptions } from "../categories/CategoryOptions.tsx";
import { inboxCopy } from "../copy.ts";
import { formatAmount, formatShortDate } from "../format.ts";
import type { Row } from "../transactions/query.ts";
import controls from "../ui/controls.module.css";
import styles from "./Inbox.module.css";
import { inUse, phraseProblem, wouldTake } from "./queue.ts";

export function InboxCard({
  row,
  rows,
  categories,
  suggestion,
  fromCounterparty,
  saving,
  onAlways,
  onOnce,
  onSkip,
}: {
  row: Row;
  // Every row of the lens, for the counts.
  rows: readonly Row[];
  categories: readonly Category[];
  suggestion: Suggestion | null;
  // How many from this counterparty wait, when the order puts the one with most first.
  fromCounterparty: number | null;
  saving: boolean;
  onAlways: (phrase: string, category: Category) => void;
  onOnce: (category: Category) => void;
  onSkip: () => void;
}) {
  const { transaction: t } = row;
  const key = counterpartyKey(t);
  const live = categories.filter(inUse);
  const suggested = live.find((c) => c.id === suggestion?.category);
  const [chosenId, setChosenId] = useState(suggested?.id ?? "");
  const [phrase, setPhrase] = useState(key ?? "");

  const chosen = live.find((c) => c.id === chosenId) ?? null;
  const problem = phraseProblem(phrase, t);
  const primary = `${controls.button} ${controls.primary}`;
  const thisYear = new Date().getFullYear();

  return (
    <article className={styles.card}>
      <p className={`${styles.amount} tabular`}>{formatAmount(t.amount, t.currency)}</p>
      <p className={styles.counterparty}>{t.counterparty_name ?? inboxCopy.noCounterparty}</p>
      <p className={styles.meta}>
        {inboxCopy.dateAndAccount(formatShortDate(t.date, thisYear), t.account)}
      </p>
      <p className={styles.description}>
        {t.description === "" ? inboxCopy.noDescription : t.description}
      </p>
      {fromCounterparty === null ? null : (
        <p className={styles.meta}>{inboxCopy.fromCounterparty(fromCounterparty)}</p>
      )}
      {suggestion !== null && suggested !== undefined ? (
        <p className={styles.suggestion}>
          {inboxCopy.suggestion(suggested.name, suggestion.count, suggestion.how)}
        </p>
      ) : null}

      {live.length === 0 ? (
        <p className={styles.hint}>{inboxCopy.noCategories}</p>
      ) : (
        <label className={styles.label}>
          <span className={styles.labelText}>{inboxCopy.category}</span>
          <select
            className={controls.select}
            value={chosenId}
            disabled={saving}
            onChange={(event) => setChosenId(event.target.value)}
          >
            <option value="">{inboxCopy.choose}</option>
            <CategoryOptions categories={live} />
          </select>
        </label>
      )}

      {chosen === null ? null : (
        <div className={styles.reach}>
          <p className={styles.counterparty}>{inboxCopy.reach(chosen.name)}</p>
          {key === null ? null : (
            <div className={styles.option}>
              <label className={styles.label}>
                {inboxCopy.phrase}
                <input
                  type="text"
                  className={controls.field}
                  value={phrase}
                  onChange={(event) => setPhrase(event.target.value)}
                />
              </label>
              {problem === null ? (
                <p className={styles.hint}>{inboxCopy.takes(wouldTake(phrase, rows))}</p>
              ) : (
                <p className={styles.problem}>
                  {problem === "empty" ? inboxCopy.phraseEmpty : inboxCopy.phraseNotInName}
                </p>
              )}
              <p className={styles.hint}>{inboxCopy.alwaysHelp}</p>
              <button
                type="button"
                className={primary}
                disabled={saving || problem !== null}
                onClick={() => onAlways(cleanText(phrase), chosen)}
              >
                {inboxCopy.always}
              </button>
            </div>
          )}
          <div className={styles.option}>
            <p className={styles.hint}>{inboxCopy.onceHelp}</p>
            <button
              type="button"
              className={controls.button}
              disabled={saving}
              onClick={() => onOnce(chosen)}
            >
              {inboxCopy.once}
            </button>
          </div>
        </div>
      )}

      <div className={styles.actions}>
        <button type="button" className={controls.button} disabled={saving} onClick={onSkip}>
          {inboxCopy.skip}
        </button>
      </div>
    </article>
  );
}

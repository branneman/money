// One uncategorised transaction, the categories to choose from, and how far a choice reaches.
// The screen keys it by the transaction, so each card starts fresh.
import { cleanText, counterpartyKey } from "@money/shared";
import type { Category, Suggestion } from "@money/shared";
import { useState } from "react";

import { inboxCopy } from "../copy.ts";
import { formatAmount, formatShortDate } from "../format.ts";
import type { Row } from "../transactions/query.ts";
import controls from "../ui/controls.module.css";
import styles from "./Inbox.module.css";
import { categoryChoices, inUse, phraseProblem, wouldTake } from "./queue.ts";

export function InboxCard({
  row,
  rows,
  categories,
  suggestion,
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
  saving: boolean;
  onAlways: (phrase: string, category: Category) => void;
  onOnce: (category: Category) => void;
  onSkip: () => void;
}) {
  const { transaction: t } = row;
  const key = counterpartyKey(t);
  const [chosen, setChosen] = useState<Category | null>(null);
  const [search, setSearch] = useState("");
  const [phrase, setPhrase] = useState(key ?? "");

  const suggestedName = categories.find((c) => c.id === suggestion?.category && inUse(c))?.name;
  const choices = categoryChoices(rows, categories, suggestion?.category ?? null, search);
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
      {suggestion !== null && suggestedName !== undefined ? (
        <p className={styles.suggestion}>
          {inboxCopy.suggestion(suggestedName, suggestion.count, suggestion.how)}
        </p>
      ) : null}

      <fieldset className={styles.group}>
        <legend className={styles.legend}>{inboxCopy.choose}</legend>
        <ul className={styles.choices}>
          {choices.map((c) => (
            <li key={c.id}>
              <button
                type="button"
                className={chosen?.id === c.id ? primary : controls.button}
                aria-pressed={chosen?.id === c.id}
                disabled={saving}
                onClick={() => setChosen(c)}
              >
                {c.name}
              </button>
            </li>
          ))}
        </ul>
        {choices.length === 0 ? (
          <p className={styles.hint}>
            {search.trim() !== ""
              ? inboxCopy.noMatch
              : categories.some(inUse)
                ? inboxCopy.searchPrompt
                : inboxCopy.noCategories}
          </p>
        ) : null}
        <label className={styles.label}>
          {inboxCopy.search}
          <input
            type="search"
            className={controls.field}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        </label>
      </fieldset>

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

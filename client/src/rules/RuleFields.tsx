// The editor's first fields: what the counterparty and the description contain (phrases, or a
// regular expression behind a switch), money in, out or both, and the category. Each field
// says its own problem, once Save has been tried.
import type { Category } from "@money/shared";

import { rulesCopy, tableCopy } from "../copy.ts";
import { inUse } from "../inbox/queue.ts";
import controls from "../ui/controls.module.css";
import sheet from "../ui/Sheet.module.css";
import { categoryState } from "./change.ts";
import type { Direction, HeldAsIs, Problems, RuleForm, TextField } from "./form.ts";
import { LOCALE } from "../format.ts";
import { categoryLabel } from "./RuleItem.tsx";
import styles from "./Rules.module.css";

export type Update = (change: Partial<RuleForm>) => void;

const byName = (a: Category, b: Category): number =>
  a.name.localeCompare(b.name, LOCALE, { sensitivity: "base" });

export function FieldProblem({ id, text }: { id: string; text: string | undefined }) {
  return text === undefined ? null : (
    <p id={id} className={sheet.problem}>
      {text}
    </p>
  );
}

function TextCondition({
  id,
  label,
  patternLabel,
  value,
  held,
  problem,
  onChange,
}: {
  id: string;
  label: string;
  patternLabel: string;
  value: TextField;
  // A stored phrase holds the separator, so the stored phrases stand until this is changed.
  held: boolean;
  problem: string | undefined;
  onChange: (value: TextField) => void;
}) {
  return (
    <div className={sheet.label}>
      <label htmlFor={id}>{value.regex ? patternLabel : label}</label>
      <input
        id={id}
        type="text"
        className={controls.field}
        value={value.text}
        spellCheck={false}
        autoCapitalize="none"
        aria-invalid={problem !== undefined}
        aria-describedby={`${id}-hint${problem === undefined ? "" : ` ${id}-problem`}`}
        onChange={(event) => onChange({ ...value, text: event.target.value })}
      />
      <p id={`${id}-hint`} className={sheet.hint}>
        {value.regex ? rulesCopy.patternHint : rulesCopy.phrasesHint}
        {held ? ` ${rulesCopy.heldPhrases}` : null}
      </p>
      <FieldProblem id={`${id}-problem`} text={problem} />
      <label className={sheet.tick}>
        <input
          type="checkbox"
          role="switch"
          checked={value.regex}
          onChange={(event) => onChange({ ...value, regex: event.target.checked })}
        />
        {rulesCopy.regex}
      </label>
    </div>
  );
}

const DIRECTIONS: [Direction, string][] = [
  ["both", rulesCopy.both],
  ["in", rulesCopy.moneyIn],
  ["out", rulesCopy.moneyOut],
];

export function RuleFields({
  id,
  form,
  problems,
  held,
  categories,
  onChange,
}: {
  id: string;
  form: RuleForm;
  problems: Problems;
  // Null for a new rule.
  held: HeldAsIs | null;
  categories: readonly Category[];
  onChange: Update;
}) {
  const live = categories.filter(inUse).sort(byName);
  // A rule whose category is no longer in use keeps it until another is chosen.
  const current = form.category === "" ? null : categoryState(form.category, categories);
  return (
    <>
      <TextCondition
        id={`${id}-counterparty`}
        label={rulesCopy.counterparty}
        patternLabel={rulesCopy.counterpartyPattern}
        value={form.counterparty}
        held={held?.counterparty === true}
        problem={problems.counterparty}
        onChange={(counterparty) => onChange({ counterparty })}
      />
      <TextCondition
        id={`${id}-description`}
        label={rulesCopy.description}
        patternLabel={rulesCopy.descriptionPattern}
        value={form.description}
        held={held?.description === true}
        problem={problems.description}
        onChange={(description) => onChange({ description })}
      />

      <fieldset className={sheet.group}>
        <legend className={sheet.legend}>{rulesCopy.money}</legend>
        <div className={styles.choices}>
          {DIRECTIONS.map(([direction, label]) => (
            <label key={direction} className={sheet.tick}>
              <input
                type="radio"
                name={`${id}-direction`}
                checked={form.direction === direction}
                onChange={() => onChange({ direction })}
              />
              {label}
            </label>
          ))}
        </div>
      </fieldset>

      <div className={sheet.label}>
        <label htmlFor={`${id}-category`}>{rulesCopy.ruleCategory}</label>
        <select
          id={`${id}-category`}
          className={controls.select}
          value={form.category}
          aria-invalid={problems.category !== undefined}
          aria-describedby={problems.category === undefined ? undefined : `${id}-category-problem`}
          onChange={(event) => onChange({ category: event.target.value })}
        >
          <option value="">{rulesCopy.chooseCategory}</option>
          {current === null || current.kind === "live" ? null : (
            <option value={form.category}>{categoryLabel(current)}</option>
          )}
          {live.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
            </option>
          ))}
        </select>
        {live.length === 0 ? <p className={sheet.hint}>{tableCopy.noCategories}</p> : null}
        <FieldProblem id={`${id}-category-problem`} text={problems.category} />
      </div>
    </>
  );
}

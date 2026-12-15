// The edit's fields, each a row where the rule read had its row: a label, and the field beside
// it when there is room. The name, always; then a field for each condition shown, in the
// order a rule is read in; the category, always; in Between us, where it is checked; and "Add
// a condition", offering the rest. A field left empty is no condition. Each field says its own
// problem once Save has been tried, and the others field its word on one of the lens's own
// accounts as soon as it is left.
import { UNCATEGORISED } from "@money/shared";
import type { Category, OwnNumbers } from "@money/shared";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ReactNode } from "react";

import { CategoryOptions } from "../categories/CategoryOptions.tsx";
import { TakesTicks } from "../categories/TakesTicks.tsx";
import { takesSections } from "../categories/totals.ts";
import { rulesCopy, tableCopy } from "../copy.ts";
import { inUse } from "../inbox/queue.ts";
import controls from "../ui/controls.module.css";
import sheet from "../ui/Sheet.module.css";
import { AccountTicks } from "./AccountTicks.tsx";
import { categoryLabel } from "./category-label.ts";
import { categoryState } from "./change.ts";
import type { Condition } from "./conditions.ts";
import type { Places } from "./editing.ts";
import { FieldProblem } from "./FieldProblem.tsx";
import type { Direction, HeldAsIs, OwnerGroup, Problems, RuleForm, TextField } from "./form.ts";
import styles from "./Rules.module.css";

type Update = (changes: Partial<RuleForm>) => void;

// The most rows a text area of phrases grows to before it scrolls.
const MOST_ROWS = 8;

const DIRECTIONS: [Direction, string][] = [
  ["both", rulesCopy.both],
  ["in", rulesCopy.moneyIn],
  ["out", rulesCopy.moneyOut],
];

const withOrWithout = (list: readonly string[], item: string, on: boolean): string[] =>
  on ? [...list, item] : list.filter((x) => x !== item);

// A label and its field. A single field is named by a <label>; a group of them, by the row's
// label through aria-labelledby.
function Row({
  label,
  field,
  condition,
  children,
}: {
  label: string;
  // The field the label is for, or the id the label takes for a group to name itself by.
  field: { for: string } | { id: string };
  condition?: Condition;
  children: ReactNode;
}) {
  return (
    <div className={styles.editRow} data-condition={condition}>
      {"for" in field ? (
        <label htmlFor={field.for} className={styles.editLabel}>
          {label}
        </label>
      ) : (
        <span id={field.id} className={styles.editLabel}>
          {label}
        </span>
      )}
      <div className={styles.editField}>{children}</div>
    </div>
  );
}

const describedBy = (...ids: (string | null)[]): string | undefined => {
  const present = ids.filter((id) => id !== null);
  return present.length === 0 ? undefined : present.join(" ");
};

function Text({
  id,
  label,
  value,
  problem,
  type = "text",
  inputMode,
  maxLength,
  onChange,
}: {
  id: string;
  label: string;
  value: string;
  problem: string | undefined;
  type?: "text" | "date";
  inputMode?: "decimal";
  maxLength?: number;
  onChange: (value: string) => void;
}) {
  return (
    <div className={sheet.label}>
      <label htmlFor={id}>{label}</label>
      <input
        id={id}
        type={type}
        className={controls.field}
        value={value}
        inputMode={inputMode}
        maxLength={maxLength}
        aria-invalid={problem !== undefined}
        aria-describedby={describedBy(problem === undefined ? null : `${id}-problem`)}
        onChange={(event) => onChange(event.target.value)}
      />
      <FieldProblem id={`${id}-problem`} text={problem} />
    </div>
  );
}

// Phrases, or an expression behind its switch, in a text area as tall as what it holds. It
// is measured by growing it a row at a time until nothing is hidden, as the page may set no
// style of its own.
function TextCondition({
  id,
  condition,
  label,
  patternLabel,
  value,
  held,
  problem,
  onChange,
}: {
  id: string;
  condition: Condition;
  label: string;
  patternLabel: string;
  value: TextField;
  // A stored phrase holds the separator, so the stored phrases stand until this is changed.
  held: boolean;
  problem: string | undefined;
  onChange: (value: TextField) => void;
}) {
  const area = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = area.current;
    if (element === null) throw new Error("the phrases have no text area");
    element.rows = 1;
    while (element.scrollHeight > element.clientHeight && element.rows < MOST_ROWS) {
      element.rows += 1;
    }
  }, [value.text]);
  return (
    <Row label={value.regex ? patternLabel : label} field={{ for: id }} condition={condition}>
      <textarea
        ref={area}
        id={id}
        className={`${controls.field} ${styles.phrases}`}
        value={value.text}
        spellCheck={false}
        autoCapitalize="none"
        aria-invalid={problem !== undefined}
        aria-describedby={describedBy(`${id}-hint`, problem === undefined ? null : `${id}-problem`)}
        // A line break is nothing a phrase or an expression can use.
        onKeyDown={(event) => {
          if (event.key === "Enter") event.preventDefault();
        }}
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
    </Row>
  );
}

// One condition's field.
function ConditionField({
  id,
  condition,
  form,
  problems,
  held,
  categories,
  nameOf,
  accounts,
  groups,
  own,
  onChange,
  onOthersLeft,
}: {
  id: string;
  condition: Condition;
  form: RuleForm;
  problems: Problems;
  held: HeldAsIs | null;
  categories: readonly Category[];
  nameOf: (category: string | null) => string;
  accounts: readonly string[];
  groups: readonly OwnerGroup[];
  // The numbers of the lens's own accounts, whose ticks a rule cannot newly tick.
  own: OwnNumbers;
  onChange: Update;
  onOthersLeft: () => void;
}) {
  const fieldId = `${id}-${condition}`;
  const labelId = `${fieldId}-label`;
  switch (condition) {
    case "counterparty":
      return (
        <TextCondition
          id={fieldId}
          condition={condition}
          label={rulesCopy.counterparty}
          patternLabel={rulesCopy.counterpartyPattern}
          value={form.counterparty}
          held={held?.counterparty === true}
          problem={problems.counterparty}
          onChange={(counterparty) => onChange({ counterparty })}
        />
      );
    case "description":
      return (
        <TextCondition
          id={fieldId}
          condition={condition}
          label={rulesCopy.description}
          patternLabel={rulesCopy.descriptionPattern}
          value={form.description}
          held={held?.description === true}
          problem={problems.description}
          onChange={(description) => onChange({ description })}
        />
      );
    case "direction":
      return (
        <Row label={rulesCopy.money} field={{ id: labelId }} condition={condition}>
          <div role="radiogroup" aria-labelledby={labelId} className={styles.choices}>
            {DIRECTIONS.map(([direction, label]) => (
              <label key={direction} className={sheet.tick}>
                <input
                  type="radio"
                  name={fieldId}
                  checked={form.direction === direction}
                  onChange={() => onChange({ direction })}
                />
                {label}
              </label>
            ))}
          </div>
        </Row>
      );
    case "counterpartyAccounts":
      return (
        <Row label={rulesCopy.counterpartyAccounts} field={{ id: labelId }} condition={condition}>
          <AccountTicks
            id={fieldId}
            labelId={labelId}
            groups={groups}
            own={own}
            ticks={form.counterpartyTicks}
            others={form.counterpartyOthers}
            held={held?.counterpartyAccounts === true}
            problem={problems.counterpartyAccounts}
            onTicks={(counterpartyTicks) => onChange({ counterpartyTicks })}
            onOthers={(counterpartyOthers) => onChange({ counterpartyOthers })}
            onOthersLeft={onOthersLeft}
          />
        </Row>
      );
    case "accounts": {
      // Any account the rule names outside the view is shown, so it can be unticked, not lost.
      const options = [...accounts, ...form.accounts.filter((a) => !accounts.includes(a))];
      return (
        <Row label={rulesCopy.accounts} field={{ id: labelId }} condition={condition}>
          <div role="group" aria-labelledby={labelId} className={sheet.group}>
            <p className={sheet.hint}>{rulesCopy.accountsHint}</p>
            {options.map((account) => (
              <label key={account} className={sheet.tick}>
                <input
                  type="checkbox"
                  checked={form.accounts.includes(account)}
                  // An account outside the view is what the problem is about.
                  aria-invalid={problems.accounts !== undefined && !accounts.includes(account)}
                  aria-describedby={describedBy(
                    problems.accounts === undefined ? null : `${fieldId}-problem`,
                  )}
                  onChange={(event) =>
                    onChange({
                      accounts: options.filter((a) =>
                        a === account ? event.target.checked : form.accounts.includes(a),
                      ),
                    })
                  }
                />
                {accounts.includes(account) ? account : rulesCopy.notInView(account)}
              </label>
            ))}
            <FieldProblem id={`${fieldId}-problem`} text={problems.accounts} />
          </div>
        </Row>
      );
    }
    case "amount":
      return (
        <Row label={rulesCopy.conditions.amount} field={{ id: labelId }} condition={condition}>
          <div role="group" aria-labelledby={labelId} className={sheet.group}>
            <p className={sheet.hint}>{rulesCopy.amountHint}</p>
            <div className={styles.pair}>
              <Text
                id={`${fieldId}-from`}
                label={rulesCopy.from}
                value={form.amountFrom}
                inputMode="decimal"
                problem={problems.amountFrom}
                onChange={(amountFrom) => onChange({ amountFrom })}
              />
              <Text
                id={`${fieldId}-to`}
                label={rulesCopy.to}
                value={form.amountTo}
                inputMode="decimal"
                problem={problems.amountTo}
                onChange={(amountTo) => onChange({ amountTo })}
              />
            </div>
          </div>
        </Row>
      );
    case "dates":
      return (
        <Row label={rulesCopy.conditions.dates} field={{ id: labelId }} condition={condition}>
          <div role="group" aria-labelledby={labelId} className={styles.pair}>
            <Text
              id={`${fieldId}-from`}
              label={rulesCopy.from}
              type="date"
              value={form.dateFrom}
              problem={problems.dateFrom}
              onChange={(dateFrom) => onChange({ dateFrom })}
            />
            <Text
              id={`${fieldId}-to`}
              label={rulesCopy.to}
              type="date"
              value={form.dateTo}
              problem={problems.dateTo}
              onChange={(dateTo) => onChange({ dateTo })}
            />
          </div>
        </Row>
      );
    case "takesFrom": {
      // A category the rule takes over that is no longer in use stays offered, after the rest.
      const offered = takesSections(categories);
      const kept = new Set(offered.flatMap((s) => s.options));
      const gone = form.takesFrom.filter((c) => !kept.has(c));
      const sections = gone.length === 0 ? offered : [...offered, { group: null, options: gone }];
      const options = sections.flatMap((s) => s.options);
      const labelOf = (option: string): string => {
        if (option === UNCATEGORISED) return nameOf(null);
        const state = categoryState(option, categories);
        return state.kind === "live" ? state.name : categoryLabel(state);
      };
      return (
        <Row label={rulesCopy.conditions.takesOver} field={{ id: labelId }} condition={condition}>
          <div role="group" aria-labelledby={labelId} className={sheet.group}>
            <p className={sheet.hint}>{rulesCopy.takesOverHint}</p>
            <TakesTicks
              sections={sections}
              tick={(option) => (
                <label key={option} className={sheet.tick}>
                  <input
                    type="checkbox"
                    checked={form.takesFrom.includes(option)}
                    aria-invalid={
                      problems.takesFrom !== undefined && form.takesFrom.includes(option)
                    }
                    aria-describedby={describedBy(
                      problems.takesFrom === undefined ? null : `${fieldId}-problem`,
                    )}
                    onChange={(event) =>
                      onChange({
                        // In the order offered, so the rule reads the same whichever came first.
                        takesFrom: options.filter((o) =>
                          withOrWithout(form.takesFrom, option, event.target.checked).includes(o),
                        ),
                      })
                    }
                  />
                  {labelOf(option)}
                </label>
              )}
            />
            <FieldProblem id={`${fieldId}-problem`} text={problems.takesFrom} />
          </div>
        </Row>
      );
    }
  }
}

export function ConditionFields({
  id,
  form,
  shown,
  offered,
  problems,
  held,
  categories,
  nameOf,
  accounts,
  groups,
  own,
  checked,
  onChange,
  onOthersLeft,
  onAdd,
  onChecked,
}: {
  id: string;
  form: RuleForm;
  // The conditions with a field, in the editor's order.
  shown: readonly Condition[];
  // What "Add a condition" offers.
  offered: readonly Condition[];
  problems: Problems;
  // Null for a new rule.
  held: HeldAsIs | null;
  categories: readonly Category[];
  nameOf: (category: string | null) => string;
  // The view's accounts.
  accounts: readonly string[];
  // The household's accounts under their owners.
  groups: readonly OwnerGroup[];
  // The numbers of the lens's own accounts.
  own: OwnNumbers;
  // For a rule that goes in Between us: the places offered and the one it has.
  checked: { places: Places; place: number } | null;
  onChange: Update;
  onOthersLeft: () => void;
  onAdd: (condition: Condition) => void;
  onChecked: (place: number) => void;
}) {
  const [adding, setAdding] = useState(false);
  const rows = useRef<HTMLDivElement>(null);
  // A condition just added: once its field is drawn, focus goes to its first that can take it,
  // past a tick that cannot be ticked.
  const added = useRef<Condition | null>(null);
  useEffect(() => {
    const condition = added.current;
    if (condition === null) return;
    added.current = null;
    rows.current
      ?.querySelector(`[data-condition="${condition}"]`)
      ?.querySelector<HTMLElement>("input:not(:disabled), textarea, select")
      ?.focus();
  });

  const live = categories.filter(inUse);
  // A rule whose category is no longer in use keeps it until another is chosen.
  const current = form.category === "" ? null : categoryState(form.category, categories);
  const nameId = `${id}-name`;
  const categoryId = `${id}-category`;
  const checkedId = `${id}-checked`;
  const addId = `${id}-add`;

  return (
    <div ref={rows} className={styles.editFields}>
      <Row label={rulesCopy.name} field={{ for: nameId }}>
        <input
          id={nameId}
          type="text"
          className={controls.field}
          value={form.name}
          maxLength={100}
          aria-invalid={problems.name !== undefined}
          aria-describedby={describedBy(
            `${nameId}-hint`,
            problems.name === undefined ? null : `${nameId}-problem`,
          )}
          onChange={(event) => onChange({ name: event.target.value })}
        />
        <p id={`${nameId}-hint`} className={sheet.hint}>
          {rulesCopy.nameHint}
        </p>
        <FieldProblem id={`${nameId}-problem`} text={problems.name} />
      </Row>

      {shown.map((condition) => (
        <ConditionField
          key={condition}
          id={id}
          condition={condition}
          form={form}
          problems={problems}
          held={held}
          categories={categories}
          nameOf={nameOf}
          accounts={accounts}
          groups={groups}
          own={own}
          onChange={onChange}
          onOthersLeft={onOthersLeft}
        />
      ))}

      <Row label={rulesCopy.ruleCategory} field={{ for: categoryId }}>
        <select
          id={categoryId}
          className={controls.select}
          value={form.category}
          aria-invalid={problems.category !== undefined}
          aria-describedby={describedBy(
            problems.category === undefined ? null : `${categoryId}-problem`,
          )}
          onChange={(event) => onChange({ category: event.target.value })}
        >
          <option value="">{rulesCopy.chooseCategory}</option>
          {current === null || current.kind === "live" ? null : (
            <option value={form.category}>{categoryLabel(current)}</option>
          )}
          <CategoryOptions categories={live} />
        </select>
        {live.length === 0 ? <p className={sheet.hint}>{tableCopy.noCategories}</p> : null}
        <FieldProblem id={`${categoryId}-problem`} text={problems.category} />
      </Row>

      {checked === null ? null : (
        <Row label={rulesCopy.checkedLabel} field={{ for: checkedId }}>
          <select
            id={checkedId}
            className={controls.select}
            value={checked.place}
            aria-describedby={`${checkedId}-hint`}
            onChange={(event) => onChecked(Number(event.target.value))}
          >
            {Array.from({ length: checked.places.count }, (_, place) => (
              <option key={place} value={place}>
                {rulesCopy.checkedOption(place + 1, checked.places.count)}
              </option>
            ))}
          </select>
          <p id={`${checkedId}-hint`} className={sheet.hint}>
            {rulesCopy.checkedHint}
          </p>
        </Row>
      )}

      {offered.length === 0 ? null : (
        <div className={styles.editRow}>
          <span className={styles.editLabel} aria-hidden="true" />
          <div className={styles.editField}>
            <div>
              <button
                type="button"
                className={`${controls.button} ${controls.disclosure}`}
                aria-expanded={adding}
                aria-controls={adding ? addId : undefined}
                onClick={() => setAdding(!adding)}
              >
                {rulesCopy.addCondition}
              </button>
            </div>
            {adding ? (
              <div id={addId} className={styles.actions}>
                {offered.map((condition) => (
                  <button
                    key={condition}
                    type="button"
                    className={controls.button}
                    onClick={() => {
                      added.current = condition;
                      setAdding(false);
                      onAdd(condition);
                    }}
                  >
                    {rulesCopy.conditionNames[condition]}
                  </button>
                ))}
              </div>
            ) : null}
          </div>
        </div>
      )}
    </div>
  );
}

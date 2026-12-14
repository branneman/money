// The editor's folded fields: accounts of this view, amount from and to, dates from and to,
// counterparty accounts, a name, and, for a rule with dates, the categories it takes over.
// Folded under "More", and open whenever the rule uses one of them or one has a problem.
import { UNCATEGORISED } from "@money/shared";
import type { Category } from "@money/shared";

import { TakesTicks } from "../categories/TakesTicks.tsx";
import { takesSections } from "../categories/totals.ts";
import { rulesCopy } from "../copy.ts";
import controls from "../ui/controls.module.css";
import sheet from "../ui/Sheet.module.css";
import { categoryState } from "./change.ts";
import type { Field, HeldAsIs, Problems, RuleForm } from "./form.ts";
import { categoryLabel } from "./category-label.ts";
import { FieldProblem } from "./RuleFields.tsx";
import type { Update } from "./RuleFields.tsx";
import styles from "./Rules.module.css";

// The fields this fold holds, so a problem in one of them opens it.
export const MORE_FIELDS: readonly Field[] = [
  "accounts",
  "amountFrom",
  "amountTo",
  "dateFrom",
  "dateTo",
  "counterpartyAccounts",
  "name",
  "takesFrom",
];

export const usesMore = (form: RuleForm): boolean =>
  form.accounts.length > 0 ||
  form.amountFrom !== "" ||
  form.amountTo !== "" ||
  form.dateFrom !== "" ||
  form.dateTo !== "" ||
  form.counterpartyTicks.length > 0 ||
  form.counterpartyOthers !== "" ||
  form.name !== "" ||
  form.takesFrom.length > 0;

const withOrWithout = (list: readonly string[], item: string, on: boolean): string[] =>
  on ? [...list, item] : list.filter((x) => x !== item);

function Text({
  id,
  label,
  hint,
  value,
  problem,
  type = "text",
  inputMode,
  maxLength,
  onChange,
}: {
  id: string;
  label: string;
  hint?: string;
  value: string;
  problem: string | undefined;
  type?: "text" | "date";
  inputMode?: "decimal";
  maxLength?: number;
  onChange: (value: string) => void;
}) {
  const described = [
    ...(hint === undefined ? [] : [`${id}-hint`]),
    ...(problem === undefined ? [] : [`${id}-problem`]),
  ].join(" ");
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
        aria-describedby={described === "" ? undefined : described}
        onChange={(event) => onChange(event.target.value)}
      />
      {hint === undefined ? null : (
        <p id={`${id}-hint`} className={sheet.hint}>
          {hint}
        </p>
      )}
      <FieldProblem id={`${id}-problem`} text={problem} />
    </div>
  );
}

export function MoreFields({
  id,
  form,
  problems,
  accounts,
  held,
  takesOffered,
  categories,
  nameOf,
  open,
  onOpen,
  onChange,
}: {
  id: string;
  form: RuleForm;
  problems: Problems;
  // The view's accounts.
  accounts: readonly string[];
  // Null for a new rule.
  held: HeldAsIs | null;
  // Whether the categories it takes over are shown: once the rule is dated, or had some.
  takesOffered: boolean;
  categories: readonly Category[];
  nameOf: (category: string | null) => string;
  open: boolean;
  onOpen: (open: boolean) => void;
  onChange: Update;
}) {
  // Any account the rule names outside the view is shown, so it can be unticked, not lost.
  const accountOptions = [...accounts, ...form.accounts.filter((a) => !accounts.includes(a))];
  // A category the rule takes over that is no longer in use stays offered, after the rest.
  const offered = takesSections(categories);
  const kept = new Set(offered.flatMap((s) => s.options));
  const gone = form.takesFrom.filter((c) => !kept.has(c));
  const sections = gone.length === 0 ? offered : [...offered, { group: null, options: gone }];
  const takesOptions = sections.flatMap((s) => s.options);
  const takesLabel = (option: string): string => {
    if (option === UNCATEGORISED) return nameOf(null);
    const state = categoryState(option, categories);
    return state.kind === "live" ? state.name : categoryLabel(state);
  };

  return (
    <details
      className={styles.more}
      open={open}
      onToggle={(event) => onOpen(event.currentTarget.open)}
    >
      <summary className={styles.summary}>{rulesCopy.more}</summary>
      <div className={styles.fold}>
        <fieldset className={sheet.group}>
          <legend className={sheet.legend}>{rulesCopy.accounts}</legend>
          <p className={sheet.hint}>{rulesCopy.accountsHint}</p>
          {accountOptions.map((account) => (
            <label key={account} className={sheet.tick}>
              <input
                type="checkbox"
                checked={form.accounts.includes(account)}
                // An account outside the view is what the problem is about.
                aria-invalid={problems.accounts !== undefined && !accounts.includes(account)}
                aria-describedby={
                  problems.accounts === undefined ? undefined : `${id}-accounts-problem`
                }
                onChange={(event) =>
                  onChange({
                    accounts: accountOptions.filter((a) =>
                      a === account ? event.target.checked : form.accounts.includes(a),
                    ),
                  })
                }
              />
              {accounts.includes(account) ? account : rulesCopy.notInView(account)}
            </label>
          ))}
          <FieldProblem id={`${id}-accounts-problem`} text={problems.accounts} />
        </fieldset>

        <p className={sheet.hint}>{rulesCopy.amountHint}</p>
        <div className={styles.pair}>
          <Text
            id={`${id}-amount-from`}
            label={rulesCopy.amountFrom}
            value={form.amountFrom}
            inputMode="decimal"
            problem={problems.amountFrom}
            onChange={(amountFrom) => onChange({ amountFrom })}
          />
          <Text
            id={`${id}-amount-to`}
            label={rulesCopy.amountTo}
            value={form.amountTo}
            inputMode="decimal"
            problem={problems.amountTo}
            onChange={(amountTo) => onChange({ amountTo })}
          />
        </div>
        <div className={styles.pair}>
          <Text
            id={`${id}-date-from`}
            label={rulesCopy.dateFrom}
            type="date"
            value={form.dateFrom}
            problem={problems.dateFrom}
            onChange={(dateFrom) => onChange({ dateFrom })}
          />
          <Text
            id={`${id}-date-to`}
            label={rulesCopy.dateTo}
            type="date"
            value={form.dateTo}
            problem={problems.dateTo}
            onChange={(dateTo) => onChange({ dateTo })}
          />
        </div>

        {takesOffered ? (
          <fieldset className={sheet.group}>
            <legend className={sheet.legend}>{rulesCopy.takesOver}</legend>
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
                    aria-describedby={
                      problems.takesFrom === undefined ? undefined : `${id}-takes-problem`
                    }
                    onChange={(event) =>
                      onChange({
                        // In the order offered, so the rule reads the same whichever came first.
                        takesFrom: takesOptions.filter((o) =>
                          withOrWithout(form.takesFrom, option, event.target.checked).includes(o),
                        ),
                      })
                    }
                  />
                  {takesLabel(option)}
                </label>
              )}
            />
            <FieldProblem id={`${id}-takes-problem`} text={problems.takesFrom} />
          </fieldset>
        ) : null}

        <Text
          id={`${id}-counterparty-accounts`}
          label={rulesCopy.counterpartyAccounts}
          hint={
            held?.counterpartyAccounts === true
              ? `${rulesCopy.counterpartyAccountsHint} ${rulesCopy.heldAccounts}`
              : rulesCopy.counterpartyAccountsHint
          }
          value={form.counterpartyOthers}
          problem={problems.counterpartyAccounts}
          onChange={(counterpartyOthers) => onChange({ counterpartyOthers })}
        />
        <Text
          id={`${id}-name`}
          label={rulesCopy.name}
          value={form.name}
          maxLength={100}
          problem={problems.name}
          onChange={(name) => onChange({ name })}
        />
      </div>
    </details>
  );
}

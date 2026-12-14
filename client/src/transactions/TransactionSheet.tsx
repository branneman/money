// One transaction: where its money went, then every other field of the normalised view, its
// category and why, and what can be done about it: change it by hand, send it back to its rule,
// or open the rule that set it. The amount, the account and the counterparty are in the flow,
// so the list does not repeat them.
import type { Category, OwnerSet, Rule } from "@money/shared";

import { SaveStatus } from "../app/SaveStatus.tsx";
import { sheetCopy, tableCopy } from "../copy.ts";
import { formatAmount, formatDate, formatDateTime } from "../format.ts";
import type { Household } from "../household.ts";
import { describeMatch } from "../rules/describe.ts";
import controls from "../ui/controls.module.css";
import { Sheet } from "../ui/Sheet.tsx";
import styles from "../ui/Sheet.module.css";
import { CategoryPicker } from "./CategoryPicker.tsx";
import { MoneyFlow } from "./MoneyFlow.tsx";
import type { Row } from "./query.ts";
import type { Notice } from "./use-override-save.ts";
import { explain } from "./why.ts";

const orNothing = (value: string | null): string => value ?? sheetCopy.nothing;

export function TransactionSheet({
  row,
  lenses,
  accountNumbers,
  household,
  rules,
  categories,
  names,
  nameOf,
  saving,
  status,
  onSetByHand,
  onBackToRule,
  onOpenRule,
  onClose,
  returnFocus,
}: {
  row: Row;
  // The person's lenses and their accounts' numbers, for where the money went.
  lenses: readonly OwnerSet[];
  accountNumbers: Readonly<Record<string, string>>;
  // Every household account, for the words of a rule.
  household: Household;
  rules: readonly Rule[];
  categories: readonly Category[];
  // Category ids, and the uncategorised mark, to the words for them, for a rule in words.
  names: ReadonlyMap<string, string>;
  nameOf: (category: string | null) => string;
  // Whether any save is on its way, so none is started beside it.
  saving: boolean;
  // What this sheet's own saves have to say.
  status: Notice | null;
  onSetByHand: (category: Category) => void;
  onBackToRule: () => void;
  onOpenRule: (ruleId: string) => void;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const { transaction: t, categorised } = row;
  const why = explain(row, rules, categories);
  const original =
    t.original_amount !== null && t.original_currency !== null
      ? formatAmount(t.original_amount, t.original_currency)
      : null;

  const fields: [string, string][] = [
    [sheetCopy.fields.date, formatDate(t.date)],
    [
      sheetCopy.fields.valueDate,
      t.value_date === null ? sheetCopy.nothing : formatDate(t.value_date),
    ],
    [sheetCopy.fields.original, orNothing(original)],
    [sheetCopy.fields.description, t.description === "" ? sheetCopy.nothing : t.description],
    [sheetCopy.fields.code, orNothing(t.code)],
    [sheetCopy.fields.source, sheetCopy.sources[t.source]],
    [sheetCopy.fields.id, t.id],
    [sheetCopy.fields.firstSeen, formatDateTime(t.first_seen)],
    [sheetCopy.fields.revised, t.revised ? sheetCopy.yes : sheetCopy.no],
  ];

  const because = ((): string[] => {
    switch (why.kind) {
      case "hand":
        return [
          sheetCopy.byHand(why.by, formatDate(why.day)),
          sheetCopy.without(
            nameOf(why.without.category),
            why.without.why.kind === "rule"
              ? sheetCopy.withoutRule(why.without.why.index + 1)
              : sheetCopy.withoutNothing,
          ),
        ];
      case "rule":
        return [
          sheetCopy.byRule(
            why.position,
            why.rule.name,
            describeMatch(why.rule.match, names, household),
          ),
        ];
      case "none":
        return [sheetCopy.byNothing];
    }
  })();

  return (
    <Sheet
      title={t.counterparty_name ?? sheetCopy.untitled}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      <MoneyFlow transaction={t} lenses={lenses} accountNumbers={accountNumbers} />

      <dl className={styles.fields}>
        {fields.map(([label, value]) => (
          <div key={label} className={styles.field}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>

      <section className={styles.section}>
        <h3 className={styles.heading}>{sheetCopy.category}</h3>
        <p className={styles.line}>{nameOf(categorised.category)}</p>
        {because.map((line) => (
          <p key={line} className={styles.hint}>
            {line}
          </p>
        ))}
      </section>

      <section className={styles.section}>
        <h3 className={styles.heading}>{sheetCopy.changeByHand}</h3>
        <CategoryPicker
          categories={categories}
          action={tableCopy.setByHand}
          saving={saving}
          onPick={onSetByHand}
        />
        <div className={styles.actions}>
          {why.kind === "hand" ? (
            <button
              type="button"
              className={controls.button}
              disabled={saving}
              onClick={onBackToRule}
            >
              {tableCopy.removeHand(1)}
            </button>
          ) : null}
          {why.kind === "rule" ? (
            <button
              type="button"
              className={controls.button}
              onClick={() => onOpenRule(why.rule.id)}
            >
              {sheetCopy.openRule}
            </button>
          ) : null}
        </div>
      </section>

      <SaveStatus
        message={status?.text ?? null}
        problem={status?.problem === true}
        reloadLabel={status?.reloadLabel ?? null}
      />
    </Sheet>
  );
}

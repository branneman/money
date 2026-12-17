// One transaction: where its money went, then every other field of the normalised view, its
// category and why, its mark as one-off, its trip, and what can be done about it: change it by
// hand, send it back to its rule, or open the rule that set it. A transfer between own accounts
// has no category, is never a one-off and is in no trip, and none of these is offered for it.
// The amount, the account and the counterparty are in the flow, so the list does not repeat them.
import type { Category, OwnerSet, Rule, Trip } from "@money/shared";

import { SaveStatus } from "../app/SaveStatus.tsx";
import { sheetCopy, tableCopy } from "../copy.ts";
import { formatAmount, formatDate, formatDateTime, formatTripDays } from "../format.ts";
import type { Household } from "../household.ts";
import { describeMatch } from "../rules/describe.ts";
import controls from "../ui/controls.module.css";
import { Sheet } from "../ui/Sheet.tsx";
import styles from "../ui/Sheet.module.css";
import { CategoryPicker } from "./CategoryPicker.tsx";
import { MoneyFlow } from "./MoneyFlow.tsx";
import { OneOffSection } from "./OneOffSection.tsx";
import { categoryKeyOf } from "./query.ts";
import type { Place } from "../router.ts";
import { TripSection } from "./TripSection.tsx";
import type { Row } from "./query.ts";
import type { Notice } from "./use-change-save.ts";
import { actionsOf, explain, takenOver } from "./why.ts";

const orNothing = (value: string | null): string => value ?? sheetCopy.nothing;

export function TransactionSheet({
  row,
  lenses,
  household,
  rules,
  trips,
  categories,
  names,
  nameOf,
  saving,
  status,
  onSetByHand,
  onBackToRule,
  onOpenRule,
  onMark,
  onChangeNote,
  onUnmark,
  onAddToTrip,
  onRemoveFromTrip,
  onOpenTrip,
  onClose,
  returnFocus,
}: {
  row: Row;
  // The person's lenses, for the owners of an account.
  lenses: readonly OwnerSet[];
  // Every household account by number and by key: it names the words of a rule, and where the
  // money went.
  household: Household;
  rules: readonly Rule[];
  // The lens's trips, which come before its rules.
  trips: readonly Trip[];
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
  onOpenRule: (rule: Rule) => void;
  // Each answers whether the save worked.
  onMark: (note: string | null) => Promise<boolean>;
  onChangeNote: (note: string | null) => Promise<boolean>;
  onUnmark: () => Promise<boolean>;
  onAddToTrip: (tripId: string) => void;
  onRemoveFromTrip: () => void;
  // Opens a trip on Trips, with the sheet left behind.
  onOpenTrip: (place: Place) => void;
  onClose: () => void;
  returnFocus: () => void;
}) {
  const { transaction: t, categorised } = row;
  const why = explain(row, rules, categories, trips);
  const { byHand, backToRule, openRule } = actionsOf(why);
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
            why.without.rule !== null
              ? sheetCopy.withoutRule(why.without.rule)
              : why.without.trip !== null
                ? sheetCopy.withoutTrip(why.without.trip)
                : sheetCopy.withoutNothing,
          ),
          ...(why.addedTo === null ? [] : [sheetCopy.handInTrip(why.addedTo)]),
        ];
      case "trip":
        return [
          why.added
            ? sheetCopy.byTripAdded(why.trip.name)
            : sheetCopy.byTripDays(
                why.trip.name,
                formatTripDays(why.trip.from, why.trip.to),
                takenOver(why.trip.takes_from, names),
              ),
        ];
      case "rule":
        return [sheetCopy.byRule(why.title, describeMatch(why.rule.match, names, household))];
      case "none":
        return [sheetCopy.byNothing];
      case "own":
        return [sheetCopy.byOwn];
    }
  })();

  return (
    <Sheet
      title={t.counterparty_name ?? sheetCopy.untitled}
      onClose={onClose}
      returnFocus={returnFocus}
    >
      <MoneyFlow transaction={t} lenses={lenses} household={household} />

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
        <p className={styles.line}>{nameOf(categoryKeyOf(categorised))}</p>
        {because.map((line) => (
          <p key={line} className={styles.hint}>
            {line}
          </p>
        ))}
      </section>

      {categorised.own ? null : (
        <OneOffSection
          mark={row.oneOff}
          saving={saving}
          onMark={onMark}
          onChangeNote={onChangeNote}
          onUnmark={onUnmark}
        />
      )}

      {categorised.own ? null : (
        <TripSection
          row={row}
          trips={trips}
          saving={saving}
          onAdd={onAddToTrip}
          onRemove={onRemoveFromTrip}
          onOpenTrip={onOpenTrip}
        />
      )}

      {byHand ? (
        <section className={styles.section}>
          <h3 className={styles.heading}>{sheetCopy.changeByHand}</h3>
          <CategoryPicker
            categories={categories}
            action={tableCopy.setByHand}
            saving={saving}
            onPick={onSetByHand}
          />
          <div className={styles.actions}>
            {backToRule ? (
              <button
                type="button"
                className={controls.button}
                disabled={saving}
                onClick={onBackToRule}
              >
                {tableCopy.removeHand(1)}
              </button>
            ) : null}
            {openRule === null ? null : (
              <button
                type="button"
                className={controls.button}
                onClick={() => onOpenRule(openRule)}
              >
                {sheetCopy.openRule}
              </button>
            )}
          </div>
        </section>
      ) : null}

      <SaveStatus
        message={status?.text ?? null}
        problem={status?.problem === true}
        reloadLabel={status?.reloadLabel ?? null}
      />
    </Sheet>
  );
}

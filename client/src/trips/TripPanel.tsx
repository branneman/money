// A trip read, in the panel beside the list on a laptop and in the sheet on a phone, the parts
// Rules reads a rule in: its dates, its category and what it takes over, its total and the
// total per category it came from, and its added payments, those whose category is set by hand
// said apart. Edit and Delete lead to the editor (TripEditor.tsx); Remove from trip saves at once.
import { identityOf, UNCATEGORISED } from "@money/shared";
import type { Category, Transaction } from "@money/shared";
import type { Ref } from "react";

import { rulesCopy, sheetCopy, tableCopy, tripsCopy } from "../copy.ts";
import { formatTripDays, formatWholeEuros } from "../format.ts";
import type { Household } from "../household.ts";
import { categoryLabel } from "../rules/category-label.ts";
import { categoryState } from "../rules/change.ts";
import type { Side } from "../rules/RulePanel.tsx";
import controls from "../ui/controls.module.css";
import { MovedList } from "../ui/MovedList.tsx";
import sheet from "../ui/Sheet.module.css";
import { ADDED } from "./summary.ts";
import type { TripTotal } from "./summary.ts";
import styles from "./Trips.module.css";

// More than a page of added payments is cut, as a preview's list is.
const SHOWN = 50;

const euros = (cents: number): string => formatWholeEuros(cents, { symbol: true });

// Added payments, each with the key that takes it out of the trip. More than a page is cut.
function Payments({
  payments,
  household,
  saving,
  onRemove,
}: {
  payments: readonly Transaction[];
  household: Household;
  saving: boolean;
  onRemove: (payment: Transaction) => void;
}) {
  return (
    <ul className={styles.payments}>
      {payments.slice(0, SHOWN).map((payment) => (
        <li key={identityOf(payment)} className={styles.payment}>
          <MovedList
            transactions={[payment]}
            shown={1}
            andMore={rulesCopy.andMore}
            household={household}
          />
          <button
            type="button"
            className={controls.button}
            disabled={saving}
            onClick={() => onRemove(payment)}
          >
            {tripsCopy.removeFromTrip}
          </button>
        </li>
      ))}
      {payments.length > SHOWN ? (
        <li className={styles.hint}>{rulesCopy.andMore(payments.length - SHOWN)}</li>
      ) : null}
    </ul>
  );
}

function TripBody({
  total,
  categories,
  payments,
  household,
  onRemove,
  onDelete,
  onShowAll,
  saving,
}: {
  total: TripTotal;
  categories: readonly Category[];
  // The trip's added payments the lens holds; those set by hand are listed apart, said so.
  payments: readonly Transaction[];
  household: Household;
  onRemove: (payment: Transaction) => void;
  onDelete: () => void;
  onShowAll: () => void;
  saving: boolean;
}) {
  const { trip } = total;
  const nameOf = (id: string): string =>
    id === UNCATEGORISED ? tableCopy.uncategorised : categoryLabel(categoryState(id, categories));
  const takes = [
    ...trip.takes_from.filter((id) => id !== UNCATEGORISED).map(nameOf),
    ...(trip.takes_from.includes(UNCATEGORISED) ? [tripsCopy.uncategorised] : []),
  ];
  const hand = new Set(total.handSet.map((ref) => identityOf(ref)));
  const set = payments.filter((t) => hand.has(identityOf(t)));
  const counted = payments.filter((t) => !hand.has(identityOf(t)));
  return (
    <>
      <p className={styles.line}>{tripsCopy.dates(formatTripDays(trip.from, trip.to))}</p>
      <dl className={sheet.fields}>
        <div className={sheet.field}>
          <dt>{tripsCopy.category}</dt>
          <dd>{categoryLabel(categoryState(trip.category, categories))}</dd>
        </div>
        <div className={sheet.field}>
          <dt>{tripsCopy.takesOver}</dt>
          <dd>{takes.length === 0 ? tripsCopy.takesOverNothing : tripsCopy.onItsDays(takes)}</dd>
        </div>
      </dl>
      <div className={styles.part}>
        <h3 className={styles.subheading}>{tripsCopy.total}</h3>
        <p className={styles.line}>{tripsCopy.totalOf(euros(total.cents), total.count)}</p>
        {total.count + total.leftOut === 0 ? null : (
          <div className={styles.actions}>
            <button type="button" className={controls.button} onClick={onShowAll}>
              {tripsCopy.showAll(total.count + total.leftOut)}
            </button>
          </div>
        )}
        {total.leftOut === 0 ? null : (
          <p className={styles.hint}>{tripsCopy.leftOutOf(total.leftOut)}</p>
        )}
        {total.byCategory.length === 0 ? null : (
          <ul className={styles.from} aria-label={tripsCopy.fromEach}>
            {total.byCategory.map(({ category, cents }) => (
              <li key={category} className={styles.fromRow}>
                <span>{category === ADDED ? tripsCopy.added : nameOf(category)}</span>
                <span className={styles.amount}>{euros(cents)}</span>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className={styles.part}>
        <h3 className={styles.subheading}>{tripsCopy.addedPayments}</h3>
        {payments.length === 0 ? (
          <p className={styles.hint}>{tripsCopy.noAddedPayments}</p>
        ) : counted.length === 0 ? null : (
          <Payments payments={counted} household={household} saving={saving} onRemove={onRemove} />
        )}
        {set.length === 0 ? null : (
          <>
            <p className={styles.line}>{sheetCopy.handInTrip(trip.name)}</p>
            <Payments payments={set} household={household} saving={saving} onRemove={onRemove} />
          </>
        )}
      </div>
      <div className={styles.actions}>
        <button type="button" className={controls.button} disabled={saving} onClick={onDelete}>
          {tripsCopy.delete}
        </button>
      </div>
    </>
  );
}

// A trip read: its place, its name and what the panel or the sheet holds.
export const tripSide = (props: {
  total: TripTotal;
  categories: readonly Category[];
  payments: readonly Transaction[];
  household: Household;
  // The Edit key, for focus to come back to when an edit is cancelled.
  editRef: Ref<HTMLButtonElement>;
  onEdit: () => void;
  onDelete: () => void;
  onRemove: (payment: Transaction) => void;
  // Opens the trip's transactions: those whose category it sets, on its days or added.
  onShowAll: () => void;
  saving: boolean;
}): Side => ({
  place: tripsCopy.place,
  title: props.total.trip.name,
  actions: (
    <button ref={props.editRef} type="button" className={controls.button} onClick={props.onEdit}>
      {tripsCopy.edit}
    </button>
  ),
  body: (
    <TripBody
      key={props.total.trip.id}
      total={props.total}
      categories={props.categories}
      payments={props.payments}
      household={props.household}
      onRemove={props.onRemove}
      onDelete={props.onDelete}
      onShowAll={props.onShowAll}
      saving={props.saving}
    />
  ),
  shows: props.total.trip.id,
  cancel: null,
});

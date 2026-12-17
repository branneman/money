// A trip read, in the panel beside the list on a laptop and in the sheet on a phone, the parts
// Rules reads a rule in: its dates, its category and what it takes over, its total and the
// total per category it came from, and its added payments, those whose category is set by hand
// said apart. Edit, Delete and Remove from trip come with the editor.
import { identityOf, UNCATEGORISED } from "@money/shared";
import type { Category, Transaction } from "@money/shared";

import { rulesCopy, sheetCopy, tableCopy, tripsCopy } from "../copy.ts";
import { formatDate, formatWholeEuros } from "../format.ts";
import type { Household } from "../household.ts";
import { categoryLabel } from "../rules/category-label.ts";
import { categoryState } from "../rules/change.ts";
import type { Side } from "../rules/RulePanel.tsx";
import { MovedList } from "../ui/MovedList.tsx";
import sheet from "../ui/Sheet.module.css";
import { ADDED } from "./summary.ts";
import type { TripTotal } from "./summary.ts";
import styles from "./Trips.module.css";

// More than a page of added payments is cut, as a preview's list is.
const SHOWN = 50;

const euros = (cents: number): string => formatWholeEuros(cents, { symbol: true });

function TripBody({
  total,
  categories,
  payments,
  household,
}: {
  total: TripTotal;
  categories: readonly Category[];
  // The trip's added payments the lens holds; those set by hand are listed apart, said so.
  payments: readonly Transaction[];
  household: Household;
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
      <p className={styles.line}>{tripsCopy.dates(formatDate(trip.from), formatDate(trip.to))}</p>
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
          <MovedList
            transactions={counted}
            shown={SHOWN}
            andMore={rulesCopy.andMore}
            household={household}
          />
        )}
        {set.length === 0 ? null : (
          <>
            <p className={styles.line}>{sheetCopy.handInTrip(trip.name)}</p>
            <MovedList
              transactions={set}
              shown={SHOWN}
              andMore={rulesCopy.andMore}
              household={household}
            />
          </>
        )}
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
}): Side => ({
  place: tripsCopy.place,
  title: props.total.trip.name,
  actions: null,
  body: <TripBody key={props.total.trip.id} {...props} />,
  shows: props.total.trip.id,
  cancel: null,
});

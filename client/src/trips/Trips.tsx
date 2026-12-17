// What the trips cost: a line over every year with a trip, a select of the trip categories, and
// the years newest first, each trip in a year with its dates and its total, and under them what
// was spent in the trip categories outside any trip. A trip is read in a panel beside the list
// on a laptop and in a sheet on a phone, as Rules reads a rule. The address names the trip
// (../router.ts), and the screen draws what it names: one of another of the person's lenses
// shows that lens, and one in none leaves nothing chosen. The category chosen is kept for the
// lens while the page lasts, and is "All trips" whenever the screen opens afresh. A trip is
// added, edited and deleted in the same panel or sheet (TripEditor.tsx); while one is edited the
// rest of the screen rests, and Escape or Back cancels the edit, as on Rules.
import { EMPTY_TRIPS } from "@money/shared";
import { useEffect, useMemo, useRef, useState } from "react";

import type { Transaction } from "@money/shared";
import type { ScreenProps } from "../app/screen.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { labels, tripsCopy } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import { newId } from "../data/store.ts";
import { formatDateRange, formatWholeEuros } from "../format.ts";
import { householdOf } from "../household.ts";
import { categoryLabel } from "../rules/category-label.ts";
import { categoryState } from "../rules/change.ts";
import { NOT_SEEN, sheetSeen } from "../rules/place.ts";
import { RulePanel, RuleSheet } from "../rules/RulePanel.tsx";
import { placeOf, urlOf } from "../router.ts";
import { told } from "../transactions/use-change-save.ts";
import type { Notice } from "../transactions/use-change-save.ts";
import { useBackCloses } from "../ui/backCloses.ts";
import controls from "../ui/controls.module.css";
import { useWide } from "../ui/wide.ts";
import { deletingOf, editingOf, newEditing, withoutPayment } from "./editing.ts";
import type { TripEditState } from "./editing.ts";
import { keptCategoryOf, tripCategory, tripHeadline, tripsKey, tripYears } from "./summary.ts";
import type { TripTotal } from "./summary.ts";
import { tripSide } from "./TripPanel.tsx";
import { useTripEdit, useTripSave } from "./TripEditor.tsx";
import type { TripDone } from "./TripEditor.tsx";
import styles from "./Trips.module.css";

// The width at which a trip is read beside the list rather than in a sheet, as Rules has it.
const WIDE_EM = 52;

const euros = (cents: number): string => formatWholeEuros(cents, { symbol: true });

export function Trips(props: ScreenProps) {
  const { store, lens, headingRef, memory, replace, showLens } = props;
  if (props.place.screen !== "trips") throw new Error("the Trips screen was given another screen");
  const named = props.place.trip ?? null;
  const key = urlOf(props.place);
  const screenRef = useRef<HTMLDivElement>(null);
  const wide = useWide(screenRef, WIDE_EM);
  const [now] = useState(() => new Date());

  const trips = (store.data.trips[lens.key] ?? EMPTY_TRIPS).trips;
  const categories = store.data.categories.categories;
  const household = useMemo(() => householdOf(store.data), [store.data]);
  const rows = useMemo(() => rowsOf(store, lens), [store, lens]);

  // The categories with a trip of the lens, by name.
  const offered = useMemo(() => {
    const ids = [...new Set(trips.map((trip) => tripCategory(trip, categories)))];
    const nameOf = (id: string): string => categoryLabel(categoryState(id, categories));
    return ids.sort((a, b) => nameOf(a).localeCompare(nameOf(b)));
  }, [trips, categories]);
  const nameOfCategory = (id: string): string => categoryLabel(categoryState(id, categories));

  // Read once, as the screen opens.
  const [chosenKept] = useState(() => keptCategoryOf(memory.recall(tripsKey(lens.key)), offered));
  const [chosen, setChosen] = useState<string | null>(chosenKept);
  const namedTrip = named === null ? null : (trips.find((trip) => trip.id === named) ?? null);
  // A category no trip has any more is no choice. And a trip the address names that the category
  // chosen hides is shown by choosing all trips, once, as the address is reached: a choice made
  // afterwards in the select is the person's own.
  const [arrivedAt, setArrivedAt] = useState<string | null>(null);
  if (arrivedAt !== key) {
    setArrivedAt(key);
    if (chosen !== null && namedTrip !== null && tripCategory(namedTrip, categories) !== chosen)
      setChosen(null);
  }
  if (chosen !== null && !offered.includes(chosen)) setChosen(null);
  useEffect(() => {
    memory.keep(tripsKey(lens.key), { category: chosen });
  }, [memory, lens.key, chosen]);

  const years = useMemo(
    () =>
      tripYears(
        rows,
        trips,
        store.categorised,
        chosen === null ? "all" : new Set([chosen]),
        categories,
      ),
    [rows, trips, store.categorised, chosen, categories],
  );
  const headline = tripHeadline(years, now);
  const total: TripTotal | null =
    namedTrip === null
      ? null
      : (years.flatMap((year) => year.trips).find((t) => t.trip.id === namedTrip.id) ?? null);
  const shownCategories = chosen === null ? offered : [chosen];
  const outsideIn =
    shownCategories.length === 1 ? nameOfCategory(shownCategories[0]) : tripsCopy.tripCategories;
  const otherYear = years.some((year) => year.trips.some((t) => t.otherYear));

  // A trip of another of the person's lenses: that lens is shown, and its screen opens on it.
  const elsewhere =
    named !== null && namedTrip === null
      ? (store.data.lenses.find(
          (l) =>
            l.key !== lens.key &&
            (store.data.trips[l.key]?.trips ?? []).some((t) => t.id === named),
        ) ?? null)
      : null;
  useEffect(() => {
    if (elsewhere !== null) showLens(elsewhere.key);
  }, [elsewhere]);

  const [editing, setEditing] = useState<TripEditState | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);

  // On a phone the named trip's sheet is open when its address was reached on the phone.
  const [seen, setSeen] = useState(NOT_SEEN);
  const seenNow = sheetSeen(seen, key, wide);
  if (seenNow !== seen) setSeen(seenNow);
  const sheetOpen =
    wide === false && (editing !== null || (seenNow.open === key && total !== null));

  const panelId = "trip-panel";
  const opener = useRef<HTMLElement | null>(null);
  const panelHeading = useRef<HTMLHeadingElement>(null);

  const payments = useMemo(() => {
    if (total === null) return [];
    const wanted = new Set(total.trip.payments.map((p) => `${p.account}|${p.source}|${p.id}`));
    return rows
      .map((row) => row.transaction)
      .filter((t) => wanted.has(`${t.account}|${t.source}|${t.id}`));
  }, [rows, total]);

  // What to do once a trip chosen on a laptop is drawn: its title takes focus, and its row is
  // scrolled into view, as Rules does for a rule.
  const afterDraw = useRef<(() => void) | null>(null);
  useEffect(() => {
    const run = afterDraw.current;
    afterDraw.current = null;
    run?.();
  });

  const choose = (id: string, element: HTMLElement): void => {
    if (wide === false) opener.current = element;
    else if (wide === true) {
      afterDraw.current = () => {
        panelHeading.current?.focus({ preventScroll: true });
        element.scrollIntoView({ block: "nearest" });
      };
    }
    replace({ screen: "trips", trip: id });
  };
  // Close, Escape, the backdrop or Back: the address names the screen alone, unless back has
  // already gone somewhere else.
  const closeSheet = (): void => {
    const here = placeOf(location.pathname, location.search, location.hash);
    if (here.screen === "trips" && here.trip === named) replace({ screen: "trips" });
  };
  const focusBack = (element: HTMLElement | null): void => {
    if (element?.isConnected === true) element.focus();
    else headingRef.current?.focus();
  };

  // Adding, editing and deleting. The edit is one value, begun when its key is pressed and
  // dropped when it ends.
  const editKey = useRef<HTMLButtonElement>(null);
  const startEditing = (editingFor: typeof editingOf): void => {
    if (namedTrip === null) throw new Error("a trip was edited with none read");
    setNotice(null);
    setEditing(editingFor(namedTrip));
    if (wide === true) afterDraw.current = () => panelHeading.current?.focus();
  };
  const startNew = (element: HTMLElement): void => {
    opener.current = element;
    setNotice(null);
    setEditing(
      newEditing(
        trips,
        categories,
        newId("t", (bytes) => crypto.getRandomValues(bytes)),
      ),
    );
    if (wide === true) afterDraw.current = () => panelHeading.current?.focus();
  };
  // Cancel, Escape or Back: nothing is saved. Focus goes back to the key that began the edit.
  const cancelEdit = (): void => {
    const wasNew = editing?.base === null;
    setEditing(null);
    if (wide !== true) return;
    afterDraw.current = wasNew ? () => focusBack(opener.current) : () => focusBack(editKey.current);
  };
  useBackCloses(editing !== null, cancelEdit);
  // Saved or deleted: the screen says how it went, and reads the trip saved; after a deletion
  // the screen alone.
  const editDone = (done: TripDone): void => {
    setEditing((current) => (current !== null && current.id !== done.id ? current : null));
    setNotice(told(done.text));
    replace(done.chosen === null ? { screen: "trips" } : { screen: "trips", trip: done.chosen });
    if (wide === true) {
      afterDraw.current =
        done.chosen === null
          ? () => focusBack(headingRef.current)
          : () => panelHeading.current?.focus();
    }
  };
  const edit = useTripEdit({
    editing,
    onEditing: (update) => setEditing((current) => (current === null ? null : update(current))),
    store,
    lens,
    api: props.api,
    csrf: props.csrf,
    onStore: props.onStore,
    onCancel: cancelEdit,
    onDone: editDone,
  });
  // "Remove from trip" saves at once: the trip put without the payment.
  const tripSave = useTripSave({
    store,
    lens,
    api: props.api,
    csrf: props.csrf,
    onStore: props.onStore,
  });
  const removePayment = async (payment: Transaction): Promise<void> => {
    if (namedTrip === null) throw new Error("a payment was removed from no trip");
    setNotice(null);
    const saved = await tripSave.save(withoutPayment(namedTrip, payment, tripSave.doc.version));
    switch (saved.kind) {
      case "saved":
        setNotice(told(tripsCopy.removedPayment));
        return;
      case "theirs":
        setNotice(told(tripsCopy.theirsShown));
        return;
      case "invalid":
        setNotice({ text: tripsCopy.problemOther, reloadLabel: null, problem: true });
        return;
      case "stale":
      case "failed":
        setNotice(saved.notice);
        return;
    }
  };

  const side =
    edit ??
    (total === null
      ? null
      : tripSide({
          total,
          categories,
          payments,
          household,
          editRef: editKey,
          onEdit: () => startEditing(editingOf),
          onDelete: () => startEditing(deletingOf),
          onRemove: (payment) => void removePayment(payment),
          onShowAll: () =>
            props.navigate({ screen: "transactions", rule: null, trip: total.trip.id }),
          saving: tripSave.saving,
        }));
  // While a trip is edited, the rest of the screen rests: dimmed, and out of reach.
  const resting = editing !== null;

  const restClass = resting ? styles.resting : undefined;
  return (
    <div ref={screenRef} className={styles.screen}>
      <div className={styles.head}>
        <h1 ref={headingRef} tabIndex={-1}>
          {labels.trips}
        </h1>
        <button
          type="button"
          className={resting ? `${controls.button} ${styles.resting}` : controls.button}
          inert={resting}
          onClick={(event) => startNew(event.currentTarget)}
        >
          {tripsCopy.add}
        </button>
      </div>
      {/* Always on the page, so its words are heard when they arrive. */}
      <SaveStatus
        message={notice?.text ?? null}
        problem={notice?.problem === true}
        reloadLabel={notice?.reloadLabel ?? null}
      />
      {trips.length === 0 ? null : (
        <div className={restClass} inert={resting}>
          <p className={styles.headline}>
            {tripsCopy.headline(euros(headline.cents), headline.years, euros(headline.perYear))}
          </p>
          <label className={styles.label}>
            {tripsCopy.show}
            <select
              className={controls.select}
              value={chosen ?? ""}
              onChange={(event) => {
                const value = event.target.value;
                const category = value === "" ? null : (offered.find((id) => id === value) ?? null);
                if (value !== "" && category === null) {
                  throw new Error("the select offered an unknown category");
                }
                setChosen(category);
                // A trip the new choice hides is no longer read.
                if (
                  namedTrip !== null &&
                  category !== null &&
                  tripCategory(namedTrip, categories) !== category
                ) {
                  replace({ screen: "trips" });
                }
              }}
            >
              <option value="">{tripsCopy.allTrips}</option>
              {offered.map((id) => (
                <option key={id} value={id}>
                  {nameOfCategory(id)}
                </option>
              ))}
            </select>
          </label>
        </div>
      )}
      <div className={wide === true ? `${styles.body} ${styles.beside}` : styles.body}>
        <div className={resting ? `${styles.list} ${styles.resting}` : styles.list} inert={resting}>
          {trips.length === 0 ? <p className={styles.line}>{tripsCopy.empty}</p> : null}
          <ul className={styles.years}>
            {years.map((year) => (
              <li key={year.year} className={styles.year}>
                <h2 className={styles.yearHead}>
                  <span>{year.year}</span>
                  <span className={styles.amount}>{euros(year.cents)}</span>
                </h2>
                {year.trips.length === 0 ? null : (
                  <ul className={styles.rows}>
                    {year.trips.map(({ trip, cents }) => {
                      const current = wide === true && trip.id === named;
                      return (
                        <li key={trip.id} className={current ? styles.chosen : undefined}>
                          <button
                            type="button"
                            className={styles.row}
                            aria-current={current ? true : undefined}
                            aria-controls={wide === true ? panelId : undefined}
                            onClick={(event) => choose(trip.id, event.currentTarget)}
                          >
                            <span className={styles.name}>{trip.name}</span>
                            <span className={styles.dates}>
                              {formatDateRange(trip.from, trip.to)}
                            </span>
                            <span className={styles.amount}>{euros(cents)}</span>
                            <span className={styles.chevron} aria-hidden="true">
                              ›
                            </span>
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                )}
                {year.outside === 0 ? null : (
                  <p className={styles.note}>
                    {tripsCopy.outside(euros(year.outside), outsideIn, year.year)}
                  </p>
                )}
              </li>
            ))}
          </ul>
          {otherYear ? <p className={styles.note}>{tripsCopy.otherYear}</p> : null}
        </div>
        {wide === true && side !== null ? (
          <RulePanel id={panelId} side={side} headingRef={panelHeading} />
        ) : null}
      </div>
      {sheetOpen && side !== null ? (
        <RuleSheet side={side} onClose={closeSheet} returnFocus={() => focusBack(opener.current)} />
      ) : null}
    </div>
  );
}

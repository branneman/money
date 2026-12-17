// A transaction's trip, in its sheet, and the select of trips that the sheet and the selection bar
// share. In a trip: its name, as a link to it on Trips, and for a payment added to it a key to
// take it out; the days a trip holds are not the payment's to remove. In none: the select of the
// lens's trips, the one whose days hold the date first, and the key that adds it. A transfer
// between own accounts is in no trip and is offered none, and with no trips there is nothing to
// choose.
import { identityOf } from "@money/shared";
import type { Trip } from "@money/shared";
import { useId, useState } from "react";
import type { MouseEvent } from "react";

import { sheetCopy, tableCopy, tripsCopy } from "../copy.ts";
import type { Place } from "../router.ts";
import { urlOf } from "../router.ts";
import controls from "../ui/controls.module.css";
import sheet from "../ui/Sheet.module.css";
import styles from "./Transactions.module.css";
import type { Row } from "./query.ts";
import { tripChoices } from "./trips.ts";

export type Adding = {
  // The key's words.
  words: string;
  // Whether there is nothing for it to add, which rests it.
  rests: boolean;
};

// A trip to add to: a native select of the trips in the order given, and the key that adds. The
// caller says the key's words and whether it rests, for the trip chosen, or for none yet; no trip
// chosen rests it too.
export function TripPicker({
  trips,
  adding,
  saving,
  onPick,
}: {
  trips: readonly Trip[];
  adding: (tripId: string | null) => Adding;
  saving: boolean;
  onPick: (tripId: string) => void;
}) {
  const id = useId();
  const [chosen, setChosen] = useState("");
  const trip = trips.find((t) => t.id === chosen);
  const { words, rests } = adding(trip?.id ?? null);
  if (trips.length === 0) return <p className={styles.hint}>{tableCopy.noTripsYet}</p>;
  return (
    <div className={styles.picker}>
      <label className={styles.label} htmlFor={id}>
        {tableCopy.tripToAddTo}
      </label>
      <div className={styles.inline}>
        <select
          id={id}
          className={controls.select}
          value={chosen}
          onChange={(event) => setChosen(event.target.value)}
        >
          <option value="">{tableCopy.chooseTrip}</option>
          {trips.map((t) => (
            <option key={t.id} value={t.id}>
              {t.name}
            </option>
          ))}
        </select>
        <button
          type="button"
          className={controls.button}
          disabled={saving || trip === undefined || rests}
          onClick={() => {
            if (trip !== undefined) onPick(trip.id);
          }}
        >
          {words}
        </button>
      </div>
    </div>
  );
}

// The trip a row is in, as it is added to it or holds its days.
export const tripOfRow = (
  row: Row,
  trips: readonly Trip[],
): { trip: Trip; added: boolean } | null => {
  const identity = identityOf(row.transaction);
  const added = trips.find((t) => t.payments.some((p) => identityOf(p) === identity));
  if (added !== undefined) return { trip: added, added: true };
  if (row.categorised.own || row.categorised.why.kind !== "trip") return null;
  const { tripId } = row.categorised.why;
  const held = trips.find((t) => t.id === tripId);
  return held === undefined ? null : { trip: held, added: false };
};

const isPlainClick = (event: MouseEvent): boolean =>
  event.button === 0 && !event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey;

export function TripSection({
  row,
  trips,
  saving,
  onAdd,
  onRemove,
  onOpenTrip,
}: {
  row: Row;
  trips: readonly Trip[];
  saving: boolean;
  onAdd: (tripId: string) => void;
  onRemove: () => void;
  onOpenTrip: (place: Place) => void;
}) {
  const now = tripOfRow(row, trips);
  if (now === null && trips.length === 0) return null;
  const place: Place | null = now === null ? null : { screen: "trips", trip: now.trip.id };
  return (
    <section className={sheet.section}>
      <h3 className={sheet.heading}>{sheetCopy.trip}</h3>
      {now === null || place === null ? (
        <TripPicker
          trips={tripChoices(trips, row.transaction.date)}
          adding={() => ({ words: sheetCopy.addToTrip, rests: false })}
          saving={saving}
          onPick={onAdd}
        />
      ) : (
        <>
          <p className={sheet.line}>
            <a
              className={styles.tripLink}
              href={urlOf(place)}
              onClick={(event) => {
                if (!isPlainClick(event)) return;
                event.preventDefault();
                onOpenTrip(place);
              }}
            >
              {now.trip.name}
            </a>
          </p>
          {now.added ? (
            <div className={sheet.actions}>
              <button
                type="button"
                className={controls.button}
                disabled={saving}
                onClick={onRemove}
              >
                {tripsCopy.removeFromTrip}
              </button>
            </div>
          ) : null}
        </>
      )}
    </section>
  );
}

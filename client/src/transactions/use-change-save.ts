// Saving a change to one of the lens's lists (its overrides, its one-offs, its trips) from the
// screen (its selection bar) or from a sheet, and the words for how it went. One save at a time, whichever
// list it writes. The change is built against the version the store holds when it is sent.
// Each save belongs to the place it came from, and its words are shown only there: a save from
// the screen that ends after a sheet was opened does not speak inside the sheet.
import { EMPTY_ONE_OFFS, EMPTY_OVERRIDES, EMPTY_TRIPS, applyTripChange } from "@money/shared";
import type {
  OneOffChange,
  OneOffsDocument,
  OverrideChange,
  OverridesDocument,
  OwnerSet,
  TransactionRef,
  TripChange,
  TripsDocument,
} from "@money/shared";
import { useState } from "react";

import type { Api, SaveResult } from "../api.ts";
import { failedNotice } from "../app/save-outcome.ts";
import { tableCopy, tripsCopy } from "../copy.ts";
import { rebaseOneOffChange, rebaseOverrideChange } from "../data/edits.ts";
import type { ListChange, Rebased } from "../data/edits.ts";
import { withOneOffs, withOverrides, withTrips } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { problemWords, saveTripChange } from "../trips/save.ts";
import { sendChange } from "./send-change.ts";

// Words for how a save went. A problem is one that needs the person's hand: a save that
// failed or was refused, which the signal dot marks.
export type Notice = { text: string; reloadLabel: string | null; problem: boolean };

export type Place = "screen" | "sheet";

export const told = (text: string): Notice => ({ text, reloadLabel: null, problem: false });

export const refused = (text: string): Notice => ({ text, reloadLabel: null, problem: true });

// A list a change can be saved to: where the store holds the lens's document, how it is saved,
// how a saved one goes back into the store, and how a stale change is rebased.
export type ListDocument<C, D> = {
  stored: (store: Store, lens: OwnerSet) => D;
  save: (api: Api, csrf: string, set: string, change: C) => Promise<SaveResult<D>>;
  into: (store: Store, lens: OwnerSet, doc: D) => Store;
  rebase: (change: C, base: D, current: D) => Rebased<C>;
};

export const OVERRIDES: ListDocument<OverrideChange, OverridesDocument> = {
  stored: (store, lens) => store.data.overrides[lens.key] ?? EMPTY_OVERRIDES,
  save: (api, csrf, set, change) => api.saveOverrides(csrf, set, change),
  into: withOverrides,
  rebase: rebaseOverrideChange,
};

export const ONE_OFFS: ListDocument<OneOffChange, OneOffsDocument> = {
  stored: (store, lens) => store.data.oneOffs[lens.key] ?? EMPTY_ONE_OFFS,
  save: (api, csrf, set, change) => api.saveOneOffs(csrf, set, change),
  into: withOneOffs,
  rebase: rebaseOneOffChange,
};

export const useChangeSave = ({
  store,
  lens,
  api,
  csrf,
  onStore,
}: {
  store: Store;
  lens: OwnerSet;
  api: Api;
  csrf: string;
  onStore: (update: (current: Store) => Store) => void;
}) => {
  // Where the save on its way came from, or null when none is.
  const [saving, setSaving] = useState<Place | null>(null);
  const [said, setSaid] = useState<{ place: Place; notice: Notice } | null>(null);

  // Words for a place; null clears that place's words only.
  const say = (place: Place, notice: Notice | null): void =>
    setSaid((current) =>
      notice !== null ? { place, notice } : current?.place === place ? null : current,
    );

  // What a place shows: "Saving" while its own save is on its way, else its last words.
  const statusAt = (place: Place): Notice | null => {
    if (saving === place) return told(tableCopy.saving);
    return said?.place === place ? said.notice : null;
  };

  // True when the change was saved, in whole or in the part the other person left alone.
  const send = async <
    C extends ListChange<{ transaction: TransactionRef }>,
    D extends { version: number },
  >(
    place: Place,
    list: ListDocument<C, D>,
    build: (version: number) => C,
    done: (saved: number) => string,
  ): Promise<boolean> => {
    const base = list.stored(store, lens);
    const change = build(base.version);
    setSaving(place);
    say(place, null);
    try {
      const sent = await sendChange(
        (c: C) => list.save(api, csrf, lens.key, c),
        change,
        base,
        list.rebase,
      );
      switch (sent.kind) {
        case "too-many":
          say(place, refused(tableCopy.tooMany(sent.count)));
          return false;
        case "conflicted":
          onStore((s) => list.into(s, lens, sent.current));
          say(place, told(tableCopy.conflicts(sent.conflicts)));
          return false;
        case "saved": {
          onStore((s) => list.into(s, lens, sent.document));
          const text = done(change.set.length + change.clear.length - sent.conflicts);
          say(
            place,
            told(sent.conflicts === 0 ? text : `${text} ${tableCopy.conflicts(sent.conflicts)}`),
          );
          return true;
        }
        case "failed": {
          const { latest, result } = sent;
          if (latest !== null) onStore((s) => list.into(s, lens, latest));
          say(place, failedNotice(result));
          return false;
        }
      }
    } finally {
      setSaving(null);
    }
  };

  // Saves a change to the lens's trips, built from the trips as the store holds them: the
  // other person's newer save is taken in, and ours applied over it unless it touched the same
  // trips (../trips/save.ts). True when the change was saved.
  const sendTrips = async (
    place: Place,
    build: (doc: TripsDocument) => TripChange,
    done: string,
  ): Promise<boolean> => {
    const base = store.data.trips[lens.key] ?? EMPTY_TRIPS;
    const change = build(base);
    if (change.put.length === 0 && change.remove.length === 0) {
      throw new Error("a change to the trips with nothing in it was sent");
    }
    setSaving(place);
    say(place, null);
    try {
      const saved = await saveTripChange((c) => api.saveTrips(csrf, lens.key, c), change, base);
      if (saved.kind !== "failed" && saved.document !== null) {
        const taken = saved.document;
        onStore((s) => withTrips(s, lens, taken));
      }
      switch (saved.kind) {
        case "saved":
          say(place, told(done));
          return true;
        case "theirs":
          say(place, told(tripsCopy.theirsShown));
          return false;
        case "invalid": {
          // The positions the server names are in the trips after the change.
          const after = applyTripChange(saved.document?.trips ?? base.trips, {
            ...change,
            version: 0,
          });
          const words = [...new Set(problemWords(saved.problems, after))];
          say(place, refused(words.join(" ")));
          return false;
        }
        case "stale":
        case "failed":
          say(place, saved.notice);
          return false;
      }
    } finally {
      setSaving(null);
    }
  };

  return { saving: saving !== null, statusAt, say, send, sendTrips };
};

// Saving a change to the lens's overrides from the screen (its selection bar) or from a sheet, and
// the words for how it went. The change is built against the version the store holds when it
// is sent. Each save belongs to the place it came from, and its words are shown only there:
// a save from the screen that ends after a sheet was opened does not speak inside the sheet.
import { EMPTY_OVERRIDES } from "@money/shared";
import type { OverrideChange, OwnerSet } from "@money/shared";
import { useState } from "react";

import type { Api } from "../api.ts";
import { failedNotice } from "../app/save-outcome.ts";
import { tableCopy } from "../copy.ts";
import { withOverrides } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { sendOverrides } from "./send-overrides.ts";

// Words for how a save went. A problem is one that needs the person's hand: a save that
// failed or was refused, which the signal dot marks.
export type Notice = { text: string; reloadLabel: string | null; problem: boolean };

export type Place = "screen" | "sheet";

export const told = (text: string): Notice => ({ text, reloadLabel: null, problem: false });

export const refused = (text: string): Notice => ({ text, reloadLabel: null, problem: true });

export const useOverrideSave = ({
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
  const send = async (
    place: Place,
    build: (version: number) => OverrideChange,
    done: (saved: number) => string,
  ): Promise<boolean> => {
    const base = store.data.overrides[lens.key] ?? EMPTY_OVERRIDES;
    const change = build(base.version);
    setSaving(place);
    say(place, null);
    try {
      const sent = await sendOverrides((c) => api.saveOverrides(csrf, lens.key, c), change, base);
      switch (sent.kind) {
        case "too-many":
          say(place, refused(tableCopy.tooMany(sent.count)));
          return false;
        case "conflicted":
          onStore((s) => withOverrides(s, lens, sent.current));
          say(place, told(tableCopy.conflicts(sent.conflicts)));
          return false;
        case "saved": {
          onStore((s) => withOverrides(s, lens, sent.document));
          const text = done(change.set.length + change.clear.length - sent.conflicts);
          say(
            place,
            told(sent.conflicts === 0 ? text : `${text} ${tableCopy.conflicts(sent.conflicts)}`),
          );
          return true;
        }
        case "failed": {
          const { latest, result } = sent;
          if (latest !== null) onStore((s) => withOverrides(s, lens, latest));
          say(place, failedNotice(result));
          return false;
        }
      }
    } finally {
      setSaving(null);
    }
  };

  return { saving: saving !== null, statusAt, say, send };
};

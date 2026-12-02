// Saving a change to the lens's overrides from the table or a sheet, and the words for how it
// went. The change is built against the version the store holds when it is sent.
import { EMPTY_OVERRIDES } from "@money/shared";
import type { OverrideChange, OwnerSet } from "@money/shared";
import { useState } from "react";

import type { Api } from "../api.ts";
import { outcomeMessage, reloadLabelOf } from "../app/save-outcome.ts";
import { tableCopy } from "../copy.ts";
import { withOverrides } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { sendOverrides } from "./send-overrides.ts";

export type Notice = { text: string; reloadLabel: string | null };

export const told = (text: string): Notice => ({ text, reloadLabel: null });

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
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  // True when the change was saved, in whole or in the part the other person left alone.
  const send = async (
    build: (version: number) => OverrideChange,
    done: (saved: number) => string,
  ): Promise<boolean> => {
    const base = store.data.overrides[lens.key] ?? EMPTY_OVERRIDES;
    const change = build(base.version);
    setSaving(true);
    setNotice(null);
    try {
      const sent = await sendOverrides((c) => api.saveOverrides(csrf, lens.key, c), change, base);
      switch (sent.kind) {
        case "too-many":
          setNotice(told(tableCopy.tooMany(sent.count)));
          return false;
        case "conflicted":
          onStore((s) => withOverrides(s, lens, sent.current));
          setNotice(told(tableCopy.conflicts(sent.conflicts)));
          return false;
        case "saved": {
          onStore((s) => withOverrides(s, lens, sent.document));
          const text = done(change.set.length + change.clear.length - sent.conflicts);
          setNotice(
            told(sent.conflicts === 0 ? text : `${text} ${tableCopy.conflicts(sent.conflicts)}`),
          );
          return true;
        }
        case "failed": {
          const { latest, result } = sent;
          if (latest !== null) onStore((s) => withOverrides(s, lens, latest));
          const text = outcomeMessage(result);
          if (text === null) throw new Error("a save that worked has nothing to report as failed");
          setNotice({ text, reloadLabel: reloadLabelOf(result) });
          return false;
        }
      }
    } finally {
      setSaving(false);
    }
  };

  return { saving, notice, setNotice, send };
};

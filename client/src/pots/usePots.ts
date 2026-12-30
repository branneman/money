// Saving changes to the lens's pots from the screen and its sheets, and the words for how each
// went. One save at a time. A change is built against the document the store holds when it is
// sent; what comes back, the saved document or the other person's, goes into the store.
import { EMPTY_POTS } from "@money/shared";
import type { OwnerSet, PotsChange, PotsDocument } from "@money/shared";
import { useState } from "react";

import type { Api } from "../api.ts";
import { potsCopy } from "../copy.ts";
import { newId, withPots } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { refused, told } from "../transactions/use-change-save.ts";
import type { Notice } from "../transactions/use-change-save.ts";
import { savePotsChange } from "./editing.ts";

export type Outcome = "saved" | "theirs" | "invalid" | "failed";

// What a save says when it worked: words, or words made of the saved document.
export type Done = string | ((saved: PotsDocument) => string);

export const makeId = (prefix: "pt" | "pm" | "pc"): string =>
  newId(prefix, (bytes) => crypto.getRandomValues(bytes));

export const usePots = ({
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
  // What the last save was held back for, by the other person's newer version: the key of the
  // sheet or form that made it, so its key that saves again says "Apply again".
  const [again, setAgain] = useState<string | null>(null);
  const doc: PotsDocument = store.data.pots[lens.key] ?? EMPTY_POTS;

  // Saves what `make` builds from the stored document, and says `done`, or what `done` makes
  // of the saved document, when it worked. A change that is no change at all is not sent.
  const run = async (
    make: (doc: PotsDocument) => PotsChange | null,
    options: { done: Done; key: string },
  ): Promise<Outcome> => {
    const change = make(doc);
    if (change === null) {
      setAgain(null);
      setNotice(told(potsCopy.saved));
      return "saved";
    }
    setSaving(true);
    setNotice(null);
    setAgain(null);
    try {
      const saved = await savePotsChange((sent) => api.savePots(csrf, lens.key, sent), change, doc);
      const taken = saved.document;
      if (taken !== null) onStore((current) => withPots(current, lens, taken));
      switch (saved.kind) {
        case "saved":
          setNotice(
            told(typeof options.done === "string" ? options.done : options.done(saved.document)),
          );
          return "saved";
        case "theirs":
          setAgain(options.key);
          setNotice(told(potsCopy.theirsShown));
          return "theirs";
        case "invalid":
          setNotice(refused(potsCopy.problem));
          return "invalid";
        case "failed":
          setNotice(saved.notice);
          return "failed";
      }
    } finally {
      setSaving(false);
    }
  };
  // A sheet opened afresh starts with nothing said and nothing to apply again.
  const reset = (): void => {
    setNotice(null);
    setAgain(null);
  };
  return { saving, doc, notice, again, reset, run };
};

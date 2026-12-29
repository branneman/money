// Saving changes to the lens's What recurs list from the screen, and the words for how each
// went. One save at a time. A change is built against the list the store holds when it is
// sent; what comes back, the saved list or the other person's, goes into the store.
import { EMPTY_RECURRING, applyRecurringChange } from "@money/shared";
import type { OwnerSet, RecurringChange, RecurringDocument } from "@money/shared";
import { useState } from "react";

import type { Api } from "../api.ts";
import { recursCopy } from "../copy.ts";
import { withRecurring } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { told } from "../transactions/use-change-save.ts";
import type { Notice } from "../transactions/use-change-save.ts";
import { problemWords, saveRecurringChange } from "./save.ts";

export type Outcome = "saved" | "theirs" | "invalid" | "failed";

export const emptyChange = (version: number): RecurringChange => ({
  version,
  put: [],
  remove: [],
  dismiss: [],
  restore: [],
});

export const useRecurring = ({
  store,
  lens,
  person,
  api,
  csrf,
  onStore,
}: {
  store: Store;
  lens: OwnerSet;
  person: string;
  api: Api;
  csrf: string;
  onStore: (update: (current: Store) => Store) => void;
}) => {
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  // What the last save was held back for, by the other person's newer version: the key of the
  // form that made it, so its key that saves again says "Apply again".
  const [again, setAgain] = useState<string | null>(null);
  const doc: RecurringDocument = store.data.recurring[lens.key] ?? EMPTY_RECURRING;
  const other = lens.members.find((member) => member !== person) ?? null;
  const otherName = other === null ? null : other.charAt(0).toUpperCase() + other.slice(1);

  // Saves what `make` builds from the stored list, and says `done` when it worked. A change that
  // is no change at all is not sent.
  const run = async (
    make: (version: number) => RecurringChange,
    options: { done: string; key?: string; names?: ReadonlyMap<string, string> },
  ): Promise<Outcome> => {
    setSaving(true);
    setNotice(null);
    setAgain(null);
    try {
      const change = make(doc.version);
      const saved = await saveRecurringChange(
        (sent) => api.saveRecurring(csrf, lens.key, sent),
        change,
        doc,
        options.names ?? new Map(),
      );
      const taken = saved.kind === "failed" ? null : saved.document;
      if (taken !== null) onStore((current) => withRecurring(current, lens, taken));
      const said = (names: readonly string[]): string =>
        names.map((name) => recursCopy.alreadyAnswered(otherName, name)).join(" ");
      switch (saved.kind) {
        case "saved":
          setNotice(
            told(
              saved.dropped.length === 0 ? options.done : `${options.done} ${said(saved.dropped)}`,
            ),
          );
          return "saved";
        case "answered":
          setNotice(told(said(saved.dropped)));
          return "saved";
        case "theirs":
          setAgain(options.key ?? null);
          setNotice(told(recursCopy.theirsShown));
          return "theirs";
        case "invalid":
          setNotice({
            text: [
              ...new Set(problemWords(saved.problems, applyRecurringChange(doc, change).costs)),
            ].join(" "),
            reloadLabel: null,
            problem: true,
          });
          return "invalid";
        case "stale":
        case "failed":
          setNotice(saved.notice);
          return "failed";
      }
    } finally {
      setSaving(false);
    }
  };
  return { saving, doc, notice, again, setAgain, setNotice, run };
};

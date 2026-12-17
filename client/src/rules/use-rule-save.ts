// Previewing and saving one change to the lens's rules, against the rules the store holds now.
// A stale save hands the store the other person's rules at once, so every preview on the
// screen is worked out again over them, and the same edit can be applied again on top.
import { EMPTY_OVERRIDES, EMPTY_RULES, EMPTY_TRIPS, deepEqual } from "@money/shared";
import type { OwnerSet, Rule } from "@money/shared";
import { useCallback, useMemo, useRef, useState } from "react";

import type { Api } from "../api.ts";
import { rowsOf } from "../data/rows.ts";
import type { RuleEdit } from "../data/edits.ts";
import { ownNumbersOf, withSavedRules } from "../data/store.ts";
import type { Store } from "../data/store.ts";
import { householdOf } from "../household.ts";
import { rulePreview } from "./change.ts";
import type { Lens, RulePreview } from "./change.ts";
import { saveRuleEdit } from "./save-edit.ts";
import type { RuleSaved } from "./save-edit.ts";

export type { RuleSaved } from "./save-edit.ts";

export const useRuleSave = ({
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
  const doc = store.data.rules[lens.key] ?? EMPTY_RULES;
  const overrides = (store.data.overrides[lens.key] ?? EMPTY_OVERRIDES).overrides;
  const trips = (store.data.trips[lens.key] ?? EMPTY_TRIPS).trips;
  const categories = store.data.categories.categories;
  const household = useMemo(() => householdOf(store.data), [store.data]);
  const rows = useMemo(() => rowsOf(store, lens), [store, lens]);
  const transactions = useMemo(() => rows.map((r) => r.transaction), [rows]);
  const own = useMemo(() => ownNumbersOf(store.data, lens), [store.data, lens]);
  const current = useMemo(
    (): Lens => ({
      transactions,
      rules: doc.rules,
      overrides,
      categories,
      household,
      own,
      trips,
      // The store categorises every lens under its rules, so it is already "before".
      before: store.categorised,
    }),
    [transactions, doc, overrides, categories, household, own, trips, store.categorised],
  );

  // The last preview, so the screen drawing it again, and the save that follows it, do not
  // work the same edit out again over the same rules.
  const last = useRef<{ lens: Lens; edit: RuleEdit; preview: RulePreview } | null>(null);
  const previewOf = useCallback(
    (edit: RuleEdit): RulePreview => {
      const known = last.current;
      if (known !== null && known.lens === current && deepEqual(known.edit, edit))
        return known.preview;
      const preview = rulePreview(current, edit);
      last.current = { lens: current, edit, preview };
      return preview;
    },
    [current],
  );

  const save = async (edit: RuleEdit): Promise<RuleSaved> => {
    setSaving(true);
    try {
      const send = (version: number, rules: Rule[]) =>
        api.saveRules(csrf, lens.key, version, rules);
      const change = previewOf(edit);
      const { outcome, document } = await saveRuleEdit(send, change, doc.version);
      // The preview was worked out over this store; another change since means working it out.
      const planned =
        change.kind === "change" ? { rules: change.rules, categorised: change.after } : null;
      if (document !== null)
        onStore((s) => withSavedRules(s, lens, document, s === store ? planned : null));
      return outcome;
    } finally {
      setSaving(false);
    }
  };

  return { saving, rules: doc.rules, rows, own, previewOf, save };
};

// The inbox: the lens's uncategorised transactions, one at a time, newest first. A choice
// either sets that transaction by hand ("Just this one") or adds a rule at the end of the
// lens's ruleset that also takes every similar one ("Always"). A skip lives in this
// component only, so a reload brings the card back.
import { EMPTY_OVERRIDES, identityOf, suggest } from "@money/shared";
import type { Rule, RulesDocument } from "@money/shared";
import { useMemo, useState } from "react";

import type { SaveResult } from "../api.ts";
import type { ScreenProps } from "../app/screen.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { needsReload, outcomeMessage } from "../app/save-outcome.ts";
import { inboxCopy, labels, saveCopy } from "../copy.ts";
import { applyRuleEdit, rebaseOverrideChange } from "../data/edits.ts";
import { rowsOf } from "../data/rows.ts";
import { newId, withOverrides, withRules } from "../data/store.ts";
import controls from "../ui/controls.module.css";
import styles from "./Inbox.module.css";
import { InboxCard } from "./InboxCard.tsx";
import { alwaysRule, uncategorisedCount, uncategorisedQueue } from "./queue.ts";

type Notice = {
  text: string;
  reloadLabel: string | null;
  // The rule to save again, against what the other person saved.
  again: { rule: Rule; name: string; current: RulesDocument } | null;
};

const failed = (result: SaveResult<unknown>): Notice => ({
  text: outcomeMessage(result) ?? "",
  reloadLabel: needsReload(result)
    ? result.kind === "signed-out"
      ? saveCopy.logInAgain
      : saveCopy.reload
    : null,
  again: null,
});

const told = (text: string): Notice => ({ text, reloadLabel: null, again: null });

export function Inbox({ store, lens, api, csrf, onStore, headingRef }: ScreenProps) {
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);

  const rows = useMemo(() => rowsOf(store, lens), [store, lens]);
  const queue = useMemo(() => uncategorisedQueue(rows, skipped), [rows, skipped]);
  const current = queue[0];
  const transactions = useMemo(() => rows.map((r) => r.transaction), [rows]);
  const suggestion = useMemo(
    () =>
      current === undefined ? null : suggest(current.transaction, transactions, store.categorised),
    [current, transactions, store.categorised],
  );
  const categories = store.data.categories.categories;

  const saveRule = async (
    rule: Rule,
    name: string,
    base: readonly Rule[],
    version: number,
  ): Promise<void> => {
    const next = applyRuleEdit(base, { kind: "append", rule });
    if (next === null) {
      setNotice(told(inboxCopy.nothingToApply));
      return;
    }
    setSaving(true);
    const result = await api.saveRules(csrf, lens.key, version, next);
    setSaving(false);
    if (result.kind === "ok") {
      const after = withRules(store, lens, result.document);
      const others = uncategorisedCount(rows) - uncategorisedCount(rowsOf(after, lens)) - 1;
      setNotice(told(inboxCopy.ruleMade(name, Math.max(0, others))));
      onStore(after);
    } else if (result.kind === "stale") {
      setNotice({
        text: saveCopy.stale,
        reloadLabel: null,
        again: { rule, name, current: result.current },
      });
    } else {
      setNotice(failed(result));
    }
  };

  const always = (phrase: string, categoryId: string, name: string): void => {
    const rule = alwaysRule({
      id: newId("r", (bytes) => crypto.getRandomValues(bytes)),
      phrase,
      category: categoryId,
    });
    const doc = store.data.rules[lens.key];
    void saveRule(rule, name, doc?.rules ?? [], doc?.version ?? 0);
  };

  const once = async (categoryId: string, name: string): Promise<void> => {
    if (current === undefined) return;
    const { account, source, id } = current.transaction;
    const base = store.data.overrides[lens.key] ?? EMPTY_OVERRIDES;
    const change = {
      version: base.version,
      set: [{ transaction: { account, source, id }, category: categoryId }],
      clear: [],
    };
    setSaving(true);
    let result = await api.saveOverrides(csrf, lens.key, change);
    if (result.kind === "stale") {
      const latest = result.current;
      const rebased = rebaseOverrideChange(change, base, latest);
      if (rebased.conflicts.length > 0) {
        // The other person set this very one: theirs stands, and nothing more is sent.
        setSaving(false);
        setNotice(told(inboxCopy.conflict));
        onStore(withOverrides(store, lens, latest));
        return;
      }
      result = await api.saveOverrides(csrf, lens.key, rebased.change);
    }
    setSaving(false);
    if (result.kind === "ok") {
      setNotice(told(inboxCopy.setTo(name)));
      onStore(withOverrides(store, lens, result.document));
    } else {
      setNotice(failed(result));
    }
  };

  const skip = (): void => {
    if (current === undefined) return;
    setNotice(null);
    setSkipped(new Set([...skipped, identityOf(current.transaction)]));
  };

  const again = notice?.again ?? null;

  return (
    <div className={styles.screen}>
      <h1 ref={headingRef} tabIndex={-1}>
        {labels.inbox}
      </h1>
      <p className={styles.left}>{inboxCopy.left(queue.length)}</p>
      {current === undefined ? (
        <p>
          {inboxCopy.empty} {skipped.size > 0 ? inboxCopy.skipped(skipped.size) : null}
        </p>
      ) : (
        <InboxCard
          key={identityOf(current.transaction)}
          row={current}
          rows={rows}
          categories={categories}
          suggestion={suggestion}
          saving={saving}
          onAlways={(phrase, category) => always(phrase, category.id, category.name)}
          onOnce={(category) => void once(category.id, category.name)}
          onSkip={skip}
        />
      )}
      <SaveStatus message={notice?.text ?? null} reloadLabel={notice?.reloadLabel ?? null}>
        {again === null ? null : (
          <button
            type="button"
            className={controls.button}
            disabled={saving}
            onClick={() => {
              void saveRule(again.rule, again.name, again.current.rules, again.current.version);
            }}
          >
            {inboxCopy.applyAgain}
          </button>
        )}
      </SaveStatus>
      {saving ? <p className="visually-hidden">{inboxCopy.saving}</p> : null}
    </div>
  );
}

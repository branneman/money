// The inbox: the lens's uncategorised transactions, one at a time, newest first. A choice
// either sets that transaction by hand ("Just this one") or adds a rule at the end of the
// lens's ruleset that also takes every similar one ("Always"). A skip lives in this
// component only, so a reload brings the card back.
import { EMPTY_OVERRIDES, identityOf, suggest } from "@money/shared";
import type { OwnerSet, Rule } from "@money/shared";
import { useEffect, useId, useMemo, useRef, useState } from "react";

import type { SaveResult } from "../api.ts";
import type { ScreenProps } from "../app/screen.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { needsReload, outcomeMessage } from "../app/save-outcome.ts";
import { inboxCopy, labels, rulesCopy, saveCopy, tableCopy } from "../copy.ts";
import { rebaseOverrideChange } from "../data/edits.ts";
import { rowsOf } from "../data/rows.ts";
import { newId, withOverrides, withRules, withSavedRules } from "../data/store.ts";
import { movedCount } from "../rules/change.ts";
import { Preview } from "../rules/Preview.tsx";
import controls from "../ui/controls.module.css";
import { alwaysPlan } from "./always.ts";
import type { AlwaysPlan } from "./always.ts";
import styles from "./Inbox.module.css";
import { InboxCard } from "./InboxCard.tsx";
import { alwaysRule, uncategorisedCount, uncategorisedQueue } from "./queue.ts";

type Notice = {
  text: string;
  reloadLabel: string | null;
  // The rule to save again, over what the other person saved (the store holds it by then), and
  // the lens it is for.
  again: { rule: Rule; name: string; lens: OwnerSet } | null;
};

// An "Always" that would also move categorised transactions, waiting for Save or Cancel.
type Confirm = { target: OwnerSet; rule: Rule; name: string; plan: AlwaysPlan };

const failed = (result: SaveResult<unknown>): Notice => {
  const text = outcomeMessage(result);
  if (text === null) throw new Error("a save that worked has nothing to report as failed");
  return {
    text,
    reloadLabel: needsReload(result)
      ? result.kind === "signed-out"
        ? saveCopy.logInAgain
        : saveCopy.reload
      : null,
    again: null,
  };
};

const told = (text: string): Notice => ({ text, reloadLabel: null, again: null });

export function Inbox({ store, lens, api, csrf, onStore, headingRef }: ScreenProps) {
  const [skipped, setSkipped] = useState<ReadonlySet<string>>(new Set());
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const confirmId = useId();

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
  const names = useMemo(
    () => new Map(categories.map((c) => [c.id, c.name] as const)),
    [categories],
  );
  const nameOf = (category: string | null): string =>
    category === null ? tableCopy.uncategorised : (names.get(category) ?? category);

  // After a save or a skip removes the card, focus goes to the next card, or to the heading.
  const cardRef = useRef<HTMLDivElement>(null);
  const moveFocus = useRef(false);
  const currentId = current === undefined ? null : identityOf(current.transaction);
  useEffect(() => {
    if (!moveFocus.current) return;
    moveFocus.current = false;
    if (currentId === null) headingRef.current?.focus();
    else cardRef.current?.querySelector<HTMLElement>("button, input")?.focus();
  }, [currentId, headingRef]);

  // When the moves are shown, focus goes to them, so they are read before Save. On Cancel it
  // goes back to the card, once its buttons are enabled again.
  const confirmRef = useRef<HTMLElement>(null);
  const backToCard = useRef(false);
  useEffect(() => {
    if (confirm !== null) {
      confirmRef.current?.focus();
    } else if (backToCard.current) {
      backToCard.current = false;
      cardRef.current?.querySelector<HTMLElement>("button, input")?.focus();
    }
  }, [confirm]);

  const saveRule = async (
    target: OwnerSet,
    rule: Rule,
    name: string,
    plan: AlwaysPlan,
  ): Promise<void> => {
    setConfirm(null);
    setSaving(true);
    try {
      const result = await api.saveRules(csrf, target.key, plan.version, plan.rules);
      if (result.kind === "ok") {
        setNotice(told(inboxCopy.ruleMade(name, Math.max(0, plan.taken - 1))));
        moveFocus.current = true;
        // The plan was worked out over this store; another change since means working it out.
        onStore((s) => withSavedRules(s, target, result.document, s === store ? plan : null));
      } else if (result.kind === "stale") {
        // Show the other person's rules at once; "Apply again" saves ours on top of them.
        setNotice({ text: saveCopy.stale, reloadLabel: null, again: { rule, name, lens: target } });
        onStore((s) => withRules(s, target, result.current));
      } else {
        setNotice(failed(result));
      }
    } finally {
      setSaving(false);
    }
  };

  // Saved at once when it only takes from Uncategorised; otherwise its moves are shown first.
  const propose = (target: OwnerSet, rule: Rule, name: string): void => {
    const plan = alwaysPlan(store, target, rule);
    if (plan === null) {
      setNotice(told(inboxCopy.nothingToApply));
      return;
    }
    if (plan.unseen.length === 0) {
      void saveRule(target, rule, name, plan);
      return;
    }
    setNotice(null);
    setConfirm({ target, rule, name, plan });
  };

  const always = (phrase: string, categoryId: string, name: string): void => {
    const rule = alwaysRule({
      id: newId("r", (bytes) => crypto.getRandomValues(bytes)),
      phrase,
      category: categoryId,
    });
    propose(lens, rule, name);
  };

  const cancelConfirm = (): void => {
    backToCard.current = true;
    setConfirm(null);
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
    try {
      let result = await api.saveOverrides(csrf, lens.key, change);
      if (result.kind === "stale") {
        const latest = result.current;
        const rebased = rebaseOverrideChange(change, base, latest);
        if (rebased.conflicts.length > 0) {
          // The other person set this very one: theirs stands, and nothing more is sent.
          setNotice(told(inboxCopy.conflict));
          moveFocus.current = true;
          onStore((s) => withOverrides(s, lens, latest));
          return;
        }
        result = await api.saveOverrides(csrf, lens.key, rebased.change);
      }
      if (result.kind === "ok") {
        setNotice(told(inboxCopy.setTo(name)));
        moveFocus.current = true;
        onStore((s) => withOverrides(s, lens, result.document));
      } else {
        setNotice(failed(result));
      }
    } finally {
      setSaving(false);
    }
  };

  const skip = (): void => {
    if (current === undefined) return;
    setNotice(null);
    moveFocus.current = true;
    setSkipped(new Set([...skipped, identityOf(current.transaction)]));
  };

  const again = notice?.again ?? null;

  return (
    <div className={styles.screen}>
      <h1 ref={headingRef} tabIndex={-1}>
        {labels.inbox}
      </h1>
      {/* What is left to categorise, as the bar counts it: a skip only defers a row. */}
      <p className={styles.left}>{inboxCopy.left(uncategorisedCount(rows))}</p>
      {current === undefined ? (
        <p>
          {inboxCopy.empty} {skipped.size > 0 ? inboxCopy.skipped(skipped.size) : null}
        </p>
      ) : (
        <div ref={cardRef}>
          <InboxCard
            key={identityOf(current.transaction)}
            row={current}
            rows={rows}
            categories={categories}
            suggestion={suggestion}
            saving={saving || confirm !== null}
            onAlways={(phrase, category) => always(phrase, category.id, category.name)}
            onOnce={(category) => void once(category.id, category.name)}
            onSkip={skip}
          />
        </div>
      )}
      <SaveStatus
        message={saving ? inboxCopy.saving : (notice?.text ?? null)}
        reloadLabel={saving ? null : (notice?.reloadLabel ?? null)}
      >
        {again === null || saving ? null : (
          <button
            type="button"
            className={controls.button}
            disabled={saving}
            onClick={() => propose(again.lens, again.rule, again.name)}
          >
            {inboxCopy.applyAgain}
          </button>
        )}
      </SaveStatus>
      {confirm === null ? null : (
        <section
          ref={confirmRef}
          tabIndex={-1}
          className={styles.confirm}
          aria-labelledby={confirmId}
        >
          <p id={confirmId}>{inboxCopy.movesCategorised}</p>
          <Preview
            moves={confirm.plan.moves}
            summary={rulesCopy.summary(movedCount(confirm.plan.moves))}
            nameOf={nameOf}
          />
          <div className={styles.actions}>
            <button
              type="button"
              className={controls.button}
              disabled={saving}
              onClick={() =>
                void saveRule(confirm.target, confirm.rule, confirm.name, confirm.plan)
              }
            >
              {inboxCopy.saveAnyway}
            </button>
            <button type="button" className={controls.button} onClick={cancelConfirm}>
              {inboxCopy.cancel}
            </button>
          </div>
        </section>
      )}
    </div>
  );
}

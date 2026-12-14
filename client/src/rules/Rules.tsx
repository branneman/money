// The lens's ruleset: in order, numbered, each rule in words with its category, what it takes
// and what an earlier rule takes from it; or grouped by category, read-only. ▲ and ▼ move a
// rule: a move that changes no transaction's category is saved at once, any other is
// previewed under the rule first. A rule is edited, added or deleted in a sheet, with the
// same preview. Arriving at /rules#<rule id> puts focus on that rule.
import { UNCATEGORISED } from "@money/shared";
import type { Rule } from "@money/shared";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

import type { ScreenProps } from "../app/screen.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { labels, rulesCopy, tableCopy } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import { householdOf } from "../household.ts";
import { uncategorisedCount } from "../inbox/queue.ts";
import { told } from "../transactions/use-override-save.ts";
import type { Notice } from "../transactions/use-override-save.ts";
import controls from "../ui/controls.module.css";
import { ByCategory } from "./ByCategory.tsx";
import { categoryState } from "./change.ts";
import { describeMatch } from "./describe.ts";
import { MovePreview } from "./MovePreview.tsx";
import { RuleEditor } from "./RuleEditor.tsx";
import type { Editing } from "./RuleEditor.tsx";
import { RuleItem } from "./RuleItem.tsx";
import styles from "./Rules.module.css";
import { ruleStats } from "./stats.ts";
import { useRuleSave } from "./use-rule-save.ts";

type View = "order" | "category";
type MoveEdit = { kind: "move"; id: string; by: -1 | 1 };
// A move waiting under its rule for Save; stale once the other person saved first.
type Pending = { edit: MoveEdit; stale: boolean };

export function Rules(props: ScreenProps) {
  const { store, lens, headingRef } = props;
  const [view, setView] = useState<View>("order");
  const [pending, setPending] = useState<Pending | null>(null);
  const [notice, setNotice] = useState<Notice | null>(null);
  const [editor, setEditor] = useState<{ editing: Editing } | null>(null);
  // The moved rule whose ▲ or ▼ takes focus once the list has been drawn again.
  const [focusMoved, setFocusMoved] = useState<MoveEdit | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const { saving, rules, previewOf, save } = useRuleSave(props);

  const categories = store.data.categories.categories;
  const names = useMemo(
    () =>
      new Map([
        ...categories.map((c) => [c.id, c.name] as const),
        [UNCATEGORISED, tableCopy.uncategorised] as const,
      ]),
    [categories],
  );
  const nameOf = useCallback(
    (category: string | null): string =>
      category === null ? tableCopy.uncategorised : (names.get(category) ?? category),
    [names],
  );
  const household = useMemo(() => householdOf(store.data), [store.data]);
  const wordsOf = useCallback(
    (rule: Rule): string => describeMatch(rule.match, names, household),
    [names, household],
  );

  const rows = useMemo(() => rowsOf(store, lens), [store, lens]);
  const uncategorisedLeft = useMemo(() => uncategorisedCount(rows), [rows]);
  const stats = useMemo(() => ruleStats(rules, rows, categories), [rules, rows, categories]);
  const positions = new Map(rules.map((rule, index) => [rule.id, index + 1]));

  // Arriving with a rule's id in the address: that rule takes focus instead of the heading,
  // once. The id is taken out of the address, so another lens or a later visit starts at the
  // top.
  useEffect(() => {
    const target = location.hash.slice(1);
    if (target === "") return;
    history.replaceState(history.state, "", location.pathname);
    // Only a rule of this lens: the hash names nothing else on this screen.
    const element = rules.some((r) => r.id === target) ? document.getElementById(target) : null;
    if (element === null) {
      headingRef.current?.focus();
      return;
    }
    element.scrollIntoView({ block: "start" });
    element.focus({ preventScroll: true });
  }, [headingRef, rules]);

  // After a move is saved, cancelled or refused, its rule's ▲ or ▼ (wherever the rule now is)
  // takes focus again, unless the person has put focus somewhere else meanwhile: a button
  // that was disabled while saving, or moved with its rule, has lost it.
  useEffect(() => {
    if (focusMoved === null) return;
    const heading = document.getElementById(focusMoved.id);
    const item = heading?.closest("li") ?? null;
    const active = document.activeElement;
    const lost = active === null || active === document.body || item?.contains(active) === true;
    if (!lost) return;
    if (heading === null) {
      headingRef.current?.focus();
      return;
    }
    const way = focusMoved.by === -1 ? "up" : "down";
    const button =
      item?.querySelector<HTMLElement>(`[data-move="${way}"]`) ??
      item?.querySelector<HTMLElement>("[data-move]");
    (button ?? heading).focus();
  }, [focusMoved, headingRef]);

  const commitMove = async (edit: MoveEdit): Promise<void> => {
    setNotice(null);
    const outcome = await save(edit);
    // A new object each time, so focus follows every outcome.
    setFocusMoved({ ...edit });
    switch (outcome.kind) {
      case "saved":
        setPending(null);
        setNotice(told(outcome.moved === 0 ? rulesCopy.movedNone : rulesCopy.moved(outcome.moved)));
        return;
      case "stale":
        // The other person's rules are in the store now; the preview follows them.
        setPending({ edit, stale: true });
        setNotice(outcome.notice);
        return;
      case "gone":
        setPending(null);
        setNotice(told(rulesCopy.noLonger));
        return;
      case "same":
        setPending(null);
        setNotice(told(rulesCopy.unchanged));
        return;
      case "failed":
        setNotice(outcome.notice);
        return;
    }
  };

  const move = (id: string, by: -1 | 1): void => {
    const edit: MoveEdit = { kind: "move", id, by };
    const change = previewOf(edit);
    setNotice(null);
    if (change.kind === "change" && change.moves.length > 0) {
      setPending({ edit, stale: false });
      return;
    }
    setPending(null);
    void commitMove(edit);
  };

  const openEditor = (editing: Editing, element: HTMLElement): void => {
    opener.current = element;
    setPending(null);
    setNotice(null);
    setEditor({ editing });
  };

  const returnFocus = (): void => {
    const element = opener.current;
    if (element?.isConnected === true) element.focus();
    else headingRef.current?.focus();
  };

  const editing = editor?.editing ?? null;

  return (
    <div className={styles.screen}>
      <h1 ref={headingRef} tabIndex={-1}>
        {labels.rules}
      </h1>

      <div role="group" aria-label={rulesCopy.views} className={styles.actions}>
        {(["order", "category"] as const).map((v) => (
          <button
            key={v}
            type="button"
            className={controls.button}
            aria-pressed={view === v}
            onClick={() => setView(v)}
          >
            {v === "order" ? rulesCopy.inOrder : rulesCopy.byCategory}
          </button>
        ))}
      </div>

      {/* Always on the page, so its words are heard when they arrive. */}
      <SaveStatus
        message={saving ? tableCopy.saving : (notice?.text ?? null)}
        problem={!saving && notice?.problem === true}
        reloadLabel={saving ? null : (notice?.reloadLabel ?? null)}
      />

      {rules.length === 0 ? (
        <p>{rulesCopy.empty}</p>
      ) : view === "category" ? (
        <ByCategory rules={rules} categories={categories} wordsOf={wordsOf} />
      ) : (
        <ol className={styles.list}>
          {rules.map((rule, index) => {
            const ruleStat = stats[index];
            if (ruleStat === undefined) throw new Error("a rule has no counts");
            const shadowedBy = ruleStat.shadowedBy;
            return (
              <RuleItem
                key={rule.id}
                rule={rule}
                position={index + 1}
                last={index === rules.length - 1}
                words={wordsOf(rule)}
                category={categoryState(rule.category, categories)}
                stats={ruleStat}
                shadowPosition={shadowedBy === null ? null : (positions.get(shadowedBy) ?? null)}
                saving={saving}
                onMove={(by) => move(rule.id, by)}
                onEdit={(element) => openEditor({ rule, position: index + 1 }, element)}
              >
                {pending?.edit.id === rule.id ? (
                  <MovePreview
                    change={previewOf(pending.edit)}
                    stale={pending.stale}
                    saving={saving}
                    nameOf={nameOf}
                    onSave={() => void commitMove(pending.edit)}
                    onCancel={() => {
                      setPending(null);
                      setNotice(null);
                      setFocusMoved({ ...pending.edit });
                    }}
                  />
                ) : null}
              </RuleItem>
            );
          })}
        </ol>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className={controls.button}
          onClick={(event) => openEditor(null, event.currentTarget)}
        >
          {rulesCopy.add}
        </button>
      </div>

      <p
        className={
          uncategorisedLeft === 0 ? styles.line : `${styles.line} ${styles.uncategorisedLine}`
        }
      >
        {rulesCopy.uncategorised(uncategorisedLeft)}
      </p>

      {editor === null ? null : (
        <RuleEditor
          editing={editing}
          wordsOf={wordsOf}
          store={store}
          lens={lens}
          api={props.api}
          csrf={props.csrf}
          nameOf={nameOf}
          onStore={props.onStore}
          onDone={(text) => {
            setEditor(null);
            setNotice(told(text));
          }}
          onClose={() => setEditor(null)}
          returnFocus={returnFocus}
        />
      )}
    </div>
  );
}

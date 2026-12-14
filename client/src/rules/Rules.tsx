// The lens's ruleset: in order, numbered, each rule in words with its category, what it takes
// and what an earlier rule takes from it; or grouped by category, read-only. A rule is edited,
// added or deleted in a sheet, with a preview of what moves. Arriving at /rules#<rule id> puts focus on that rule.
import { EMPTY_RULES, UNCATEGORISED } from "@money/shared";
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
import { RuleEditor } from "./RuleEditor.tsx";
import type { Editing } from "./RuleEditor.tsx";
import { RuleItem } from "./RuleItem.tsx";
import styles from "./Rules.module.css";
import { ruleStats } from "./stats.ts";

type View = "order" | "category";

export function Rules(props: ScreenProps) {
  const { store, lens, headingRef } = props;
  const [view, setView] = useState<View>("order");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [editor, setEditor] = useState<{ editing: Editing } | null>(null);
  const opener = useRef<HTMLElement | null>(null);
  const rules = (store.data.rules[lens.key] ?? EMPTY_RULES).rules;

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

  const openEditor = (editing: Editing, element: HTMLElement): void => {
    opener.current = element;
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
        message={notice?.text ?? null}
        problem={notice?.problem === true}
        reloadLabel={notice?.reloadLabel ?? null}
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
                words={wordsOf(rule)}
                category={categoryState(rule.category, categories)}
                stats={ruleStat}
                shadowPosition={shadowedBy === null ? null : (positions.get(shadowedBy) ?? null)}
                onEdit={(element) => openEditor({ rule, position: index + 1 }, element)}
              />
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

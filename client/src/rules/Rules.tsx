// The lens's rules in three tabs, in the order they are checked: Between us, Common and Date
// ranges. One tab shows at a time. On a laptop the rule chosen from it is read in a panel
// beside the list, the tab's first when none is chosen; on a phone a tap opens the rule in a
// sheet. Common rules that share transactions are flagged on their tab, their rows and the
// rule itself. Edit and "Add a rule" open the editor, with a preview of what moves. Arriving
// at /rules#<rule id> opens that rule's tab with the rule chosen.
import { EMPTY_RULES, UNCATEGORISED } from "@money/shared";
import type { Match, Rule } from "@money/shared";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import type { ScreenProps } from "../app/screen.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { labels, rulesCopy, tableCopy } from "../copy.ts";
import { bandsOf, tabOf } from "../data/bands.ts";
import type { Tab } from "../data/bands.ts";
import { rowsOf } from "../data/rows.ts";
import { householdOf } from "../household.ts";
import { uncategorisedCount } from "../inbox/queue.ts";
import { told } from "../transactions/use-override-save.ts";
import type { Notice } from "../transactions/use-override-save.ts";
import controls from "../ui/controls.module.css";
import { useWide } from "../ui/wide.ts";
import { categoryLabel } from "./category-label.ts";
import { categoryState } from "./change.ts";
import { describeMatch } from "./describe.ts";
import { commonView, newestFirst, rulesOfTab } from "./lists.ts";
import type { CommonLook, CommonSort } from "./lists.ts";
import { commonOverlaps, overlapsOfRule } from "./overlaps.ts";
import { readingOf, titleOf } from "./reading.ts";
import { RuleEditor } from "./RuleEditor.tsx";
import type { Editing } from "./RuleEditor.tsx";
import { CommonFind, RuleList } from "./RuleList.tsx";
import type { ListLook } from "./RuleList.tsx";
import { RulePanel, RuleSheet } from "./RulePanel.tsx";
import { RuleTabs } from "./RuleTabs.tsx";
import styles from "./Rules.module.css";
import { ruleStats } from "./stats.ts";

// The width at which a rule is read beside the list rather than in a sheet: the one at which
// Transactions turns its rows into a table.
const WIDE_EM = 52;

export function Rules(props: ScreenProps) {
  const { store, lens, headingRef } = props;
  const screenRef = useRef<HTMLDivElement>(null);
  const wide = useWide(screenRef, WIDE_EM);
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
    (match: Match): string => describeMatch(match, names, household),
    [names, household],
  );
  const ruleWords = useCallback((rule: Rule): string => wordsOf(rule.match), [wordsOf]);

  // Arriving with a rule's id in the address, read once as the screen opens: that rule's tab
  // opens with it chosen. Any other arrival opens on Common.
  const [arrival] = useState(() => {
    const id = location.hash.slice(1);
    return { hashed: id !== "", rule: rules.find((r) => r.id === id) ?? null };
  });
  const [tab, setTab] = useState<Tab>(() =>
    arrival.rule === null ? "common" : tabOf(arrival.rule, household),
  );
  // The rule chosen from the open tab, or null for none yet.
  const [chosen, setChosen] = useState<string | null>(arrival.rule?.id ?? null);
  // On a phone, whether the chosen rule's sheet is open.
  const [sheetOpen, setSheetOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<CommonSort>("category");
  const [notice, setNotice] = useState<Notice | null>(null);
  const [editor, setEditor] = useState<{ editing: Editing } | null>(null);
  // What opened the sheet and the editor, for focus to go back to once each is gone.
  const rowOpener = useRef<HTMLElement | null>(null);
  const editOpener = useRef<HTMLElement | null>(null);
  const panelHeading = useRef<HTMLHeadingElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  const rows = useMemo(() => rowsOf(store, lens), [store, lens]);
  const uncategorisedLeft = useMemo(() => uncategorisedCount(rows), [rows]);
  const stats = useMemo(() => ruleStats(rules, rows, categories), [rules, rows, categories]);
  const overlaps = commonOverlaps(store, lens);
  const counts = useMemo((): Record<Tab, number> => {
    const bands = bandsOf(rules, household);
    return {
      "between-us": bands["between-us"].length,
      common: bands.common.length,
      "date-ranges": bands["date-ranges"].length,
    };
  }, [rules, household]);

  const look = useMemo((): ListLook => {
    const takes = new Map(stats.map((s) => [s.id, s.takes]));
    const titles = new Map(rules.map((r) => [r.id, titleOf(r, categories)]));
    const titleOfId = (id: string): string => {
      const title = titles.get(id);
      if (title === undefined) throw new Error("a rule named is not among the lens's rules");
      return title;
    };
    return {
      titleOf: (rule) => titleOfId(rule.id),
      wordsOf,
      categoryOf: (rule) => categoryState(rule.category, categories),
      takesOf: (rule) => {
        const n = takes.get(rule.id);
        if (n === undefined) throw new Error("a rule has no counts");
        return n;
      },
      sharedOf: (rule) =>
        overlapsOfRule(overlaps, rule.id).map((o) => ({
          other: o.other,
          title: titleOfId(o.other),
          count: o.transactions.length,
        })),
    };
  }, [rules, stats, overlaps, categories, wordsOf]);
  const commonLook = useMemo(
    (): CommonLook => ({
      nameOf: look.titleOf,
      wordsOf: ruleWords,
      categoryNameOf: (rule) => categoryLabel(look.categoryOf(rule)),
      takesOf: look.takesOf,
    }),
    [look, ruleWords],
  );

  const inTab = useMemo(() => rulesOfTab(rules, tab, household), [rules, tab, household]);
  const shown = useMemo((): Rule[] => {
    switch (tab) {
      case "between-us":
        return inTab;
      case "common":
        return commonView(inTab, query, sort, commonLook);
      case "date-ranges":
        return newestFirst(inTab);
    }
  }, [tab, inTab, query, sort, commonLook]);
  const chosenRule = inTab.find((r) => r.id === chosen) ?? null;
  // On a laptop a rule is always read while the tab shows one: the chosen one, or the first.
  // On a phone, the chosen one while its sheet is open.
  const read =
    wide === true
      ? (chosenRule ?? shown[0] ?? null)
      : wide === false && sheetOpen
        ? chosenRule
        : null;
  const reading = useMemo(
    () =>
      read === null
        ? null
        : readingOf(read, { rules, rows, stats, overlaps, categories, names, household }),
    [read, rules, rows, stats, overlaps, categories, names, household],
  );

  // A chosen rule that an edit moved to another tab is followed there.
  useEffect(() => {
    const rule = rules.find((r) => r.id === chosen);
    if (rule === undefined) return;
    const its = tabOf(rule, household);
    if (its !== tab) setTab(its);
  }, [chosen, rules, household, tab]);

  // A rule reached from elsewhere, on a laptop: focus goes to its title beside the list, and
  // its row is scrolled into view.
  const showRead = (id: string): void => {
    panelHeading.current?.focus({ preventScroll: true });
    listRef.current
      ?.querySelector(`[data-rule="${CSS.escape(id)}"]`)
      ?.scrollIntoView({ block: "nearest" });
  };

  // Once the width is known, an arrival with a rule's id is shown as a laptop or a phone
  // shows a rule. The id is taken out of the address, so another lens or a later visit
  // starts afresh. An id of no rule in this lens leaves focus on the title.
  const arrived = useRef(false);
  useEffect(() => {
    if (wide === null || arrived.current) return;
    arrived.current = true;
    if (!arrival.hashed) return;
    history.replaceState(history.state, "", location.pathname);
    if (arrival.rule === null) headingRef.current?.focus();
    else if (wide) showRead(arrival.rule.id);
    else setSheetOpen(true);
  });

  // "Open" on an overlap, from the panel: once the other rule is drawn, it is shown as an
  // arrival is. In a sheet, the sheet moves focus itself.
  const openedOther = useRef<string | null>(null);
  useEffect(() => {
    const id = openedOther.current;
    if (id === null) return;
    openedOther.current = null;
    showRead(id);
  });
  const openOther = (id: string): void => {
    if (wide === true) openedOther.current = id;
    setChosen(id);
  };

  const chooseTab = (next: Tab): void => {
    setTab(next);
    setChosen(null);
  };

  const choose = (rule: Rule, element: HTMLElement): void => {
    setChosen(rule.id);
    if (wide === false) {
      rowOpener.current = element;
      setSheetOpen(true);
    }
  };

  const openEditor = (editing: Editing, element: HTMLElement): void => {
    editOpener.current = element;
    // The rule edited stays chosen, so if the edit moves it to another tab, it is followed.
    if (editing !== null) setChosen(editing.rule.id);
    setNotice(null);
    setEditor({ editing });
  };

  const focusBack = (opener: HTMLElement | null): void => {
    if (opener?.isConnected === true) opener.focus();
    else headingRef.current?.focus();
  };

  const edit = (element: HTMLElement): void => {
    if (reading === null) throw new Error("Edit was pressed with no rule read");
    const { rule } = reading;
    openEditor({ rule, position: rules.findIndex((r) => r.id === rule.id) + 1 }, element);
  };

  return (
    <div ref={screenRef} className={styles.screen}>
      <div className={styles.head}>
        <h1 ref={headingRef} tabIndex={-1}>
          {labels.rules}
        </h1>
        <button
          type="button"
          className={controls.button}
          onClick={(event) => openEditor(null, event.currentTarget)}
        >
          {rulesCopy.add}
        </button>
      </div>

      <RuleTabs tab={tab} counts={counts} overlapping={overlaps.length} onTab={chooseTab} />

      {/* Always on the page, so its words are heard when they arrive. */}
      <SaveStatus
        message={notice?.text ?? null}
        problem={notice?.problem === true}
        reloadLabel={notice?.reloadLabel ?? null}
      />

      <div className={wide === true ? `${styles.body} ${styles.beside}` : styles.body}>
        <div ref={listRef} className={styles.lists}>
          {tab === "common" && inTab.length > 0 ? (
            <CommonFind query={query} sort={sort} onQuery={setQuery} onSort={setSort} />
          ) : null}
          {inTab.length === 0 ? (
            <p className={styles.hint}>{rulesCopy.emptyTab}</p>
          ) : shown.length === 0 ? (
            <p className={styles.hint}>{rulesCopy.noMatch}</p>
          ) : (
            <RuleList
              tab={tab}
              rules={shown}
              wide={wide === true}
              current={wide === true ? (read?.id ?? null) : null}
              panelId={panelId}
              look={look}
              onChoose={choose}
            />
          )}
        </div>
        {wide === true && reading !== null ? (
          <RulePanel
            id={panelId}
            reading={reading}
            household={household}
            headingRef={panelHeading}
            onEdit={edit}
            onOpen={openOther}
          />
        ) : null}
      </div>

      <p
        className={
          uncategorisedLeft === 0 ? styles.line : `${styles.line} ${styles.uncategorisedLine}`
        }
      >
        {rulesCopy.uncategorised(uncategorisedLeft)}
      </p>

      {wide === false && reading !== null ? (
        <RuleSheet
          reading={reading}
          household={household}
          onEdit={edit}
          onOpen={openOther}
          onClose={() => setSheetOpen(false)}
          returnFocus={() => focusBack(rowOpener.current)}
        />
      ) : null}

      {editor === null ? null : (
        <RuleEditor
          editing={editor.editing}
          wordsOf={ruleWords}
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
          returnFocus={() => focusBack(editOpener.current)}
        />
      )}
    </div>
  );
}

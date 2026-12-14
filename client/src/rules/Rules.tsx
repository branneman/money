// The lens's rules in three tabs, in the order they are checked: Between us, Common and Date
// ranges. One tab shows at a time. On a laptop the rule chosen from it is read in a panel
// beside the list, the tab's first when none is chosen; on a phone a tap opens the rule in a
// sheet. Common rules that share transactions are flagged on their tab, their rows and the
// rule itself. Edit turns the panel or the sheet into the editor, and "Add a rule" opens it
// for a new rule shaped for the open tab; while it is open the list and the tabs rest, and
// Escape or Back cancels it. Arriving at /rules#<rule id> opens that rule's tab with the rule
// chosen.
import { EMPTY_RULES, UNCATEGORISED } from "@money/shared";
import type { Match, Rule } from "@money/shared";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import type { ScreenProps } from "../app/screen.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { labels, rulesCopy, tableCopy } from "../copy.ts";
import { bandsOf, inBandOrder, tabOf } from "../data/bands.ts";
import type { Tab } from "../data/bands.ts";
import { rowsOf } from "../data/rows.ts";
import { newId } from "../data/store.ts";
import { householdOf } from "../household.ts";
import { uncategorisedCount } from "../inbox/queue.ts";
import { told } from "../transactions/use-override-save.ts";
import type { Notice } from "../transactions/use-override-save.ts";
import { useBackCloses } from "../ui/backCloses.ts";
import controls from "../ui/controls.module.css";
import { useWide } from "../ui/wide.ts";
import { categoryLabel } from "./category-label.ts";
import { categoryState } from "./change.ts";
import { describeMatch } from "./describe.ts";
import { editingOf, newEditing } from "./editing.ts";
import type { EditState } from "./editing.ts";
import { commonView, newestFirst, rulesOfTab } from "./lists.ts";
import type { CommonLook, CommonSort } from "./lists.ts";
import { commonOverlaps, overlapsOfRule } from "./overlaps.ts";
import { PutInOrder } from "./PutInOrder.tsx";
import { readingOf, sharedOf, titleOf, titlesIn } from "./reading.ts";
import { useRuleEdit } from "./RuleEdit.tsx";
import type { EditDone } from "./RuleEdit.tsx";
import { CommonFind, RuleList } from "./RuleList.tsx";
import type { ListLook } from "./RuleList.tsx";
import { goneSide, readSide, RulePanel, RuleSheet } from "./RulePanel.tsx";
import type { Gone, Side } from "./RulePanel.tsx";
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
  // The edit open where the rule is read, or null.
  const [editing, setEditing] = useState<EditState | null>(null);
  // The chosen rule, when the other person's deletion of it arrived while it was open.
  const [gone, setGone] = useState<Gone | null>(null);
  // Whether the sheet that puts an older list in order is open.
  const [ordering, setOrdering] = useState(false);
  const orderKey = useRef<HTMLButtonElement>(null);
  // What opened the sheet, or the editor for a new rule, for focus to go back to.
  const opener = useRef<HTMLElement | null>(null);
  const panelHeading = useRef<HTMLHeadingElement>(null);
  const editKey = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  // The rules as last drawn. When new ones arrive without the chosen rule, the other person
  // deleted it: it is said where it was read, and on a laptop the tab's first rule is read in
  // its place. A deletion of one's own ends its edit and clears the choice first.
  const [drawn, setDrawn] = useState(rules);
  if (drawn !== rules) {
    setDrawn(rules);
    const was = chosen === null ? undefined : drawn.find((r) => r.id === chosen);
    if (was !== undefined && !rules.some((r) => r.id === was.id)) {
      setChosen(null);
      setGone({ title: titleOf(was, categories), place: rulesCopy.tabs[tabOf(was, household)] });
    }
  }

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
    const titleOfId = titlesIn(rules, categories);
    return {
      titleOf: (rule) => titleOfId(rule.id),
      wordsOf,
      categoryOf: (rule) => categoryState(rule.category, categories),
      takesOf: (rule) => {
        const n = takes.get(rule.id);
        if (n === undefined) throw new Error("a rule has no counts");
        return n;
      },
      sharedOf: (rule) => sharedOf(overlapsOfRule(overlaps, rule.id), titleOfId),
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

  const focusBack = (element: HTMLElement | null): void => {
    if (element?.isConnected === true) element.focus();
    else headingRef.current?.focus();
  };

  // What to do once the screen is drawn again, on a laptop: focus moved to the panel, or back
  // from it, once what it shows is in place.
  const afterDraw = useRef<(() => void) | null>(null);
  useEffect(() => {
    const run = afterDraw.current;
    afterDraw.current = null;
    run?.();
  });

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
  const openOther = (id: string): void => {
    if (wide === true) afterDraw.current = () => showRead(id);
    setGone(null);
    setChosen(id);
  };

  const chooseTab = (next: Tab): void => {
    setTab(next);
    setChosen(null);
    setGone(null);
  };

  const choose = (rule: Rule, element: HTMLElement): void => {
    setChosen(rule.id);
    setGone(null);
    if (wide === false) {
      opener.current = element;
      setSheetOpen(true);
    }
  };

  const closeSheet = (): void => {
    setSheetOpen(false);
    setGone(null);
  };

  // Edit, on the rule read: the panel or the sheet becomes its editor, the rule staying chosen.
  const startEdit = (): void => {
    if (reading === null) throw new Error("Edit was pressed with no rule read");
    setChosen(reading.rule.id);
    setGone(null);
    setNotice(null);
    setEditing(editingOf(reading.rule, household));
    if (wide === true) afterDraw.current = () => panelHeading.current?.focus();
  };

  // "Add a rule": the editor, for a rule shaped for the open tab.
  const startNew = (element: HTMLElement): void => {
    opener.current = element;
    setGone(null);
    setNotice(null);
    setEditing(
      newEditing(
        tab,
        categories,
        newId("r", (bytes) => crypto.getRandomValues(bytes)),
      ),
    );
    if (wide === true) afterDraw.current = () => panelHeading.current?.focus();
  };

  // Cancel, Escape or Back: nothing is saved. Focus goes back to the key that began the edit;
  // a sheet moves it itself, or gives it back as it closes.
  const cancelEdit = (): void => {
    const wasNew = editing?.base === null;
    setEditing(null);
    if (wide !== true) return;
    afterDraw.current = wasNew ? () => focusBack(opener.current) : () => focusBack(editKey.current);
  };
  // The edit is a layer, as a sheet is: Back cancels it.
  useBackCloses(editing !== null, cancelEdit);

  // Saved or deleted: the screen says how it went, and reads the rule saved, in its tab; after
  // a deletion, the tab's first rule on a laptop, and no sheet on a phone.
  const editDone = (done: EditDone): void => {
    setEditing((current) => (current !== null && current.id !== done.id ? current : null));
    setNotice(told(done.text));
    setGone(null);
    const next = done.chosen;
    setChosen(next?.id ?? null);
    if (next !== null) setTab(next.tab);
    if (wide === true) {
      afterDraw.current =
        next === null ? () => focusBack(panelHeading.current) : () => showRead(next.id);
    } else {
      setSheetOpen(next !== null);
    }
  };

  const edit = useRuleEdit({
    editing,
    onEditing: (update) => setEditing((current) => (current === null ? null : update(current))),
    store,
    lens,
    api: props.api,
    csrf: props.csrf,
    onStore: props.onStore,
    household,
    nameOf,
    wordsOf: ruleWords,
    onCancel: cancelEdit,
    onDone: editDone,
  });
  // Beside the list or in the sheet: the edit, or the rule read, or what was read when the
  // other person deleted it.
  const side: Side | null =
    edit ??
    (reading !== null
      ? readSide({
          reading,
          gone: wide === true ? gone : null,
          household,
          editRef: editKey,
          onEdit: startEdit,
          onOpen: openOther,
        })
      : gone !== null
        ? goneSide(gone)
        : null);
  // While a rule is edited, the rest of the screen rests: dimmed, and out of reach.
  const resting = editing !== null;
  const restClass = resting ? styles.resting : undefined;

  return (
    <div ref={screenRef} className={styles.screen}>
      <div className={styles.head}>
        <h1 ref={headingRef} tabIndex={-1}>
          {labels.rules}
        </h1>
        <button
          type="button"
          className={resting ? `${controls.button} ${styles.resting}` : controls.button}
          inert={resting}
          onClick={(event) => startNew(event.currentTarget)}
        >
          {rulesCopy.add}
        </button>
      </div>

      {/* An older list, one step from the order the tabs describe. While a rule is edited the
          tabs are out of reach, and the line goes with them. */}
      {resting || inBandOrder(rules, household) ? null : (
        <div className={styles.older}>
          <p className={styles.line}>{rulesCopy.olderOrder}</p>
          <button
            ref={orderKey}
            type="button"
            className={controls.button}
            onClick={() => setOrdering(true)}
          >
            {rulesCopy.putInOrder}
          </button>
        </div>
      )}

      <div className={restClass} inert={resting}>
        <RuleTabs tab={tab} counts={counts} overlapping={overlaps.length} onTab={chooseTab} />
      </div>

      {/* Always on the page, so its words are heard when they arrive. */}
      <SaveStatus
        message={notice?.text ?? null}
        problem={notice?.problem === true}
        reloadLabel={notice?.reloadLabel ?? null}
      />

      <div className={wide === true ? `${styles.body} ${styles.beside}` : styles.body}>
        <div
          ref={listRef}
          className={resting ? `${styles.lists} ${styles.resting}` : styles.lists}
          inert={resting}
        >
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
              current={
                wide !== true
                  ? null
                  : editing === null
                    ? (read?.id ?? null)
                    : (editing.base?.id ?? null)
              }
              panelId={panelId}
              look={look}
              onChoose={choose}
            />
          )}
        </div>
        {wide === true && side !== null ? (
          <RulePanel id={panelId} side={side} headingRef={panelHeading} />
        ) : null}
      </div>

      <p
        className={
          uncategorisedLeft === 0 ? styles.line : `${styles.line} ${styles.uncategorisedLine}`
        }
      >
        {rulesCopy.uncategorised(uncategorisedLeft)}
      </p>

      {ordering ? (
        <PutInOrder
          store={store}
          lens={lens}
          api={props.api}
          csrf={props.csrf}
          onStore={props.onStore}
          household={household}
          nameOf={nameOf}
          onClose={() => setOrdering(false)}
          onDone={(text) => {
            setOrdering(false);
            setNotice(told(text));
          }}
          returnFocus={() => focusBack(orderKey.current)}
        />
      ) : null}

      {wide === false && side !== null && (edit !== null || sheetOpen) ? (
        <RuleSheet side={side} onClose={closeSheet} returnFocus={() => focusBack(opener.current)} />
      ) : null}
    </div>
  );
}

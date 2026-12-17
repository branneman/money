// The lens's rules in three tabs, in the order they are checked: Between us, Common and Date
// ranges. One tab shows at a time. Between us is led by the built-in rule (./built-in.ts),
// which is read like a rule but has no Edit, and is not counted on the tab. On a laptop the
// rule chosen from it is read in a panel beside the list, the tab's first when none is chosen;
// on a phone a tap opens the rule in a sheet. Common rules that share transactions are flagged
// on their tab, their rows and the rule itself. Edit turns the panel or the sheet into the
// editor, and "Add a rule" opens it for a new rule shaped for the open tab; while it is open the
// list and the tabs rest, and Escape or Back cancels it.
//
// The address names the tab and the rule (../router.ts), and the screen draws what it names.
// A tab, a rule chosen and a sheet closed replace the address in place, so Back never steps
// through them; a phone's sheet and an edit are layers, which Back closes. A rule named in the
// address opens its own tab, the built-in rule Between us; one of another of the person's
// lenses shows that lens.
import { EMPTY_RULES, EMPTY_TRIPS, UNCATEGORISED } from "@money/shared";
import type { Match, Rule } from "@money/shared";
import { useCallback, useEffect, useId, useMemo, useRef, useState } from "react";

import type { ScreenProps } from "../app/screen.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { labels, rulesCopy, tableCopy } from "../copy.ts";
import { bandsOf, inBandOrder, tabOf } from "../data/bands.ts";
import type { Tab } from "../data/bands.ts";
import { rowsOf } from "../data/rows.ts";
import { newId, ownNumbersOf } from "../data/store.ts";
import { householdOf } from "../household.ts";
import { uncategorisedCount } from "../inbox/queue.ts";
import { placeOf, urlOf } from "../router.ts";
import type { Place } from "../router.ts";
import { told } from "../transactions/use-change-save.ts";
import type { Notice } from "../transactions/use-change-save.ts";
import { useBackCloses } from "../ui/backCloses.ts";
import controls from "../ui/controls.module.css";
import { useWide } from "../ui/wide.ts";
import { builtInReadingOf, isBuiltIn, OWN_RULE_ID, readableId, withBuiltIn } from "./built-in.ts";
import type { Readable } from "./built-in.ts";
import { categoryLabel } from "./category-label.ts";
import { categoryState } from "./change.ts";
import { describeMatch } from "./describe.ts";
import { deletingOf, editingOf, newEditing } from "./editing.ts";
import type { EditState } from "./editing.ts";
import { commonView, newestFirst, ruleRead, rulesOfTab } from "./lists.ts";
import type { CommonLook, CommonSort } from "./lists.ts";
import { commonOverlaps, overlapsOfRule } from "./overlaps.ts";
import { MoveToTrips } from "./MoveToTrips.tsx";
import { moveLine } from "./move-trips.ts";
import { PutInOrder } from "./PutInOrder.tsx";
import {
  afterSheet,
  NOT_SEEN,
  placeOfRule,
  resolveRules,
  settledPlace,
  sheetRules,
  sheetSeen,
} from "./place.ts";
import type { LensRules } from "./place.ts";
import { overlapTitlesIn, readingOf, sharedOf, titleOf, titlesIn } from "./reading.ts";
import { useRuleEdit } from "./RuleEdit.tsx";
import type { EditDone } from "./RuleEdit.tsx";
import { CommonFind, RuleList } from "./RuleList.tsx";
import type { ListLook } from "./list-cells.ts";
import { builtInSide, goneSide, readSide, RulePanel, RuleSheet } from "./RulePanel.tsx";
import type { Gone, Side } from "./RulePanel.tsx";
import { RuleTabs } from "./RuleTabs.tsx";
import styles from "./Rules.module.css";
import { ruleStats } from "./stats.ts";

// The width at which a rule is read beside the list rather than in a sheet: the one at which
// Transactions turns its rows into a table.
const WIDE_EM = 52;

const rulesPlaceOf = (place: Place): { tab: Tab | null; rule: string | null } => {
  if (place.screen !== "rules") throw new Error("the Rules screen was given another screen");
  return place;
};

export function Rules(props: ScreenProps) {
  const { store, lens, headingRef, replace, showLens } = props;
  const place = rulesPlaceOf(props.place);
  const key = urlOf(props.place);
  const screenRef = useRef<HTMLDivElement>(null);
  const wide = useWide(screenRef, WIDE_EM);
  const rules = (store.data.rules[lens.key] ?? EMPTY_RULES).rules;
  const trips = (store.data.trips[lens.key] ?? EMPTY_TRIPS).trips;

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

  // Where the address puts the screen, worked out as each address is reached and not again
  // until it changes: our own save opens the rule's tab by naming it, and a rule the other
  // person moves to another tab while it is read stays read where it is.
  const lenses = useMemo(
    (): LensRules[] =>
      store.data.lenses.map((l) => ({
        key: l.key,
        rules: (store.data.rules[l.key] ?? EMPTY_RULES).rules,
      })),
    [store.data],
  );
  const [reached, setReached] = useState(() => ({
    key,
    resolved: resolveRules(place, lens.key, lenses, household),
  }));
  let { resolved } = reached;
  if (reached.key !== key) {
    resolved = resolveRules(place, lens.key, lenses, household);
    setReached({ key, resolved });
  }
  const tab: Tab = resolved.kind === "here" ? resolved.tab : (place.tab ?? "common");
  // The rule the address names, and the rule itself while the lens has it.
  const named = resolved.kind === "here" ? resolved.rule : null;
  const chosen: Readable | null =
    named === null
      ? null
      : isBuiltIn(named)
        ? OWN_RULE_ID
        : (rules.find((r) => r.id === named) ?? null);
  // Whether the address named a rule as the screen opened, which then takes focus.
  const [openedOnRule] = useState(place.rule !== null);

  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<CommonSort>("category");
  const [notice, setNotice] = useState<Notice | null>(null);
  // The edit open where the rule is read, or null.
  const [editing, setEditing] = useState<EditState | null>(null);
  // The rule named, when the other person's deletion of it arrived while it was open.
  const [gone, setGone] = useState<Gone | null>(null);
  // Whether the sheet that puts an older list in order is open.
  const [ordering, setOrdering] = useState(false);
  const orderKey = useRef<HTMLButtonElement>(null);
  // Whether the sheet that moves date ranges to trips is open.
  const [moving, setMoving] = useState(false);
  const moveKey = useRef<HTMLButtonElement>(null);
  // What opened the sheet, or the editor for a new rule, for focus to go back to.
  const opener = useRef<HTMLElement | null>(null);
  const panelHeading = useRef<HTMLHeadingElement>(null);
  const editKey = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const panelId = useId();

  // The rules as last drawn. When new ones arrive without the rule named, the other person
  // deleted it: it is said where it was read, on a laptop with the tab's first rule read in
  // its place. A deletion of one's own ends its edit and takes the rule out of the address
  // first.
  const [drawn, setDrawn] = useState(rules);
  if (drawn !== rules) {
    setDrawn(rules);
    const was = named === null ? undefined : drawn.find((r) => r.id === named);
    if (was !== undefined && !rules.some((r) => r.id === was.id)) {
      setGone({ title: titleOf(was, categories), place: rulesCopy.tabs[tabOf(was, household)] });
    }
  }

  // On a phone, the named rule's sheet is open when its address was reached on the phone, and
  // stays open to say so when the other person deletes the rule.
  const [seen, setSeen] = useState(NOT_SEEN);
  const seenNow = sheetSeen(seen, key, wide);
  if (seenNow !== seen) setSeen(seenNow);
  const sheetOpen =
    wide === false && seenNow.open === key && named !== null && (chosen !== null || gone !== null);

  const rows = useMemo(() => rowsOf(store, lens), [store, lens]);
  const uncategorisedLeft = useMemo(() => uncategorisedCount(rows), [rows]);
  const stats = useMemo(
    () => ruleStats(rules, rows, categories, trips),
    [rules, rows, categories, trips],
  );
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
    const ownOnly = new Set(stats.filter((s) => s.ownOnly).map((s) => s.id));
    const titleOfId = titlesIn(rules, categories);
    const overlapTitleOfId = overlapTitlesIn(rules, categories);
    return {
      titleOf: (rule) => titleOfId(rule.id),
      wordsOf,
      categoryOf: (rule) => categoryState(rule.category, categories),
      takesOf: (rule) => {
        const n = takes.get(rule.id);
        if (n === undefined) throw new Error("a rule has no counts");
        return n;
      },
      sharedOf: (rule) => sharedOf(overlapsOfRule(overlaps, rule.id), overlapTitleOfId),
      ownOnlyOf: (rule) => ownOnly.has(rule.id),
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
  const read = ruleRead(chosen, withBuiltIn(tab, shown), wide, sheetOpen);
  const readId = read === null ? null : readableId(read);
  const reading = useMemo(
    () =>
      read === null || read === OWN_RULE_ID
        ? null
        : readingOf(read, { rules, rows, stats, overlaps, categories, names, household }),
    [read, rules, rows, stats, overlaps, categories, names, household],
  );
  // The built-in rule, read or not: its row shows what it takes.
  const builtInReading = useMemo(
    () => builtInReadingOf(rows, ownNumbersOf(store.data, lens), names, household),
    [rows, store.data, lens, names, household],
  );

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

  // Once the width is known, a rule the address named as the screen opened is shown as a rule
  // reached from elsewhere: on a laptop beside the list, and on a phone in its sheet, which
  // moves focus itself. A rule in none of the person's lenses leaves focus on the title, and
  // one in another lens is shown when that lens's screen opens.
  const greeted = useRef(false);
  useEffect(() => {
    if (wide === null || greeted.current) return;
    greeted.current = true;
    if (!openedOnRule || resolved.kind === "lens") return;
    if (chosen === null) headingRef.current?.focus();
    else if (wide) showRead(readableId(chosen));
  });

  // A rule of another of the person's lenses: that lens is shown, and its screen opens on it.
  // Once for each address reached.
  useEffect(() => {
    if (resolved.kind === "lens") showLens(resolved.key);
  }, [resolved]);

  // The address follows what the screen settled on, in place: the rule's own tab, the rule a
  // laptop reads, the rule whose sheet is open on a phone, or the tab alone, as the address
  // named it.
  const settled =
    resolved.kind === "here" && wide !== null
      ? settledPlace(named === null ? place.tab : tab, wide, readId, sheetOpen ? named : null)
      : null;
  useEffect(() => {
    if (settled !== null && urlOf(settled) !== key) replace(settled);
  });

  // "Open" on an overlap: the other rule is read in its place. On a laptop, once it is drawn,
  // focus goes to its title beside the list and its row is scrolled into view; in a sheet, the
  // sheet moves focus itself.
  const openOther = (id: string): void => {
    const other = rules.find((r) => r.id === id);
    if (other === undefined) throw new Error("an overlap named a rule the lens does not have");
    if (wide === true) afterDraw.current = () => showRead(id);
    setGone(null);
    replace(placeOfRule(other, household));
  };

  const chooseTab = (next: Tab): void => {
    setGone(null);
    replace({ screen: "rules", tab: next, rule: null });
  };

  const choose = (rule: Rule, element: HTMLElement): void => {
    setGone(null);
    if (wide === false) opener.current = element;
    replace({ screen: "rules", tab, rule: rule.id });
  };

  const chooseBuiltIn = (element: HTMLElement): void => {
    setGone(null);
    if (wide === false) opener.current = element;
    replace({ screen: "rules", tab: "between-us", rule: OWN_RULE_ID });
  };

  // Close, Escape, the backdrop or Back: the address names the tab alone, on the entry under
  // the sheet once its own is gone. That entry names the rule the sheet opened on, which after
  // "Open <other>" is not the one it shows, so every rule it has shown counts. Back that jumped
  // further, to another screen or an older entry of Rules, leaves the entry it reached as it
  // was.
  const closeSheet = (): void => {
    if (named === null) throw new Error("a sheet was closed with no rule named");
    setGone(null);
    const here = placeOf(location.pathname, location.search, location.hash);
    const next = afterSheet(here, shownInSheet.current, tab);
    if (next !== null) replace(next);
  };

  // Edit, or "Delete this rule" on a rule the built-in rule made idle: on the rule read, the
  // panel or the sheet becomes its editor, in the state `editingFor` makes of it.
  const startEditing = (editingFor: typeof editingOf, what: string): void => {
    if (reading === null) throw new Error(`${what} was pressed with no rule read`);
    setGone(null);
    setNotice(null);
    setEditing(editingFor(reading.rule, household));
    if (wide === true) afterDraw.current = () => panelHeading.current?.focus();
  };
  const startEdit = (): void => startEditing(editingOf, "Edit");
  // The editor at the deletion's preview, as Edit's own "Delete this rule" leads to.
  const startDelete = (): void => startEditing(deletingOf, "Delete");

  // "Add a rule": the editor, for a rule shaped for the open tab.
  const startNew = (element: HTMLElement): void => {
    opener.current = element;
    setGone(null);
    setNotice(null);
    setEditing(
      newEditing(
        // A new rule is never dated, so one added from Date ranges is a Common rule.
        tab === "date-ranges" ? "common" : tab,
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
    // The rule saved is named, in its tab, which a phone reads in its sheet; after a deletion
    // the tab alone, so a laptop reads its first rule and a phone's sheet closes.
    const next = done.chosen;
    replace({ screen: "rules", tab: next?.tab ?? tab, rule: next?.id ?? null });
    if (wide === true) {
      afterDraw.current =
        next === null ? () => focusBack(panelHeading.current) : () => showRead(next.id);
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
  // Beside the list or in the sheet: the edit, or the rule read, the built-in one included, or
  // what was read when the other person deleted it.
  const side: Side | null =
    edit ??
    (reading !== null
      ? readSide({
          reading,
          gone: wide === true ? gone : null,
          household,
          editRef: editKey,
          onEdit: startEdit,
          onDelete: reading.ownOnly ? startDelete : null,
          onOpen: openOther,
          onShowAll: () => props.navigate({ screen: "transactions", rule: reading.rule.id }),
        })
      : read === OWN_RULE_ID
        ? builtInSide(
            builtInReading,
            () => props.navigate({ screen: "transactions", rule: OWN_RULE_ID }),
            wide === true ? gone : null,
            household,
          )
        : gone !== null
          ? goneSide(gone)
          : null);
  // On a phone, the sheet: the rule read, or its edit, or a new rule's.
  const sheetShown = wide === false && side !== null && (edit !== null || sheetOpen);
  // The rules the sheet has shown since it opened, for closing it (closeSheet).
  const shownInSheet = useRef<readonly string[]>([]);
  useEffect(() => {
    shownInSheet.current = sheetRules(shownInSheet.current, sheetShown, sheetOpen ? named : null);
  });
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

      {/* Date ranges are trips now: while the set has some, the line to move them, and when it
          has none, where they went. While a rule is edited both are out of reach. */}
      {resting ? null : counts["date-ranges"] > 0 ? (
        <div className={styles.older}>
          <p className={styles.line}>{moveLine(counts["date-ranges"])}</p>
          <button
            ref={moveKey}
            type="button"
            className={controls.button}
            onClick={() => setMoving(true)}
          >
            {rulesCopy.moveKey}
          </button>
        </div>
      ) : (
        <p className={styles.hint}>
          {rulesCopy.tripsFirst}{" "}
          <button
            type="button"
            className={controls.button}
            onClick={() => props.navigate({ screen: "trips" })}
          >
            {rulesCopy.seeTrips}
          </button>
        </p>
      )}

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
          {/* Between us always has the built-in rule to show. */}
          {tab !== "between-us" && inTab.length === 0 ? (
            <p className={styles.hint}>{rulesCopy.emptyTab}</p>
          ) : tab !== "between-us" && shown.length === 0 ? (
            <p className={styles.hint}>{rulesCopy.noMatch}</p>
          ) : (
            <RuleList
              tab={tab}
              rules={shown}
              builtIn={tab === "between-us" ? { takes: builtInReading.takes } : null}
              wide={wide === true}
              current={
                wide !== true ? null : editing === null ? readId : (editing.base?.id ?? null)
              }
              panelId={panelId}
              look={look}
              onChoose={choose}
              onChooseBuiltIn={chooseBuiltIn}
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

      {moving ? (
        <MoveToTrips
          store={store}
          lens={lens}
          api={props.api}
          csrf={props.csrf}
          onStore={props.onStore}
          household={household}
          nameOf={nameOf}
          wordsOf={wordsOf}
          onClose={() => setMoving(false)}
          onDone={(text) => {
            setMoving(false);
            setNotice(told(text));
            if (tab === "date-ranges") replace({ screen: "rules", tab: "common", rule: null });
          }}
          returnFocus={() => focusBack(moveKey.current)}
        />
      ) : null}

      {sheetShown ? (
        <RuleSheet side={side} onClose={closeSheet} returnFocus={() => focusBack(opener.current)} />
      ) : null}
    </div>
  );
}

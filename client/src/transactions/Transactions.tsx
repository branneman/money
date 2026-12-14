// The table over the lens, opened on the lens's default account from the person's
// preferences, or on every account without one: search, filters, sort and grouping, kept for
// the next visit while the page lasts (./remembered.ts); rows drawn a page at a time; a
// selection of rows, one at a time, a range with shift, or all that match, to set by hand,
// send back to the rules, or to make a rule for the filtered dates from; and a sheet for one
// transaction. A change of the search, a filter, the sort or the grouping starts the drawing
// again from the top and clears the selection.
import { UNCATEGORISED, defaultAccountOf, identityOf } from "@money/shared";
import type { Category } from "@money/shared";
import { useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from "react";

import type { ScreenProps } from "../app/screen.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { labels, tableCopy } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import { formatAmount } from "../format.ts";
import { householdOf } from "../household.ts";
import { inUse } from "../inbox/queue.ts";
import controls from "../ui/controls.module.css";
import { textWidth, useFaces } from "../ui/text-width.ts";
import { samplesOf, widthsOf } from "./columns.ts";
import { DatedRuleSheet } from "./DatedRuleSheet.tsx";
import { FilterBar } from "./FilterBar.tsx";
import type { AmountText } from "./FilterPanel.tsx";
import {
  accountGroupOffered,
  monthsOf,
  openingAccounts,
  parseAmountText,
  SORTS,
  withoutFilter,
  yearsOf,
} from "./filters.ts";
import type { SortKey } from "./filters.ts";
import { forKey } from "./keyed.ts";
import type { Keyed } from "./keyed.ts";
import { PAGE, groupRows, query, shownCount } from "./query.ts";
import type { Filters, GroupBy } from "./query.ts";
import { freshView, keptView, viewKey, viewOf } from "./remembered.ts";
import { RowList } from "./RowList.tsx";
import { SelectionBar } from "./SelectionBar.tsx";
import {
  backToRules,
  currencyOf,
  handCount,
  rangeToggled,
  selectedRows,
  setByHand,
  toggled,
  totalOf,
} from "./selection.ts";
import styles from "./Transactions.module.css";
import { TransactionSheet } from "./TransactionSheet.tsx";
import { told, useOverrideSave } from "./use-override-save.ts";
import { drawnGroups } from "./window.ts";

type Open = { kind: "transaction"; identity: string } | { kind: "dated" } | null;

const NOTHING: ReadonlySet<string> = new Set();

export function Transactions(props: ScreenProps) {
  const { store, lens, api, csrf, onStore, navigate, headingRef, memory } = props;
  // Read once, as the screen opens: a visit, and a change of lens, opens on the view kept
  // for the lens, or afresh.
  const [start] = useState(() => {
    const opening = openingAccounts(defaultAccountOf(store.data.preferences, lens));
    const kept = viewOf(memory.recall(viewKey(lens.key)), lens.accounts, opening);
    return { opening, view: kept ?? freshView(opening) };
  });
  const { opening } = start;
  const [filters, setFilters] = useState<Filters>(start.view.filters);
  const [amountText, setAmountText] = useState<AmountText>(start.view.amountText);
  const [sortKey, setSortKey] = useState<SortKey>(start.view.sort);
  const [groupBy, setGroupBy] = useState<GroupBy>(start.view.groupBy);
  useEffect(() => {
    memory.keep(
      viewKey(lens.key),
      keptView({ filters, amountText, sort: sortKey, groupBy }, opening),
    );
  }, [memory, lens.key, opening, filters, amountText, sortKey, groupBy]);
  const [open, setOpen] = useState<Open>(null);
  const opener = useRef<HTMLElement | null>(null);
  const { saving, statusAt, say, send } = useOverrideSave(props);

  const categories = store.data.categories.categories;
  const live = useMemo(() => categories.filter(inUse), [categories]);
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

  // The amounts in force are those that could be read; one that cannot is shown as a problem
  // and does not filter.
  const min = parseAmountText(amountText.min);
  const max = parseAmountText(amountText.max);
  const amountMin = min === "invalid" ? null : min;
  const amountMax = max === "invalid" ? null : max;
  // The field shows the search as typed; the table follows it as soon as it can, so typing
  // stays quick over many rows.
  const search = useDeferredValue(filters.search);
  const typed = useMemo(
    (): Filters => ({ ...filters, amountMin, amountMax }),
    [filters, amountMin, amountMax],
  );
  const effective = useMemo((): Filters => ({ ...typed, search }), [typed, search]);
  // With one account shown there is nothing to group by account: the grouping chosen stays
  // for when there is, and meanwhile there is none.
  const accountGroup = accountGroupOffered(filters.accounts, lens.accounts);
  const grouping: GroupBy = groupBy === "account" && !accountGroup ? "none" : groupBy;
  // What the drawing and the selection belong to.
  const queryKey = JSON.stringify([effective, sortKey, grouping]);

  const rows = useMemo(() => rowsOf(store, lens), [store, lens]);
  const { accountNumbers } = store.data;
  // For the words of the rule that categorised a transaction.
  const household = useMemo(() => householdOf(store.data), [store.data]);
  const result = useMemo(
    () => query(rows, effective, SORTS[sortKey], accountNumbers),
    [rows, effective, sortKey, accountNumbers],
  );
  const groups = useMemo(() => groupRows(result, grouping), [result, grouping]);
  // The columns that never cut their words short, as wide as the widest in the whole result.
  // `faces` changes when a face arrives, which changes what textWidth answers.
  const faces = useFaces();
  const shownAccounts = filters.accounts.length > 0 ? filters.accounts : lens.accounts;
  const widths = useMemo(
    () => widthsOf(samplesOf(result, shownAccounts, new Date().getFullYear(), nameOf), textWidth),
    [result, shownAccounts, nameOf, faces],
  );
  const months = useMemo(() => monthsOf(rows), [rows]);
  const years = useMemo(() => yearsOf(rows), [rows]);

  // How many rows are drawn, and which are chosen, belong to one query. Under another they
  // are reset here, during the render, so going back to an earlier query starts afresh too.
  const [drawnState, setDrawn] = useState<Keyed<number>>({ key: queryKey, value: PAGE });
  const drawnNow = forKey(drawnState, queryKey, PAGE);
  if (drawnNow !== drawnState) setDrawn(drawnNow);
  const drawn = Math.min(drawnNow.value, result.length);
  const [chosenState, setChosen] = useState<Keyed<ReadonlySet<string>>>({
    key: queryKey,
    value: NOTHING,
  });
  const chosenNow = forKey(chosenState, queryKey, NOTHING);
  if (chosenNow !== chosenState) setChosen(chosenNow);
  const chosen = chosenNow.value;
  // The row ticked last, which a tick with shift reaches back to, and the query it was
  // ticked under.
  const anchor = useRef<{ key: string; identity: string } | null>(null);
  const choose = (ids: ReadonlySet<string>): void => {
    anchor.current = null;
    setChosen({ key: queryKey, value: ids });
  };
  const selected = selectedRows(result, chosen);
  const selectedCurrency = currencyOf(selected);
  const selectedTotal =
    selectedCurrency === null
      ? tableCopy.mixedCurrencies
      : formatAmount(totalOf(selected), selectedCurrency);

  const { from, to } = filters;
  const datedRuleOffered = from !== null && to !== null && from <= to;

  // The rows in the order they are shown, and the query they belong to, for a tick with
  // shift; read when a row is ticked, so the tick itself can stay the same function.
  const order = useMemo(
    () => groups.flatMap((group) => group.rows.map((r) => identityOf(r.transaction))),
    [groups],
  );
  const shownRef = useRef({ key: queryKey, order });
  useEffect(() => {
    shownRef.current = { key: queryKey, order };
  });

  // Stable, so the memoised rows are not drawn again when one is ticked.
  const toggle = useCallback((identity: string, shift: boolean): void => {
    const shown = shownRef.current;
    const from = anchor.current?.key === shown.key ? anchor.current.identity : null;
    anchor.current = { key: shown.key, identity };
    setChosen((current) => ({
      key: current.key,
      value: shift
        ? rangeToggled(shown.order, current.value, from, identity)
        : toggled(current.value, identity),
    }));
  }, []);

  const sendSelected = async (category: Category | null): Promise<void> => {
    const these = selected;
    const madeFrom = chosen;
    const ok =
      category === null
        ? await send("screen", (version) => backToRules(these, version), tableCopy.removed)
        : await send(
            "screen",
            (version) => setByHand(these, version, category.id),
            (n) => tableCopy.setTo(n, category.name),
          );
    // The selection the save was made from is let go; any other made since is left alone.
    if (ok)
      setChosen((current) =>
        current.value === madeFrom ? { key: current.key, value: NOTHING } : current,
      );
  };

  // The sheet's row, looked up in the store as it is now, so it shows a save at once.
  const openRow =
    open?.kind === "transaction"
      ? rows.find((r) => identityOf(r.transaction) === open.identity)
      : undefined;

  const returnFocus = (): void => {
    const element = opener.current;
    if (element?.isConnected === true) element.focus();
    else headingRef.current?.focus();
  };

  const openSheet = useCallback((next: Open, element: HTMLElement): void => {
    opener.current = element;
    setOpen(next);
  }, []);

  const openTransaction = useCallback(
    (identity: string, element: HTMLElement): void =>
      openSheet({ kind: "transaction", identity }, element),
    [openSheet],
  );

  const closeSheet = (): void => {
    say("sheet", null);
    setOpen(null);
  };

  // Empty while a sheet, which has its own, is open.
  const screenStatus = open === null ? statusAt("screen") : null;

  return (
    <div className={styles.screen}>
      <h1 ref={headingRef} tabIndex={-1}>
        {labels.transactions}
      </h1>
      <FilterBar
        filters={typed}
        amountText={amountText}
        amountInvalid={{ min: min === "invalid", max: max === "invalid" }}
        sort={sortKey}
        groupBy={grouping}
        accountGroup={accountGroup}
        opening={opening}
        accounts={lens.accounts}
        categories={live}
        months={months}
        years={years}
        nameOf={nameOf}
        onFilters={(next) => setFilters({ ...next, amountMin: null, amountMax: null })}
        onAmountText={setAmountText}
        onClear={(key) => {
          if (key === "amount") setAmountText({ min: "", max: "" });
          else setFilters(withoutFilter(filters, key, opening));
        }}
        onSort={setSortKey}
        onGroupBy={setGroupBy}
      />

      <div className={styles.inline}>
        <p className={styles.line}>{tableCopy.count(result.length)}</p>
        <button
          type="button"
          className={controls.button}
          disabled={result.length === 0}
          onClick={() => choose(new Set(result.map((r) => identityOf(r.transaction))))}
        >
          {tableCopy.selectAll(result.length)}
        </button>
      </div>

      {result.length === 0 ? (
        <p>{tableCopy.empty}</p>
      ) : (
        <RowList
          groups={drawnGroups(groups, drawn)}
          groupBy={grouping}
          drawn={drawn}
          total={result.length}
          chosen={chosen}
          accountNumbers={store.data.accountNumbers}
          widths={widths}
          nameOf={nameOf}
          onToggle={toggle}
          onOpen={openTransaction}
          onMore={() => setDrawn({ key: queryKey, value: shownCount(drawn, result.length) })}
        />
      )}

      <SelectionBar
        count={selected.length}
        total={selectedTotal}
        handCount={handCount(selected)}
        datedRule={datedRuleOffered}
        categories={categories}
        saving={saving}
        onSetByHand={(category) => void sendSelected(category)}
        onBackToRules={() => void sendSelected(null)}
        onDatedRule={(element) => openSheet({ kind: "dated" }, element)}
        onClear={() => choose(NOTHING)}
      />

      {/* Always on the page, so its words are heard when they arrive. */}
      <SaveStatus
        message={screenStatus?.text ?? null}
        problem={screenStatus?.problem === true}
        reloadLabel={screenStatus?.reloadLabel ?? null}
      />

      {openRow === undefined ? null : (
        <TransactionSheet
          key={identityOf(openRow.transaction)}
          row={openRow}
          lenses={store.data.lenses}
          accountNumbers={store.data.accountNumbers}
          household={household}
          rules={store.data.rules[lens.key]?.rules ?? []}
          categories={categories}
          names={names}
          nameOf={nameOf}
          saving={saving}
          status={statusAt("sheet")}
          onSetByHand={(category) =>
            void send(
              "sheet",
              (version) => setByHand([openRow], version, category.id),
              (n) => tableCopy.setTo(n, category.name),
            )
          }
          onBackToRule={() =>
            void send("sheet", (version) => backToRules([openRow], version), tableCopy.removed)
          }
          onOpenRule={(ruleId) => navigate("rules", ruleId)}
          onClose={closeSheet}
          returnFocus={returnFocus}
        />
      )}
      {open?.kind === "dated" && datedRuleOffered ? (
        <DatedRuleSheet
          from={from}
          to={to}
          store={store}
          lens={lens}
          api={api}
          csrf={csrf}
          nameOf={nameOf}
          onStore={onStore}
          onMade={(text) => {
            setOpen(null);
            say("screen", told(text));
          }}
          onClose={closeSheet}
          returnFocus={returnFocus}
        />
      ) : null}
    </div>
  );
}

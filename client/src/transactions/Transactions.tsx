// The table over the lens: search, filters, sort and grouping; rows drawn a page at a time;
// a selection of rows, or of all that match, to set by hand, send back to the rules, or to
// make a rule for the filtered dates from; and a sheet for one transaction. A change of the
// search, a filter, the sort or the grouping starts the drawing again from the top and
// clears the selection.
import { UNCATEGORISED, identityOf } from "@money/shared";
import type { Category } from "@money/shared";
import { useMemo, useRef, useState } from "react";

import type { ScreenProps } from "../app/screen.ts";
import { SaveStatus } from "../app/SaveStatus.tsx";
import { labels, tableCopy } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import { formatAmount } from "../format.ts";
import { inUse } from "../inbox/queue.ts";
import controls from "../ui/controls.module.css";
import { DatedRuleSheet } from "./DatedRuleSheet.tsx";
import { FilterBar } from "./FilterBar.tsx";
import type { AmountText } from "./FilterPanel.tsx";
import { monthsOf, parseAmountText, SORTS, withoutFilter, yearsOf } from "./filters.ts";
import type { SortKey } from "./filters.ts";
import { EMPTY_FILTERS, PAGE, groupRows, query, shownCount } from "./query.ts";
import type { Filters, GroupBy } from "./query.ts";
import { RowList } from "./RowList.tsx";
import { SelectionBar } from "./SelectionBar.tsx";
import {
  backToRules,
  currencyOf,
  handCount,
  selectedRows,
  setByHand,
  totalOf,
} from "./selection.ts";
import styles from "./Transactions.module.css";
import { TransactionSheet } from "./TransactionSheet.tsx";
import { told, useOverrideSave } from "./use-override-save.ts";
import { drawnGroups } from "./window.ts";

type Open = { kind: "transaction"; identity: string } | { kind: "dated" } | null;

const NOTHING: ReadonlySet<string> = new Set();

export function Transactions(props: ScreenProps) {
  const { store, lens, api, csrf, onStore, navigate, headingRef } = props;
  const [filters, setFilters] = useState<Filters>(EMPTY_FILTERS);
  const [amountText, setAmountText] = useState<AmountText>({ min: "", max: "" });
  const [sortKey, setSortKey] = useState<SortKey>("date-desc");
  const [groupBy, setGroupBy] = useState<GroupBy>("none");
  const [open, setOpen] = useState<Open>(null);
  const opener = useRef<HTMLElement | null>(null);
  const { saving, notice, setNotice, send } = useOverrideSave(props);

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
  const nameOf = (category: string | null): string =>
    category === null ? tableCopy.uncategorised : (names.get(category) ?? category);

  // The amounts in force are those that could be read; one that cannot is shown as a problem
  // and does not filter.
  const min = parseAmountText(amountText.min);
  const max = parseAmountText(amountText.max);
  const amountMin = min === "invalid" ? null : min;
  const amountMax = max === "invalid" ? null : max;
  const effective = useMemo(
    (): Filters => ({ ...filters, amountMin, amountMax }),
    [filters, amountMin, amountMax],
  );
  // What the drawing and the selection belong to.
  const queryKey = JSON.stringify([effective, sortKey, groupBy]);

  const rows = useMemo(() => rowsOf(store, lens), [store, lens]);
  const result = useMemo(() => query(rows, effective, SORTS[sortKey]), [rows, effective, sortKey]);
  const groups = useMemo(() => groupRows(result, groupBy), [result, groupBy]);
  const months = useMemo(() => monthsOf(rows), [rows]);
  const years = useMemo(() => yearsOf(rows), [rows]);

  // How many rows are drawn, and which are chosen, belong to one query: under another they
  // start again.
  const [drawnState, setDrawn] = useState({ key: queryKey, count: PAGE });
  const drawn = Math.min(drawnState.key === queryKey ? drawnState.count : PAGE, result.length);
  const [chosenState, setChosen] = useState({ key: queryKey, ids: NOTHING });
  const chosen = chosenState.key === queryKey ? chosenState.ids : NOTHING;
  const choose = (ids: ReadonlySet<string>): void => setChosen({ key: queryKey, ids });
  const selected = selectedRows(result, chosen);
  const selectedCurrency = currencyOf(selected);
  const selectedTotal =
    selectedCurrency === null
      ? tableCopy.mixedCurrencies
      : formatAmount(totalOf(selected), selectedCurrency);

  const { from, to } = filters;
  const datedRuleOffered = from !== null && to !== null && from <= to;

  const toggle = (identity: string): void => {
    const ids = new Set(chosen);
    if (ids.has(identity)) ids.delete(identity);
    else ids.add(identity);
    choose(ids);
  };

  // After a save, the selection it was made from is let go; one made under another query
  // since is left alone.
  const letGo = (key: string): void =>
    setChosen((current) => (current.key === key ? { key, ids: NOTHING } : current));

  const sendSelected = async (category: Category | null): Promise<void> => {
    const key = queryKey;
    const these = selected;
    const ok =
      category === null
        ? await send((version) => backToRules(these, version), tableCopy.backTo)
        : await send(
            (version) => setByHand(these, version, category.id),
            (n) => tableCopy.setTo(n, category.name),
          );
    if (ok) letGo(key);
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

  const openSheet = (next: Open, element: HTMLElement): void => {
    opener.current = element;
    setNotice(null);
    setOpen(next);
  };

  const closeSheet = (): void => {
    setNotice(null);
    setOpen(null);
  };

  return (
    <div className={styles.screen}>
      <h1 ref={headingRef} tabIndex={-1}>
        {labels.transactions}
      </h1>
      <FilterBar
        filters={effective}
        amountText={amountText}
        amountInvalid={{ min: min === "invalid", max: max === "invalid" }}
        sort={sortKey}
        groupBy={groupBy}
        accounts={lens.accounts}
        categories={live}
        months={months}
        years={years}
        nameOf={nameOf}
        onFilters={(next) => setFilters({ ...next, amountMin: null, amountMax: null })}
        onAmountText={setAmountText}
        onClear={(key) => {
          if (key === "amount") setAmountText({ min: "", max: "" });
          else setFilters(withoutFilter(filters, key));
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
          groupBy={groupBy}
          drawn={drawn}
          total={result.length}
          chosen={chosen}
          nameOf={nameOf}
          onToggle={toggle}
          onOpen={(identity, element) => openSheet({ kind: "transaction", identity }, element)}
          onMore={() => setDrawn({ key: queryKey, count: shownCount(drawn, result.length) })}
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

      {/* Always on the page, so its words are heard when they arrive; empty while a sheet,
          which has its own, is open. */}
      <SaveStatus
        message={open !== null ? null : saving ? tableCopy.saving : (notice?.text ?? null)}
        reloadLabel={open !== null || saving ? null : (notice?.reloadLabel ?? null)}
      />

      {openRow === undefined ? null : (
        <TransactionSheet
          key={open?.kind === "transaction" ? open.identity : ""}
          row={openRow}
          rules={store.data.rules[lens.key]?.rules ?? []}
          categories={categories}
          names={names}
          nameOf={nameOf}
          saving={saving}
          notice={notice}
          onSetByHand={(category) =>
            void send(
              (version) => setByHand([openRow], version, category.id),
              (n) => tableCopy.setTo(n, category.name),
            )
          }
          onBackToRule={() =>
            void send((version) => backToRules([openRow], version), tableCopy.backTo)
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
            setNotice(told(text));
          }}
          onClose={closeSheet}
          returnFocus={returnFocus}
        />
      ) : null}
    </div>
  );
}

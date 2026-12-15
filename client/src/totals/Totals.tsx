// What each category came to, month by month, over twelve calendar months of the lens:
// categories under their groups, Spending, the money between the lenses, Uncategorised and
// Kept, with the total and the average per month over the months the lens has history for,
// and the current month so far beside them. Earlier and Later step a year at a time. Every
// amount opens its transactions on the Transactions screen, through the view kept for the
// lens. The span is kept for the next visit while the page lasts (./kept.ts).
import { defaultAccountOf } from "@money/shared";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import type { ScreenProps } from "../app/screen.ts";
import { categoriesCopy, totalsCopy } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import { formatMonth, formatMonthLong, formatMonthShort, formatWholeEuros } from "../format.ts";
import { openingAccounts } from "../transactions/filters.ts";
import { viewKey } from "../transactions/remembered.ts";
import controls from "../ui/controls.module.css";
import { SPAN, spanSteps, steppedEnd, totalsKey, totalsKeptOf } from "./kept.ts";
import {
  addMonths,
  earliestMonth,
  lastComplete,
  monthBounds,
  spanEnding,
  todayOf,
} from "./months.ts";
import type { Month } from "./months.ts";
import { keptForCell, viewForCell } from "./opening.ts";
import { totalsTable } from "./table.ts";
import type { Line, Opens } from "./table.ts";
import styles from "./Totals.module.css";

// What an amount opens: its months in words, for its name, and their first and last days.
type Where = { when: string; from: string; to: string };

// What a line's row looks like, by its kind.
const ROW_CLASS: Record<Line["kind"], string | undefined> = {
  group: styles.group,
  category: undefined,
  spending: styles.sum,
  "between-heading": styles.group,
  in: undefined,
  out: undefined,
  uncategorised: styles.muted,
  kept: undefined,
};

// The lines whose names stand in under a heading.
const INDENTED: ReadonlySet<Line["kind"]> = new Set(["category", "in", "out"]);

export function Totals(props: ScreenProps) {
  const { store, lens, navigate, headingRef, memory } = props;
  // Today is read once, when the screen opens, as Categories reads its year.
  const [today] = useState(() => todayOf(new Date()));
  const latest = lastComplete(today);
  const current = addMonths(latest, 1);

  const rows = useMemo(() => rowsOf(store, lens), [store, lens]);
  const earliest = useMemo(() => earliestMonth(rows.map((r) => r.transaction.date)), [rows]);
  const categories = store.data.categories.categories;
  const opening = useMemo(
    () => openingAccounts(defaultAccountOf(store.data.preferences, lens)),
    [store.data.preferences, lens],
  );

  // Read once, as the screen opens: the span kept for the lens, or the latest.
  const [end, setEnd] = useState<Month>(
    () => totalsKeptOf(memory.recall(totalsKey(lens.key)), latest, earliest)?.end ?? latest,
  );
  useEffect(() => {
    memory.keep(totalsKey(lens.key), { end, month: null });
  }, [memory, lens.key, end]);

  const averaged = useMemo(() => spanEnding(end, SPAN), [end]);
  const showsCurrent = end === latest;
  const table = useMemo(
    () =>
      totalsTable({
        rows,
        categories,
        columns: showsCurrent ? [...averaged, current] : averaged,
        averaged,
        earliest,
      }),
    [rows, categories, averaged, showsCurrent, current, earliest],
  );

  const steps = spanSteps(end, latest, earliest);
  const earlierKey = useRef<HTMLButtonElement>(null);
  const laterKey = useRef<HTMLButtonElement>(null);
  // A key that is disabled by its own press would take focus with it: it goes to the other,
  // once the step is drawn and the other is enabled.
  const refocus = useRef<HTMLButtonElement | null>(null);
  useLayoutEffect(() => {
    refocus.current?.focus();
    refocus.current = null;
  }, [end]);
  const step = (by: number): void => {
    const next = steppedEnd(end, by, latest);
    const after = spanSteps(next, latest, earliest);
    if (by < 0 && !after.earlier) refocus.current = laterKey.current;
    if (by > 0 && !after.later) refocus.current = earlierKey.current;
    setEnd(next);
  };

  const nameOf = (line: Line): string => {
    switch (line.kind) {
      case "group":
        if (line.group === null) throw new Error("a group line has no group");
        return categoriesCopy.groupNames[line.group];
      case "category": {
        const category = categories.find((c) => c.id === line.key);
        if (category === undefined) throw new Error("a category line names no category");
        return category.name;
      }
      case "spending":
        return totalsCopy.spending;
      case "between-heading":
        return categoriesCopy.groupNames["between-us"];
      case "in":
        return totalsCopy.inFrom;
      case "out":
        return totalsCopy.outTo;
      case "uncategorised":
        return totalsCopy.uncategorised;
      case "kept":
        return totalsCopy.kept;
    }
  };

  // The months the total and the average count: those of the span the lens has history for.
  const counted = averaged.filter((m) => earliest !== null && m >= earliest);
  const over = (words: (span: string) => string): Where | null =>
    counted.length === 0
      ? null
      : {
          when: words(
            totalsCopy.span(formatMonth(counted[0]), formatMonth(counted[counted.length - 1])),
          ),
          from: monthBounds(counted[0]).from,
          to: monthBounds(averaged[averaged.length - 1]).to,
        };
  const soFar: Where = {
    when: totalsCopy.monthSoFar(formatMonthLong(current)),
    from: monthBounds(current).from,
    to: today,
  };

  const open = (opens: NonNullable<Opens>, { from, to }: Where): void => {
    memory.keep(viewKey(lens.key), keptForCell(viewForCell(opens, from, to), opening));
    navigate({ screen: "transactions", rule: null }, { inPage: true });
  };

  // One amount: `–` for nothing, the amount alone, or a key that opens its transactions,
  // named for what it opens.
  const cell = (
    key: string,
    line: Line,
    cents: number | null,
    where: Where | null,
    className?: string,
  ): ReactNode => {
    const classes = [styles.amount, line.moneyIn ? styles.in : undefined, className]
      .filter((c) => c !== undefined)
      .join(" ");
    if (cents === null || cents === 0) {
      return (
        <td key={key} className={classes}>
          –
        </td>
      );
    }
    const shown = formatWholeEuros(cents);
    const { opens } = line;
    if (opens === null) {
      return (
        <td key={key} className={classes}>
          {shown}
        </td>
      );
    }
    if (where === null) throw new Error("an amount of the totals has no months to open");
    return (
      <td key={key} className={classes}>
        <button
          type="button"
          className={styles.open}
          aria-label={totalsCopy.cell(
            nameOf(line),
            where.when,
            formatWholeEuros(cents, { symbol: true }),
          )}
          onClick={() => {
            open(opens, where);
          }}
        >
          {shown}
        </button>
      </td>
    );
  };

  const lineRow = (line: Line): ReactNode => {
    const head = (
      <th scope="row" className={INDENTED.has(line.kind) ? styles.indented : styles.name}>
        {nameOf(line)}
      </th>
    );
    // The Between us heading has no amounts of its own.
    if (line.kind === "between-heading") {
      return (
        <tr key={line.key} className={ROW_CLASS[line.kind]}>
          {head}
          {averaged.map((m) => (
            <td key={m} />
          ))}
          <td className={styles.first} />
          <td />
          {showsCurrent ? <td className={styles.soFar} /> : null}
        </tr>
      );
    }
    return (
      <tr key={`${line.kind}-${line.key}`} className={ROW_CLASS[line.kind]}>
        {head}
        {averaged.map((m, i) =>
          cell(m, line, line.cells[i], { when: formatMonthLong(m), ...monthBounds(m) }),
        )}
        {cell("total", line, line.total, over(totalsCopy.totalOver), styles.first)}
        {cell("per-month", line, line.perMonth, over(totalsCopy.perMonthOver))}
        {showsCurrent ? cell("so-far", line, line.cells[SPAN], soFar, styles.soFar) : null}
      </tr>
    );
  };

  const kept = table.lines.find((l) => l.kind === "kept");
  if (kept === undefined) throw new Error("the totals have no Kept line");
  const lead =
    kept.total === null || kept.perMonth === null
      ? null
      : counted.length === 1
        ? kept.total >= 0
          ? totalsCopy.keptIn(
              formatWholeEuros(kept.total, { symbol: true }),
              formatMonthLong(counted[0]),
            )
          : totalsCopy.overspentIn(
              formatWholeEuros(-kept.total, { symbol: true }),
              formatMonthLong(counted[0]),
            )
        : kept.total >= 0
          ? totalsCopy.keptOver(
              formatWholeEuros(kept.total, { symbol: true }),
              formatWholeEuros(kept.perMonth, { symbol: true }),
              counted.length,
            )
          : totalsCopy.overspentOver(
              formatWholeEuros(-kept.total, { symbol: true }),
              formatWholeEuros(-kept.perMonth, { symbol: true }),
              counted.length,
            );

  const body = table.lines.filter((l) => l.kind !== "kept");

  return (
    <div className={styles.screen}>
      <div className={styles.head}>
        <h1 ref={headingRef} tabIndex={-1}>
          {totalsCopy.title}
        </h1>
        {rows.length === 0 ? null : (
          <div role="group" aria-label={totalsCopy.which} className={styles.steps}>
            <button
              ref={earlierKey}
              type="button"
              className={`${controls.button} ${styles.step}`}
              disabled={!steps.earlier}
              onClick={() => {
                step(-SPAN);
              }}
            >
              <span aria-hidden="true">‹</span> {totalsCopy.earlier}
            </button>
            <span className={styles.span}>
              {totalsCopy.span(formatMonth(averaged[0]), formatMonth(end))}
            </span>
            <button
              ref={laterKey}
              type="button"
              className={`${controls.button} ${styles.step}`}
              disabled={!steps.later}
              onClick={() => {
                step(SPAN);
              }}
            >
              {totalsCopy.later} <span aria-hidden="true">›</span>
            </button>
          </div>
        )}
      </div>

      {rows.length === 0 ? (
        <p className={styles.line}>{totalsCopy.empty}</p>
      ) : (
        <>
          <div className={styles.intro}>
            {lead === null ? null : <p className={styles.lead}>{lead}</p>}
            <p className={styles.hint}>{totalsCopy.explain}</p>
          </div>

          <div className={styles.panel}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th scope="col" className={styles.name}>
                    <span className="visually-hidden">{totalsCopy.category}</span>
                  </th>
                  {averaged.map((m, i) => (
                    <th key={m} scope="col" className={styles.amount}>
                      {formatMonthShort(m)}
                      {/* The space keeps the year a word of its own in the name. */}
                      {i === 0 || m.endsWith("-01") ? (
                        <>
                          {" "}
                          <span className={styles.under}>{m.slice(0, 4)}</span>
                        </>
                      ) : null}
                    </th>
                  ))}
                  <th scope="col" className={`${styles.amount} ${styles.first}`}>
                    {totalsCopy.total}
                  </th>
                  <th scope="col" className={styles.amount}>
                    {totalsCopy.perMonth}
                  </th>
                  {showsCurrent ? (
                    <th scope="col" className={`${styles.amount} ${styles.soFar}`}>
                      {formatMonthShort(current)}{" "}
                      <span className={styles.under}>{totalsCopy.soFar}</span>
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody>{body.map(lineRow)}</tbody>
              <tfoot className={styles.foot}>{lineRow(kept)}</tfoot>
            </table>
          </div>

          <p className={styles.hint}>{totalsCopy.hint}</p>
          {table.hasUncategorised ? (
            <p className={styles.hint}>{totalsCopy.uncategorisedNote}</p>
          ) : null}
          {table.otherCurrencies > 0 ? (
            <p className={styles.hint}>{totalsCopy.otherCurrencies(table.otherCurrencies)}</p>
          ) : null}
        </>
      )}
    </div>
  );
}

// What each category came to, month by month, over twelve calendar months of the lens:
// categories under their groups, Spending, the money between the lenses, Uncategorised and
// Kept, with the total and the average per month over the months the lens has history for,
// and the current month so far beside them. Earlier and Later step a year at a time.
//
// One month can be read on its own, beside the average per month of the last twelve
// complete months, stepping a month at a time: a narrow screen shows only that, and a wide
// one opens it from a month's header. Every amount opens its transactions on the
// Transactions screen, through the view kept for the lens. The span, the month and whether
// one-offs are left out are kept for the next visit while the page lasts (./kept.ts).
import { defaultAccountOf } from "@money/shared";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import type { ScreenProps } from "../app/screen.ts";
import { categoriesCopy, oneOffCopy, totalsCopy } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import {
  formatAmount,
  formatMonth,
  formatMonthLong,
  formatMonthName,
  formatMonthShort,
  formatWholeEuros,
} from "../format.ts";
import { openingAccounts } from "../transactions/filters.ts";
import { viewKey } from "../transactions/remembered.ts";
import controls from "../ui/controls.module.css";
import { OneOffSwitch } from "../ui/OneOffSwitch.tsx";
import { useWide } from "../ui/wide.ts";
import { CategoryName } from "./CategoryName.tsx";
import type { NoteShown } from "./CategoryName.tsx";
import {
  averagedFor,
  leavesOutOneOffs,
  monthOpens,
  monthSteps,
  openingMonth,
  SPAN,
  spanSteps,
  steppedEnd,
  totalsKey,
  totalsKeptOf,
} from "./kept.ts";
import { addMonths, earliestMonth, lastComplete, monthBounds, todayOf } from "./months.ts";
import type { Month } from "./months.ts";
import { keptForCell, viewForCell } from "./opening.ts";
import { lensSavings } from "./savings.ts";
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
  "savings-heading": styles.group,
  "into-savings": undefined,
  "out-of-savings": undefined,
  "moved-to-savings": undefined,
  uncategorised: styles.muted,
  kept: undefined,
};

// The lines whose names stand in under a heading.
const INDENTED: ReadonlySet<Line["kind"]> = new Set([
  "category",
  "in",
  "out",
  "into-savings",
  "out-of-savings",
  "moved-to-savings",
]);

// The width, in the screen's em, from which twelve months are shown, as Rules and
// Transactions switch.
const WIDE_EM = 52;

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

  const screenRef = useRef<HTMLDivElement>(null);
  // Null until measured, before the first paint: nothing is drawn in the wrong view.
  const wide = useWide(screenRef, WIDE_EM);

  // Read once, as the screen opens: the span and month kept for the lens, or the latest.
  const [remembered] = useState(() =>
    totalsKeptOf(memory.recall(totalsKey(lens.key)), latest, earliest),
  );
  const [end, setEnd] = useState<Month>(remembered?.end ?? latest);
  // The month read on its own: set while a wide screen shows one, and once a narrow screen
  // has stepped to one. A narrow screen without one opens on the last complete month.
  const [month, setMonth] = useState<Month | null>(remembered?.month ?? null);
  // Off whenever Totals opens afresh.
  const [leaveOut, setLeaveOut] = useState(remembered?.leaveOut ?? false);
  useEffect(() => {
    memory.keep(totalsKey(lens.key), { end, month, leaveOut });
  }, [memory, lens.key, end, month, leaveOut]);
  // Offered, and in force, only when the lens has a one-off.
  const hasOneOffs = useMemo(() => rows.some((r) => r.oneOff !== null), [rows]);
  const leavingOut = leavesOutOneOffs(leaveOut, rows);

  const oneMonth = wide === false || month !== null;
  const shown = openingMonth(month, latest, earliest);
  // One month is always beside the same average, of the last twelve complete months, so the
  // two views never disagree.
  const averaged = useMemo(() => averagedFor(oneMonth, end, latest), [oneMonth, end, latest]);
  const showsCurrent = !oneMonth && end === latest;
  const columns = useMemo(
    () => (oneMonth ? [shown] : showsCurrent ? [...averaged, current] : averaged),
    [oneMonth, shown, showsCurrent, averaged, current],
  );
  // The lens's savings accounts; none, and no Savings lines, when it has no such account.
  const savings = useMemo(
    () => lensSavings(lens.accounts, store.data.savingsAccounts, store.data.accountNumbers),
    [lens, store.data.savingsAccounts, store.data.accountNumbers],
  );
  // Nothing is built before the width is known, so a phone does not build twelve months first.
  const table = useMemo(
    () =>
      totalsTable({
        rows: wide === null ? [] : rows,
        categories,
        columns,
        averaged,
        earliest,
        leaveOutOneOffs: leavingOut,
        savings,
      }),
    [wide, rows, categories, columns, averaged, earliest, leavingOut, savings],
  );

  // The one category whose description shows, and how.
  const [note, setNote] = useState<{ key: string; shown: NoteShown } | null>(null);
  const hideNote = useCallback(() => {
    setNote(null);
  }, []);

  // Focus to move once a change is drawn: a key disabled by its own press would take focus
  // with it, and a view that replaces another leaves focus nowhere.
  const afterDraw = useRef<(() => void) | null>(null);
  useLayoutEffect(() => {
    const run = afterDraw.current;
    afterDraw.current = null;
    run?.();
  });

  const steps = spanSteps(end, latest, earliest);
  const earlierKey = useRef<HTMLButtonElement>(null);
  const laterKey = useRef<HTMLButtonElement>(null);
  const step = (by: number): void => {
    const next = steppedEnd(end, by, latest);
    const after = spanSteps(next, latest, earliest);
    if (by < 0 && !after.earlier) afterDraw.current = () => laterKey.current?.focus();
    if (by > 0 && !after.later) afterDraw.current = () => earlierKey.current?.focus();
    setEnd(next);
  };

  const shownSteps = monthSteps(shown, latest, earliest);
  const previousKey = useRef<HTMLButtonElement>(null);
  const nextKey = useRef<HTMLButtonElement>(null);
  const monthHeading = useRef<HTMLHeadingElement>(null);
  const stepMonth = (by: number): void => {
    const next = addMonths(shown, by);
    const after = monthSteps(next, latest, earliest);
    if (by < 0 && !after.previous) afterDraw.current = () => nextKey.current?.focus();
    if (by > 0 && !after.next) afterDraw.current = () => previousKey.current?.focus();
    setMonth(next);
  };
  // From a month's header, on a wide screen.
  const readMonth = (m: Month): void => {
    afterDraw.current = () => monthHeading.current?.focus();
    setMonth(m);
  };
  // Back to the twelve months it came from, on the header of the month left when it is
  // among them.
  const backToTwelve = (): void => {
    const left = shown;
    afterDraw.current = () => {
      const header = screenRef.current?.querySelector<HTMLButtonElement>(
        `button[data-month="${left}"]`,
      );
      (header ?? headingRef.current)?.focus();
    };
    setMonth(null);
  };
  // A month in words: the current one says it is not over.
  const monthWords = (m: Month): string =>
    m === current ? totalsCopy.monthSoFar(formatMonthLong(m)) : formatMonthLong(m);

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
      case "savings-heading":
        return totalsCopy.savings;
      case "into-savings":
        return totalsCopy.intoSavings;
      case "out-of-savings":
        return totalsCopy.outOfSavings;
      case "moved-to-savings":
        return totalsCopy.movedToSavings;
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
    to: monthBounds(current).to,
  };

  const open = (opens: NonNullable<Opens>, { from, to }: Where): void => {
    memory.keep(viewKey(lens.key), keptForCell(viewForCell(opens, from, to, leavingOut), opening));
    navigate({ screen: "transactions", rule: null }, { inPage: true });
  };

  // One amount: `–` for nothing, the amount alone, or a key that opens its transactions,
  // named for what it opens. Twelve months show whole euros, one month cents.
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
    const amount = oneMonth
      ? formatAmount(cents, "EUR", { symbol: false })
      : formatWholeEuros(cents);
    const { opens } = line;
    if (opens === null) {
      return (
        <td key={key} className={classes}>
          {amount}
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
            oneMonth ? formatAmount(cents, "EUR") : formatWholeEuros(cents, { symbol: true }),
          )}
          onClick={() => {
            open(opens, where);
          }}
        >
          {amount}
        </button>
      </td>
    );
  };

  // The month read on its own: its bounds, and today for the current month.
  const shownWhere: Where =
    shown === current ? soFar : { when: formatMonthLong(shown), ...monthBounds(shown) };

  // A category's name says its description when asked; every other line is its name.
  const nameCell = (line: Line): ReactNode => {
    if (line.kind !== "category") return nameOf(line);
    const category = categories.find((c) => c.id === line.key);
    if (category === undefined) throw new Error("a category line names no category");
    return (
      <CategoryName
        name={category.name}
        description={category.description}
        shown={note?.key === line.key ? note.shown : null}
        onShow={(shown) => {
          setNote({ key: line.key, shown });
        }}
        onHide={hideNote}
      />
    );
  };

  const lineRow = (line: Line): ReactNode => {
    const head = (
      <th scope="row" className={INDENTED.has(line.kind) ? styles.indented : styles.name}>
        {nameCell(line)}
      </th>
    );
    // The Between us and Savings headings have no amounts of its own.
    if (line.kind === "between-heading" || line.kind === "savings-heading") {
      return (
        <tr key={line.key} className={ROW_CLASS[line.kind]}>
          {head}
          {oneMonth ? (
            <>
              <td />
              <td />
            </>
          ) : (
            <>
              {averaged.map((m) => (
                <td key={m} />
              ))}
              <td className={styles.first} />
              <td />
              {showsCurrent ? <td className={styles.soFar} /> : null}
            </>
          )}
        </tr>
      );
    }
    if (oneMonth) {
      return (
        <tr key={`${line.kind}-${line.key}`} className={ROW_CLASS[line.kind]}>
          {head}
          {cell("month", line, line.cells[0], shownWhere)}
          {cell("per-month", line, line.perMonth, over(totalsCopy.perMonthOver), styles.average)}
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
        {cell("per-month", line, line.exactPerMonth, over(totalsCopy.perMonthOver))}
        {showsCurrent ? cell("so-far", line, line.cells[SPAN], soFar, styles.soFar) : null}
      </tr>
    );
  };

  const kept = table.lines.find((l) => l.kind === "kept");
  if (kept === undefined) throw new Error("the totals have no Kept line");
  // Over the twelve months: what was kept in all, and a month. Over one month: what was kept
  // in it, so far when it is the current one.
  const twelveLead = (): string | null =>
    kept.total === null || kept.exactPerMonth === null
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
              formatWholeEuros(kept.exactPerMonth, { symbol: true }),
              counted.length,
            )
          : totalsCopy.overspentOver(
              formatWholeEuros(-kept.total, { symbol: true }),
              formatWholeEuros(-kept.exactPerMonth, { symbol: true }),
              counted.length,
            );
  const monthLead = (): string | null => {
    const cents = kept.cells[0];
    if (cents === null) return null;
    const name = formatMonthName(shown);
    const amount = formatWholeEuros(Math.abs(cents), { symbol: true });
    if (shown === current) {
      return cents >= 0
        ? totalsCopy.keptSoFar(amount, name)
        : totalsCopy.overspentSoFar(amount, name);
    }
    return cents >= 0 ? totalsCopy.keptIn(amount, name) : totalsCopy.overspentIn(amount, name);
  };
  const lead = oneMonth ? monthLead() : twelveLead();

  const body = table.lines.filter((l) => l.kind !== "kept");

  // A month's header: its short name, and the year or "so far" under it. Within the lens's
  // history it is the key that reads the month on its own, named by its own words.
  const monthHeader = (m: Month, under: string | null, className: string): ReactNode => {
    const words = (
      <>
        {formatMonthShort(m)}
        {/* The space keeps the year a word of its own in the name. */}
        {under === null ? null : (
          <>
            {" "}
            <span className={styles.under}>{under}</span>
          </>
        )}
      </>
    );
    return (
      <th key={m} scope="col" className={className}>
        {monthOpens(m, earliest) ? (
          <button
            type="button"
            className={styles.header}
            data-month={m}
            onClick={() => {
              readMonth(m);
            }}
          >
            {words}
            <span className="visually-hidden">{totalsCopy.onItsOwn}</span>
          </button>
        ) : (
          words
        )}
      </th>
    );
  };

  // Whether a category the table shows has a description, which its name then shows.
  const described = body.some(
    (l) => l.kind === "category" && categories.some((c) => c.id === l.key && c.description !== ""),
  );

  const notes = (hint: string, describedHint: string): ReactNode => (
    <>
      <p className={styles.hint}>{hint}</p>
      {described ? <p className={styles.hint}>{describedHint}</p> : null}
      {table.hasSavings ? <p className={styles.hint}>{totalsCopy.savingsNote}</p> : null}
      {table.hasUncategorised ? (
        <p className={styles.hint}>{totalsCopy.uncategorisedNote}</p>
      ) : null}
      {table.otherCurrencies > 0 ? (
        <p className={styles.hint}>{totalsCopy.otherCurrencies(table.otherCurrencies)}</p>
      ) : null}
      {table.oneOffs > 0 ? (
        <p className={styles.hint}>
          {leavingOut ? oneOffCopy.leavingOut(table.oneOffs) : oneOffCopy.holds(table.oneOffs)}
        </p>
      ) : null}
    </>
  );

  const intro = (explain: ReactNode): ReactNode => (
    <div className={styles.intro}>
      {lead === null ? null : <p className={styles.lead}>{lead}</p>}
      <p className={styles.hint}>{explain}</p>
    </div>
  );

  const leaveOutSwitch = hasOneOffs ? <OneOffSwitch on={leaveOut} onChange={setLeaveOut} /> : null;

  const twelveMonths = (
    <>
      {intro(totalsCopy.explain)}

      {leaveOutSwitch}
      <div className={styles.panel}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col" className={styles.name}>
                <span className="visually-hidden">{totalsCopy.category}</span>
              </th>
              {averaged.map((m, i) =>
                monthHeader(m, i === 0 || m.endsWith("-01") ? m.slice(0, 4) : null, styles.amount),
              )}
              <th scope="col" className={`${styles.amount} ${styles.first}`}>
                {totalsCopy.total}
              </th>
              <th scope="col" className={styles.amount}>
                {totalsCopy.perMonth}
              </th>
              {showsCurrent
                ? monthHeader(current, totalsCopy.soFar, `${styles.amount} ${styles.soFar}`)
                : null}
            </tr>
          </thead>
          <tbody>{body.map(lineRow)}</tbody>
          <tfoot className={styles.foot}>{lineRow(kept)}</tfoot>
        </table>
      </div>

      {notes(totalsCopy.hint, totalsCopy.describedHint)}
    </>
  );

  const oneMonthView = (
    <div className={styles.one}>
      <div role="group" aria-label={totalsCopy.whichMonth} className={styles.months}>
        <button
          ref={previousKey}
          type="button"
          className={`${controls.button} ${styles.step} ${styles.arrow}`}
          aria-label={totalsCopy.previousMonth(monthWords(addMonths(shown, -1)))}
          disabled={!shownSteps.previous}
          onClick={() => {
            stepMonth(-1);
          }}
        >
          ‹
        </button>
        <h2 ref={monthHeading} tabIndex={-1} className={styles.month}>
          {monthWords(shown)}
        </h2>
        <button
          ref={nextKey}
          type="button"
          className={`${controls.button} ${styles.step} ${styles.arrow}`}
          aria-label={totalsCopy.nextMonth(monthWords(addMonths(shown, 1)))}
          disabled={!shownSteps.next}
          onClick={() => {
            stepMonth(1);
          }}
        >
          ›
        </button>
      </div>

      {intro(
        <>
          {totalsCopy.calendarMonths}
          {counted.length === 0 ? null : (
            <>
              {" "}
              {totalsCopy.averageOf(
                formatMonth(counted[0]),
                formatMonth(counted[counted.length - 1]),
              )}
            </>
          )}
        </>,
      )}

      {leaveOutSwitch}
      <div className={styles.panel}>
        <table className={`${styles.table} ${styles.oneTable}`}>
          <thead>
            <tr>
              <th scope="col" className={styles.name}>
                <span className="visually-hidden">{totalsCopy.category}</span>
              </th>
              <th scope="col" className={styles.amount}>
                {formatMonthShort(shown)}
                {shown === current ? (
                  <>
                    {" "}
                    <span className={styles.under}>{totalsCopy.soFar}</span>
                  </>
                ) : null}
              </th>
              <th scope="col" className={styles.amount}>
                {totalsCopy.perMonth}
              </th>
            </tr>
          </thead>
          <tbody>{body.map(lineRow)}</tbody>
          <tfoot className={styles.foot}>{lineRow(kept)}</tfoot>
        </table>
      </div>

      {wide === true
        ? notes(totalsCopy.oneMonthHint, totalsCopy.describedHint)
        : notes(totalsCopy.tapHint, totalsCopy.describedTapHint)}
    </div>
  );

  return (
    <div ref={screenRef} className={styles.screen}>
      <div className={styles.head}>
        <h1 ref={headingRef} tabIndex={-1}>
          {totalsCopy.title}
        </h1>
        {rows.length === 0 || wide === null ? null : oneMonth ? (
          wide ? (
            <button
              type="button"
              className={`${controls.button} ${styles.step}`}
              onClick={backToTwelve}
            >
              <span aria-hidden="true">‹</span> {totalsCopy.twelveMonths}
            </button>
          ) : null
        ) : (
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
            <span className={styles.span} aria-live="polite">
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

      {wide === null ? null : rows.length === 0 ? (
        <p className={styles.line}>{totalsCopy.empty}</p>
      ) : oneMonth ? (
        oneMonthView
      ) : (
        twelveMonths
      )}
    </div>
  );
}

// What recurs: what is paid again and again, and what to set aside for it. The lead, what is
// found in the history and not yet answered, the list of costs (saved for, then not), and the
// ones turned down, folded at the bottom. A cost is read in a panel beside the list on a laptop
// and in a sheet on a phone, as Trips reads a trip. The address names the cost (../router.ts).
// This screen reads only; answering a found cost and changing a cost come with the saving.
import { EMPTY_RECURRING, transactionKey } from "@money/shared";
import { useMemo, useRef, useState } from "react";
import type { ReactNode } from "react";

import type { ScreenProps } from "../app/screen.ts";
import { labels, recursCopy } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import { formatAmount, formatCount } from "../format.ts";
import { NOT_SEEN, sheetSeen } from "../rules/place.ts";
import { RulePanel, RuleSheet } from "../rules/RulePanel.tsx";
import { placeOf, urlOf } from "../router.ts";
import controls from "../ui/controls.module.css";
import { useWide } from "../ui/wide.ts";
import { costSide } from "./CostPanel.tsx";
import { recurList } from "./list.ts";
import type { CostLine, Found, RecurList } from "./list.ts";
import { basisWords, euros, foundRhythm, foundSaves, nextWords, nothingCounted } from "./words.ts";
import styles from "./WhatRecurs.module.css";

// The width at which a cost is read beside the list rather than in a sheet, as Trips has it.
const WIDE_EM = 52;

// How many of the costs not saved for are shown before the rest.
const SHOWN_NOT_SAVED = 3;

const foundName = (found: Found): string =>
  found.kind === "series" ? found.series.name : found.category.name;

// A found cost's key in a list: a series by its first anchor, which Series.key is not unique for.
const foundKey = (found: Found): string =>
  found.kind === "series"
    ? `series ${transactionKey(found.series.anchors[0])}`
    : `category ${found.category.id}`;

const foundYear = (found: Found): number =>
  found.kind === "series"
    ? -found.series.latest.transaction.amount *
      { monthly: 12, quarterly: 4, "half-yearly": 2, yearly: 1 }[found.series.rhythm]
    : found.years.average;

const foundLatest = (found: Found): string =>
  found.kind === "series"
    ? formatAmount(-found.series.latest.transaction.amount, "EUR")
    : recursCopy.noLatest;

// The newest change first: a series by its latest payment; categories after them, by name.
const newestFirst = (found: readonly Found[]): Found[] =>
  [...found].sort((a, b) => {
    if (a.kind !== b.kind) return a.kind === "series" ? -1 : 1;
    if (a.kind === "series" && b.kind === "series")
      return b.series.latest.transaction.date.localeCompare(a.series.latest.transaction.date);
    return foundName(a).localeCompare(foundName(b));
  });

function Lead({ list }: { list: RecurList }) {
  const counting = list.saved.filter((line) => line.state === "counts").length;
  if (list.total === 0) {
    return (
      <p className={styles.lead}>
        {list.found.length === 0 ? recursCopy.leadNothingFound : recursCopy.leadNothingYet}
      </p>
    );
  }
  if (counting === 0) return <p className={styles.lead}>{recursCopy.leadNoneSaved(list.total)}</p>;
  return (
    <>
      <p className={styles.lead}>
        {recursCopy.lead(euros(list.savedMonth), counting, list.total, euros(list.savedYear))}
      </p>
      <p className={styles.hint}>{recursCopy.leadSaved}</p>
    </>
  );
}

// The Yes and No keys: drawn, and not yet answering.
function Question({ name }: { name: string }) {
  return (
    <span className={styles.answer}>
      <button
        type="button"
        className={controls.button}
        disabled
        aria-label={`${recursCopy.yes}, ${name}`}
      >
        {recursCopy.yes}
      </button>
      <button
        type="button"
        className={controls.button}
        disabled
        aria-label={`${recursCopy.no}, ${name}`}
      >
        {recursCopy.no}
      </button>
    </span>
  );
}

function FoundTable({ found }: { found: readonly Found[] }) {
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{recursCopy.counterpartyHead}</th>
            <th scope="col">{recursCopy.rhythmHead}</th>
            <th scope="col" className={styles.number}>
              {recursCopy.latestHead}
            </th>
            <th scope="col" className={styles.number}>
              {recursCopy.yearHead}
            </th>
            <th scope="col">{recursCopy.ifYesHead}</th>
            <th scope="col">{recursCopy.questionHead}</th>
          </tr>
        </thead>
        <tbody>
          {found.map((item) => (
            <tr key={foundKey(item)}>
              <th scope="row">{foundName(item)}</th>
              <td>{foundRhythm(item)}</td>
              <td className={styles.number}>{foundLatest(item)}</td>
              <td className={styles.number}>{euros(foundYear(item))}</td>
              <td>{foundSaves(item) ? recursCopy.savedFor : recursCopy.notSaved}</td>
              <td>
                <Question name={foundName(item)} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

// On a phone: one found item at a time with its question, the rest named under it.
function FoundOnPhone({ found }: { found: readonly Found[] }) {
  const [first, ...rest] = found;
  return (
    <div className={styles.foundCard}>
      <p className={styles.foundHead}>
        <span className={styles.name}>{foundName(first)}</span>
        <span className={styles.number}>{recursCopy.aYear(euros(foundYear(first)))}</span>
      </p>
      <p className={styles.hint}>
        {first.kind === "series"
          ? recursCopy.foundOnPhone(foundRhythm(first), foundLatest(first), foundSaves(first))
          : recursCopy.foundCategoryOnPhone(foundSaves(first))}
      </p>
      <p className={styles.ask}>
        <span>{recursCopy.question}</span>
        <Question name={foundName(first)} />
      </p>
      {rest.length === 0 ? null : (
        <p className={styles.hint}>{recursCopy.moreFound(rest.map(foundName))}</p>
      )}
    </div>
  );
}

function FoundSection({
  found,
  from,
  compact,
}: {
  found: readonly Found[];
  from: number | null;
  compact: boolean;
}) {
  const shown = newestFirst(found);
  return (
    <section className={styles.section} aria-labelledby="found-title">
      <h2 id="found-title" className={styles.sectionTitle}>
        {recursCopy.foundTitle}
        {found.length === 0 ? null : (
          <>
            <span className={styles.count} aria-hidden="true">
              {formatCount(found.length)}
            </span>
            <span className={styles.sub}>{recursCopy.foundSub(from)}</span>
          </>
        )}
      </h2>
      {found.length === 0 ? (
        <p className={styles.line}>{recursCopy.nothingFound}</p>
      ) : compact ? (
        <FoundOnPhone found={shown} />
      ) : (
        <>
          <FoundTable found={shown} />
          <p className={styles.hint}>{recursCopy.foundHelp}</p>
        </>
      )}
    </section>
  );
}

// The tick, as the row shows it: not yet changing anything.
function Tick({ line }: { line: CostLine }) {
  return (
    <input
      type="checkbox"
      checked={line.cost.save}
      disabled
      readOnly
      aria-label={`${recursCopy.saveForIt}: ${line.cost.name}`}
    />
  );
}

function CostName({
  line,
  current,
  onOpen,
}: {
  line: CostLine;
  current: boolean;
  onOpen: (element: HTMLElement) => void;
}) {
  return (
    <button
      type="button"
      className={styles.nameKey}
      aria-current={current ? true : undefined}
      onClick={(event) => {
        onOpen(event.currentTarget);
      }}
    >
      {line.cost.name}
    </button>
  );
}

const amountOrNothing = (cents: number | null): string => (cents === null ? "" : euros(cents));

function CostRows({
  lines,
  named,
  onOpen,
}: {
  lines: readonly CostLine[];
  named: string | null;
  onOpen: (id: string, element: HTMLElement) => void;
}) {
  return lines.map((line) => {
    const missing = nothingCounted(line);
    const current = line.cost.id === named;
    return (
      <tr key={line.cost.id} className={current ? styles.chosen : undefined}>
        <th scope="row">
          <CostName
            line={line}
            current={current}
            onOpen={(element) => {
              onOpen(line.cost.id, element);
            }}
          />
        </th>
        <td className={missing === null ? undefined : styles.signal}>
          {missing ?? basisWords(line)}
        </td>
        <td>{nextWords(line)}</td>
        <td className={styles.number}>{amountOrNothing(line.year)}</td>
        <td className={styles.number}>{amountOrNothing(line.month)}</td>
        <td className={styles.tick}>
          <Tick line={line} />
        </td>
      </tr>
    );
  });
}

function ListTable({
  list,
  named,
  onOpen,
}: {
  list: RecurList;
  named: string | null;
  onOpen: (id: string, element: HTMLElement) => void;
}) {
  const [all, setAll] = useState(false);
  const shownNotSaved = all ? list.notSaved : list.notSaved.slice(0, SHOWN_NOT_SAVED);
  const rest = list.notSaved.slice(SHOWN_NOT_SAVED);
  const restMonth = rest.reduce((sum, line) => sum + (line.month ?? 0), 0);
  const notSavedYear = list.notSaved.reduce((sum, line) => sum + (line.year ?? 0), 0);
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope="col">{recursCopy.costHead}</th>
            <th scope="col">{recursCopy.basedOnHead}</th>
            <th scope="col">{recursCopy.nextHead}</th>
            <th scope="col" className={styles.number}>
              {recursCopy.yearCostHead}
            </th>
            <th scope="col" className={styles.number}>
              {recursCopy.monthHead}
            </th>
            <th scope="col">{recursCopy.tickHead}</th>
          </tr>
        </thead>
        <tbody>
          <CostRows lines={list.saved} named={named} onOpen={onOpen} />
          <tr className={styles.subtotal}>
            <th scope="row" colSpan={3}>
              {recursCopy.savedSubtotal}
            </th>
            <td className={styles.number}>{euros(list.savedYear)}</td>
            <td className={styles.number}>{euros(list.savedMonth)}</td>
            <td />
          </tr>
          {list.notSaved.length === 0 ? null : (
            <>
              <tr className={styles.divider}>
                <th scope="colgroup" colSpan={6}>
                  {recursCopy.notSavedTitle}
                </th>
              </tr>
              <CostRows lines={shownNotSaved} named={named} onOpen={onOpen} />
              {rest.length === 0 || all ? null : (
                <tr>
                  <td colSpan={6}>
                    <button
                      type="button"
                      className={styles.more}
                      onClick={() => {
                        setAll(true);
                      }}
                    >
                      {recursCopy.moreNotSaved(rest.length, euros(restMonth))}
                    </button>
                  </td>
                </tr>
              )}
            </>
          )}
        </tbody>
        {list.notSaved.length === 0 ? null : (
          <tfoot>
            <tr>
              <th scope="row" colSpan={3}>
                {recursCopy.notSavedTotal}
              </th>
              <td className={styles.number}>{euros(notSavedYear)}</td>
              <td className={styles.number}>{euros(list.notSavedMonth)}</td>
              <td />
            </tr>
          </tfoot>
        )}
      </table>
    </div>
  );
}

// On a phone: the tick at each row's left, the amount at its right, a tap opening the sheet; the
// costs not saved for as one row, which opens them in place.
function ListOnPhone({
  list,
  onOpen,
}: {
  list: RecurList;
  onOpen: (id: string, element: HTMLElement) => void;
}) {
  const [open, setOpen] = useState(false);
  const row = (line: CostLine): ReactNode => {
    const missing = nothingCounted(line);
    return (
      <li key={line.cost.id} className={styles.phoneRow}>
        <Tick line={line} />
        <button
          type="button"
          className={styles.phoneKey}
          onClick={(event) => {
            onOpen(line.cost.id, event.currentTarget);
          }}
        >
          <span className={styles.name}>{line.cost.name}</span>
          <span className={`${styles.hint} ${missing === null ? "" : styles.signal}`}>
            {missing ?? `${basisWords(line)} · ${nextWords(line)}`}
          </span>
          <span className={styles.number}>{amountOrNothing(line.month)}</span>
          <span className={styles.chevron} aria-hidden="true">
            ›
          </span>
        </button>
      </li>
    );
  };
  return (
    <ul className={styles.phoneList}>
      {list.saved.map(row)}
      <li className={`${styles.phoneRow} ${styles.subtotal}`}>
        <span className={styles.name}>{recursCopy.savedMonthRow}</span>
        <span className={styles.number}>{euros(list.savedMonth)}</span>
      </li>
      {list.notSaved.length === 0 ? null : open ? (
        list.notSaved.map(row)
      ) : (
        <li className={styles.phoneRow}>
          <button
            type="button"
            className={styles.phoneKey}
            onClick={() => {
              setOpen(true);
            }}
          >
            <span className={styles.name}>{recursCopy.notSavedRow(list.notSaved.length)}</span>
            <span className={styles.hint}>{recursCopy.notSavedRowHint}</span>
            <span className={styles.number}>{euros(list.notSavedMonth)}</span>
            <span className={styles.chevron} aria-hidden="true">
              ›
            </span>
          </button>
        </li>
      )}
    </ul>
  );
}

function TurnedDown({ dismissed }: { dismissed: RecurList["dismissed"] }) {
  if (dismissed.length === 0) return null;
  return (
    <details className={styles.turned}>
      <summary>{recursCopy.turnedDown(dismissed.length)}</summary>
      <ul className={styles.turnedList}>
        {dismissed.map(({ dismissal, label }) => (
          <li key={dismissal.id} className={styles.turnedRow}>
            <span className={styles.name}>{label === "" ? recursCopy.paymentsGone : label}</span>
            <button type="button" className={controls.button} disabled>
              {recursCopy.bringBack}
            </button>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function WhatRecurs(props: ScreenProps) {
  const { store, lens, headingRef, replace } = props;
  if (props.place.screen !== "what-recurs") {
    throw new Error("the What recurs screen was given another screen");
  }
  const named = props.place.cost ?? null;
  const key = urlOf(props.place);
  const screenRef = useRef<HTMLDivElement>(null);
  const wide = useWide(screenRef, WIDE_EM);
  const [now] = useState(() => new Date());

  const rows = useMemo(() => rowsOf(store, lens), [store, lens]);
  const doc = store.data.recurring[lens.key] ?? EMPTY_RECURRING;
  const categories = store.data.categories.categories;
  const list = useMemo(
    () => recurList({ rows, categories, doc, now }),
    [rows, categories, doc, now],
  );
  const from = useMemo(() => {
    if (rows.length === 0) return null;
    const first = rows.map((r) => r.transaction.date).reduce((a, b) => (b < a ? b : a));
    return Number(first.slice(0, 4));
  }, [rows]);

  const namedLine =
    named === null
      ? null
      : ([...list.saved, ...list.notSaved].find((l) => l.cost.id === named) ?? null);
  const side = namedLine === null ? null : costSide(namedLine, now);

  // On a phone the named cost's sheet is open when its address was reached on the phone.
  const [seen, setSeen] = useState(NOT_SEEN);
  const seenNow = sheetSeen(seen, key, wide);
  if (seenNow !== seen) setSeen(seenNow);
  const sheetOpen = wide === false && seenNow.open === key && side !== null;

  const panelId = "cost-panel";
  const opener = useRef<HTMLElement | null>(null);
  const panelHeading = useRef<HTMLHeadingElement>(null);

  const open = (id: string, element: HTMLElement): void => {
    if (wide === false) opener.current = element;
    replace({ screen: "what-recurs", cost: id });
  };
  const closeSheet = (): void => {
    const here = placeOf(location.pathname, location.search, location.hash);
    if (here.screen === "what-recurs" && here.cost === named) replace({ screen: "what-recurs" });
  };
  const focusBack = (element: HTMLElement | null): void => {
    if (element?.isConnected === true) element.focus();
    else headingRef.current?.focus();
  };

  return (
    <div ref={screenRef} className={styles.screen}>
      <div className={styles.head}>
        <h1 ref={headingRef} tabIndex={-1}>
          {labels.whatRecurs}
        </h1>
        <button type="button" className={controls.button} disabled>
          {recursCopy.addByHand}
        </button>
      </div>
      <div className={styles.leadBlock}>
        <Lead list={list} />
      </div>
      <FoundSection found={list.found} from={from} compact={wide === false} />
      {list.total === 0 ? null : (
        <div
          className={
            wide === true && side !== null ? `${styles.body} ${styles.beside}` : styles.body
          }
        >
          <section className={styles.section} aria-labelledby="list-title">
            <h2 id="list-title" className={styles.sectionTitle}>
              {recursCopy.listTitle}
              {wide === false ? <span className={styles.sub}>{recursCopy.tickedNote}</span> : null}
            </h2>
            {wide === false ? (
              <ListOnPhone list={list} onOpen={open} />
            ) : (
              <ListTable list={list} named={named} onOpen={open} />
            )}
          </section>
          {wide === true && side !== null ? (
            <RulePanel id={panelId} side={side} headingRef={panelHeading} />
          ) : null}
        </div>
      )}
      <TurnedDown dismissed={list.dismissed} />
      {sheetOpen && side !== null ? (
        <RuleSheet side={side} onClose={closeSheet} returnFocus={() => focusBack(opener.current)} />
      ) : null}
    </div>
  );
}

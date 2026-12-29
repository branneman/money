// What recurs: what is paid again and again, and what to set aside for it. The lead, what is
// found in the history and not yet answered, the list of costs (saved for, then not), and the
// ones turned down, folded at the bottom. A cost is read in a panel beside the list on a laptop
// and in a sheet on a phone, as Trips reads a trip. The address names the cost (../router.ts).
// Yes and No, the tick, a cost's basis, name and removal, Bring back and Add a cost by hand each
// save at once, as one change to the lens's list (save.ts); this holds what the screen shows
// and hands each answer to useRecurring.ts, which says how it went.
import { EMPTY_RECURRING } from "@money/shared";
import type { Group, RecurringChange, RecurringCost } from "@money/shared";
import { useMemo, useRef, useState } from "react";

import { SaveStatus } from "../app/SaveStatus.tsx";
import type { ScreenProps } from "../app/screen.ts";
import { labels, recursCopy } from "../copy.ts";
import { rowsOf } from "../data/rows.ts";
import { newId } from "../data/store.ts";
import { inUse } from "../inbox/queue.ts";
import { NOT_SEEN, sheetSeen } from "../rules/place.ts";
import { RulePanel, RuleSheet } from "../rules/RulePanel.tsx";
import { placeOf, urlOf } from "../router.ts";
import controls from "../ui/controls.module.css";
import { useWide } from "../ui/wide.ts";
import { AddCost } from "./AddCost.tsx";
import { ListOnPhone, ListTable } from "./CostList.tsx";
import { costSide } from "./CostPanel.tsx";
import type { CostActions } from "./CostPanel.tsx";
import { costOnBasis, costOnOwn, costRenamed, costTicked, noTo, yesTo } from "./editing.ts";
import { foundName, FoundSection } from "./FoundSection.tsx";
import { Lead } from "./Lead.tsx";
import { answeredCategoryIds, recurList } from "./list.ts";
import type { CostLine, Found } from "./list.ts";
import { TurnedDown } from "./TurnedDown.tsx";
import { emptyChange, useRecurring } from "./useRecurring.ts";
import styles from "./WhatRecurs.module.css";

// The width at which a cost is read beside the list rather than in a sheet, as Trips has it.
const WIDE_EM = 52;

// The groups whose categories can be a cost; income and what moves between accounts cannot.
const SPENDING: ReadonlySet<Group> = new Set(["fixed-costs", "day-to-day", "irregular"]);

const makeId = (prefix: "rc" | "rd") => (): string =>
  newId(prefix, (bytes) => crypto.getRandomValues(bytes));

export function WhatRecurs(props: ScreenProps) {
  const { store, lens, headingRef, replace } = props;
  if (props.place.screen !== "what-recurs") {
    throw new Error("the What recurs screen was given another screen");
  }
  const named = props.place.cost ?? null;
  const key = urlOf(props.place);
  const screenRef = useRef<HTMLDivElement>(null);
  const wide = useWide(screenRef, WIDE_EM);
  const { now } = props;

  const rec = useRecurring({
    store,
    lens,
    person: props.person,
    api: props.api,
    csrf: props.csrf,
    onStore: props.onStore,
  });
  const [adding, setAdding] = useState(false);
  const addKey = useRef<HTMLButtonElement>(null);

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

  // On a phone the named cost's sheet is open when its address was reached on the phone.
  const [seen, setSeen] = useState(NOT_SEEN);
  const seenNow = sheetSeen(seen, key, wide);
  if (seenNow !== seen) setSeen(seenNow);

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

  // Each answer is one change, made against the list held when it is sent.
  const send = (
    make: (change: RecurringChange) => RecurringChange,
    done: string,
    options: { key?: string; names?: ReadonlyMap<string, string> } = {},
  ) => rec.run((version) => make(emptyChange(version)), { done, ...options });
  const putCost = (cost: RecurringCost, done: string, key = cost.id) =>
    send((change) => ({ ...change, put: [cost] }), done, { key });
  const answer = {
    busy: rec.saving,
    onYes: (found: Found): void => {
      const cost = yesTo(found, makeId("rc"));
      void putCost(cost, recursCopy.addedYes);
    },
    onNo: (found: Found): void => {
      const dismissal = noTo(found, makeId("rd"));
      void send((change) => ({ ...change, dismiss: [dismissal] }), recursCopy.addedNo, {
        names: new Map([[dismissal.id, foundName(found)]]),
      });
    },
  };
  const ticking = {
    busy: rec.saving,
    onTick: (line: CostLine): void => {
      void putCost(costTicked(line.cost, line.series, doc), recursCopy.savedCost);
    },
  };
  const actionsFor = (line: CostLine): CostActions => ({
    busy: rec.saving,
    again: rec.again === line.cost.id,
    onTick: ticking.onTick,
    onBasis: (_line, basis) => {
      void putCost(costOnBasis(line.cost, basis, line.series, doc), recursCopy.savedCost);
    },
    onOwn: async (_line, form) =>
      (await putCost(costOnOwn(line.cost, form, line.series, doc), recursCopy.savedCost)) ===
      "saved",
    onRename: async (_line, name) =>
      (await putCost(costRenamed(line.cost, name, line.series, doc), recursCopy.savedCost)) ===
      "saved",
    onShowPayments: (_line, year) => {
      props.navigate({
        screen: "transactions",
        rule: null,
        recurs: year === undefined ? { cost: line.cost.id } : { cost: line.cost.id, year },
      });
    },
    onRemove: () => {
      void send((change) => ({ ...change, remove: [line.cost.id] }), recursCopy.removedCost).then(
        (outcome) => {
          if (outcome === "saved") replace({ screen: "what-recurs" });
        },
      );
    },
  });
  const bringBack = (id: string): void => {
    void send((change) => ({ ...change, restore: [id] }), recursCopy.broughtBackCost);
  };
  // The categories neither on the list nor turned down, for Add a cost by hand.
  const unanswered = useMemo(() => {
    const answered = answeredCategoryIds(doc, categories);
    return categories.filter((c) => inUse(c) && SPENDING.has(c.group) && !answered.has(c.id));
  }, [categories, doc]);

  const namedLine =
    named === null
      ? null
      : ([...list.saved, ...list.notSaved].find((l) => l.cost.id === named) ?? null);
  const side = namedLine === null ? null : costSide(namedLine, now, actionsFor(namedLine));
  const sheetOpen = wide === false && seenNow.open === key && side !== null;

  return (
    <div ref={screenRef} className={styles.screen}>
      <div className={styles.head}>
        <h1 ref={headingRef} tabIndex={-1}>
          {labels.whatRecurs}
        </h1>
        <button
          ref={addKey}
          type="button"
          className={controls.button}
          onClick={() => {
            rec.setNotice(null);
            setAdding(true);
          }}
        >
          {recursCopy.addByHand}
        </button>
      </div>
      {/* Always on the page, so its words are heard when they arrive. */}
      <SaveStatus
        message={adding ? null : (rec.notice?.text ?? null)}
        problem={rec.notice?.problem === true}
        reloadLabel={adding ? null : (rec.notice?.reloadLabel ?? null)}
      />
      <div className={styles.leadBlock}>
        <Lead list={list} />
      </div>
      <FoundSection found={list.found} from={from} compact={wide === false} answer={answer} />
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
              <ListOnPhone list={list} onOpen={open} ticking={ticking} />
            ) : (
              <ListTable list={list} named={named} onOpen={open} ticking={ticking} />
            )}
          </section>
          {wide === true && side !== null ? (
            <RulePanel id={panelId} side={side} headingRef={panelHeading} />
          ) : null}
        </div>
      )}
      <TurnedDown dismissed={list.dismissed} busy={rec.saving} onBringBack={bringBack} />
      {sheetOpen && side !== null && !adding ? (
        <RuleSheet side={side} onClose={closeSheet} returnFocus={() => focusBack(opener.current)} />
      ) : null}
      {adding ? (
        <AddCost
          categories={unanswered}
          busy={rec.saving}
          again={rec.again === "add"}
          notice={rec.notice}
          newId={makeId("rc")}
          onAdd={async (cost) => (await putCost(cost, recursCopy.addedYes, "add")) === "saved"}
          onClose={() => setAdding(false)}
          returnFocus={() => focusBack(addKey.current)}
        />
      ) : null}
    </div>
  );
}

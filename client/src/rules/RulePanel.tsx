// What a rule reads as: in a panel beside the list on a laptop, and in a sheet on a phone, the
// same rows in both. From the top: its tab, and in Between us where it is checked; its title
// and Edit; its conditions, a label and a value each, and its category; then what it takes,
// what it shares with another Common rule or why it takes none, and the latest it takes.
import { useId, useState } from "react";
import type { RefObject } from "react";

import { rulesCopy, tableCopy } from "../copy.ts";
import type { Household } from "../household.ts";
import controls from "../ui/controls.module.css";
import { MovedList } from "../ui/MovedList.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import sheet from "../ui/Sheet.module.css";
import { categoryLabel } from "./category-label.ts";
import type { Reading, SharedWith } from "./reading.ts";
import styles from "./Rules.module.css";

// The transactions two rules share, shown at most, as a preview's are.
const SHOWN = 50;

type Actions = {
  onEdit: (opener: HTMLElement) => void;
  // Another rule, chosen from this one.
  onOpen: (ruleId: string) => void;
};

function Shared({
  shared,
  household,
  onOpen,
}: {
  shared: SharedWith;
  household: Household;
  onOpen: Actions["onOpen"];
}) {
  const [open, setOpen] = useState(false);
  const n = shared.transactions.length;
  return (
    <div className={styles.sharedWith}>
      <p className={styles.problem}>{rulesCopy.alsoMatched(shared.title, n)}</p>
      <p className={styles.line}>
        {shared.keeps ? rulesCopy.keeps(n) : rulesCopy.otherKeeps(shared.title, n)}
      </p>
      <div className={styles.actions}>
        <button
          type="button"
          className={`${controls.button} ${controls.disclosure}`}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? rulesCopy.hideShared(n) : rulesCopy.showShared(n)}
        </button>
        <button type="button" className={controls.button} onClick={() => onOpen(shared.other)}>
          {rulesCopy.openRule(shared.title)}
        </button>
      </div>
      {open ? (
        <MovedList
          transactions={shared.transactions}
          shown={SHOWN}
          andMore={rulesCopy.andMore}
          household={household}
        />
      ) : null}
    </div>
  );
}

// Everything under the title. Keyed by the rule where it is drawn, so a list opened for one
// rule is not left open for the next.
function RuleBody({
  reading,
  household,
  onOpen,
}: {
  reading: Reading;
  household: Household;
  onOpen: Actions["onOpen"];
}) {
  const { category } = reading;
  return (
    <>
      <dl className={sheet.fields}>
        {reading.conditions.map((row, index) => (
          <div key={index} className={sheet.field}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
        <div className={sheet.field}>
          <dt>{rulesCopy.ruleCategory}</dt>
          <dd className={category.kind === "live" ? undefined : styles.problem}>
            {categoryLabel(category)}
          </dd>
        </div>
      </dl>
      <div className={styles.part}>
        <p className={styles.line}>
          {rulesCopy.takes(reading.takes)}
          <span className={styles.muted}>
            {tableCopy.dot}
            {rulesCopy.byHand(reading.byHand)}
          </span>
        </p>
        {reading.shared.map((shared) => (
          <Shared key={shared.other} shared={shared} household={household} onOpen={onOpen} />
        ))}
        {reading.shadowedBy === null ? null : (
          <p className={styles.problem}>{rulesCopy.shadowed(reading.shadowedBy)}</p>
        )}
        {reading.latest.length === 0 ? null : (
          <section className={styles.latest}>
            <h3 className={styles.subheading}>{rulesCopy.latest}</h3>
            <MovedList
              transactions={reading.latest}
              shown={reading.latest.length}
              andMore={rulesCopy.andMore}
              household={household}
            />
          </section>
        )}
      </div>
    </>
  );
}

// Beside the list, on a laptop.
export function RulePanel({
  id,
  reading,
  household,
  headingRef,
  onEdit,
  onOpen,
}: {
  id: string;
  reading: Reading;
  household: Household;
  // Focus comes here when a rule is reached from elsewhere: another rule, or the address.
  headingRef: RefObject<HTMLHeadingElement | null>;
} & Actions) {
  const headingId = useId();
  return (
    <aside id={id} className={styles.panel} aria-labelledby={headingId}>
      <div className={styles.panelTop}>
        <div className={styles.titles}>
          <p className={styles.place}>{reading.place}</p>
          <h2 id={headingId} ref={headingRef} tabIndex={-1} className={styles.panelTitle}>
            {reading.title}
          </h2>
        </div>
        <button
          type="button"
          className={controls.button}
          onClick={(event) => onEdit(event.currentTarget)}
        >
          {rulesCopy.edit}
        </button>
      </div>
      <RuleBody key={reading.rule.id} reading={reading} household={household} onOpen={onOpen} />
    </aside>
  );
}

// In a sheet, on a phone: its title, its place above it and Edit beside Close.
export function RuleSheet({
  reading,
  household,
  onEdit,
  onOpen,
  onClose,
  returnFocus,
}: {
  reading: Reading;
  household: Household;
  onClose: () => void;
  returnFocus: () => void;
} & Actions) {
  return (
    <Sheet
      title={reading.title}
      context={reading.place}
      shows={reading.rule.id}
      actions={
        <button
          type="button"
          className={controls.button}
          onClick={(event) => onEdit(event.currentTarget)}
        >
          {rulesCopy.edit}
        </button>
      }
      onClose={onClose}
      returnFocus={returnFocus}
    >
      <RuleBody key={reading.rule.id} reading={reading} household={household} onOpen={onOpen} />
    </Sheet>
  );
}

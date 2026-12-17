// Where a rule is read, and edited: in a panel beside the list on a laptop, and in a sheet on a
// phone, the same parts in both. At the top, a small line saying where the rule goes, its title
// and its keys: Edit, or while it is edited Cancel and Save; the built-in rule has none. Under
// them, reading, its conditions, a label and a value each, and its category; then what it
// takes, what it shares with another Common rule or why it takes none, and the latest it takes.
// Editing, the edit (RuleEdit.tsx) gives the parts.
import type { Transaction } from "@money/shared";
import { useId, useState } from "react";
import type { ReactNode, Ref, RefObject } from "react";

import { rulesCopy, tableCopy } from "../copy.ts";
import type { Household } from "../household.ts";
import controls from "../ui/controls.module.css";
import { MovedList } from "../ui/MovedList.tsx";
import { Sheet } from "../ui/Sheet.tsx";
import sheet from "../ui/Sheet.module.css";
import { OWN_RULE_ID } from "./built-in.ts";
import type { BuiltInReading } from "./built-in.ts";
import { categoryLabel } from "./category-label.ts";
import type { ConditionRow } from "./conditions.ts";
import type { Reading, SharedWith } from "./reading.ts";
import styles from "./Rules.module.css";

// The transactions two rules share, shown at most, as a preview's are.
const SHOWN = 50;

// What the panel or the sheet shows.
export type Side = {
  // Where the rule goes, above its title.
  place: string;
  title: string;
  // The keys beside the title.
  actions: ReactNode;
  body: ReactNode;
  // What is shown: when it changes, a sheet goes back to its top and focus to its title.
  shows: string;
  // While a rule is edited, what ends the edit: Escape does, and a sheet's own ways of closing.
  cancel: (() => void) | null;
};

// A rule the other person deleted while it was open: its title, and the tab it was in.
export type Gone = { title: string; place: string };

// Another Common rule that matches some of the same transactions: which comes first and keeps
// them, the transactions on request, and, beside a rule read, a key to read the other.
export function Overlapping({
  words,
  hint,
  shared,
  household,
  onOpen,
}: {
  words: string;
  hint?: string;
  shared: SharedWith;
  household: Household;
  onOpen?: (ruleId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const n = shared.transactions.length;
  return (
    <div className={styles.sharedWith}>
      <p className={styles.problem}>{words}</p>
      <p className={styles.line}>
        {shared.keeps ? rulesCopy.keeps(n) : rulesCopy.otherKeeps(shared.title, n)}
      </p>
      {hint === undefined ? null : <p className={styles.hint}>{hint}</p>}
      <div className={styles.actions}>
        <button
          type="button"
          className={`${controls.button} ${controls.disclosure}`}
          aria-expanded={open}
          onClick={() => setOpen(!open)}
        >
          {open ? rulesCopy.hideShared(n) : rulesCopy.showShared(n)}
        </button>
        {onOpen === undefined ? null : (
          <button type="button" className={controls.button} onClick={() => onOpen(shared.other)}>
            {rulesCopy.openRule(shared.title)}
          </button>
        )}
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

// A rule's conditions, a label and a value each, then its category, whose value is given as
// drawn: a stored rule's may need a hand.
function Fields({ conditions, category }: { conditions: ConditionRow[]; category: ReactNode }) {
  return (
    <dl className={sheet.fields}>
      {conditions.map((row, index) => (
        <div key={index} className={sheet.field}>
          <dt>{row.label}</dt>
          <dd>{row.value}</dd>
        </div>
      ))}
      <div className={sheet.field}>
        <dt>{rulesCopy.ruleCategory}</dt>
        {category}
      </div>
    </dl>
  );
}

// The latest a rule takes, when it takes any, and a key to all of them in Transactions.
function LatestAndAll({
  latest,
  takes,
  household,
  onShowAll,
}: {
  latest: Transaction[];
  takes: number;
  household: Household;
  onShowAll: () => void;
}) {
  return (
    <>
      {latest.length === 0 ? null : (
        <section className={styles.latest}>
          <h3 className={styles.subheading}>{rulesCopy.latest}</h3>
          <MovedList
            transactions={latest}
            shown={latest.length}
            andMore={rulesCopy.andMore}
            household={household}
          />
        </section>
      )}
      {takes === 0 ? null : (
        <div className={styles.actions}>
          <button type="button" className={controls.button} onClick={onShowAll}>
            {rulesCopy.showAllInTransactions(takes)}
          </button>
        </div>
      )}
    </>
  );
}

// Everything under the title of a rule read. Keyed by the rule where it is drawn, so a list
// opened for one rule is not left open for the next.
function RuleBody({
  reading,
  gone,
  household,
  onOpen,
  onShowAll,
  onDelete,
}: {
  reading: Reading;
  // On a laptop, the rule the other person deleted, read until then in this one's place.
  gone: Gone | null;
  household: Household;
  onOpen: (ruleId: string) => void;
  onShowAll: () => void;
  // Given for a rule made idle, which can go from here.
  onDelete: (() => void) | null;
}) {
  const { category } = reading;
  return (
    <>
      {gone === null ? null : <p className={styles.line}>{rulesCopy.noLongerThere(gone.title)}</p>}
      <Fields
        conditions={reading.conditions}
        category={
          <dd className={category.kind === "live" ? undefined : styles.problem}>
            {categoryLabel(category)}
          </dd>
        }
      />
      <div className={styles.part}>
        <p className={styles.line}>
          {rulesCopy.takes(reading.takes)}
          <span className={styles.muted}>
            {tableCopy.dot}
            {rulesCopy.byHand(reading.byHand)}
          </span>
        </p>
        {reading.shared.map((shared) => (
          <Overlapping
            key={shared.other}
            words={rulesCopy.alsoMatched(shared.title, shared.transactions.length)}
            shared={shared}
            household={household}
            onOpen={onOpen}
          />
        ))}
        {reading.ownOnly ? <p className={styles.problem}>{rulesCopy.ownOnly}</p> : null}
        {reading.tripOnly ? <p className={styles.problem}>{rulesCopy.tripOnly}</p> : null}
        {onDelete === null ? null : (
          <p className={styles.line}>
            <button type="button" className={controls.button} onClick={onDelete}>
              {rulesCopy.delete}
            </button>
          </p>
        )}
        {reading.shadowedBy === null ? null : (
          <p className={styles.problem}>{rulesCopy.shadowed(reading.shadowedBy)}</p>
        )}
        <LatestAndAll
          latest={reading.latest}
          takes={reading.takes}
          household={household}
          onShowAll={onShowAll}
        />
      </div>
    </>
  );
}

// A rule read: its place, its title, Edit, and the rest.
export const readSide = ({
  reading,
  gone,
  household,
  editRef,
  onEdit,
  onDelete,
  onOpen,
  onShowAll,
}: {
  reading: Reading;
  gone: Gone | null;
  household: Household;
  // The Edit key, for focus to come back to when an edit is cancelled.
  editRef: Ref<HTMLButtonElement>;
  onEdit: () => void;
  // Given when the rule is idle: the key that leads to the deletion's preview.
  onDelete: (() => void) | null;
  // Another rule, chosen from this one.
  onOpen: (ruleId: string) => void;
  // Every transaction the rule takes, in Transactions.
  onShowAll: () => void;
}): Side => ({
  place: reading.place,
  title: reading.title,
  actions: (
    <button ref={editRef} type="button" className={controls.button} onClick={onEdit}>
      {rulesCopy.edit}
    </button>
  ),
  body: (
    <RuleBody
      key={reading.rule.id}
      reading={reading}
      gone={gone}
      household={household}
      onOpen={onOpen}
      onShowAll={onShowAll}
      onDelete={onDelete}
    />
  ),
  shows: reading.rule.id,
  cancel: null,
});

// The built-in rule read: its place, its title and, with no keys, why it has none; then its
// conditions and its category as a rule's are laid out, what it takes, the latest it takes and
// all of them in Transactions. On a laptop, a rule the other person deleted while it was read
// is said above it, as above a stored rule read in its place.
function BuiltInBody({
  reading,
  gone,
  household,
  onShowAll,
}: {
  reading: BuiltInReading;
  gone: Gone | null;
  household: Household;
  onShowAll: () => void;
}) {
  return (
    <>
      {gone === null ? null : <p className={styles.line}>{rulesCopy.noLongerThere(gone.title)}</p>}
      <p className={styles.line}>{reading.line}</p>
      <Fields conditions={reading.conditions} category={<dd>{reading.category}</dd>} />
      <div className={styles.part}>
        <p className={styles.line}>
          {rulesCopy.takes(reading.takes)}
          <span className={styles.muted}>
            {tableCopy.dot}
            {rulesCopy.beforeAnyRule}
          </span>
        </p>
        <LatestAndAll
          latest={reading.latest}
          takes={reading.takes}
          household={household}
          onShowAll={onShowAll}
        />
      </div>
    </>
  );
}

export const builtInSide = (
  reading: BuiltInReading,
  onShowAll: () => void,
  // The rule the other person deleted, on a laptop, and the household, as readSide has them.
  gone: Gone | null,
  household: Household,
): Side => ({
  place: reading.place,
  title: reading.title,
  actions: null,
  body: <BuiltInBody reading={reading} gone={gone} household={household} onShowAll={onShowAll} />,
  shows: OWN_RULE_ID,
  cancel: null,
});

// A rule the other person deleted while it was open, with nothing else to read in its place.
export const goneSide = (gone: Gone): Side => ({
  place: gone.place,
  title: gone.title,
  actions: null,
  body: <p className={styles.line}>{rulesCopy.noLongerThere(gone.title)}</p>,
  shows: `gone ${gone.title}`,
  cancel: null,
});

// Beside the list, on a laptop.
export function RulePanel({
  id,
  side,
  headingRef,
}: {
  id: string;
  side: Side;
  // Focus comes here when a rule is reached from elsewhere, or an edit begins or is saved.
  headingRef: RefObject<HTMLHeadingElement | null>;
}) {
  const headingId = useId();
  const { cancel } = side;
  return (
    <aside
      id={id}
      className={styles.panel}
      aria-labelledby={headingId}
      onKeyDown={
        cancel === null
          ? undefined
          : (event) => {
              if (event.key !== "Escape") return;
              event.preventDefault();
              cancel();
            }
      }
    >
      <div className={styles.panelTop}>
        <div className={styles.titles}>
          <p className={styles.place}>{side.place}</p>
          <h2 id={headingId} ref={headingRef} tabIndex={-1} className={styles.panelTitle}>
            {side.title}
          </h2>
        </div>
        <div className={styles.keys}>{side.actions}</div>
      </div>
      {side.body}
    </aside>
  );
}

// In a sheet, on a phone: its place above its title, and its keys beside Close. While a rule
// is edited there is no Close, and what would close the sheet cancels the edit instead.
export function RuleSheet({
  side,
  onClose,
  returnFocus,
}: {
  side: Side;
  onClose: () => void;
  returnFocus: () => void;
}) {
  return (
    <Sheet
      title={side.title}
      context={side.place}
      shows={side.shows}
      actions={side.actions}
      closable={side.cancel === null}
      onClose={side.cancel ?? onClose}
      returnFocus={returnFocus}
    >
      {side.body}
    </Sheet>
  );
}

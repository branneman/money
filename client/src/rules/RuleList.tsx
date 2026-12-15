// The open tab's rules as a list of keys, each opening its rule. On a laptop the cells line up
// under the column heads and the rule read beside the list is ringed; on a phone each rule is
// two lines, and a tap opens its sheet. Between us is numbered, since its order is the
// household's, after the built-in rule, which leads it unnumbered; Common leads with the
// category and has a line for each rule it overlaps; a Date range's words start with its dates.
// Common is searched and sorted above its list.
import type { Match, Rule } from "@money/shared";

import { rulesCopy, tableCopy } from "../copy.ts";
import type { Tab } from "../data/bands.ts";
import { formatCount } from "../format.ts";
import controls from "../ui/controls.module.css";
import { OWN_RULE_ID } from "./built-in.ts";
import { categoryLabel } from "./category-label.ts";
import type { CategoryState } from "./change.ts";
import { COMMON_SORTS, dateRangeWords } from "./lists.ts";
import type { CommonSort } from "./lists.ts";
import type { SharedWith } from "./reading.ts";
import styles from "./Rules.module.css";

// What the list shows of a rule, as the screen looks it up.
export type ListLook = {
  // Its name, or its category's.
  titleOf: (rule: Rule) => string;
  wordsOf: (match: Match) => string;
  categoryOf: (rule: Rule) => CategoryState;
  takesOf: (rule: Rule) => number;
  // The other Common rules it shares transactions with.
  sharedOf: (rule: Rule) => SharedWith[];
};

type Cells = {
  // Between us only: where it is checked.
  order: number | null;
  // Null in Common, which leads with the category.
  title: string | null;
  words: string;
  category: CategoryState;
  takes: number;
  shared: SharedWith[];
};

const cellsOf = (tab: Tab, rule: Rule, index: number, look: ListLook): Cells => {
  const category = look.categoryOf(rule);
  const takes = look.takesOf(rule);
  switch (tab) {
    case "between-us":
      return {
        order: index + 1,
        title: look.titleOf(rule),
        words: look.wordsOf(rule.match),
        category,
        takes,
        shared: [],
      };
    case "common":
      return {
        order: null,
        title: null,
        words: look.wordsOf(rule.match),
        category,
        takes,
        shared: look.sharedOf(rule),
      };
    case "date-ranges":
      return {
        order: null,
        title: look.titleOf(rule),
        words: dateRangeWords(rule.match, look.wordsOf),
        category,
        takes,
        shared: [],
      };
  }
};

const LAYOUTS: Readonly<Record<Tab, string>> = {
  "between-us": styles.betweenUs,
  common: styles.common,
  "date-ranges": styles.dateRanges,
};

const HEADS: Readonly<Record<Tab, readonly string[]>> = {
  "between-us": ["", rulesCopy.columns.rule, rulesCopy.columns.category, rulesCopy.columns.takes],
  common: [rulesCopy.columns.category, rulesCopy.columns.when, rulesCopy.columns.takes],
  "date-ranges": [rulesCopy.columns.rule, rulesCopy.columns.category, rulesCopy.columns.takes],
};

// Said plainly when the rule is skipped or follows a merge, with the signal: it needs a hand.
function CategoryName({ state }: { state: CategoryState }) {
  return (
    <span
      className={state.kind === "live" ? styles.category : `${styles.category} ${styles.problem}`}
    >
      {categoryLabel(state)}
    </span>
  );
}

// The eye sees the number under its column's head; a screen reader hears what it counts.
function Takes({ n }: { n: number }) {
  return (
    <span className={`${styles.takes} tabular`}>
      <span aria-hidden="true">{formatCount(n)}</span>
      <span className="visually-hidden">{rulesCopy.takes(n)}</span>
    </span>
  );
}

function Shared({ shared }: { shared: Cells["shared"] }) {
  return shared.map((s) => (
    <span key={s.other} className={styles.shared}>
      {rulesCopy.alsoMatched(s.title, s.transactions.length)}
    </span>
  ));
}

function WideCells({ cells }: { cells: Cells }) {
  return (
    <>
      {cells.order === null ? null : (
        <span className={`${styles.order} tabular`}>{formatCount(cells.order)}</span>
      )}
      {cells.title === null ? (
        <>
          <CategoryName state={cells.category} />
          <span className={styles.when}>{cells.words}</span>
        </>
      ) : (
        <>
          <span className={styles.ruleCell}>
            <span className={styles.title}>{cells.title}</span>
            <span className={styles.words}>{cells.words}</span>
          </span>
          <CategoryName state={cells.category} />
        </>
      )}
      <Takes n={cells.takes} />
      <Shared shared={cells.shared} />
    </>
  );
}

// Two lines: what the rule is called, or in Common its category, and what it takes; then its
// words, after its category where the first line did not give it.
function PhoneCells({ cells }: { cells: Cells }) {
  return (
    <>
      <span className={styles.first}>
        {cells.order === null ? null : (
          <span className={`${styles.order} tabular`}>{formatCount(cells.order)}</span>
        )}
        {cells.title === null ? (
          <CategoryName state={cells.category} />
        ) : (
          <span className={styles.title}>{cells.title}</span>
        )}
        <Takes n={cells.takes} />
      </span>
      <span className={styles.second}>
        {cells.title === null ? null : (
          <>
            <CategoryName state={cells.category} />
            {tableCopy.dot}
          </>
        )}
        {cells.words}
      </span>
      <Shared shared={cells.shared} />
    </>
  );
}

// The built-in rule's row, first in Between us: unnumbered, with its tag, and its category in
// the quiet weight a transfer between own accounts has in the transactions table. On a laptop
// its cells stand in Between us's columns, the number's left empty; on a phone, the same two
// lines as a Between us rule, the tag where the number would be.
function BuiltInCells({ wide, takes }: { wide: boolean; takes: number }) {
  const tag = <span className={styles.tag}>{rulesCopy.builtInTag}</span>;
  const category = (
    <span className={`${styles.category} ${styles.ownAccounts}`}>{tableCopy.ownAccounts}</span>
  );
  return wide ? (
    <>
      <span />
      <span className={styles.ruleCell}>
        <span className={styles.tagged}>
          {tag}
          <span className={styles.title}>{rulesCopy.builtInTitle}</span>
        </span>
        <span className={styles.words}>{rulesCopy.builtInWords}</span>
      </span>
      {category}
      <Takes n={takes} />
    </>
  ) : (
    <>
      <span className={styles.first}>
        {tag}
        <span className={styles.title}>{rulesCopy.builtInTitle}</span>
        <Takes n={takes} />
      </span>
      <span className={styles.second}>
        {category}
        {tableCopy.dot}
        {rulesCopy.builtInWords}
      </span>
    </>
  );
}

export function RuleList({
  tab,
  rules,
  builtIn,
  wide,
  current,
  panelId,
  look,
  onChoose,
  onChooseBuiltIn,
}: {
  tab: Tab;
  // As the tab shows them: Between us as stored, Common searched and sorted, Date ranges
  // newest first.
  rules: readonly Rule[];
  // In Between us, what the built-in rule takes; null in the other tabs, which do not have it.
  builtIn: { takes: number } | null;
  wide: boolean;
  // The id of the rule read beside the list, on a laptop.
  current: string | null;
  // The panel the rules open in, on a laptop.
  panelId: string;
  look: ListLook;
  onChoose: (rule: Rule, opener: HTMLElement) => void;
  onChooseBuiltIn: (opener: HTMLElement) => void;
}) {
  const builtInChosen = wide && current === OWN_RULE_ID;
  return (
    <div
      className={
        wide
          ? `${styles.list} ${styles.wideList} ${LAYOUTS[tab]}`
          : `${styles.list} ${LAYOUTS[tab]}`
      }
    >
      {wide ? (
        <div className={styles.heads} aria-hidden="true">
          {HEADS[tab].map((head, index) => (
            <span
              key={index}
              className={head === rulesCopy.columns.takes ? styles.takes : undefined}
            >
              {head}
            </span>
          ))}
        </div>
      ) : null}
      <ul className={styles.rows}>
        {builtIn === null ? null : (
          <li className={builtInChosen ? styles.chosen : undefined}>
            <button
              type="button"
              data-rule={OWN_RULE_ID}
              className={styles.row}
              aria-current={builtInChosen ? true : undefined}
              aria-controls={wide ? panelId : undefined}
              onClick={(event) => onChooseBuiltIn(event.currentTarget)}
            >
              <BuiltInCells wide={wide} takes={builtIn.takes} />
            </button>
          </li>
        )}
        {rules.map((rule, index) => {
          const cells = cellsOf(tab, rule, index, look);
          const chosen = wide && rule.id === current;
          return (
            // Ringed on the item, so the key's own focus ring still shows.
            <li key={rule.id} className={chosen ? styles.chosen : undefined}>
              <button
                type="button"
                data-rule={rule.id}
                className={styles.row}
                aria-current={chosen ? true : undefined}
                aria-controls={wide ? panelId : undefined}
                onClick={(event) => onChoose(rule, event.currentTarget)}
              >
                {wide ? <WideCells cells={cells} /> : <PhoneCells cells={cells} />}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

// Common's search, over a rule's name, its words and its category's name, and its sort.
export function CommonFind({
  query,
  sort,
  onQuery,
  onSort,
}: {
  query: string;
  sort: CommonSort;
  onQuery: (query: string) => void;
  onSort: (sort: CommonSort) => void;
}) {
  return (
    <div className={styles.find}>
      <label className={`${styles.label} ${styles.search}`}>
        {rulesCopy.search}
        <input
          type="search"
          className={controls.field}
          value={query}
          onChange={(event) => onQuery(event.target.value)}
        />
      </label>
      <label className={styles.label}>
        {rulesCopy.sort}
        <select
          className={controls.select}
          value={sort}
          onChange={(event) => {
            const chosen = COMMON_SORTS.find((s) => s === event.target.value);
            if (chosen === undefined) throw new Error("the sort control offered an unknown sort");
            onSort(chosen);
          }}
        >
          {COMMON_SORTS.map((s) => (
            <option key={s} value={s}>
              {rulesCopy.sorts[s]}
            </option>
          ))}
        </select>
      </label>
    </div>
  );
}
